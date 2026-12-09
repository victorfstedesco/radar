// ───────────────────────── utilidades ─────────────────────────
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const brl = (n, cents = true) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).replace(/ /g, ' ');
const brlShort = (n) => brl(Math.round(n), false);
const num = (n) => Math.round(n).toLocaleString('pt-BR');
const pct = (x) => `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const hhmm = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const ddmm = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const icon = (id, cls = 'i') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;
const storeLogo = (id, name = '') => `<img class="logo-store" src="icons/lojas/${esc(id)}.png" alt="${esc(name)}" loading="lazy" onerror="this.style.visibility='hidden'">`;

async function getJSON(url) {
  const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

function dayLabel(t) {
  const d = new Date(t), today = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 864e5);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  const wd = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  return `${wd[0].toUpperCase()}${wd.slice(1)}, ${ddmm(t)}`;
}

/** Cupom anunciado pela loja: "cupom ZAFADINHO10" ou "cupom −5% → R$ 1.900". */
function couponHTML(c) {
  if (!c) return '';
  const off = c.pct ? `−${c.pct}%` : c.off ? `−${brlShort(c.off)}` : '';
  const what = [c.code && esc(c.code), off].filter(Boolean).join(' ') || esc(c.text);
  // Aplicado: o preço mostrado já é com cupom; senão mostra quanto ficaria (se der para saber).
  const tail = c.applied ? ' aplicado' : c.price ? ` → ${brlShort(c.price)}` : '';
  const tip = `${c.text}${c.applied && c.before ? ` — sem cupom: ${brl(c.before)}` : ''} — cupom anunciado pela loja; confira no carrinho`;
  return `<span class="cupom" title="${esc(tip)}">${icon('tag', 'i')}cupom ${what}${tail}</span>`;
}
/** "sem cupom R$ 4.499,99" riscado, quando o cupom já entrou no preço. */
function beforeHTML(o) {
  return o?.coupon?.applied && o.coupon.before ? `<s class="before mono">${brl(o.coupon.before)}</s>` : '';
}

/** Encurta o título do anúncio: "Placa de Vídeo Asus Radeon RX 9060 XT Dual, 16GB…" → "ASUS Dual". */
function shortTitle(o, productName) {
  let t = (o.title || '').split(',')[0];
  t = t.replace(/placa\s+de\s+v[ií]deo|processador/gi, '').replace(/\b(radeon|geforce|nvidia|amd)\b/gi, '');
  for (const tok of [o.brand, ...productName.split(/\s+/)]) if (tok) t = t.replace(new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), '');
  t = t.replace(/\s{2,}/g, ' ').trim();
  return `${o.brand || ''} ${t}`.trim() || o.title;
}

// ───────────────────────── estado ─────────────────────────
const state = { latest: null, history: {}, productId: null, days: 30, feedAll: false, offersAll: false };
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* modo privado */ } },
};
state.productId = LS.get('radar.product', null);
state.days = LS.get('radar.days', 30);

const product = () => state.latest?.products.find((p) => p.id === state.productId) ?? state.latest?.products[0];
const series = (p) => (state.history[p.id] ?? []).slice().sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
// Cor de cada loja no gráfico e na timeline.
const STORE_COLOR = { kabum: '#4C8DFF', terabyte: '#A78BFA', amazon: '#FFB547', pichau: '#FF6B7A' };
const storeColor = (id) => STORE_COLOR[id] ?? '#7A7E88';
/** Menor preço por loja num registro (registros antigos só têm a loja do menor preço). */
const pointStores = (q) => q?.stores ?? (q?.store && q.min != null ? { [q.store]: { min: q.min, brand: q.brand } } : {});
/** Mudanças por loja entre dois registros: [{ id, d }] (d = null → loja nova). */
function storeChanges(q, prev) {
  if (!q?.stores || !prev?.stores) return [];
  return Object.entries(q.stores).map(([id, v]) => ({ id, d: prev.stores[id] ? v.min - prev.stores[id].min : null }))
    .filter((c) => c.d == null || Math.abs(c.d) >= 0.5);
}
const signed = (d) => `<span class="${d < 0 ? 'good' : 'bad'}">${d < 0 ? '−' : '+'}${brlShort(Math.abs(d))}</span>`;
const storeName = (id) => state.latest?.stores?.[id]?.name ?? (id ? id[0].toUpperCase() + id.slice(1) : '');

// Alvo: salvo neste aparelho. O service worker também lê, para marcar os avisos com 🎯.
function targets() { return LS.get('radar.targets', {}); }
function targetFor(p) { const t = targets()[p.id]; return t === undefined ? Number(p.target) || 0 : Number(t) || 0; }
async function saveTarget(p, value) {
  const all = { ...targets(), [p.id]: value };
  LS.set('radar.targets', all);
  try { const c = await caches.open('radar-prefs'); await c.put('./prefs/targets.json', new Response(JSON.stringify(all), { headers: { 'Content-Type': 'application/json' } })); } catch { /* sem Cache API */ }
}

// ───────────────────────── carga ─────────────────────────
async function loadData() {
  try {
    const [latest, history] = await Promise.all([getJSON('data/latest.json'), getJSON('data/history.json').catch(() => ({}))]);
    state.latest = latest; state.history = history;
    if (!latest.products.some((p) => p.id === state.productId)) state.productId = latest.products[0]?.id ?? null;
    render();
  } catch (err) {
    console.error(err);
    $('#hero').innerHTML = `<div class="empty">Ainda não há dados. O robô precisa rodar pelo menos uma vez.</div>`;
    $('#p-name').textContent = 'Radar de Preços';
  }
}

function render() {
  const p = product();
  if (!p) { $('#hero').innerHTML = `<div class="empty">Nenhum produto cadastrado no config.yml.</div>`; return; }
  renderSide(p); renderTop(p); renderHero(p); renderChart(p); renderOffers(p); renderFeed(p); renderTargetLabel(p);
}

// ───────────────────────── sidebar e topo ─────────────────────────
function renderSide(p) {
  $('#products-nav').innerHTML = state.latest.products.map((x) => `
    <li><button class="side-item" type="button" data-id="${esc(x.id)}" aria-current="${x.id === p.id}">
      <span class="l"><span class="dot ${x.best ? 'good' : ''}"></span><span>${esc(x.name)}</span></span>
      <span class="mono t3" style="font-size:12px">${x.best ? num(x.best.price) : '—'}</span>
    </button></li>`).join('');

  const stores = Object.entries(state.latest.stores ?? {});
  const running = macRunning();
  $('#stores-side').innerHTML = stores.map(([id, s]) => {
    const mac = s.onde === 'mac';
    const val = mac ? macAge(s) : s.ok ? s.kept : 'falhou';
    const tip = mac ? `Buscada pelo Mac, a pedido. ${s.updatedAt ? `Última busca: ${new Date(s.updatedAt).toLocaleString('pt-BR')}` : 'Ainda não buscada'}` : s.ok ? `${s.found} anúncios lidos, ${s.kept} nas regras${s.partial ? ` — falhou em parte: ${s.error}` : ''}` : s.error;
    return `
    <div class="store-row" title="${esc(tip)}">
      <span class="l">${storeLogo(id, s.name)}<span>${esc(s.name)}</span></span>
      <span class="r"><span class="mono ${s.ok && !s.partial ? 't3' : 'warn'}" style="font-size:12px">${esc(val)}</span>${mac ? `<button class="mac-btn ${running ? 'running' : ''}" type="button" data-mac aria-label="Buscar ${esc(s.name)} pelo Mac">${icon('refresh')}</button>` : ''}</span>
    </div>`;
  }).join('');
  $('#stores-mobile').innerHTML = stores.map(([id, s]) => s.onde === 'mac'
    ? `<button class="chip ${running ? 'running' : ''}" type="button" data-mac>${storeLogo(id, s.name)}${esc(s.name)} <span class="mono ${s.ok && !s.partial ? 't3' : 'warn'}">${esc(macAge(s))}</span>${icon('refresh')}</button>`
    : `<span class="chip">${storeLogo(id, s.name)}${esc(s.name)} <span class="mono ${s.ok && !s.partial ? 't3' : 'warn'}">${s.ok ? s.kept : 'falhou'}</span></span>`).join('');
  for (const b of document.querySelectorAll('[data-mac]')) b.onclick = openMac;
}

/** "há 3 h" / "ontem" / "—" para lojas buscadas pelo Mac. */
function macAge(s) {
  if (!s.ok) return 'falhou';
  if (!s.updatedAt) return '—';
  const h = (Date.now() - Date.parse(s.updatedAt)) / 36e5;
  if (h < 1) return 'agora';
  if (h < 24) return `há ${Math.floor(h)} h`;
  return `há ${Math.floor(h / 24)} d`;
}

function renderTop(p) {
  const t = state.latest.updatedAt;
  const hours = (Date.now() - Date.parse(t)) / 36e5;
  // Atualização é manual (botão ↻): só destaca quando os dados passam de 1 dia.
  const old = hours > 24;
  const el = $('#updated');
  el.classList.toggle('old', old);
  el.lastElementChild.textContent = old
    ? `Dados de ${dayLabel(t).toLowerCase()} às ${hhmm(t)}`
    : `Atualizado ${dayLabel(t) === 'Hoje' ? 'às' : `${dayLabel(t).toLowerCase()} às`} ${hhmm(t)}`;
  el.title = new Date(t).toLocaleString('pt-BR');

  const recent = (state.latest.alerts ?? []).some((a) => Date.now() - Date.parse(a.t) < 864e5);
  $('#bell-badge').hidden = !recent;

  $('#crumb-name').textContent = p.name;
  $('#crumb-cat').textContent = p.category || 'Produtos';
  $('#p-name').textContent = p.name;
  $('#p-stock').innerHTML = p.best
    ? `<span class="chip good"><span class="dot"></span>Em estoque</span>`
    : `<span class="chip muted"><span class="dot"></span>Sem estoque</span>`;
  document.title = p.best ? `${brlShort(p.best.price)} · ${p.name} — Radar` : `${p.name} — Radar`;
}

// ───────────────────────── hero ─────────────────────────
function renderHero(p) {
  const s = series(p).filter((x) => x.min != null);
  const min90 = s.reduce((a, x) => (!a || x.min < a.min ? x : a), null);
  const prev = s.length >= 2 ? s[s.length - 2] : null;
  const target = targetFor(p);
  const b = p.best;

  if (!b) {
    $('#hero').innerHTML = `
      <div>
        <div class="lbl">Menor preço agora</div>
        <div class="price"><span class="big">—</span></div>
        <div class="where t2">Nenhuma loja da lista tem essa placa agora.</div>
        <div class="verdict muted">${icon('bell')}Você recebe um aviso quando ela voltar ao estoque</div>
      </div>
      ${contextHTML(p, null, prev, min90, target)}`;
    return;
  }

  const ties = p.offers.filter((o) => o.url !== b?.url && Math.abs(o.price - b.price) < 0.5);
  const [int, cents] = brl(b.price).split(',');
  const above = min90 ? (b.price - min90.min) / min90.min : 0;
  let v;
  if (target > 0 && b.price <= target) v = ['pink', 'target', `Abaixo do seu alvo de ${brlShort(target)}`];
  else if (s.length < 3) v = ['muted', 'equal', 'Primeiras leituras — o veredito melhora com mais histórico'];
  else if (above <= 0.005) v = ['good', 'check', 'Menor preço dos últimos 90 dias'];
  else if (above <= 0.06) v = ['good', 'check', `Bom momento — só ${pct(above)} acima do mínimo de 90 dias`];
  else v = ['warn', 'alert', `${pct(above)} acima do mínimo de 90 dias (${brlShort(min90.min)})`];

  $('#hero').innerHTML = `
    <div>
      <div class="lbl">Menor preço agora</div>
      <div class="price"><span class="big">${int}</span><span class="cents">,${cents}</span></div>
      ${b.coupon?.applied ? `<div class="with-cup">${beforeHTML(b)}<span class="t3">no PIX com cupom</span></div>` : ''}
      <div class="where">${storeLogo(b.store, b.storeName)}<span>${esc(shortTitle(b, p.name))} na ${esc(b.storeName)}</span>
        ${ties.length ? `<small>· empatado com ${ties.length} ${ties.length === 1 ? 'oferta' : 'ofertas'}</small>` : ''}
        ${b.stale ? `<small class="warn">· preço anterior</small>` : ''}${couponHTML(b.coupon)}</div>
      ${otherCouponsHTML(p, b)}
      <div class="verdict ${v[0]}">${icon(v[1])}${v[2]}</div>
      <div class="actions">
        <a class="btn primary" href="${esc(b.url)}" target="_blank" rel="noopener">Ver oferta na ${esc(b.storeName)} ${icon('arrow')}</a>
        <button class="btn ghost" type="button" id="hero-more">${ties.length ? 'Comparar empates' : 'Outras ofertas'}</button>
      </div>
    </div>
    ${contextHTML(p, b, prev, min90, target)}`;
  $('#hero-more').onclick = () => { state.offersAll = true; renderOffers(p); $('#offers').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const set = $('#ctx-set-target'); if (set) set.onclick = openTarget;
}

/** Cupons anunciados em outras ofertas (o mais barato de cada loja), para não ficarem escondidos. */
function otherCouponsHTML(p, b) {
  // A loja do destaque já mostra o cupom dela ali; aqui só as outras lojas.
  const seen = new Set(b?.coupon ? [b.store] : []);
  const list = (p.offers ?? []).filter((o) => o.coupon && o.url !== b?.url && !seen.has(o.store) && seen.add(o.store));
  if (!list.length) return '';
  return `<div class="cupons">${list.map((o) => `<a href="${esc(o.url)}" target="_blank" rel="noopener" title="${esc(o.title)}">${storeLogo(o.store, o.storeName)}<span>${esc(o.storeName)} <b class="mono">${brlShort(o.price)}</b></span>${couponHTML(o.coupon)}</a>`).join('')}</div>`;
}

function contextHTML(p, b, prev, min90, target) {
  let delta = `<div class="v t3">—</div>`;
  if (b && prev) {
    const d = b.price - prev.min;
    delta = Math.abs(d) < 0.5 ? `<div class="v t2">${prev.stores ? 'menor preço igual' : 'sem mudança'}</div>` : `<div class="v ${d < 0 ? 'good' : 'bad'}">${d < 0 ? '−' : '+'}${brlShort(Math.abs(d))}</div>`;
    const last = series(p).filter((x) => x.min != null).at(-1);
    const ch = storeChanges(last, prev).filter((c) => c.d != null);
    if (ch.length) delta += `<div class="moves">${ch.map((c) => `<span>${storeLogo(c.id, storeName(c.id))}${signed(c.d)}</span>`).join('')}</div>`;
    else if (prev.stores) delta += `<div class="moves t3">nenhuma loja mudou</div>`;
  }
  let tgt;
  if (!target) tgt = `<div class="k">Alvo</div><div class="v"><button class="link" id="ctx-set-target" type="button" style="font-size:15px">Definir alvo ${icon('chev')}</button></div>`;
  else if (b && b.price <= target) tgt = `<div class="k">Alvo ${brlShort(target)}</div><div class="v pink">atingido</div><div class="bar"><i style="width:100%"></i></div>`;
  else tgt = `<div class="k">Falta para o alvo</div><div class="v">${b ? brlShort(b.price - target) : '—'}</div><div class="bar"><i style="width:${b ? Math.min(100, (target / b.price) * 100).toFixed(0) : 0}%"></i></div>`;
  return `<div class="context">
    <div><div class="k">Desde a última busca</div>${delta}</div>
    <div><div class="k">Mínimo em 90 dias</div><div class="v">${min90 ? brlShort(min90.min) : '—'}</div></div>
    <div>${tgt}</div>
  </div>`;
}

// ───────────────────────── gráfico ─────────────────────────
// A linha muda de cor pela altura do preço: verde (mais barato) → amarelo → vermelho (mais caro).
const STOPS = [[0x34, 0xd3, 0x99], [0xfa, 0xcc, 0x15], [0xf2, 0x55, 0x5a]];
function colorAt(t) {
  t = Math.min(1, Math.max(0, t));
  const [a, b, u] = t < 0.5 ? [STOPS[0], STOPS[1], t * 2] : [STOPS[1], STOPS[2], (t - 0.5) * 2];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',')})`;
}

