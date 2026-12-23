import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { CommunityList, MyReport } from '../../shared/types.ts';
import { DAY, PASSWORD, startServer, type TestServer } from '../helpers.ts';

let server: TestServer;
before(async () => {
  server = await startServer({ feed: ['known-phish.top', 'flipkart.com', 'www.flipkart.com', 'web.app', 'not a host'] });
});
after(() => server.close());

const listed = async (site: string) => {
  server.advance(61_000); // the list is cached for a minute
  const { sites } = (await server.app.inject('/v1/list/community')).json<CommunityList>();
  return sites.find((entry) => entry.key === site);
};
const form = (url: string, body: Record<string, string>, cookie?: string) => server.app.inject({
  method: 'POST', url, payload: new URLSearchParams(body).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie && { cookie }) },
});
const moderate = async (site: string, action: string, reason = 'Checked by hand') => {
  const login = await form('/moderate/login', { password: PASSWORD });
  return form('/moderate/decide', { site, action, reason }, login.headers['set-cookie']!.toString().split(';')[0]);
};

test('people report a site and everyone else gets the warning', async () => {
  const crowd = await server.joinMany(6);
  server.advance(20 * DAY);
  for (const person of crowd.slice(0, 2)) assert.equal((await person.report('fake-shop.com', 'danger', 'shop')).statusCode, 200);
  assert.equal(await listed('fake-shop.com'), undefined);
  await crowd[2]!.report('fake-shop.com', 'danger', 'shop');
  assert.equal((await listed('fake-shop.com'))?.status, 'caution');
  for (const person of crowd.slice(3)) await person.report('fake-shop.com', 'danger', 'scam');
  assert.deepEqual(await listed('fake-shop.com'), { key: 'fake-shop.com', status: 'danger', category: 'shop', reports: 6, disputed: false });

  await crowd[0]!.report('fake-shop.com', 'danger', 'shop');
  assert.equal((await server.summary('fake-shop.com'))?.reports, 6, 'reporting twice counts once');
  for (const person of crowd) await person.send('DELETE', '/v1/reports?site=fake-shop.com');
  assert.equal(await server.summary('fake-shop.com'), undefined, 'nothing is left once everyone withdraws');
});

test('fake crowds do not list a site', async () => {
  const oneNetwork = await Promise.all(Array.from({ length: 30 }, () => server.join('203.0.113.9')));
  const newcomers = await server.joinMany(30);
  for (const person of newcomers) await person.report('honest-rival.com');
  assert.equal((await server.summary('honest-rival.com'))?.status, 'review');
  server.advance(20 * DAY);
  for (const person of oneNetwork) await person.report('other-rival.com');
  assert.equal(await listed('other-rival.com'), undefined);
  for (const person of newcomers.slice(0, 8)) await person.report('flipkart.com');
  assert.equal((await server.summary('flipkart.com'))?.status, 'review', 'well-known sites need a person');
});

test('requests are checked', async () => {
  const person = await server.join();
  const status = async (body: object) => (await person.send('PUT', '/v1/reports', body)).statusCode;
  assert.equal(await status({ site: 'https://a.com/x?y', kind: 'danger', category: 'scam' }), 400);
  assert.equal(await status({ site: 'a.com', kind: 'danger' }), 400);
  assert.equal(await status({ site: 'a.com', kind: 'danger', category: 'nonsense' }), 400);
  assert.equal(await status({ site: 'instagram.com', kind: 'danger', category: 'scam' }), 400);
  assert.equal((await server.app.inject({ method: 'PUT', url: '/v1/reports', payload: { site: 'a.com', kind: 'safe' } })).statusCode, 401);
  assert.equal((await server.app.inject('/v1/range/zz')).statusCode, 400);

  for (let i = 0; i < 10; i++) assert.equal((await person.report(`site-${i}.com`)).statusCode, 200);
  assert.equal((await person.report('site-11.com')).statusCode, 429);
  assert.equal((await person.report('site-1.com', 'safe')).statusCode, 200, 'changing an earlier report is still allowed');
});

