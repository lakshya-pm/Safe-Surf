import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type BrowserContext, type Page } from 'playwright-core';

const EXTENSION = fileURLToPath(new URL('../../dist-e2e', import.meta.url));
const PREINSTALLED = '/opt/pw-browsers/chromium';

/** Stands in for the whole web: every hostname in the test browser leads here. */
export async function startWeb() {
  const requests: { host: string; path: string }[] = [];
  const pages = new Map<string, string>();
  const server = createServer((request: IncomingMessage, response) => {
    const host = request.headers.host?.split(':')[0] ?? '';
    const path = request.url ?? '';
    requests.push({ host, path });
    const script = path.endsWith('.js');
    response.setHeader('content-type', script ? 'text/javascript' : 'text/html');
    response.end(script ? 'window.loaded = (window.loaded ?? 0) + 1' : pages.get(host) ?? `<!doctype html><title>${host}</title><h1>${host}</h1>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    requests,
    pages,
    hits: (host: string) => requests.filter((request) => request.host === host).length,
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}
export type Web = Awaited<ReturnType<typeof startWeb>>;

/** A person with their own browser profile and a freshly installed Safe Surf. */
export async function startBrowser(web: Web) {
  const profile = await mkdtemp(join(tmpdir(), 'safe-surf-'));
  const executablePath = process.env['CHROMIUM_PATH'] ?? (existsSync(PREINSTALLED) ? PREINSTALLED : undefined);
  const context: BrowserContext = await chromium.launchPersistentContext(profile, {
    ...(executablePath ? { executablePath } : { channel: 'chromium' }),
    headless: true,
    timezoneId: 'Asia/Kolkata',
    args: [
      // Nothing in these tests may reach the real internet.
      '--no-proxy-server',
      `--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`,
      `--host-resolver-rules=MAP * 127.0.0.1:${web.port}, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
    ],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const welcome = context.pages().find((page) => page.url().endsWith('welcome.html')) ?? (await context.waitForEvent('page', (page) => page.url().includes(id)));
  await welcome.waitForLoadState();

  const extensionPage = async (name: string) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/pages/${name}.html`);
    return page;
  };
  return {
    context, id, worker, welcome, extensionPage,
    warning: `chrome-extension://${id}/pages/warning.html`,
    async agree() {
      await welcome.getByRole('button', { name: 'Agree and turn on' }).click();
      await welcome.getByText('Community reporting is on').waitFor();
    },
    async updateLists() {
      const page = await extensionPage('options');
      await page.getByRole('button', { name: 'Check for updates' }).click();
      await page.locator('#refresh:not([disabled])').waitFor();
      await page.close();
    },
    /** Opens the toolbar menu for a tab. It runs in its own tab here, so it is told which one to look at. */
    async menu(target: Page) {
      const page = await context.newPage();
      const url = target.url();
      await page.addInitScript((address) => {
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = (async (filter: chrome.tabs.QueryInfo) =>
          (filter.active ? (await query({})).filter((tab) => tab.url === address) : query(filter))) as typeof chrome.tabs.query;
      }, url);
      await page.setViewportSize({ width: 360, height: 560 });
      await page.goto(`chrome-extension://${id}/pages/popup.html`);
      return page;
    },
    async visit(url: string) {
      const page = await context.newPage();
      // A stopped page is a redirect or a new navigation, which "goto" can report as an error.
      await page.goto(url).catch(() => undefined);
      return page;
    },
    async close() {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    },
  };
}
export type Browser = Awaited<ReturnType<typeof startBrowser>>;
