import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import { DAY, startServer, type TestServer } from '../helpers.ts';
import { startBrowser, startWeb, type Browser, type Web } from './browser.ts';

const API_PORT = 8790;
let server: TestServer;
let web: Web;
let asha: Browser;
let ravi: Browser;
let crowd: Awaited<ReturnType<TestServer['joinMany']>>;
const asked: string[] = [];

before(async () => {
  server = await startServer({ feed: ['listed-phish.top', 'login.half-bad.com'] });
  server.app.addHook('onRequest', async (request) => void asked.push(`${request.method} ${request.url} ${JSON.stringify(request.headers)}`));
  server.app.addHook('preHandler', async (request) => void asked.push(JSON.stringify(request.body ?? null)));
  await server.app.listen({ port: API_PORT, host: '127.0.0.1' });
  crowd = await server.joinMany(6);
  server.advance(20 * DAY);
  web = await startWeb();
  [asha, ravi] = await Promise.all([startBrowser(web), startBrowser(web)]);
});
after(async () => {
  await Promise.all([asha?.close(), ravi?.close()]);
  await web?.close();
  await server?.close();
});

const isStopped = async (browser: Browser, page: Page) => {
  await page.waitForURL(`${browser.warning}**`, { timeout: 5_000 });
  await page.locator('main:not([hidden])').waitFor();
};
const everyoneReports = async (site: string, count = crowd.length) => {
  for (const person of crowd.slice(0, count)) assert.equal((await person.report(site, 'danger', 'shop')).statusCode, 200);
  server.advance(61_000);
};

test('a person reports a site from the menu, and it is stopped for them at once', async () => {
  await asha.agree();
  const shop = await asha.visit('http://fake-shop.com/item/5?email=asha@example.com');
  assert.equal(await shop.title(), 'fake-shop.com');
  const menu = await asha.menu(shop);
  await menu.getByText('Nobody has reported this site.').waitFor();
  await menu.getByRole('button', { name: 'Report this site' }).click();
  await menu.getByLabel('Fake shop or no delivery').check();
  await menu.getByLabel(/Anything a moderator/).fill('Paid by UPI to thief@okbank, never delivered');
  await menu.getByRole('button', { name: 'Send report' }).click();
  await menu.getByText('You reported it: fake shop or no delivery.').waitFor();

  const [row] = await server.db.query<{ note: string; site_key: string }>("select site_key, note from reports where site_key = 'fake-shop.com'");
  assert.deepEqual(row, { site_key: 'fake-shop.com', note: 'Paid by UPI to [email or UPI ID] never delivered' });
  await isStopped(asha, await asha.visit('http://fake-shop.com/'));
  assert.ok(!asked.join().includes('asha@example.com') && !asked.join().includes('/item/5'), 'the full address never left the browser');
});

test('once enough people agree, a stranger is stopped before the site is contacted', async () => {
  const before = await ravi.visit('http://fake-shop.com/');
  assert.equal(await before.title(), 'fake-shop.com', 'one report warns nobody else');
  await everyoneReports('fake-shop.com');
  await ravi.updateLists();
  const hits = web.hits('fake-shop.com');
  const page = await ravi.visit('http://www.fake-shop.com/deal?x=1#y');
  await isStopped(ravi, page);
  assert.match(await page.locator('main').innerText(), /Other people warned about this site[\s\S]*7 people reported this site, mostly as: fake shop/);
  assert.equal(web.hits('fake-shop.com') + web.hits('www.fake-shop.com'), hits, 'not one request reached the site');
});

test('a person can open a stopped site once, or trust it for good', async () => {
  const page = await ravi.visit('http://fake-shop.com/deal?x=1');
  await isStopped(ravi, page);
  await page.getByText('I know this site').click();
  await page.getByRole('button', { name: 'Open it this time' }).click();
  await page.waitForURL('http://fake-shop.com/deal?x=1');
  assert.equal(await page.title(), 'fake-shop.com');

  await everyoneReports('trusted-by-ravi.com');
  await ravi.updateLists();
  const other = await ravi.visit('http://trusted-by-ravi.com/');
  await isStopped(ravi, other);
  await other.getByText('I know this site').click();
  await other.getByRole('button', { name: 'Always trust this site' }).click();
  await other.waitForURL('http://trusted-by-ravi.com/');
  await ravi.updateLists();
  assert.equal(await (await ravi.visit('http://trusted-by-ravi.com/')).title(), 'trusted-by-ravi.com');
});

test('a site with a few reports gets a banner, not a block', async () => {
  await everyoneReports('so-so-shop.com', 3);
  await ravi.updateLists();
  const page = await ravi.visit('http://so-so-shop.com/');
  await page.locator('#safe-surf-banner').waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => document.querySelector('#safe-surf-banner')!.shadowRoot), null, 'the page cannot reach inside');
  const menu = await ravi.menu(page);
  await menu.getByRole('heading', { name: 'Be careful' }).waitFor();
});

test('the public phishing list is enforced, only for the listed host', async () => {
  const page = await ravi.visit('http://listed-phish.top/login');
  await isStopped(ravi, page);
  await (await ravi.menu(page)).getByText('It is on a public list of phishing sites.').waitFor();
  assert.equal(web.hits('listed-phish.top'), 0);
  await isStopped(ravi, await ravi.visit('http://www.login.half-bad.com/'));
  assert.equal(await (await ravi.visit('http://half-bad.com/')).title(), 'half-bad.com');
});

