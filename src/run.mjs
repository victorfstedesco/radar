import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { compileRules, rejectReason, detectBrand, parseBRL } from './filter.mjs';
import { closeBrowser } from './browser.mjs';
import { sendPush } from './notify.mjs';
import { parseCoupon, priceWithCoupon } from './coupon.mjs';
import * as kabum from './stores/kabum.mjs';
import * as pichau from './stores/pichau.mjs';
import * as terabyte from './stores/terabyte.mjs';
import * as amazon from './stores/amazon.mjs';

const STORES = { kabum, pichau, terabyte, amazon };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'docs', 'data');
const LATEST = path.join(DATA_DIR, 'latest.json');
const HISTORY = path.join(DATA_DIR, 'history.json');

const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function readJSON(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function main() {
  const config = YAML.parse(await fs.readFile(path.join(ROOT, 'config.yml'), 'utf8'));
  const known = (ids) =>
    (ids ?? []).filter((id) => {
      if (STORES[id]) return true;
      console.warn(`⚠️  Loja "${id}" ainda não tem leitor — ignorada.`);
      return false;
    });
  // ONDE=mac → roda só as lojas que dependem do Mac (ex.: Pichau), a pedido.
  // Sem ONDE → roda as lojas normais no servidor do GitHub.
  const onde = process.env.ONDE === 'mac' ? 'mac' : 'nuvem';
  const cloudIds = known(config.lojas);
  const macIds = known(config.lojas_pelo_mac);
  const runIds = onde === 'mac' ? macIds : cloudIds;
  const allIds = [...new Set([...cloudIds, ...macIds])];
  console.log(`🤖 Rodando ${onde === 'mac' ? 'no Mac' : 'no servidor'}: ${runIds.join(', ') || '(nenhuma loja)'}`);

  const prevLatest = await readJSON(LATEST, { products: [], alerts: [] });
  const history = await readJSON(HISTORY, {});
  const now = new Date().toISOString();
  const validadeMs = (Number(config.horas_validade_preco) || 48) * 36e5;

  const storeStatus = {};
  // Lojas que não rodam agora mantêm o status da última vez.
  for (const id of allIds) {
    if (runIds.includes(id)) continue;
    storeStatus[id] = { ...(prevLatest.stores?.[id] ?? { name: STORES[id].name, ok: true, found: 0, kept: 0 }), onde: macIds.includes(id) ? 'mac' : 'nuvem' };
  }
  const products = [];
  const messages = [];

  for (const product of config.produtos ?? []) {
    console.log(`\n🔎 ${product.nome} — buscando "${product.busca}"`);
    const rules = compileRules(product);
    const prevProduct = prevLatest.products?.find((p) => p.id === product.id);
    const offers = [];
    const prevOffers = (prevProduct?.offers ?? []).map((o) => ({ ...o, seenAt: o.seenAt ?? prevLatest.updatedAt ?? now }));

    // Lojas que não rodam agora: mantém as ofertas da última busca delas.
    for (const id of allIds) {
      if (!runIds.includes(id)) offers.push(...prevOffers.filter((o) => o.store === id));
    }

    for (const id of runIds) {
      const store = STORES[id];
      const status = (storeStatus[id] ??= { name: store.name, ok: true, found: 0, kept: 0, onde, updatedAt: now, runs: 0, fails: [] });
      status.runs++;
      try {
        const raw = await withRetry(() => store.search(product.busca));
        status.found += raw.length;
        let kept = 0;
        for (const r of raw) {
          const offer = { ...r, price: parseBRL(r.price) };
          if (offer.marketplace && !config.aceitar_marketplace) continue;
          if (rejectReason(offer, rules)) continue;
          const base = Math.round(offer.price * 100) / 100;
          const coupon = parseCoupon(offer.couponText, offer.couponCode);
          const withCoupon = priceWithCoupon(base, coupon);
          // Cupom com valor conhecido entra no preço (é o que se paga no PIX);
          // o preço sem cupom fica guardado para o painel mostrar.
          const applied = withCoupon != null && config.aplicar_cupons !== false;
          const price = applied ? withCoupon : base;
          offers.push({
            store: id,
            storeName: store.name,
            title: offer.title,
            brand: detectBrand(offer.title, offer.brandHint),
            price,
            url: offer.url,
            seenAt: now,
            ...(coupon && { coupon: { ...coupon, price: withCoupon, applied, before: base } }),
          });
          kept++;
        }
        status.kept += kept;
        console.log(`   ✅ ${store.name}: ${raw.length} anúncios em estoque, ${kept} são ${product.nome}`);
      } catch (err) {
        status.error = err.message.split('\n')[0].slice(0, 160);
        status.fails.push(`${product.nome}: ${status.error}`);
        // Se a loja falhou, reaproveita os preços anteriores dela para não
        // gerar alertas falsos de "preço caiu/subiu".
        const stale = prevOffers.filter((o) => o.store === id).map((o) => ({ ...o, stale: true }));
        offers.push(...stale);
        console.log(`   ❌ ${store.name}: ${status.error}${stale.length ? ` (mantendo ${stale.length} preço(s) anterior(es))` : ''}`);
      }
    }

    // Preço visto há mais tempo que a validade sai do painel (evita preço velho).
    const fresh = offers.filter((o) => Date.now() - Date.parse(o.seenAt) <= validadeMs);
    if (fresh.length < offers.length) console.log(`   🧹 ${offers.length - fresh.length} preço(s) com mais de ${validadeMs / 36e5} h removido(s)`);
    fresh.sort((a, b) => a.price - b.price);
    const dedup = dedupe(fresh);
    const best = dedup[0] ?? null;

    // Menor preço por fabricante
    const byBrandMap = new Map();
    for (const o of dedup) if (!byBrandMap.has(o.brand)) byBrandMap.set(o.brand, o);
    const byBrand = [...byBrandMap.values()];

    // Histórico
    const series = (history[product.id] ??= []);
    const prevPoint = series.at(-1);
    // Menor preço de cada loja nesta busca (a timeline e o gráfico mostram todas).
    const perStore = {};
    for (const o of dedup) {
      if (perStore[o.store]) continue;
      perStore[o.store] = { min: o.price, brand: o.brand, ...(o.stale && { stale: true }) };
    }
    for (const o of dedup) if (o.coupon && perStore[o.store] && !perStore[o.store].coupon) perStore[o.store].coupon = o.coupon.code || o.coupon.text;
    const point = { t: now, min: best?.price ?? null, store: best?.store ?? null, brand: best?.brand ?? null, count: dedup.length, stores: perStore, onde };
    // Atualização é manual (poucas por dia): cada busca vira um registro.
    series.push(point);
    const keepFrom = Date.now() - (config.dias_de_historico ?? 90) * 864e5;
    history[product.id] = series.filter((p) => Date.parse(p.t) >= keepFrom);

    const last30 = history[product.id].filter((p) => p.min != null && Date.parse(p.t) >= Date.now() - 30 * 864e5);
    const low30 = last30.reduce((acc, p) => (!acc || p.min < acc.min ? p : acc), null);

    products.push({
      id: product.id,
      name: product.nome,
      category: product.categoria || '',
      best,
      byBrand,
      offers: dedup,
      low30: low30 ? { price: low30.min, t: low30.t } : null,
      target: Number(product.preco_alvo) || 0,
    });

    messages.push(...buildAlerts(product, best, prevPoint));
  }

  await closeBrowser();

  // Loja só "falhou" se todas as buscas dela falharam; se foi só uma, fica "parcial".
  for (const id of runIds) {
    const st = storeStatus[id];
    if (!st) continue;
    st.ok = st.fails.length < st.runs;
    if (st.fails.length && st.ok) { st.partial = true; st.error = st.fails.join(' · '); }
    if (!st.fails.length) delete st.error;
    delete st.runs; delete st.fails;
  }

  const alerts = [...messages.map((m) => ({ ...m, t: now })), ...(prevLatest.alerts ?? [])].slice(0, 30);
  await fs.mkdir(DATA_DIR, { recursive: true });
  // Ordem fixa das lojas (a do config.yml), não importa qual robô salvou por último.
  const stores = Object.fromEntries(allIds.filter((id) => storeStatus[id]).map((id) => [id, storeStatus[id]]));
  await fs.writeFile(LATEST, JSON.stringify({ updatedAt: now, stores, products, alerts }, null, 2));
  await fs.writeFile(HISTORY, JSON.stringify(history));
  console.log(`\n💾 Dados salvos em docs/data/`);

  await sendPush(messages);
}

/** Decide se vale avisar comparando com a execução anterior. */
export function buildAlerts(product, best, prevPoint) {
  if (!prevPoint) return []; // primeira execução: só registra
  const msgs = [];
  const url = best?.url;
  const target = Number(product.preco_alvo) || 0;
  const where = best ? `${best.brand} na ${best.storeName}` : '';

  if (best && prevPoint.min == null) {
    msgs.push({ title: `🟢 ${product.nome} voltou ao estoque`, body: `${brl(best.price)} — ${where}`, url });
  } else if (best && best.price < prevPoint.min - 0.5) {
    const diff = prevPoint.min - best.price;
    msgs.push({
      title: `📉 ${product.nome} baixou ${brl(diff)}`,
      body: `Agora ${brl(best.price)} (era ${brl(prevPoint.min)}) — ${where}`,
      url,
    });
  }
  if (best && target > 0 && best.price <= target && !(prevPoint.min != null && prevPoint.min <= target)) {
    msgs.push({ title: `🎯 ${product.nome} abaixo do seu alvo`, body: `${brl(best.price)} — ${where}`, url });
  }
  return msgs.map((m) => ({ ...m, productId: product.id, price: best?.price ?? null }));
}

/** Remove anúncios repetidos (mesma loja + mesmo link). */
function dedupe(offers) {
  const seen = new Set();
  return offers.filter((o) => {
    const key = `${o.store}|${o.url.split('?')[0]}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function withRetry(fn, tries = 2) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(async (err) => {
    console.error(err);
    await closeBrowser().catch(() => {});
    process.exit(1);
  });
}