test('registration needs fresh, solved, unused work', async () => {
  const { solveWork } = await import('../../shared/hash.ts');
  const register = (challenge: string, nonce: number) => server.app.inject({ method: 'POST', url: '/v1/installs', payload: { challenge, nonce } });
  const { challenge, bits } = (await server.app.inject('/v1/challenge')).json<{ challenge: string; bits: number }>();
  const nonce = await solveWork(challenge, bits);
  assert.equal((await register(challenge.replace(/\.4\./, '.0.'), 0)).statusCode, 400, 'the difficulty is signed');
  assert.equal((await register(challenge, nonce)).statusCode, 201);
  assert.equal((await register(challenge, nonce)).statusCode, 400, 'used once');
  const late = server.community.challenge();
  const lateNonce = await solveWork(late.challenge, late.bits);
  server.advance(11 * 60_000);
  assert.equal((await register(late.challenge, lateNonce)).statusCode, 400);
});

test('a moderator decision settles a site and the reporters\' standing', async () => {
  const [honest, liar, ...others] = await server.joinMany(8);
  server.advance(20 * DAY);
  for (const site of ['victim-one.com', 'victim-two.com']) {
    await liar!.report(site, 'danger', 'scam', 'They cheated me, call 9876543210');
    await honest!.report(site, 'safe');
    assert.equal((await moderate(site, 'cleared')).statusCode, 303);
  }
  const mine = (await liar!.send('GET', '/v1/me/reports')).json<{ reports: MyReport[] }>().reports;
  assert.deepEqual(mine.map((report) => report.outcome), ['rejected', 'rejected']);
  assert.equal((await liar!.report('victim-one.com')).statusCode, 409);
  assert.equal((await server.db.query("select 1 from reports where site_key like 'victim%' and note is not null")).length, 0, 'notes are erased');

  await liar!.report('third.com');
  await others[0]!.report('third.com');
  await others[1]!.report('third.com');
  assert.equal(await listed('third.com'), undefined, 'a muted reporter adds nothing');
  await others[2]!.report('third.com');
  assert.equal((await listed('third.com'))?.status, 'caution');

  assert.equal((await moderate('third.com', 'listed', 'Copies a bank login')).statusCode, 303);
  assert.equal((await listed('third.com'))?.status, 'danger');
  assert.match((await server.app.inject('/site?u=https://www.third.com/login')).body, /Copies a bank login/);
});

test('moderation needs the password', async () => {
  assert.equal((await form('/moderate/login', { password: 'wrong' })).statusCode, 401);
  const forged = `moderator=${Date.now() + 1e12}.${'0'.repeat(64)}`;
  assert.equal((await form('/moderate/decide', { site: 'example.com', action: 'listed', reason: 'x' }, forged)).statusCode, 401);
  assert.match((await server.app.inject('/moderate')).body, /Moderator sign-in/);
});

test('owners can dispute, prove ownership, and get an answer', async () => {
  const crowd = await server.joinMany(3);
  server.advance(20 * DAY);
  for (const person of crowd) await person.report('real-shop.com');
  assert.equal((await form('/dispute', { site: 'unknown-site.com', message: 'This is not listed anywhere at all.' })).statusCode, 404);
  const sent = await form('/dispute', { site: 'https://www.real-shop.com/', message: 'We changed courier and orders were late. <script>alert(1)</script>' });
  assert.equal(sent.statusCode, 303);
  const link = sent.headers.location!;
  const shown = await server.app.inject(link);
  const record = /safe-surf=[0-9a-f]{24}/.exec(shown.body)![0];

  await form(`${link}/verify`, {});
  assert.equal((await listed('real-shop.com'))?.disputed, false);
  server.dns.set('real-shop.com', [record]);
  await form(`${link}/verify`, {});
  assert.deepEqual([(await listed('real-shop.com'))?.status, (await listed('real-shop.com'))?.disputed], ['caution', true], 'ownership marks the warning and does not remove it');

  const login = await form('/moderate/login', { password: PASSWORD });
  const queue = await server.app.inject({ url: '/moderate', headers: { cookie: login.headers['set-cookie']!.toString().split(';')[0]! } });
  assert.match(queue.body, /confirmed domain owner/);
  assert.ok(!queue.body.includes('<script>alert'), 'messages are escaped');

  await moderate('real-shop.com', 'cleared', 'Orders were refunded');
  assert.equal(await listed('real-shop.com'), undefined);
  assert.match((await server.app.inject(link)).body, /Accepted[\s\S]*Orders were refunded/);
});

