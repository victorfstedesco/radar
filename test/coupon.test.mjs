import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCoupon, priceWithCoupon } from '../src/coupon.mjs';

test('Kabum: código do selo, sem inventar %', () => {
  assert.deepEqual(parseCoupon('CUPOM ZAFADINHO10'), { text: 'CUPOM ZAFADINHO10', code: 'ZAFADINHO10' });
  assert.equal(priceWithCoupon(1000, parseCoupon('CUPOM ZAFADINHO10')), null);
});

test('Kabum: descrição do selo traz o % e entra no preço', () => {
  const c = parseCoupon('Use o cupom ZAFADINHO10 e ganhe 10% OFF neste item, corre que os cupons são limitados. *Consulte condições completas.', 'ZAFADINHO10');
  assert.equal(c.code, 'ZAFADINHO10');
  assert.equal(c.pct, 10);
  assert.equal(priceWithCoupon(4499.99, c), 4049.99); // igual ao site: R$ 4.049,99 no PIX c/ cupom
});

test('Amazon: selo com % ou R$', () => {
  const p = parseCoupon('Economize 5% com cupom');
  assert.equal(p.pct, 5);
  assert.equal(priceWithCoupon(2000, p), 1900);
  const r = parseCoupon('Economize R$ 150,00 com o cupom');
  assert.equal(r.off, 150);
  assert.equal(priceWithCoupon(2000, r), 1850);
});

test('ignora promoção de cartão e textos sem cupom', () => {
  assert.equal(parseCoupon('15% off com cartão Porto Bank Mastercard'), null);
  assert.equal(parseCoupon('Cupom 10% no cartão Visa'), null);
  assert.equal(parseCoupon('FRETE GRÁTIS'), null);
  assert.equal(parseCoupon(null), null);
});
