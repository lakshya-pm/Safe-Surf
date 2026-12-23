/**
 * A local server with a pretend community, for trying the extension without
 * hosting anything. Data lives in memory and is gone when you stop it.
 *
 *   npm run build && npm run demo, then load dist/ in chrome://extensions
 *
 * The listed sites are example.org, example.net and example.edu, which are
 * reserved for documentation, so no real site is accused of anything.
 */
import { randomBytes } from 'node:crypto';
import { solveWork } from '../shared/hash.ts';
import type { Category } from '../shared/types.ts';
import { createApp } from '../server/src/app.ts';
import { Community } from '../server/src/community.ts';
import { openDb } from '../server/src/db.ts';
import { Feed } from '../server/src/feed.ts';

const PORT = 8787;
const PASSWORD = 'demo-moderator';
const DAY = 86_400_000;

let offset = -30 * DAY;
const clock = () => new Date(Date.now() + offset);
const db = await openDb({ directory: null });
const popular = new Set<string>();
const feed = new Feed('Demo phishing list', popular);
const secret = randomBytes(32).toString('hex');
const community = new Community({ db, feed, popular, secret, workBits: 8, clock, lookupTxt: async () => [] });

const join = async () => {
  const { challenge, bits } = community.challenge();
  return (await community.installFor((await community.register(challenge, await solveWork(challenge, bits))).token))!;
};
const people = await Promise.all(Array.from({ length: 12 }, join));
offset = 0;
const newcomers = await Promise.all(Array.from({ length: 8 }, join));

async function report(crowd: typeof people, key: string, category: Category, note: string) {
  for (const [i, person] of crowd.entries()) await community.report(person, `10.0.${i}`, { key, kind: 'danger', category, note });
}
await report(people, 'example.org', 'shop', 'Paid for shoes, nothing arrived and the number is switched off');
await report(people.slice(0, 4), 'example.net', 'scam', 'Asked for a fee to release a prize');
await report(newcomers, 'example.edu', 'scam', 'Bad');
await feed.load('listed-by-demo.top', new Set());

const app = await createApp({ config: { secret, adminPassword: PASSWORD, clientIpHeader: null, secureCookies: false }, community, feed, clock });
await app.listen({ port: PORT, host: '127.0.0.1' });
console.log(`Demo server: http://localhost:${PORT}

  http://example.org   blocked: 12 people reported it
  http://example.net   banner: 4 people reported it
  http://example.edu   no warning: 8 brand-new installs reported it, so it waits for a moderator

Moderate at http://localhost:${PORT}/moderate with the password "${PASSWORD}".
Press Ctrl+C to stop.`);
