import { openPage } from '../browser.mjs';

export const name = 'Terabyte';

export async function search(query) {
  const url = `https://www.terabyteshop.com.br/busca?str=${encodeURIComponent(query).replace(/%20/g, '+')}`;
  const page = await openPage(url, { waitFor: '.product-item' });
  try {
    // Cada card traz preço PIX, marca e estoque em atributos data-tss-*.
    const items = await page.$$eval('.product-item[data-tss-product]', (els) =>
      els.map((el) => ({
        title: el.querySelector('.product-item__name h2, h2')?.textContent?.trim() || '',
        href: el.querySelector('a.product-item__name, a')?.href || '',
        price: Number(el.dataset.tssPrice),
        brand: el.dataset.tssBrand,
        stock: el.dataset.tssEstoque,
      })),
    );
    // A busca real sempre lista cards (mesmo os esgotados). Página sem nenhum
    // card = bloqueio ou erro, e não "zero ofertas".
    if (!items.length) {
      const title = await page.title();
      throw new Error(`página sem produtos — possível bloqueio ("${title}")`);
    }
    return items
      .filter((i) => i.stock !== '0')
      .map((i) => ({ title: i.title, price: i.price, url: i.href, brandHint: i.brand }));
  } finally {
    await page.close();
  }
}