function renderChart(p) {
  const el = $('#chart');
  const from = Date.now() - state.days * 864e5;
  const all = series(p).filter((x) => Date.parse(x.t) >= from);
  const pts = all.filter((x) => x.min != null).map((x) => ({ t: Date.parse(x.t), v: x.min }));
  if (pts.length < 2) {
    $('#chart-legend').innerHTML = '';
    el.innerHTML = `<div class="empty">${pts.length ? `1ª leitura: <b class="mono" style="color:var(--text)">${brl(pts[0].v)}</b> em ${ddmm(pts[0].t)}.<br>` : ''}O gráfico aparece a partir da 2ª busca.</div>`;
    return;
  }
  const W = el.clientWidth || 640, H = 240, padL = 56, padR = 8, padT = 16, padB = 32;
  const t0 = Date.parse(all[0].t), t1 = Date.parse(all.at(-1).t);
  const vmin = Math.min(...pts.map((x) => x.v)), vmax = Math.max(...pts.map((x) => x.v));
  // Linhas finas de cada loja (só nos registros que guardam o preço por loja).
  const lines = {};
  for (const q of all) for (const [id, v] of Object.entries(q.stores ?? {})) (lines[id] ??= []).push({ t: Date.parse(q.t), v: v.min });
  const storeVals = Object.values(lines).flat().map((q) => q.v);
  const target = targetFor(p);
  let lo = vmin, hi = Math.max(vmax, ...storeVals);
  if (target > 0 && target >= vmin * 0.85) lo = Math.min(lo, target);
  const span = Math.max(hi - lo, hi * 0.04);
  lo = Math.floor((lo - span * 0.18) / 100) * 100; hi = Math.ceil((hi + span * 0.12) / 100) * 100;
  const x = (t) => padL + ((t - t0) / Math.max(t1 - t0, 1)) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const tOf = (v) => (vmax === vmin ? 0 : (v - vmin) / (vmax - vmin));

  // linha contínua com estoque; trechos sem estoque viram tracejado
  let d = '', gaps = '', prev = null, area = '';
  for (const s of all) {
    if (s.min == null) { if (prev) prev.broken = true; continue; }
    const X = x(Date.parse(s.t)).toFixed(1), Y = y(s.min).toFixed(1);
    if (!prev) d += `M${X},${Y}`;
    else if (prev.broken) { gaps += `M${prev.X},${prev.Y}L${X},${Y}`; d += `M${X},${Y}`; }
    else d += `L${X},${Y}`;
    prev = { X, Y };
  }
  const first = pts[0], last = pts.at(-1);
  area = `M${x(first.t)},${y(first.v)}` + pts.slice(1).map((q) => `L${x(q.t).toFixed(1)},${y(q.v).toFixed(1)}`).join('') + `L${x(last.t)},${H - padB}L${x(first.t)},${H - padB}Z`;
  const minPt = pts.reduce((a, q) => (q.v < a.v ? q : a), pts[0]);
  const ticks = [lo, (lo + hi) / 2, hi];
  const kfmt = (v) => `R$ ${(v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
  const xt = [0, 1 / 3, 2 / 3, 1].map((f) => t0 + (t1 - t0) * f);
  const gy1 = y(vmax), gy2 = vmax === vmin ? y(vmax) + 1 : y(vmin);

  el.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Menor preço em ${state.days} dias: de ${brl(first.v)} para ${brl(last.v)}">
      <defs>
        <linearGradient id="pg" gradientUnits="userSpaceOnUse" x1="0" y1="${gy1}" x2="0" y2="${gy2}">
          <stop offset="0" stop-color="#F2555A"/><stop offset=".5" stop-color="#FACC15"/><stop offset="1" stop-color="#34D399"/>
        </linearGradient>
        <linearGradient id="pa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      </defs>
      ${ticks.map((v) => `<line class="grid" x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="0" y="${y(v) + 4}">${kfmt(v)}</text>`).join('')}
      ${xt.map((t, i) => `<text class="axis" x="${x(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}">${i === 3 ? 'hoje' : ddmm(t)}</text>`).join('')}
      ${target > 0 && target >= lo && target <= hi ? `<line class="target-line" x1="${padL}" x2="${W - padR}" y1="${y(target)}" y2="${y(target)}"/><text class="target-lbl" x="${padL + 8}" y="${y(target) - 8}">alvo ${brlShort(target)}</text>` : ''}
      <path d="${area}" fill="url(#pa)"/>
      ${Object.entries(lines).map(([id, l]) => `<path class="sline" d="${l.map((q, i) => `${i ? 'L' : 'M'}${x(q.t).toFixed(1)},${y(q.v).toFixed(1)}`).join('')}" stroke="${storeColor(id)}"/>${`<circle cx="${x(l.at(-1).t).toFixed(1)}" cy="${y(l.at(-1).v).toFixed(1)}" r="3" fill="${storeColor(id)}"/>`}`).join('')}
      <path d="${gaps}" fill="none" stroke="#7A7E88" stroke-width="1.5" stroke-dasharray="3 4"/>
      <path d="${d}" fill="none" stroke="url(#pg)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${minPt !== last ? `<circle cx="${x(minPt.t)}" cy="${y(minPt.v)}" r="4" fill="#34D399" stroke="#111215" stroke-width="2"/>` : ''}
      <line class="cross" id="cross" x1="${x(last.t)}" x2="${x(last.t)}" y1="${y(last.v)}" y2="${H - padB}"/>
      <circle id="mk" cx="${x(last.t)}" cy="${y(last.v)}" r="5" fill="${colorAt(tOf(last.v))}" stroke="#111215" stroke-width="2.5"/>
    </svg>
    ${minPt !== last ? `<span class="tag min" id="tag-min">mín ${brlShort(minPt.v)} · ${ddmm(minPt.t)}</span>` : ''}
    <div class="tip" id="tip"><small></small><b></b><ul></ul></div>`;
  const legend = $('#chart-legend');
  const ids = Object.keys(lines);
  legend.innerHTML = `<span class="lg-min"><i></i>menor preço</span>${ids.map((id) => `<span><i style="background:${storeColor(id)}"></i>${esc(storeName(id))}</span>`).join('')}`;

  const svg = el.querySelector('svg'), tip = $('#tip'), cross = $('#cross'), mk = $('#mk');
  const scale = () => svg.getBoundingClientRect().width / W;
  // posiciona etiquetas fora da linha: a de hoje fica embaixo-à-esquerda (ou em cima, se o ponto estiver baixo)
  const place = (q, isNow) => {
    const k = scale(), px = x(q.t) * k, py = y(q.v) * k;
    tip.querySelector('small').textContent = isNow ? `hoje · ${hhmm(q.t)}` : `${ddmm(q.t)} · ${hhmm(q.t)}`;
    tip.querySelector('b').textContent = brl(q.v);
    const at = all.find((a) => Date.parse(a.t) === q.t);
    tip.querySelector('ul').innerHTML = Object.entries(at?.stores ?? {}).sort((a, b) => a[1].min - b[1].min)
      .map(([id, v]) => `<li><i style="background:${storeColor(id)}"></i>${esc(storeName(id))}<span>${brlShort(v.min)}</span></li>`).join('');
    const tw = tip.offsetWidth, th = tip.offsetHeight, below = py + 14 + th < (H - padB) * k;
    tip.style.left = `${Math.max(0, Math.min(px - tw - 12, svg.clientWidth - tw))}px`;
    tip.style.top = `${below ? py + 14 : py - th - 14}px`;
    cross.setAttribute('x1', x(q.t)); cross.setAttribute('x2', x(q.t)); cross.setAttribute('y1', y(q.v));
    mk.setAttribute('cx', x(q.t)); mk.setAttribute('cy', y(q.v)); mk.setAttribute('fill', colorAt(tOf(q.v)));
  };
  const tm = $('#tag-min');
  if (tm) { const k = scale(); tm.style.left = `${Math.max(0, x(minPt.t) * k - tm.offsetWidth / 2)}px`; tm.style.top = `${y(minPt.v) * k + 12}px`; }
  place(last, true);
  const move = (cx) => {
    const r = svg.getBoundingClientRect(), px = ((cx - r.left) / r.width) * W;
    const q = pts.reduce((a, c) => (Math.abs(x(c.t) - px) < Math.abs(x(a.t) - px) ? c : a), pts[0]);
    place(q, q === last);
  };
  svg.addEventListener('pointermove', (e) => move(e.clientX));
  svg.addEventListener('pointerdown', (e) => move(e.clientX));
  svg.addEventListener('pointerleave', () => place(last, true));
}

