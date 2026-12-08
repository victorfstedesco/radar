import { USER_AGENT } from '../browser.mjs';

export const name = 'Kabum';

/** A Kabum entrega os resultados prontos em JSON dentro da página (Next.js). */
export async function search(query) {
  const slug = query.trim().toLowerCase().replace(/\s+/g, '-');
  const url = `https://www.kabum.com.br/busca/${encodeURIComponent(slug)}?page_size=100`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-BR,pt;q=0.9', Accept: 'text/html' },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('página sem dados (possível bloqueio)');
  const items = JSON.parse(m[1])?.props?.pageProps?.data?.catalogServer?.data ?? [];

  return items
    .filter((p) => p.available && (p.flags?.isMarketplace || p.quantity > 0))
    .map((p) => ({
      title: p.name,
      price: p.priceWithDiscount || p.price,
      url: `https://www.kabum.com.br/produto/${p.code}/${p.friendlyName}`,
      brandHint: p.manufacturer?.name,
      seller: p.sellerName,
      marketplace: Boolean(p.flags?.isMarketplace),
      couponText: p.stamps?.title || p.stamps?.name || null, // ex.: "CUPOM ZAFADINHO10"
    }));
}
