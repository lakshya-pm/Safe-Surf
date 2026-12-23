import type { Category, ReportKind, Status } from '../../shared/types.ts';

/**
 * Turns reports about one site into a public status.
 *
 * A raw count is easy to fake, so this weighs who is reporting:
 *  - a new install counts for little, and more once it is a week or two old;
 *  - people whose earlier reports held up count for more, and people whose
 *    reports were rejected stop counting;
 *  - many reports from one network add up to less than two people;
 *  - old reports fade, so a cleaned-up site recovers without asking.
 *
 * Anything that looks like a pile-on, a disagreement or a report about a
 * well-known site waits for a person instead of going public.
 */
export type ScoredReport = {
  kind: ReportKind;
  category: Category | null;
  reportedAt: Date;
  /** Reports about this site from the same network share a group. */
  networkGroup: number;
  installedAt: Date;
  upheld: number;
  feedUpheld: number;
  rejected: number;
  /** A moderator has already ruled on this report, so it can't count again. */
  settled: boolean;
};

export type Decision = { action: 'listed' | 'cleared'; at: Date } | null;

export type Score = {
  status: Status;
  danger: number;
  safe: number;
  reports: number;
  safeVotes: number;
  category: Category | null;
  /** Why the site waits for a person. Shown to moderators. */
  hold: 'popular' | 'new-installs' | 'contested' | null;
};

export const RULES = {
  establishedAfterDays: 7,
  fullAgeDays: 14,
  halfLifeDays: 60,
  ignoreAfterDays: 365,
  caution: { weight: 1.2, networks: 3 },
  // Six people at full age add up to 3, and lose a little as hours pass.
  danger: { weight: 2.8, networks: 5 },
  /** Enough weight to be worth a moderator's time. */
  review: 1,
  listedForDays: 180,
} as const;

const DAY = 86_400_000;
const daysBetween = (from: Date, to: Date) => Math.max(0, (to.getTime() - from.getTime()) / DAY);

export function trust(report: Pick<ScoredReport, 'installedAt' | 'upheld' | 'feedUpheld' | 'rejected'>, now: Date): number {
  // Agreeing with a public threat list is easy to farm, so it counts at most twice.
  const upheld = report.upheld + Math.min(report.feedUpheld, 2);
  if (report.rejected >= 2 && report.rejected > upheld) return 0;
  const byAge = 0.2 + 0.3 * Math.min(1, daysBetween(report.installedAt, now) / RULES.fullAgeDays);
  return byAge + (1 - byAge) * (upheld / (upheld + 3 * report.rejected + 2));
}

export function isEstablished(report: Pick<ScoredReport, 'installedAt' | 'upheld'>, now: Date): boolean {
  return report.upheld > 0 || daysBetween(report.installedAt, now) >= RULES.establishedAfterDays;
}

function weigh(reports: ScoredReport[], now: Date) {
  const groups = new Map<number, { weight: number; established: boolean }[]>();
  for (const report of reports) {
    const weight = trust(report, now) * 0.5 ** (daysBetween(report.reportedAt, now) / RULES.halfLifeDays);
    if (weight === 0) continue;
    const group = groups.get(report.networkGroup) ?? [];
    group.push({ weight, established: isEstablished(report, now) });
    groups.set(report.networkGroup, group);
  }
  let total = 0;
  let fromEstablished = 0;
  for (const group of groups.values()) {
    // Mobile carriers put many people behind one address, so later reports
    // from a network count half as much each time instead of not at all.
    group.sort((a, b) => b.weight - a.weight);
    group.forEach(({ weight, established }, index) => {
      const counted = weight / 2 ** index;
      total += counted;
      if (established) fromEstablished += counted;
    });
  }
  return { total, fromEstablished, networks: groups.size };
}

export function score(input: { reports: ScoredReport[]; decision: Decision; popular: boolean; now: Date }): Score {
  const { decision, popular, now } = input;
  const recent = input.reports.filter((report) => daysBetween(report.reportedAt, now) <= RULES.ignoreAfterDays);
  const open = recent.filter((report) => !report.settled);
  const dangerReports = open.filter((report) => report.kind === 'danger');
  const danger = weigh(dangerReports, now);
  // A site's owner can create fresh installs to defend it, so only
  // established ones can argue that a site is fine.
  const safe = weigh(open.filter((report) => report.kind === 'safe'), now).fromEstablished;
  const listed = decision?.action === 'listed' && daysBetween(decision.at, now) <= RULES.listedForDays;
  const shown = (listed ? recent : open).filter((report) => report.kind === 'danger');
  const result = {
    danger: danger.total,
    safe,
    reports: shown.length,
    safeVotes: open.length - dangerReports.length,
    category: mostCommon(shown),
  };
  const held = (hold: Score['hold']): Score => ({ ...result, status: 'review', hold });
  const settle = (status: Status): Score => ({ ...result, status, hold: null });

  if (listed) return settle('danger');

  const net = danger.total - safe;
  if (danger.total < RULES.review) return settle('none');
  if (popular) return held('popular');
  if (danger.fromEstablished < danger.total / 2) return held('new-installs');
  if (safe >= danger.total / 2) return held('contested');
  if (net >= RULES.danger.weight && danger.networks >= RULES.danger.networks) return settle('danger');
  if (net >= RULES.caution.weight && danger.networks >= RULES.caution.networks) return settle('caution');
  return settle('none');
}

function mostCommon(reports: ScoredReport[]): Category | null {
  const counts = new Map<Category, number>();
  for (const { category } of reports) if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
