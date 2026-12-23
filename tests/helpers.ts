import { randomBytes } from 'node:crypto';
import { solveWork } from '../shared/hash.ts';
import type { Category, ReportKind, SiteSummary } from '../shared/types.ts';
import { createApp } from '../server/src/app.ts';
import { Community } from '../server/src/community.ts';
import { openDb } from '../server/src/db.ts';
import { Feed } from '../server/src/feed.ts';

export const DAY = 86_400_000;
export const PASSWORD = 'a-long-moderator-password';

/** A whole server with an empty database, a clock the test controls and no outside connections. */
export async function startServer(options: { feed?: string[]; popular?: string[] } = {}) {
  let time = Date.parse('2026-01-01T09:30:00Z');
  const clock = () => new Date(time);
  const dns = new Map<string, string[]>();
  // TEST_DATABASE_URL runs the same tests on a real, empty Postgres database.
  const databaseUrl = process.env['TEST_DATABASE_URL'];
  const db = await openDb(databaseUrl ? { url: databaseUrl } : { directory: null });
  const popular = new Set(options.popular ?? ['flipkart.com']);
  const feed = new Feed('Test feed', popular);
  if (options.feed) await feed.load(options.feed.join('\n'), new Set());
  const config = { secret: randomBytes(32).toString('hex'), adminPassword: PASSWORD, clientIpHeader: null, secureCookies: false };
  const community = new Community({ db, feed, popular, secret: config.secret, workBits: 4, clock, lookupTxt: async (domain) => dns.get(domain) ?? [] });
  const app = await createApp({ config, community, feed, clock });

  let nextNetwork = 1;
  async function join(network = `10.${nextNetwork >> 8}.${nextNetwork++ & 255}.7`) {
    // Registered directly, because the API limits how many installs one test may create per hour.
    const { challenge, bits } = community.challenge();
    const { token } = await community.register(challenge, await solveWork(challenge, bits));
    const send = (method: 'PUT' | 'DELETE' | 'GET', url: string, payload?: object) =>
      app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` }, remoteAddress: network });
    return {
      token,
      send,
      report: (site: string, kind: ReportKind = 'danger', category: Category = 'phishing', note?: string) =>
        send('PUT', '/v1/reports', kind === 'danger' ? { site, kind, category, note } : { site, kind }),
    };
  }

  return {
    app, community, db, feed, dns, join,
    advance: (ms: number) => { time += ms; },
    joinMany: (count: number) => Promise.all(Array.from({ length: count }, () => join())),
    async summary(site: string): Promise<SiteSummary | undefined> {
      const { sha256Hex } = await import('../shared/hash.ts');
      const hash = sha256Hex(site);
      const response = await app.inject(`/v1/range/${hash.slice(0, 4)}`);
      return response.json<{ sites: SiteSummary[] }>().sites.find((entry) => entry.hash === hash);
    },
    async close() {
      await app.close();
      await db.close();
    },
  };
}

export type TestServer = Awaited<ReturnType<typeof startServer>>;
