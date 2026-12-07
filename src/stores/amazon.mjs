import { openPage } from '../browser.mjs';

export const name = 'Amazon';

export async function search(query) {
  const url = `https://www.amazon.com.br/s?k=${encodeURIComponent(query).replace(/%20/g, '+')}`;
  const page = await openPage(url, { waitFor: '[data-component-type="s-search-result"]' });
  try {
    const items = await page.$$eval('[data-component-type="s-search-result"][data-asin]', (els) =>
      els.map((el) => ({
        asin: el.dataset.asin,
        title: el.querySelector('h2')?.getAttribute('aria-label') || el.querySelector('h2')?.textContent?.trim() || '',
        price: el.querySelector('.a-price:not(.a-text-price) .a-offscreen')?.textContent || null,
        sponsored: /patrocinado/i.test(el.innerText.slice(0, 200)),
      })),
    );
    if (!items.length) {
      const html = await page.content();
      if (/captcha|bm-verify|validateCaptcha/i.test(html)) throw new Error('bloqueado (captcha)');
    }
    return items
      .filter((i) => i.asin && i.price)
      .map((i) => ({ title: i.title, price: i.price, url: `https://www.amazon.com.br/dp/${i.asin}` }));
  } finally {
    await page.close();
  }
}
