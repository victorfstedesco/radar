import { openPage } from '../browser.mjs';

export const name = 'Pichau';

export async function search(query) {
  const url = `https://www.pichau.com.br/search?q=${encodeURIComponent(query)}`;
  const page = await openPage(url, { waitFor: 'a[data-cy="list-product"]' });
  try {
    const cards = await page.$$eval('a[data-cy="list-product"]', (as) =>
      as.map((a) => ({
        title: a.querySelector('h2')?.textContent?.trim() || a.querySelector('img')?.alt || '',
        href: a.href,
        text: a.innerText,
      })),
    );
    if (!cards.length) await assertNotBlocked(page);
    return cards
      .map((c) => {
        // O preço à vista (PIX) é o valor que vem logo antes de "À vista".
        const m = c.text.match(/R\$\s*([\d.]+,\d{2})\s*\n?\s*À vista/i);
        const soldOut = /esgotado|indispon/i.test(c.text);
        if (!m || soldOut) return null;
        return { title: c.title, price: m[1], url: c.href };
      })
      .filter(Boolean);
  } finally {
    await page.close();
  }
}

async function assertNotBlocked(page) {
  const title = await page.title();
  if (/manuten|just a moment|attention|momento/i.test(title)) throw new Error(`bloqueado ("${title}")`);
  throw new Error(`página sem produtos — possível bloqueio ("${title}")`);
}
