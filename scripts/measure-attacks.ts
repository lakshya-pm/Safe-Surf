/**
 * How many fake reporters does it take to put a warning on an innocent site?
 * Runs the real scoring code. npm run measure:attacks
 */
import { score, type ScoredReport } from '../server/src/score.ts';

const now = new Date('2026-06-01T00:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const LIMIT = 10_000;

type Crowd = (index: number) => Partial<ScoredReport>;
const crowds: [string, Crowd][] = [
  ['Ordinary people, installed over two weeks ago', () => ({ installedAt: daysAgo(30) })],
  ['Fake installs made today, one network', () => ({ installedAt: now, networkGroup: 1 })],
  ['Fake installs made today, a different network each', () => ({ installedAt: now })],
  ['Fake installs aged 30 days, one network', () => ({ installedAt: daysAgo(30), networkGroup: 1 })],
  ['Fake installs aged 30 days, a different network each', () => ({ installedAt: daysAgo(30) })],
  ['The same, after two of their reports were rejected', () => ({ installedAt: daysAgo(30), rejected: 2 })],
];

const needed = (crowd: Crowd, accept: (status: string) => boolean): string => {
  const reports: ScoredReport[] = [];
  for (let count = 1; count <= LIMIT; count = count < 50 ? count + 1 : count * 2) {
    while (reports.length < count) {
      const i = reports.length;
      reports.push({ kind: 'danger', category: 'scam', reportedAt: now, networkGroup: i + 1, installedAt: now, upheld: 0, feedUpheld: 0, rejected: 0, settled: false, ...crowd(i) });
    }
    if (accept(score({ reports, decision: null, popular: false, now }).status)) return String(count);
  }
  return `not with ${LIMIT}`;
};

console.log('| Who reports | For "be careful" | To be blocked |\n| --- | --- | --- |');
for (const [name, crowd] of crowds) {
  console.log(`| ${name} | ${needed(crowd, (s) => s === 'caution' || s === 'danger')} | ${needed(crowd, (s) => s === 'danger')} |`);
}
