/**
 * Measures the look-alike check.
 *
 *   caught:       confirmed phishing addresses that get a warning
 *   false alarms: ordinary websites (Chrome's top million, excluding the top
 *                 10,000 that ship as known-good) that get a warning
 *
 * The rules were tuned while looking at the first phishing list. The second
 * list was only used for measuring, so its number is the fairer one.
 *
 *   npm run measure:lookalikes -- [current.csv.gz] [domains.list] [scams.txt] [--show]
 */
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { assessHost } from '../shared/lookalike.ts';

const SITES = 'https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/global/current.csv.gz';
const PHISHING = 'https://raw.githubusercontent.com/Phishing-Database/phishing/master/additions/permanent/domains.list';
const HELD_OUT = 'https://raw.githubusercontent.com/jarelllama/Scam-Blocklist/main/lists/wildcard_domains/scams.txt';

const [sitesFile, phishingFile, heldOutFile] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const show = process.argv.includes('--show');
const load = async (file: string | undefined, url: string) => (file ? readFile(file) : Buffer.from(await (await fetch(url)).arrayBuffer()));

const popular = new Set((await readFile(new URL('../data/popular-10k.txt', import.meta.url), 'utf8')).split('\n'));
const isPopular = (domain: string) => popular.has(domain);

function measure(name: string, hosts: string[]) {
  const counts = { suspicious: 0, look: 0, clear: 0 };
  const flagged: string[] = [];
  for (const host of hosts) {
    const { level } = assessHost(host, isPopular);
    counts[level]++;
    if (level === 'suspicious') flagged.push(host);
  }
  const percent = (n: number) => `${((100 * n) / hosts.length).toFixed(3)}%`;
  console.log(`${name}: ${hosts.length} addresses`);
  console.log(`  warned:                             ${counts.suspicious} (${percent(counts.suspicious)})`);
  console.log(`  warned only if the page asks for a password: ${counts.look} (${percent(counts.look)})`);
  if (show) console.log(flagged.filter((_, i) => i % Math.ceil(flagged.length / 60) === 0).join('\n'));
}

const lines = (data: Buffer) => data.toString('utf8').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
measure('Phishing, list used for tuning', lines(await load(phishingFile, PHISHING)));
measure('Scam and phishing, held-out list', lines(await load(heldOutFile, HELD_OUT)));

const rows = gunzipSync(await load(sitesFile, SITES)).toString('utf8').trim().split('\n').slice(1);
const ordinary = rows.filter((row) => Number(row.slice(row.lastIndexOf(',') + 1)) > 10_000).map((row) => new URL(row.slice(0, row.lastIndexOf(','))).hostname);
measure('Ordinary websites', [...new Set(ordinary)]);