test('the public phishing list is filtered, passed on and can be corrected', async () => {
  assert.equal(server.feed.size, 1, 'well-known sites, platforms and junk are dropped');
  const first = await server.app.inject('/v1/list/feed');
  assert.equal(first.statusCode, 200);
  assert.equal((await server.app.inject({ url: '/v1/list/feed', headers: { 'if-none-match': first.headers.etag as string } })).statusCode, 304);
  await assert.rejects(server.feed.load('', new Set()), /shrank/);

  const early = await server.join();
  await early.report('soon-listed.top');
  await server.feed.load('known-phish.top\nsoon-listed.top', new Set());
  await server.community.compareWithFeed();
  await server.community.compareWithFeed();
  const credit = await server.db.query<{ total: number }>('select sum(feed_upheld)::int as total from installs');
  assert.equal(credit[0]!.total, 1, 'credited once, for being early');

  await moderate('known-phish.top', 'cleared', 'Listed by mistake');
  assert.ok(!server.feed.has('known-phish.top'));
  assert.ok((await server.community.clearedKeys()).has('known-phish.top'));
});

test('upkeep erases network tags and lets old warnings fade', async () => {
  const crowd = await server.joinMany(6);
  server.advance(20 * DAY);
  for (const person of crowd) await person.report('was-bad.com', 'danger', 'scam', 'Took my money');
  assert.equal((await listed('was-bad.com'))?.status, 'danger');
  server.advance(31 * DAY);
  await server.community.upkeep();
  assert.equal((await server.db.query('select 1 from reports where network_tag is not null')).length, 0);
  assert.equal((await listed('was-bad.com'))?.reports, 6);
  server.advance(120 * DAY);
  await server.community.upkeep();
  assert.equal(await listed('was-bad.com'), undefined);
  assert.equal((await server.db.query("select 1 from reports where site_key = 'was-bad.com' and note is not null")).length, 0);
});

test('deleting my data removes every trace of my install', async () => {
  const person = await server.join();
  await person.report('only-me.com');
  assert.equal((await person.send('DELETE', '/v1/me')).statusCode, 204);
  assert.equal((await person.send('GET', '/v1/me/reports')).statusCode, 401);
  assert.equal((await server.db.query("select 1 from sites where key = 'only-me.com'")).length, 0);
});

test('no table has a column for an address or an identity', async () => {
  const person = await server.join('198.51.100.77');
  await person.report('trace.com');
  const rows = await server.db.query("select r.*, i.* from reports r join installs i on i.id = r.install_id where site_key = 'trace.com'");
  assert.ok(!JSON.stringify(rows).includes('198.51.100'));
  assert.ok(!JSON.stringify(rows).includes(person.token));
});

test('public pages load without scripts', async () => {
  for (const url of ['/', '/privacy', '/dispute', '/site?u=example.com', '/site?u=instagram.com', '/missing']) {
    const response = await server.app.inject(url);
    assert.ok([200, 404].includes(response.statusCode), url);
    assert.match(response.headers['content-security-policy'] as string, /default-src 'none'/);
    assert.ok(!response.body.includes('<script'), url);
  }
});
