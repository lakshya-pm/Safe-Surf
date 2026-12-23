/**
 * Rebuilds data/popular-*.txt, the well-known sites that reports alone can't
 * list and that the look-alike check leaves alone.
 *
 * Source: the Chrome UX Report's top origins, published by Google and cached
 * monthly at https://github.com/zakird/crux-top-lists.
 *
 *   npm run lists:popular -- [path to current.csv.gz]
 */
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { siteKey } from '../shared/site-key.ts';

const SOURCE = 'https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/global/current.csv.gz';

const local = process.argv[2];
const packed = local ? await readFile(local) : Buffer.from(await (await fetch(SOURCE)).arrayBuffer());
const rows = gunzipSync(packed).toString('utf8').trim().split('\n').slice(1);

for (const limit of [10_000, 100_000]) {
  const domains = new Set<string>();
  for (const row of rows) {
    const comma = row.lastIndexOf(',');
    if (Number(row.slice(comma + 1)) > limit) continue;
    const key = siteKey(row.slice(0, comma));
    if (key.ok && !key.page) domains.add(key.domain);
  }
  const file = new URL(`../data/popular-${limit / 1000}k.txt`, import.meta.url);
  await writeFile(file, `${[...domains].sort().join('\n')}\n`);
  console.log(`${domains.size} domains from the top ${limit} origins`);
}
