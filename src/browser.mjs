import { chromium } from 'playwright';

export const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let browserPromise = null;

/**
 * Abre o Google Chrome instalado na máquina (no GitHub Actions ele já vem
 * instalado). Usar o Chrome de verdade passa pelas telas anti-robô que
 * bloqueiam requisições simples.
 */
export async function getContext() {
  if (!browserPromise) {
    browserPromise = chromium
      .launch({
        channel: process.env.BROWSER_CHANNEL || 'chrome',
        headless: process.env.HEADFUL !== '1',
        args: ['--disable-blink-features=AutomationControlled'],
      })
      .then(async (browser) => {
        // O modo sem janela se identifica como "HeadlessChrome", o que as
        // lojas bloqueiam. Usamos a identificação real trocando só esse nome.
        const probe = await browser.newPage();
        const realUA = await probe.evaluate(() => navigator.userAgent);
        await probe.close();
        const contextOptions = {
          userAgent: realUA.replace('HeadlessChrome', 'Chrome'),
          locale: 'pt-BR',
          timezoneId: 'America/Sao_Paulo',
          viewport: { width: 1366, height: 900 },
        };
        return { browser, contextOptions };
      });
  }
  // Cada busca ganha um navegador "limpo" (sem cookies da busca anterior):
  // Pichau e Terabyte bloqueiam a 2ª busca feita com os cookies da 1ª.
  const { browser, contextOptions } = await browserPromise;
  return browser.newContext(contextOptions);
}

export async function closeBrowser() {
  if (!browserPromise) return;
  const { browser } = await browserPromise;
  await browser.close();
  browserPromise = null;
}

/** Abre uma página, espera carregar e devolve a página aberta. */
export async function openPage(url, { waitFor, timeout = 45000 } = {}) {
  const context = await getContext();
  const page = await context.newPage();
  page.on('close', () => context.close().catch(() => {}));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  if (waitFor) {
    await page.waitForSelector(waitFor, { timeout: 25000 }).catch(() => {});
  }
  await page.waitForTimeout(2500);
  return page;
}