// ───────────────────────── ofertas ─────────────────────────
function renderOffers(p) {
  const list = p.offers ?? [];
  const best = list[0];
  $('#offers-count').textContent = list.length ? `${list.length} em ${new Set(list.map((o) => o.store)).size} ${new Set(list.map((o) => o.store)).size === 1 ? 'loja' : 'lojas'}` : '';
  const shown = state.offersAll ? list : list.slice(0, 4);
  $('#offers').innerHTML = shown.length ? shown.map((o, i) => {
    const d = best ? (o.price - best.price) / best.price : 0;
    const tag = i === 0 ? `<span class="tag good">melhor preço</span>` : Math.abs(o.price - best.price) < 0.5 ? `<span class="tag t2">empate</span>` : `<span class="tag orange">+${pct(d)}</span>`;
    return `<li><a class="offer" href="${esc(o.url)}" target="_blank" rel="noopener" title="${esc(o.title)}">
      ${storeLogo(o.store, o.storeName)}
      <span class="m"><b>${esc(shortTitle(o, p.name))}</b><small>${esc(o.storeName)}${o.stale ? ' · <span class="warn">preço anterior</span>' : ''}${couponHTML(o.coupon)}</small></span>
      ${tag}<span class="p">${beforeHTML(o)}${brl(o.price)}</span>${icon('arrow', 'i go')}</a></li>`;
  }).join('') : `<li class="empty">Nenhuma oferta agora.</li>`;
  const more = $('#offers-more');
  more.hidden = list.length <= 4;
  more.firstChild.textContent = state.offersAll ? 'Mostrar menos ' : 'Ver todas ';
  more.onclick = () => { state.offersAll = !state.offersAll; renderOffers(p); };
}

