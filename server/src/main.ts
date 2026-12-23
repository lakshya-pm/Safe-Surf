import { mkdir, readFile } from 'node:fs/promises';
import { Resolver } from 'node:dns/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { Community } from './community.ts';
import { readConfig } from './config.ts';
import { openDb } from './db.ts';
import { Feed } from './feed.ts';

const HOUR = 3_600_000;

export async function loadPopular(): Promise<ReadonlySet<string>> {
  const text = await readFile(new URL('../../data/popular-100k.txt', import.meta.url), 'utf8');
  return new Set(text.trim().split('\n'));
}

async function main() {
  const config = readConfig();
  const embedded = fileURLToPath(new URL('../../.data/db', import.meta.url));
  if (!config.databaseUrl) await mkdir(embedded, { recursive: true });
  const db = await openDb(config.databaseUrl ? { url: config.databaseUrl } : { directory: embedded });
  const popular = await loadPopular();
  const feed = new Feed(config.feedName, popular);
  const resolver = new Resolver({ timeout: 5_000, tries: 2 });
  const community = new Community({
    db, feed, popular, secret: config.secret, workBits: config.workBits,
    lookupTxt: async (domain) => (await resolver.resolveTxt(domain)).map((chunks) => chunks.join('')),
  });
  const app = await createApp({ config, community, feed, logger: true });
  await app.listen({ port: config.port, host: config.host });
  console.log(`Safe Surf server listening on http://${config.host}:${config.port}`);
  if (!config.adminPassword) console.log('Moderation is off. Set ADMIN_PASSWORD to turn it on.');

  const attempt = (name: string, work: () => Promise<void>) => work().catch((error: unknown) => console.error(`${name} failed:`, error));
  const refreshFeed = () => attempt('Phishing list update', async () => {
    if (!config.feedUrl) return;
    await feed.download(config.feedUrl, await community.clearedKeys());
    await community.compareWithFeed();
    console.log(`${feed.name}: ${feed.size} hosts`);
  });
  const upkeep = () => attempt('Hourly upkeep', () => community.upkeep());

  void refreshFeed();
  void upkeep();
  const timers = [setInterval(refreshFeed, 12 * HOUR), setInterval(upkeep, HOUR)];

  const stop = async () => {
    timers.forEach(clearInterval);
    await app.close();
    await db.close();
    process.exit(0);
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

if (import.meta.main) await main();
