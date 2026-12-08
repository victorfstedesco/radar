import { parseBRL } from './filter.mjs';

/**
 * Cupons anunciados na própria página da loja.
 * Retorna { code?, text, pct?, off? } ou null. `pct`/`off` só quando a loja
 * diz o valor explicitamente — nunca deduzido do nome do código.
 */
export function parseCoupon(raw, codeHint) {
  if (!raw) return null;
  const text = String(raw).replace(/\s+/g, ' ').trim();
  if (!/cupo[mn]/i.test(text)) return null;
  if (/cart[aã]o|mastercard|\bvisa\b|\belo\b|banco|bank|parcel|frete/i.test(text)) return null; // promo de pagamento, não cupom
  const c = { text: text.slice(0, 80) };
  const code = text.match(/^cupom[:\s]+([A-Z0-9][A-Z0-9_-]{2,})$/i);
  if (code) c.code = code[1].toUpperCase();
  else if (codeHint) c.code = String(codeHint).toUpperCase();
  else { const m = text.match(/cupo[mn]\s+([A-Z0-9]{4,})\b/); if (m && /\d|^[A-Z]+$/.test(m[1])) c.code = m[1]; }
  const pct = text.match(/(\d{1,2}(?:[.,]\d+)?)\s*%/);
  if (pct) c.pct = Number(pct[1].replace(',', '.'));
  const off = text.match(/R\$\s*([\d.]+(?:,\d{2})?)/);
  if (!c.pct && off) c.off = parseBRL(off[0]);
  return c;
}

/** Preço depois do cupom, quando o desconto é conhecido. */
export function priceWithCoupon(price, coupon) {
  if (!coupon || !(price > 0)) return null;
  let v = null;
  if (coupon.pct > 0 && coupon.pct < 90) v = price * (1 - coupon.pct / 100);
  else if (coupon.off > 0 && coupon.off < price) v = price - coupon.off;
  return v == null ? null : Math.round(v * 100) / 100;
}