// ───────────────────────── registros de preço ─────────────────────────
function renderFeed(p) {
  const s = series(p);
  const alerts = state.latest.alerts ?? [];
  const events = [];
  // falhas da última busca aparecem no topo
  for (const [id, st] of Object.entries(state.latest.stores ?? {})) {
    if (!st.ok && st.onde !== 'mac') events.push({ t: state.latest.updatedAt, kind: 'line', node: 'warn', ic: 'alert', html: `${storeLogo(id, st.name)}<span>${esc(st.name)} falhou na busca</span>` });
  }
  for (let i = s.length - 1; i >= 0; i--) {
    const q = s[i], prev = s[i - 1];
    const who = q.brand ? `${esc(q.brand)}${q.count ? ` · ${q.count} ofertas` : ''}` : '';
    if (alerts.some((a) => a.t === q.t)) events.push({ t: q.t, kind: 'line', node: 'warn', ic: 'bell', html: `<span>Aviso enviado ao celular</span><span class="mono">${hhmm(q.t)}</span>` });
    if (q.min == null) { events.push({ t: q.t, kind: 'line', node: '', ic: 'off', html: `<span>Sem estoque em nenhuma loja</span><span class="mono">${hhmm(q.t)}</span>` }); continue; }
    let delta, node, ic;
    if (!prev) [delta, node, ic] = ['<span class="t3">1ª leitura</span>', '', 'equal'];
    else if (prev.min == null) [delta, node, ic] = ['<span class="cyan">reposição</span>', 'cyan', 'box'];
    else {
      const d = q.min - prev.min;
      if (Math.abs(d) < 0.5 && !q.stores) { events.push({ t: q.t, kind: 'line', node: '', ic: 'equal', html: `<span>Sem mudança às</span><span class="mono" style="color:var(--text)">${hhmm(q.t)}</span>` }); continue; }
      if (Math.abs(d) < 0.5) [delta, node, ic] = [storeChanges(q, prev).length ? '<span class="t2">lojas mudaram</span>' : '<span class="t3">igual</span>', '', 'equal'];
      else [delta, node, ic] = d < 0 ? [`<span class="good">−${brlShort(-d)}</span>`, 'good', 'down'] : [`<span class="bad">+${brlShort(d)}</span>`, 'bad', 'up'];
    }
    if (q.stores) {
      // Busca com o preço de cada loja: todas aparecem, com o que mudou.
      const rows = Object.entries(q.stores).sort((a, b2) => a[1].min - b2[1].min);
      const prevS = prev?.stores ?? {};
      events.push({ t: q.t, kind: 'card', node, ic, html: `
        <div class="stack"><div class="pc">
          <div class="h"><span class="l">${storeLogo(q.store, storeName(q.store))}${esc(storeName(q.store))} <span class="mono t3">${hhmm(q.t)}${q.onde === 'mac' ? ' · Mac' : ''}</span></span><span class="mono">${delta}</span></div>
          <div class="v">${brl(q.min)}</div>
          <ul class="rows">${rows.slice(1).map(([id, v]) => {
            const pv = prevS[id], dd = pv ? v.min - pv.min : null;
            const tag = !prev?.stores ? '' : !pv ? '<span class="t3">novo</span>' : Math.abs(dd) < 0.5 ? '<span class="t3">=</span>' : signed(dd);
            return `<li><span class="l"><i style="background:${storeColor(id)}"></i>${esc(storeName(id))}${v.coupon ? ` ${icon('tag', 'i cup')}` : ''}</span><span class="mono">${brlShort(v.min)}</span><span class="mono d">${tag}</span></li>`;
          }).join('')}</ul>
          ${who ? `<small>${who}</small>` : ''}
        </div></div>` });
      continue;
    }
    events.push({ t: q.t, kind: 'card', node, ic, html: `
      <div class="stack"><div class="pc">
        <div class="h"><span class="l">${q.store ? storeLogo(q.store, storeName(q.store)) : ''}${esc(storeName(q.store))} <span class="mono t3">${hhmm(q.t)}</span></span><span class="mono">${delta}</span></div>
        <div class="v">${brl(q.min)}</div>
        ${who ? `<small>${who}</small>` : ''}
      </div></div>` });
  }
  const limit = state.feedAll ? events.length : 10;
  let html = '', lastDay = '';
  events.slice(0, limit).forEach((e, i) => {
    const day = dayLabel(e.t);
    if (day !== lastDay) { html += `<li class="${i === 0 ? 'first' : ''}"><span class="day">${day}</span></li>`; lastDay = day; }
    html += `<li><span class="node ${e.node} ${e.kind === 'card' ? 'card-node' : ''}">${icon(e.ic)}</span><div class="body-c">${e.kind === 'card' ? e.html : `<div class="line">${e.html}</div>`}</div></li>`;
  });
  $('#feed').innerHTML = html || `<li><span class="day">Nenhum registro ainda.</span></li>`;
  const more = $('#feed-more');
  more.parentElement.hidden = events.length <= 10;
  more.textContent = state.feedAll ? 'Mostrar menos' : 'Ver histórico completo';
  more.onclick = () => { state.feedAll = !state.feedAll; renderFeed(p); };
}

