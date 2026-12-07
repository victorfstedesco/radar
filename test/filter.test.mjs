import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileRules, rejectReason, detectBrand, parseBRL } from '../src/filter.mjs';
import { buildAlerts } from '../src/run.mjs';

const product = {
  nome: 'RX 9060 XT 16GB',
  precisa_ter: ['9060 XT', '16GB'],
  nao_pode_ter: ['PC Gamer', 'Computador', 'Kit', 'Ryzen', 'DDR5'],
  preco_minimo: 1500,
  preco_maximo: 8000,
};
const rules = compileRules(product);
const ok = (title, price = 3000) => rejectReason({ title, price }, rules) === null;

test('aceita variações de escrita do modelo', () => {
  assert.ok(ok('Placa de Vídeo ASUS Prime RX 9060 XT OC Edition AMD Radeon, 16GB, GDDR6'));
  assert.ok(ok('Placa De Vídeo Asrock Amd Radeon Rx 9060 Xt Challenger Oc 16gb Gddr6'));
  assert.ok(ok('XFX Radeon RX9060XT Swift, 16 GB GDDR6'));
  assert.ok(ok('Sapphire Pulse RX 9060-XT 16GB'));
  assert.ok(ok('Placa Gigabyte AMD Radeon RX 9060 XT Gaming OC ICE, 16GB'));
});

test('rejeita versão de 8GB, outros chips e PCs completos', () => {
  assert.ok(!ok('Placa de Vídeo Gigabyte RX 9060 XT Gaming OC, 8GB, GDDR6'));
  assert.ok(!ok('Placa de Vídeo ASUS PRIME RX 9070 XT O16G, 16GB'));
  assert.ok(!ok('PC Gamer Ryzen 5 8400f, Rx 9060 Xt, 16gb Ddr5'));
  assert.ok(!ok('Placa RX 9060 XT 116GB')); // número colado não conta
});

test('respeita a faixa de preço', () => {
  assert.ok(!ok('RX 9060 XT 16GB', 900));
  assert.ok(!ok('RX 9060 XT 16GB', 12000));
});

test('detecta fabricante pelo título ou pela dica da loja', () => {
  assert.equal(detectBrand('Placa de Video AsRock Radeon RX 9060 XT'), 'ASRock');
  assert.equal(detectBrand('Placa ROG STRIX RX 9060 XT'), 'ASUS');
  assert.equal(detectBrand('Placa qualquer', 'Powercolor'), 'PowerColor');
  assert.equal(detectBrand('Placa genérica RX 9060 XT'), 'Outra');
});

test('converte preços em reais', () => {
  assert.equal(parseBRL('R$ 4.399,99'), 4399.99);
  assert.equal(parseBRL('R$ 999'), 999);
  assert.equal(parseBRL(2198.99), 2198.99);
});

test('alertas: queda, volta ao estoque, alvo e primeira execução', () => {
  const best = { price: 4000, brand: 'ASUS', storeName: 'Pichau', url: 'x' };
  assert.deepEqual(buildAlerts(product, best, undefined), []);
  assert.match(buildAlerts(product, best, { min: 4300 })[0].title, /baixou/);
  assert.equal(buildAlerts(product, best, { min: 4000 }).length, 0);
  assert.equal(buildAlerts(product, best, { min: 3800 }).length, 0);
  assert.match(buildAlerts(product, best, { min: null })[0].title, /voltou ao estoque/);
  const withTarget = { ...product, preco_alvo: 4100 };
  const t = buildAlerts(withTarget, best, { min: 4200 });
  assert.equal(t.length, 2);
  assert.match(t[1].title, /alvo/);
  assert.equal(buildAlerts(withTarget, best, { min: 4050 }).filter((m) => /alvo/.test(m.title)).length, 0);
});
