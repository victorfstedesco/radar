// Regras de filtro de anúncios e detecção de fabricante.

const BRANDS = [
  ['ASUS', ['asus', 'rog strix', 'tuf gaming']],
  ['MSI', ['msi']],
  ['Gigabyte', ['gigabyte', 'aorus']],
  ['ASRock', ['asrock']],
  ['Sapphire', ['sapphire']],
  ['PowerColor', ['powercolor', 'power color']],
  ['XFX', ['xfx']],
  ['Galax', ['galax']],
  ['Zotac', ['zotac']],
  ['PNY', ['pny']],
  ['Palit', ['palit']],
  ['Gainward', ['gainward']],
  ['Inno3D', ['inno3d']],
  ['Colorful', ['colorful']],
  ['Biostar', ['biostar']],
  ['Sparkle', ['sparkle']],
  ['Yeston', ['yeston']],
  ['Maxsun', ['maxsun']],
  ['Mancer', ['mancer']],
  ['Duex', ['duex']],
  ['Afox', ['afox']],
  ['PCYes', ['pcyes']],
  ['Arktek', ['arktek']],
  // Fabricante do chip: só vale se nenhuma marca de placa aparecer antes.
  ['AMD', ['amd']],
  ['Intel', ['intel']],
];

/** Minúsculas, sem acentos, espaços normalizados. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Transforma um termo como "9060 XT" ou "16GB" numa regex tolerante:
 * separa letras de números, aceita espaço/hífen opcional entre as partes
 * e exige que o termo não esteja colado em outra letra/número.
 */
export function termToRegex(term) {
  const parts = normalize(term).match(/[a-z]+|\d+|[^\sa-z\d-]+/g) ?? [];
  const body = parts.map(escapeRe).join('[\\s\\-_/]*');
  // Fronteira: um número não pode estar colado em outro número, nem uma
  // palavra em outra letra. Assim "RX9060XT" contém "9060 XT", mas
  // "116GB" não contém "16GB" e "Kits" não é "Kit".
  const cls = (p) => (/^\d/.test(p) ? '\\d' : /^[a-z]/.test(p) ? '[a-z]' : null);
  const first = cls(parts[0] ?? '');
  const last = cls((parts.at(-1) ?? '').slice(-1));
  const before = first ? `(?<!${first})` : '';
  const after = last ? `(?!${last})` : '';
  return new RegExp(`${before}${body}${after}`, 'i');
}

export function compileRules(product) {
  return {
    must: (product.precisa_ter ?? []).map(termToRegex),
    mustNot: (product.nao_pode_ter ?? []).map(termToRegex),
    min: Number(product.preco_minimo) || 0,
    max: Number(product.preco_maximo) || Infinity,
  };
}

/** Retorna null se o anúncio passa, ou o motivo da rejeição. */
export function rejectReason(offer, rules) {
  const title = normalize(offer.title);
  for (const re of rules.must) if (!re.test(title)) return `falta "${re.source}"`;
  for (const re of rules.mustNot) if (re.test(title)) return `contém termo proibido`;
  if (!(offer.price > 0)) return 'sem preço';
  if (offer.price < rules.min) return 'preço abaixo da faixa';
  if (offer.price > rules.max) return 'preço acima da faixa';
  return null;
}

/** Descobre a fabricante pelo nome informado pela loja ou pelo título. */
export function detectBrand(title, hint) {
  const sources = [normalize(hint), normalize(title)];
  for (const src of sources) {
    if (!src) continue;
    for (const [brand, keys] of BRANDS) {
      if (keys.some((k) => termToRegex(k).test(src))) return brand;
    }
  }
  return 'Outra';
}

/** "R$ 4.399,99" → 4399.99 */
export function parseBRL(text) {
  if (text == null) return null;
  if (typeof text === 'number') return text;
  const m = String(text).replace(/ /g, ' ').match(/(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/);
  if (!m) return null;
  return Number(m[1].replace(/\./g, '') + '.' + (m[2] ?? '0'));
}