// ───────────────────────── alvo (editável no lugar) ─────────────────────────
function renderTargetLabel(p) {
  const t = targetFor(p);
  $('#target-label').textContent = t ? `Alvo ${brlShort(t)}` : 'Definir alvo';
}

function parseMoney(s) {
  const clean = String(s).replace(/[^\d,]/g, '').replace(',', '.');
  const n = Number(clean);
  return Number.isFinite(n) ? Math.round(n) : NaN;
}

function openTarget() {
  const p = product(); if (!p) return;
  const box = $('#target'), input = $('#target-input'), pop = $('#target-pop');
  const cur = targetFor(p);
  const s = series(p).filter((x) => x.min != null);
  const min90 = s.length ? Math.min(...s.map((x) => x.min)) : null;
  const base = p.best?.price;
  const sugg = [];
  if (min90) sugg.push(['Menor preço em 90 dias', Math.round(min90)]);
  if (base) sugg.push(['5% abaixo do atual', Math.floor((base * 0.95) / 10) * 10], ['10% abaixo do atual', Math.floor((base * 0.9) / 10) * 10]);
  pop.innerHTML = `<p>Você recebe um aviso 🎯 quando o menor preço ficar abaixo do alvo.</p>
    ${sugg.map(([l, v]) => `<button type="button" data-v="${v}"><span>${l}</span><span class="mono">${brlShort(v)}</span></button>`).join('')}
    ${cur ? `<hr><button type="button" data-v="0"><span>Remover alvo</span></button>` : ''}`;
  box.classList.add('editing');
  input.value = cur ? num(cur) : '';
  requestAnimationFrame(() => { input.focus(); input.select(); });
}
function closeTarget() { $('#target').classList.remove('editing'); }
async function commitTarget(v) {
  const p = product(); if (!p || Number.isNaN(v)) return;
  await saveTarget(p, Math.max(0, v));
  closeTarget(); renderTargetLabel(p); renderHero(p); renderChart(p);
}

