import assert from 'node:assert/strict';
import { test } from 'node:test';
import { score, trust, type ScoredReport } from '../../server/src/score.ts';

const now = new Date('2026-06-01T00:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
let group = 0;
const report = (changes: Partial<ScoredReport> = {}): ScoredReport => ({
  kind: 'danger', category: 'phishing', reportedAt: now, networkGroup: ++group, installedAt: daysAgo(30),
  upheld: 0, feedUpheld: 0, rejected: 0, settled: false, ...changes,
});
const many = (count: number, changes?: Partial<ScoredReport>) => Array.from({ length: count }, () => report(changes));
const judge = (reports: ScoredReport[], extra: Partial<Parameters<typeof score>[0]> = {}) => score({ reports, decision: null, popular: false, now, ...extra });

test('independent established people move a site from nothing to caution to danger', () => {
  assert.equal(judge(many(2)).status, 'none');
  assert.equal(judge(many(3)).status, 'caution');
  assert.equal(judge(many(6)).status, 'danger');
});

test('any number of reports from one network is not enough', () => {
  assert.notEqual(judge(many(500, { networkGroup: 1 })).status, 'caution');
  assert.notEqual(judge(many(500, { networkGroup: 1 })).status, 'danger');
});

test('a crowd of new installs waits for a moderator', () => {
  const result = judge(many(500, { installedAt: daysAgo(1) }));
  assert.deepEqual([result.status, result.hold], ['review', 'new-installs']);
});

test('well-known and contested sites wait for a moderator', () => {
  assert.equal(judge(many(100), { popular: true }).hold, 'popular');
  assert.equal(judge([...many(6), ...many(3, { kind: 'safe', category: null })]).hold, 'contested');
});

test('new installs cannot defend a site', () => {
  assert.equal(judge([...many(6), ...many(100, { kind: 'safe', category: null, installedAt: daysAgo(1) })]).status, 'danger');
});

test('reports fade, so an old warning goes away', () => {
  assert.equal(judge(many(6, { reportedAt: daysAgo(150) })).status, 'none');
});

test('trust follows a person\'s record', () => {
  const base = { installedAt: daysAgo(30), upheld: 0, feedUpheld: 0, rejected: 0 };
  assert.ok(trust({ ...base, installedAt: now }, now) < trust(base, now));
  assert.ok(trust({ ...base, upheld: 5 }, now) > trust(base, now));
  assert.equal(trust({ ...base, rejected: 2 }, now), 0);
  assert.equal(trust({ ...base, feedUpheld: 2 }, now), trust({ ...base, feedUpheld: 50 }, now));
});

test('a decision outranks reports, and settled reports are not counted again', () => {
  assert.equal(judge([], { decision: { action: 'listed', at: daysAgo(10) } }).status, 'danger');
  assert.equal(judge([], { decision: { action: 'listed', at: daysAgo(200) } }).status, 'none');
  const settled = many(6, { settled: true });
  assert.equal(judge(settled, { decision: { action: 'cleared', at: now } }).status, 'none');
  assert.equal(judge([...settled, ...many(6)], { decision: { action: 'cleared', at: daysAgo(1) } }).status, 'danger');
});
