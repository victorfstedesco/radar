import { USER_AGENT } from '../browser.mjs';

export const name = 'Kabum';

const HEADERS = { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-BR,pt;q=0.9', Accept: 'text/html' };

async function getHTML(url) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** Preço à vista (PIX) valendo agora: a "oferta" relâmpago/campanha, se estiver ativa. */
function pixPrice(p, nowSec = Date.now() / 1000) {
  const o = p.offer;
  const active = o?.priceWithDiscount > 0 && (!o.startsAt || o.startsAt <= nowSec) && (!o.endsAt || o.endsAt > nowSec);
  return active ? o.priceWithDiscount : p.priceWithDiscount || p.price;
}

/**
 * O selo de cupom da busca só traz o código ("CUPOM ZAFADINHO10"). O valor
 * ("ganhe 10% OFF neste item") está na página do produto — basta abrir uma
 * página por selo, porque o texto é o mesmo para todos os itens dele.
 */
async function stampDescription(code) {
  try {
    const html = await getHTML(`https://www.kabum.com.br/produto/${code}`);
    return html.match(/"stamps":\{[^}]*?"description":"([^"]*)"/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** A Kabum entrega os resultados prontos em JSON dentro da página (Next.js). */
export async function search(query) {
  const slug = query.trim().toLowerCase().replace(/\s+/g, '-');
  const html = await getHTML(`https://www.kabum.com.br/busca/${encodeURIComponent(slug)}?page_size=100`);
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('página sem dados (possível bloqueio)');
  const items = (JSON.parse(m[1])?.props?.pageProps?.data?.catalogServer?.data ?? [])
    .filter((p) => p.available && !p.flags?.isOpenbox && (p.flags?.isMarketplace || p.quantity > 0));

  const stamps = new Map(); // id do selo → descrição
  for (const p of items) {
    const st = p.stamps;
    if (st && /cupo[mn]/i.test(st.title || st.name || '') && !stamps.has(st.id)) stamps.set(st.id, stampDescription(p.code));
  }
  for (const [id, pr] of stamps) stamps.set(id, await pr);

  return items.map((p) => {
    const st = p.stamps;
    const title = st?.title || st?.name || '';
    const isCoupon = /cupo[mn]/i.test(title);
    return {
      title: p.name,
      price: pixPrice(p),
      url: `https://www.kabum.com.br/produto/${p.code}/${p.friendlyName}`,
      brandHint: p.manufacturer?.name,
      seller: p.sellerName,
      marketplace: Boolean(p.flags?.isMarketplace),
      couponText: isCoupon ? stamps.get(st.id) || title : null,
      couponCode: isCoupon ? title.replace(/^cupo[mn]\s*/i, '').trim() || null : null,
    };
  });
}