$('#target-btn').onclick = openTarget;
$('#target-cancel').onclick = closeTarget;
$('#target-form').onsubmit = (e) => { e.preventDefault(); commitTarget(parseMoney($('#target-input').value)); };
$('#target-input').addEventListener('input', (e) => { const n = parseMoney(e.target.value); if (!Number.isNaN(n) && e.target.value) e.target.value = num(n); });
$('#target-pop').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) commitTarget(Number(b.dataset.v)); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#target').classList.contains('editing')) closeTarget(); });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#target')) closeTarget(); });

// ───────────────────────── interações gerais ─────────────────────────
$('#products-nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  state.productId = b.dataset.id; state.offersAll = false; state.feedAll = false;
  LS.set('radar.product', state.productId); render();
});
$('#period').addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]'); if (!b) return;
  state.days = Number(b.dataset.days); LS.set('radar.days', state.days);
  for (const x of $('#period').children) x.setAttribute('aria-pressed', String(x === b));
  const p = product(); if (p) renderChart(p);
});
for (const x of $('#period').children) x.setAttribute('aria-pressed', String(Number(x.dataset.days) === state.days));
let rT; addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { const p = product(); if (p) renderChart(p); }, 150); });

// ───────────────────────── modal: avisos e notificações ─────────────────────────
const dlg = $('#dlg');
$('#dlg-close').onclick = () => dlg.close();
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

$('#bell-btn').onclick = () => {
  const alerts = state.latest?.alerts ?? [];
  $('#dlg-title').textContent = 'Últimos avisos';
  $('#dlg-body').innerHTML = alerts.length
    ? `<div class="alerts-list">${alerts.slice(0, 15).map((a) => `<div><b>${esc(a.title)}</b>${esc(a.body)}<br><small>${dayLabel(a.t)} · ${hhmm(a.t)}</small></div>`).join('')}</div>`
    : `<p style="margin:0">Nenhum aviso ainda. Você será avisado quando o menor preço baixar ou a placa voltar ao estoque.</p>`;
  dlg.showModal();
};
$('#device-btn').onclick = () => { $('#dlg-title').textContent = 'Avisos no celular'; renderNotify(); dlg.showModal(); };

// ───────────────────────── atualizar agora ─────────────────────────
// O botão "Atualizar" pede ao GitHub para rodar o robô na hora:
//  • "Robô de preços"  → servidor do GitHub (Kabum, Terabyte, Amazon…)
//  • "Pichau pelo Mac" → o Mac de casa (lojas que bloqueiam o servidor)
// Precisa de uma chave do GitHub com permissão só para rodar o robô; ela fica
// salva só neste aparelho.
const REPO = (() => {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const r = location.pathname.split('/').filter(Boolean)[0];
  return m && r ? `${m[1]}/${r}` : 'victorfstedesco/radar';
})();
const WF_CLOUD = 'robo.yml';
const WF_MAC = 'pichau-mac.yml';
const GH_KEY = 'radar.ghToken';
const DLG_TITLE = 'Atualizar preços';
const job = { active: false, runs: [], phase: '', error: '', macOnline: null, pick: { cloud: true, mac: false } };
const macRunning = () => job.active && job.runs.some((r) => r.wf === WF_MAC && !r.done);