test('one bad form is stopped without touching the rest of the platform', async () => {
  await everyoneReports('docs.google.com/forms/d/e/BadForm1');
  await ravi.updateLists();
  await isStopped(ravi, await ravi.visit('https://docs.google.com/forms/d/e/BadForm1/viewform?usp=x'));
  for (const url of ['https://docs.google.com/forms/d/e/BadForm12/viewform', 'https://docs.google.com/forms/d/e/badform1/viewform', 'https://docs.google.com/']) {
    const page = await ravi.visit(url);
    await page.waitForTimeout(300);
    assert.ok(!page.url().startsWith(ravi.warning), url);
  }
});

test('an imitation address is flagged on the device, and a borderline one only if it asks for a password', async () => {
  await (await ravi.visit('http://sbi-kyc-update.xyz/')).locator('#safe-surf-banner').waitFor({ state: 'attached' });
  const quiet = await ravi.visit('http://paytm-guide.com/');
  await quiet.waitForTimeout(500);
  assert.equal(await quiet.locator('#safe-surf-banner').count(), 0);
  await quiet.evaluate(() => { document.body.innerHTML = '<input type="password">'; });
  await quiet.locator('#safe-surf-banner').waitFor({ state: 'attached' });
});

test('ads and trackers are blocked, and can be allowed on one site', async () => {
  const trackers = ['www.google-analytics.com', 'static.hotjar.com', 'cdn.taboola.com', 'securepubads.g.doubleclick.net', 'pagead2.googlesyndication.com'];
  web.pages.set('news-site.com', `<!doctype html><title>news-site.com</title>${trackers.map((host) => `<script src="http://${host}/t.js"></script>`).join('')}<script src="http://cdn.news-site.com/app.js"></script>`);
  const page = await ravi.visit('http://news-site.com/');
  assert.equal(await page.evaluate('window.loaded'), 1, 'only the site\'s own script ran');
  assert.deepEqual(trackers.map(web.hits), trackers.map(() => 0));
  const menu = await ravi.menu(page);
  await menu.locator('#block').uncheck();
  // Some of these names insist on HTTPS, which this stand-in web doesn't speak, so not all of them load.
  await page.waitForFunction('window.loaded > 1');
});

test('browsing sends the server nothing', async () => {
  asked.length = 0;
  for (const host of ['my-doctor.com', 'my-bank-branch.com', 'so-so-shop.com', 'sbi-kyc-update.xyz', 'fake-shop.com']) await (await ravi.visit(`http://${host}/`)).waitForTimeout(200);
  assert.deepEqual(asked, []);
  await ravi.agree();
  const menu = await ravi.menu(await ravi.visit('http://my-doctor.com/visit/7'));
  await menu.getByText('Nobody has reported this site.').waitFor();
  assert.match(asked[0]!, /^GET \/v1\/range\/[0-9a-f]{4} /);
  assert.ok(!asked.join().includes('doctor'), 'opening the menu sends four characters of a hash');
});

test('web pages cannot use the warning page against people', async () => {
  const listed = await ravi.visit(`${ravi.warning}#http://good-site.com/`);
  await listed.getByRole('heading', { name: "This site isn't on the warning list" }).waitFor();
  const script = await ravi.visit(`${ravi.warning}#javascript:alert(1)`);
  await script.getByRole('heading', { name: 'This page has no warning' }).waitFor();
  web.pages.set('framing-page.com', `<iframe src="${ravi.warning}#http://listed-phish.top/"></iframe>`);
  const page = await ravi.visit('http://framing-page.com/');
  await page.waitForTimeout(500);
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame());
  assert.ok(!(await frame?.locator('main:not([hidden])').count().catch(() => 0)), 'it stays blank inside a frame');
});

test('a report made while the server is down is sent later', async () => {
  const page = await asha.visit('http://offline-report.com/');
  await asha.context.setOffline(true);
  await server.app.server.closeAllConnections();
  const menu = await asha.menu(page);
  await menu.getByText("Can't reach the server").waitFor();
  await menu.getByRole('button', { name: 'Report this site' }).click();
  await menu.getByLabel('Scam or fake offer').check();
  await menu.getByRole('button', { name: 'Send report' }).click();
  await menu.getByText('It will be sent when the server can be reached.').waitFor();
  await asha.context.setOffline(false);
  await menu.evaluate(() => chrome.alarms.create('outbox', { when: Date.now() }));
  for (let i = 0; i < 100 && !(await server.db.query("select 1 from reports where site_key = 'offline-report.com'")).length; i++) await menu.waitForTimeout(100);
  assert.equal((await server.db.query("select 1 from reports where site_key = 'offline-report.com'")).length, 1);
});

test('deleting my reports removes them here and on the server', async () => {
  const page = await asha.extensionPage('options');
  await page.getByText('fake-shop.com').waitFor();
  await page.getByRole('button', { name: 'Delete my reports' }).click();
  await page.getByText('Your reports were deleted').waitFor();
  assert.equal((await server.db.query("select 1 from reports where site_key = 'offline-report.com'")).length, 0);
  assert.equal((await server.db.query<{ n: number }>('select count(*)::int as n from installs'))[0]!.n, crowd.length);
  assert.equal(await (await asha.visit('http://offline-report.com/')).title(), 'offline-report.com');
});