async function gh(path, opts = {}) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...opts,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${LS.get(GH_KEY, '')}`,
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) { const e = new Error(`GitHub respondeu ${res.status}`); e.status = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}

async function macStatus() {
  try {
    const { runners } = await gh('/actions/runners');
    const r = runners.find((x) => x.labels.some((l) => l.name === 'radar'));
    return r ? r.status === 'online' : false;
  } catch { return null; } // sem permissão de leitura → desconhecido
}

const storesBy = (onde) => Object.entries(state.latest?.stores ?? {}).filter(([, s]) => (s.onde ?? 'nuvem') === onde);
const namesOf = (list, fallback) => list.map(([, s]) => s.name).join(', ').replace(/, ([^,]*)$/, ' e $1') || fallback;

/** Abre a janela. mac=true quando vem do ↻ da Pichau. */
// mac=null (botão ↻ geral): marca as lojas do Mac sozinho quando o Mac está ligado.
async function openRefresh({ cloud = true, mac = null } = {}) {
  if (!job.active) job.pick = { cloud, mac: Boolean(mac) };
  $('#dlg-title').textContent = DLG_TITLE;
  dlg.showModal();
  renderRefresh();
  if (LS.get(GH_KEY, '') && !job.active) {
    job.macOnline = await macStatus();
    if (mac === null && job.macOnline && !job.active) job.pick.mac = true;
    renderRefresh();
  }
}
function openMac() { openRefresh({ cloud: false, mac: true }); }

function renderRefresh() {
  // Só desenha se a janela aberta for a de atualizar (a busca continua em segundo plano).
  if (!dlg.open || $('#dlg-title').textContent !== DLG_TITLE) return;
  const body = $('#dlg-body');
  const cloudNames = namesOf(storesBy('nuvem'), 'lojas');
  const macNames = namesOf(storesBy('mac'), 'Pichau');

  if (!LS.get(GH_KEY, '')) {
    const create = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent('Radar — botão do painel')}&description=${encodeURIComponent('Permite ao painel do Radar pedir uma atualização de preços')}&expires_in=366&actions=write&administration=read`;
    body.innerHTML = `
      <p style="margin:0">Para atualizar os preços pelo painel, de onde você estiver, conecte o painel ao GitHub <b style="color:var(--text)">uma vez</b>:</p>
      <ol class="steps">
        <li>Abra <a href="${create}" target="_blank" rel="noopener">criar chave no GitHub</a></li>
        <li>Em <b>Repository access</b>, escolha <b>Only select repositories</b> → <code>${esc(REPO.split('/')[1])}</code></li>
        <li>Em <b>Permissions</b>: <code>Actions</code> = Read and write e <code>Administration</code> = Read-only (para mostrar se o Mac está ligado)</li>
        <li>Clique em <b>Generate token</b>, copie e cole aqui:</li>
      </ol>
      <input class="field" id="gh-token" placeholder="github_pat_…" autocomplete="off" spellcheck="false">
      <button class="btn primary" id="gh-save" type="button">Conectar</button>
      <small class="t3">A chave fica salva só neste aparelho e só consegue rodar o robô deste repositório.</small>`;
    $('#gh-save').onclick = async (e) => {
      const v = $('#gh-token').value.trim();
      if (!v) return;
      e.currentTarget.disabled = true;
      LS.set(GH_KEY, v);
      try { await gh(`/actions/workflows/${WF_CLOUD}`); job.macOnline = await macStatus(); renderRefresh(); }
      catch (err) {
        LS.set(GH_KEY, '');
        e.currentTarget.disabled = false;
        body.insertAdjacentHTML('beforeend', `<div class="notice">${err.status === 401 ? 'Chave inválida.' : err.status === 403 || err.status === 404 ? 'A chave não tem acesso ao repositório ou à permissão Actions.' : esc(err.message)} Confira os passos e tente de novo.</div>`);
      }
    };
    return;
  }

  // ── em andamento / resultado
  if (job.active || job.phase === 'done' || job.error) {
    const label = { sent: 'pedido enviado', queued: 'na fila', running: 'buscando…', ok: 'pronto', fail: 'falhou', cancelled: 'cancelado' };
    const rows = job.runs.map((r) => {
      const cls = r.status === 'ok' ? 'done' : r.status === 'fail' || r.status === 'cancelled' ? '' : 'now';
      const extra = r.wf === WF_MAC && r.status === 'queued' ? (job.macOnline === false ? ' — Mac desligado, espera ele ligar' : ' — esperando o Mac') : '';
      return `<li class="${cls}"><span class="dot"></span>${esc(r.label)}: ${label[r.status]}${extra}</li>`;
    });
    rows.push(`<li class="${job.phase === 'done' ? 'done' : job.phase === 'saving' ? 'now' : ''}"><span class="dot"></span>Atualizar o painel</li>`);
    const waitingMac = job.runs.some((r) => r.wf === WF_MAC && r.status === 'queued');
    body.innerHTML = `
      <ul class="mac-steps">${rows.join('')}</ul>
      ${job.phase === 'done' && !job.error ? `<div class="status"><span class="dot good"></span>Preços atualizados às ${hhmm(state.latest.updatedAt)}</div>` : ''}
      ${job.error ? `<div class="notice">${job.error}</div>` : ''}
      <div class="row2">
        ${job.active && waitingMac ? `<button class="btn ghost" id="rf-cancel" type="button">Cancelar o Mac</button>` : ''}
        ${job.active ? `<button class="btn ghost" id="rf-hide" type="button">Fechar (continua sozinho)</button>` : `<button class="btn primary" id="rf-ok" type="button">${job.error ? 'Voltar' : 'Ver preços'}</button>`}
      </div>`;
    $('#rf-hide')?.addEventListener('click', () => dlg.close());
    $('#rf-ok')?.addEventListener('click', () => { const err = job.error; job.phase = ''; job.error = ''; err ? renderRefresh() : dlg.close(); });
    $('#rf-cancel')?.addEventListener('click', async () => {
      const r = job.runs.find((x) => x.wf === WF_MAC);
      if (r?.id) try { await gh(`/actions/runs/${r.id}/cancel`, { method: 'POST' }); } catch { /* já começou */ }
    });
    return;
  }

  // ── escolha
  const online = job.macOnline;
  const macSt = storesBy('mac')[0]?.[1];
  const macInfo = online === true ? 'Mac ligado' : online === false ? 'Mac desligado — o pedido espera na fila' : 'status do Mac indisponível';
  const t = state.latest?.updatedAt;
  body.innerHTML = `
    <p style="margin:0">${t ? `Última atualização: ${dayLabel(t).toLowerCase()} às ${hhmm(t)}.` : ''} O robô busca os preços de novo agora.</p>
    <label class="pick"><input type="checkbox" id="pk-cloud" ${job.pick.cloud ? 'checked' : ''}>
      <span><b>${esc(cloudNames)}</b><small>Servidor do GitHub · uns 2 min</small></span></label>
    <label class="pick"><input type="checkbox" id="pk-mac" ${job.pick.mac ? 'checked' : ''}>
      <span><b>${esc(macNames)}</b><small><span class="dot ${online === true ? 'good' : online === false ? 'warn' : ''}"></span>Pelo seu Mac · ${macInfo}${macSt?.updatedAt ? ` · última ${dayLabel(macSt.updatedAt).toLowerCase()} às ${hhmm(macSt.updatedAt)}` : ''}</small></span></label>
    <button class="btn primary" id="rf-go" type="button">${icon('refresh')}Atualizar agora</button>
    <button class="linkish" id="gh-forget" type="button">Desconectar este aparelho do GitHub</button>`;
  const sync = () => { job.pick = { cloud: $('#pk-cloud').checked, mac: $('#pk-mac').checked }; $('#rf-go').disabled = !job.pick.cloud && !job.pick.mac; };
  $('#pk-cloud').onchange = sync; $('#pk-mac').onchange = sync; sync();
  $('#rf-go').onclick = startRefresh;
  $('#gh-forget').onclick = () => { LS.set(GH_KEY, ''); renderRefresh(); };
}

function paintBusy() {
  $('#refresh-btn')?.classList.toggle('running', job.active);
  if (state.latest) renderSide(product());
}

async function startRefresh() {
  const before = state.latest?.updatedAt ?? '';
  const t0 = Date.now() - 5000;
  job.runs = [
    ...(job.pick.cloud ? [{ wf: WF_CLOUD, label: 'Servidor', status: 'sent', id: null, done: false }] : []),
    ...(job.pick.mac ? [{ wf: WF_MAC, label: namesOf(storesBy('mac'), 'Pichau') + ' pelo Mac', status: 'sent', id: null, done: false }] : []),
  ];
  Object.assign(job, { active: true, phase: 'runs', error: '' });
  renderRefresh(); paintBusy();
  try {
    for (const r of job.runs) await gh(`/actions/workflows/${r.wf}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
    // acompanha as execuções (o Mac pode ficar na fila por horas)
    for (let i = 0; job.runs.some((r) => !r.done); i++) {
      await new Promise((res) => setTimeout(res, i < 6 ? 3000 : 8000));
      let changed = false;
      for (const r of job.runs.filter((x) => !x.done)) {
        if (!r.id) {
          const { workflow_runs: runs } = await gh(`/actions/workflows/${r.wf}/runs?event=workflow_dispatch&per_page=5`);
          const run = runs.find((x) => Date.parse(x.created_at) >= t0);
          if (!run) continue;
          r.id = run.id; r.url = run.html_url;
        }
        const run = await gh(`/actions/runs/${r.id}`);
        const st = run.status === 'completed'
          ? (run.conclusion === 'success' ? 'ok' : run.conclusion === 'cancelled' ? 'cancelled' : 'fail')
          : run.status === 'in_progress' ? 'running' : 'queued';
        if (st !== r.status) {
          r.status = st; changed = true;
          r.done = ['ok', 'fail', 'cancelled'].includes(st);
          if (r.wf === WF_MAC && st === 'queued') job.macOnline = await macStatus();
        }
      }
      if (changed) renderRefresh();
    }
    const failed = job.runs.filter((r) => r.status === 'fail');
    if (failed.length) job.error = failed.map((r) => `${esc(r.label)} falhou. <a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:inherit">Ver detalhes</a>`).join('<br>');
    // espera o GitHub Pages publicar os dados novos
    if (job.runs.some((r) => r.status === 'ok')) {
      job.phase = 'saving'; renderRefresh();
      for (let i = 0; i < 30; i++) {
        await new Promise((res) => setTimeout(res, 6000));
        const latest = await getJSON('data/latest.json').catch(() => null);
        if (latest?.updatedAt && latest.updatedAt !== before) { await loadData(); break; }
      }
    }
    job.phase = 'done';
  } catch (err) {
    job.error = err.status === 401 ? 'A chave do GitHub expirou ou foi revogada. Conecte de novo.' : esc(err.message);
    if (err.status === 401) LS.set(GH_KEY, '');
  } finally {
    job.active = false;
    paintBusy();
    renderRefresh();
  }
}
$('#refresh-btn').onclick = () => openRefresh();

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window;

function b64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
function secretsUrl() {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? `https://github.com/${m[1]}/${repo}/settings/secrets/actions` : null;
}

async function getSub() {
  if (!pushSupported) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

async function updateDevice() {
  const sub = await getSub().catch(() => null);
  const [t, s, dot] = !pushSupported
    ? ['Avisos indisponíveis', isIOS && !isStandalone ? 'Instale o app na tela inicial' : 'Navegador sem suporte', '']
    : sub ? ['Avisos ativos', 'Você é avisado quando o preço cair numa atualização', 'good']
      : Notification.permission === 'denied' ? ['Avisos bloqueados', 'Libere nas configurações', 'warn'] : ['Ativar avisos', 'Quedas de preço no celular', ''];
  $('#device-title').textContent = t; $('#device-sub').textContent = s; $('#device-dot').className = `dot ${dot}`;
}

async function renderNotify(fresh = false) {
  const body = $('#dlg-body');
  if (!pushSupported) {
    body.innerHTML = isIOS && !isStandalone
      ? `<p style="margin:0">No iPhone, os avisos só funcionam com o app instalado:</p><ol class="steps"><li>Toque em <b>Compartilhar</b> no Safari</li><li>Escolha <b>Adicionar à Tela de Início</b></li><li>Abra o <b>Radar</b> pela tela inicial e volte aqui</li></ol>`
      : `<p style="margin:0">Este navegador não suporta notificações. No Android use o Chrome; no iPhone, o Safari (iOS 16.4 ou mais novo).</p>`;
    return;
  }
  const sub = await getSub();
  if (!sub) {
    if (Notification.permission === 'denied') { body.innerHTML = `<p style="margin:0">As notificações foram bloqueadas. Libere nas configurações do navegador para este site e recarregue.</p>`; return; }
    body.innerHTML = `<p style="margin:0">Receba um aviso quando o menor preço baixar, a placa voltar ao estoque ou ficar abaixo do seu alvo.</p>
      ${isIOS && !isStandalone ? `<div class="notice">No iPhone, instale primeiro: Compartilhar → Adicionar à Tela de Início, e abra pelo ícone.</div>` : ''}
      <button class="btn primary" id="btn-sub" type="button">Ativar avisos neste celular</button>`;
    $('#btn-sub').onclick = async (e) => {
      try {
        e.currentTarget.disabled = true;
        if ((await Notification.requestPermission()) !== 'granted') throw new Error('Permissão negada.');
        const { vapidPublicKey } = await getJSON('push.json');
        const reg = await navigator.serviceWorker.ready;
        await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(vapidPublicKey) });
        await updateDevice(); renderNotify(true);
      } catch (err) {
        e.currentTarget.disabled = false;
        body.insertAdjacentHTML('beforeend', `<div class="notice">Não deu certo: ${esc(err.message)}</div>`);
      }
    };
    return;
  }
  const code = JSON.stringify(sub.toJSON());
  const url = secretsUrl();
  body.innerHTML = `
    <div class="status"><span class="dot good"></span>Este celular está pronto para receber avisos</div>
    <details ${fresh ? 'open' : ''}>
      <summary style="cursor:pointer;color:var(--text)">Conectar ao robô (só uma vez)</summary>
      <ol class="steps" style="margin-top:12px">
        <li>Copie o código abaixo</li>
        <li>Abra ${url ? `<a href="${url}" target="_blank" rel="noopener">os segredos do repositório</a>` : 'Settings → Secrets and variables → Actions no repositório'}</li>
        <li>Clique em <b>New repository secret</b>, nome <code>PUSH_SUBSCRIPTIONS</code>, cole e salve</li>
      </ol>
      <textarea class="code" id="sub-code" readonly style="margin-top:12px">${esc(code)}</textarea>
    </details>
    <div class="row2">
      <button class="btn ghost" id="btn-copy" type="button">Copiar código</button>
      <button class="btn ghost" id="btn-test" type="button">Testar aviso</button>
    </div>`;
  $('#btn-copy').onclick = async (e) => {
    try { await navigator.clipboard.writeText(code); } catch { $('#sub-code').select(); document.execCommand('copy'); }
    e.currentTarget.textContent = 'Copiado ✓';
  };
  $('#btn-test').onclick = async () => {
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification('Radar de Preços', { body: 'Os avisos estão funcionando neste celular.', icon: 'icons/app/icon-192.png', badge: 'icons/app/badge-96.png' });
  };
}

// ───────────────────────── início ─────────────────────────
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
loadData();
updateDevice().catch(() => {});
// garante que o service worker enxergue o alvo salvo antes desta versão
caches?.open('radar-prefs').then((c) => c.put('./prefs/targets.json', new Response(JSON.stringify(targets())))).catch(() => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadData(); });
