import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { checkWork, HASH_PREFIX_LENGTH, sha256Hex } from '../../shared/hash.ts';
import { scrub } from '../../shared/scrub.ts';
import { parseSiteKey } from '../../shared/site-key.ts';
import { MAX_NOTE_LENGTH, type Category, type CommunityList, type ListEntry, type MyReport, type ReportKind, type SiteSummary, type Status } from '../../shared/types.ts';
import type { Db, Query } from './db.ts';
import type { Feed } from './feed.ts';
import { keyedHash, networkTag } from './network.ts';
import { score, type Decision } from './score.ts';

type Id = string | number;
export type Install = { id: Id };

export type SiteRow = {
  key: string; hash: string; domain: string; status: Status; hold: string | null; category: Category | null;
  reports: number; safe_votes: number; danger_weight: number; safe_weight: number;
  decision: 'listed' | 'cleared' | null; decided_at: Date | null; updated_at: Date;
};
export type DisputeRow = {
  id: Id; site_key: string; message: string; dns_token: string; verified_at: Date | null;
  state: 'open' | 'accepted' | 'declined'; reply: string | null; created_at: Date;
};

/** A request the server understood and turned down. The message is shown to the person. */
export class Refused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const LIMITS = {
  newReportsPerDay: 10,
  challengeMinutes: 10,
  networkTagDays: 30,
  noteDays: 90,
  reportAgainAfterDays: 30,
  openDisputesPerSite: 5,
  disputeLength: 1_000,
} as const;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const toHour = (date: Date) => new Date(Math.floor(date.getTime() / HOUR) * HOUR);
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export type CommunityOptions = {
  db: Db;
  feed: Feed;
  popular: ReadonlySet<string>;
  secret: string;
  workBits: number;
  clock?: () => Date;
  lookupTxt: (domain: string) => Promise<string[]>;
};

export class Community {
  #db: Db;
  #feed: Feed;
  #popular: ReadonlySet<string>;
  #secret: string;
  #workBits: number;
  #lookupTxt: CommunityOptions['lookupTxt'];
  #now: () => Date;

  constructor(options: CommunityOptions) {
    this.#db = options.db;
    this.#feed = options.feed;
    this.#popular = options.popular;
    this.#secret = options.secret;
    this.#workBits = options.workBits;
    this.#lookupTxt = options.lookupTxt;
    this.#now = options.clock ?? (() => new Date());
  }

  // --- Installs ---------------------------------------------------------

  challenge(): { challenge: string; bits: number } {
    const body = `${randomBytes(12).toString('hex')}.${this.#now().getTime() + LIMITS.challengeMinutes * 60_000}.${this.#workBits}`;
    return { challenge: `${body}.${keyedHash(this.#secret, 'challenge', body)}`, bits: this.#workBits };
  }

  async register(challenge: string, nonce: number): Promise<{ token: string }> {
    const parts = challenge.split('.');
    const [id = '', expires = '', bits = '', signature = ''] = parts;
    const expected = keyedHash(this.#secret, 'challenge', `${id}.${expires}.${bits}`);
    const signed = signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (parts.length !== 4 || !signed || !checkWork(challenge, nonce, Number(bits))) throw new Refused(400, 'bad-work', 'The registration check failed. Try again.');
    if (Number(expires) < this.#now().getTime()) throw new Refused(400, 'expired', 'The registration check expired. Try again.');
    const fresh = await this.#db.query('insert into used_challenges (id, expires_at) values ($1, $2) on conflict do nothing returning id', [id, new Date(Number(expires))]);
    if (!fresh.length) throw new Refused(400, 'bad-work', 'The registration check was already used. Try again.');
    const token = randomBytes(32).toString('base64url');
    await this.#db.query('insert into installs (token_hash, created_at) values ($1, $2)', [hashToken(token), toHour(this.#now())]);
    return { token };
  }

  async installFor(token: string): Promise<Install | null> {
    const [row] = await this.#db.query<Install>('select id from installs where token_hash = $1', [hashToken(token)]);
    return row ?? null;
  }

  async forget(install: Install): Promise<void> {
    await this.#db.transaction(async (query) => {
      await query('select 1 from installs where id = $1 for update', [install.id]);
      const keys = await query<{ site_key: string }>('select site_key from reports where install_id = $1 order by site_key', [install.id]);
      for (const { site_key } of keys) await query('select 1 from sites where key = $1 for update', [site_key]);
      await query('delete from installs where id = $1', [install.id]);
      for (const { site_key } of keys) await this.#refresh(query, site_key);
    });
  }

  // --- Reports ----------------------------------------------------------

  async report(install: Install, network: string, input: { key: string; kind: ReportKind; category: Category | null; note: string | null }): Promise<SiteSummary> {
    const site = parseSiteKey(input.key);
    if (!site) throw new Refused(400, 'bad-site', "That address can't be reported.");
    const note = input.note ? scrub(input.note).slice(0, MAX_NOTE_LENGTH) || null : null;
    const now = this.#now();
    return this.#db.transaction(async (query) => {
      // Reports from one person are handled one at a time, so the daily limit holds.
      await query('select 1 from installs where id = $1 for update', [install.id]);
      await this.#lockSite(query, site.key, site.domain);

      const [existing] = await query<{ id: Id; outcome: string | null; reported_at: Date }>(
        'select id, outcome, reported_at from reports where install_id = $1 and site_key = $2', [install.id, site.key]);
      if (existing?.outcome && now.getTime() - existing.reported_at.getTime() < LIMITS.reportAgainAfterDays * DAY) {
        throw new Refused(409, 'decided', 'A moderator already looked at your report of this site.');
      }
      if (!existing) {
        const [recent] = await query<{ count: number }>(
          'select count(*)::int as count from reports where install_id = $1 and reported_at > $2', [install.id, new Date(now.getTime() - DAY)]);
        if (recent!.count >= LIMITS.newReportsPerDay) throw new Refused(429, 'daily-limit', `You can report ${LIMITS.newReportsPerDay} new sites a day.`);
      }

      const tag = networkTag(this.#secret, network, site.key);
      const [group] = await query<{ network_group: number }>(
        `select coalesce(
           (select network_group from reports where site_key = $1 and network_tag = $2 limit 1),
           (select coalesce(max(network_group), 0) + 1 from reports where site_key = $1)
         ) as network_group`, [site.key, tag]);
      const values = [install.id, site.key, input.kind, input.kind === 'danger' ? input.category : null, note, tag, group!.network_group, toHour(now), this.#feed.has(site.key)];
      await query(
        `insert into reports (install_id, site_key, kind, category, note, network_tag, network_group, reported_at, feed_checked)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (install_id, site_key) do update set
           kind = excluded.kind, category = excluded.category, note = excluded.note, network_tag = excluded.network_tag,
           network_group = excluded.network_group, reported_at = excluded.reported_at, outcome = null, feed_checked = reports.feed_checked or excluded.feed_checked`,
        values);
      return this.#refresh(query, site.key);
    }) as Promise<SiteSummary>;
  }

  async withdraw(install: Install, key: string): Promise<void> {
    await this.#db.transaction(async (query) => {
      await query('select 1 from sites where key = $1 for update', [key]);
      await query('delete from reports where install_id = $1 and site_key = $2', [install.id, key]);
      await this.#refresh(query, key);
    });
  }

  async reportsBy(install: Install): Promise<MyReport[]> {
    return this.#db.query<MyReport>(
      'select site_key as key, kind, category, outcome from reports where install_id = $1 order by reported_at desc, id desc', [install.id]);
  }

  // --- Reading ----------------------------------------------------------

  async list(): Promise<CommunityList> {
    const rows = await this.#db.query<ListEntry>(
      `select key, status, coalesce(category, 'other') as category, reports,
              exists (select 1 from disputes d where d.site_key = sites.key and d.state = 'open' and d.verified_at is not null) as disputed
       from sites where status in ('caution', 'danger') order by danger_weight desc, key limit 50000`);
    return { generatedAt: this.#now().toISOString(), sites: rows };
  }

  async byHashPrefix(prefix: string): Promise<SiteSummary[]> {
    const rows = await this.#db.query<SiteRow & { disputed: boolean }>(
      `select *, exists (select 1 from disputes d where d.site_key = sites.key and d.state = 'open' and d.verified_at is not null) as disputed
       from sites where left(hash, ${HASH_PREFIX_LENGTH}) = $1 limit 500`, [prefix]);
    return rows.map((row) => ({ ...summary(row), disputed: row.disputed }));
  }

  async site(key: string): Promise<{ row: SiteRow | null; inFeed: boolean; decisions: { action: string; reason: string; decided_at: Date }[]; disputed: boolean }> {
    const [row] = await this.#db.query<SiteRow>('select * from sites where key = $1', [key]);
    const decisions = await this.#db.query<{ action: string; reason: string; decided_at: Date }>(
      'select action, reason, decided_at from decisions where site_key = $1 order by decided_at desc limit 20', [key]);
    const disputes = await this.#db.query('select 1 from disputes where site_key = $1 and state = $2 and verified_at is not null', [key, 'open']);
    return { row: row ?? null, inFeed: this.#feed.has(key), decisions, disputed: disputes.length > 0 };
  }

  async totals(): Promise<{ listed: number; reports: number; decided: number }> {
    const [row] = await this.#db.query<{ listed: number; reports: number; decided: number }>(
      `select (select count(*)::int from sites where status in ('caution', 'danger')) as listed,
              (select count(*)::int from reports) as reports,
              (select count(*)::int from decisions) as decided`);
    return row!;
  }

  // --- Disputes ---------------------------------------------------------

  async dispute(key: string, message: string): Promise<{ ref: string }> {
    const site = parseSiteKey(key);
    const text = message.trim();
    if (!site) throw new Refused(400, 'bad-site', 'Enter the address exactly as it appears on the warning.');
    if (text.length < 20 || text.length > LIMITS.disputeLength) throw new Refused(400, 'bad-message', `Explain why the warning is wrong in 20 to ${LIMITS.disputeLength} characters.`);
    const ref = randomBytes(18).toString('base64url');
    await this.#db.transaction(async (query) => {
      const [known] = await query('select 1 from sites where key = $1 and status <> $2', [site.key, 'none']);
      if (!known && !this.#feed.has(site.key)) throw new Refused(404, 'not-listed', 'Safe Surf has no warning about that site.');
      await this.#lockSite(query, site.key, site.domain);
      const [open] = await query<{ count: number }>("select count(*)::int as count from disputes where site_key = $1 and state = 'open'", [site.key]);
      if (open!.count >= LIMITS.openDisputesPerSite) throw new Refused(429, 'too-many', 'This site already has several open disputes. A moderator will read them together.');
      await query('insert into disputes (ref_hash, site_key, message, dns_token, created_at) values ($1, $2, $3, $4, $5)',
        [hashToken(ref), site.key, text, randomBytes(12).toString('hex'), this.#now()]);
    });
    return { ref };
  }

  async disputeByRef(ref: string): Promise<DisputeRow | null> {
    const [row] = await this.#db.query<DisputeRow>('select * from disputes where ref_hash = $1', [hashToken(ref)]);
    return row ?? null;
  }

  /**
   * Checks a DNS record that only the domain's owner can add. This moves a
   * dispute up the queue and marks the warning as disputed. It never removes
   * the warning, because scammers own their domains too.
   */
  async verifyOwner(ref: string): Promise<boolean> {
    const dispute = await this.disputeByRef(ref);
    if (!dispute || dispute.state !== 'open') return false;
    if (dispute.verified_at) return true;
    const site = parseSiteKey(dispute.site_key);
    if (!site || site.page) return false;
    const records = await this.#lookupTxt(site.domain).catch((): string[] => []);
    if (!records.includes(`safe-surf=${dispute.dns_token}`)) return false;
    await this.#db.query('update disputes set verified_at = $1 where id = $2', [this.#now(), dispute.id]);
    return true;
  }

  // --- Moderation -------------------------------------------------------

  async queue(): Promise<{ site: SiteRow; notes: { category: Category; note: string }[]; disputes: DisputeRow[]; inFeed: boolean }[]> {
    const sites = await this.#db.query<SiteRow>(
      `select sites.* from sites
       where status = 'review' or exists (select 1 from disputes d where d.site_key = sites.key and d.state = 'open')
       order by exists (select 1 from disputes d where d.site_key = sites.key and d.state = 'open' and d.verified_at is not null) desc,
                danger_weight desc, key limit 50`);
    const keys = sites.map((site) => site.key);
    const notes = await this.#db.query<{ site_key: string; category: Category; note: string }>(
      "select site_key, category, note from reports where site_key = any($1) and kind = 'danger' and note is not null and outcome is null order by reported_at desc", [keys]);
    const disputes = await this.#db.query<DisputeRow>("select * from disputes where site_key = any($1) and state = 'open' order by created_at", [keys]);
    return sites.map((site) => ({
      site,
      notes: notes.filter((note) => note.site_key === site.key).slice(0, 10),
      disputes: disputes.filter((dispute) => dispute.site_key === site.key),
      inFeed: this.#feed.has(site.key),
    }));
  }

  /** Settles a site and updates the standing of everyone who reported it. */
  async decide(key: string, action: 'listed' | 'cleared', reason: string): Promise<void> {
    const site = parseSiteKey(key);
    if (!site) throw new Refused(400, 'bad-site', "That address isn't a site Safe Surf can list.");
    if (!reason.trim()) throw new Refused(400, 'bad-reason', 'Give a reason. It is shown publicly.');
    const now = this.#now();
    await this.#db.transaction(async (query) => {
      await this.#lockSite(query, site.key, site.domain);
      const right = action === 'listed' ? 'danger' : 'safe';
      const settled = await query<{ install_id: Id; outcome: 'upheld' | 'rejected' }>(
        `update reports set outcome = case when kind = $2 then 'upheld' else 'rejected' end, note = null
         where site_key = $1 and outcome is null returning install_id, outcome`, [site.key, right]);
      for (const outcome of ['upheld', 'rejected'] as const) {
        const ids = settled.filter((row) => row.outcome === outcome).map((row) => row.install_id);
        if (ids.length) await query(`update installs set ${outcome} = ${outcome} + 1 where id = any($1)`, [ids]);
      }
      await query('update sites set decision = $2, decided_at = $3 where key = $1', [site.key, action, now]);
      await query('insert into decisions (site_key, action, reason, decided_at) values ($1, $2, $3, $4)', [site.key, action, reason.trim().slice(0, 300), now]);
      await query("update disputes set state = $2, reply = $3 where site_key = $1 and state = 'open'", [site.key, action === 'cleared' ? 'accepted' : 'declined', reason.trim().slice(0, 300)]);
      await this.#refresh(query, site.key);
    });
    if (action === 'cleared') await this.#feed.remove(site.key);
  }

  async clearedKeys(): Promise<Set<string>> {
    return new Set((await this.#db.query<{ key: string }>("select key from sites where decision = 'cleared'")).map((row) => row.key));
  }

  // --- Upkeep -----------------------------------------------------------

  /** Fades old reports and erases what is no longer needed. Runs every hour. */
  async upkeep(): Promise<void> {
    const now = this.#now().getTime();
    await this.#db.query('update reports set network_tag = null where network_tag is not null and reported_at < $1', [new Date(now - LIMITS.networkTagDays * DAY)]);
    await this.#db.query('update reports set note = null where note is not null and reported_at < $1', [new Date(now - LIMITS.noteDays * DAY)]);
    await this.#db.query('delete from used_challenges where expires_at < $1', [new Date(now)]);
    for (const { key } of await this.#db.query<{ key: string }>('select key from sites')) {
      await this.#db.transaction(async (query) => {
        await query('select 1 from sites where key = $1 for update', [key]);
        await this.#refresh(query, key);
      });
    }
  }

  /** Credits people who reported a site before the public list had it. */
  async compareWithFeed(): Promise<void> {
    const rows = await this.#db.query<{ id: Id; install_id: Id; site_key: string }>(
      "select id, install_id, site_key from reports where kind = 'danger' and not feed_checked and outcome is null");
    for (const row of rows.filter(({ site_key }) => this.#feed.has(site_key))) {
      await this.#db.transaction(async (query) => {
        const changed = await query('update reports set feed_checked = true where id = $1 and not feed_checked returning id', [row.id]);
        if (changed.length) await query('update installs set feed_upheld = feed_upheld + 1 where id = $1', [row.install_id]);
      });
    }
  }

  async #lockSite(query: Query, key: string, domain: string) {
    await query('insert into sites (key, hash, domain) values ($1, $2, $3) on conflict do nothing', [key, sha256Hex(key), domain]);
    await query('select 1 from sites where key = $1 for update', [key]);
  }

  /** Recomputes a site inside the caller's transaction, and drops it once nothing refers to it. */
  async #refresh(query: Query, key: string): Promise<SiteSummary | null> {
    const [site] = await query<SiteRow>('select * from sites where key = $1', [key]);
    if (!site) return null;
    const reports = await query<{
      kind: ReportKind; category: Category | null; reported_at: Date; network_group: number; created_at: Date;
      upheld: number; feed_upheld: number; rejected: number; outcome: string | null;
    }>(
      `select r.kind, r.category, r.reported_at, r.network_group, r.outcome, i.created_at, i.upheld, i.feed_upheld, i.rejected
       from reports r join installs i on i.id = r.install_id where r.site_key = $1`, [key]);
    if (!reports.length && !site.decision && !(await query('select 1 from disputes where site_key = $1 limit 1', [key])).length) {
      await query('delete from sites where key = $1', [key]);
      return null;
    }
    const decision: Decision = site.decision && site.decided_at ? { action: site.decision, at: site.decided_at } : null;
    const result = score({
      decision,
      popular: this.#popular.has(site.domain),
      now: this.#now(),
      reports: reports.map((row) => ({
        kind: row.kind, category: row.category, reportedAt: row.reported_at, networkGroup: row.network_group,
        installedAt: row.created_at, upheld: row.upheld, feedUpheld: row.feed_upheld, rejected: row.rejected, settled: row.outcome !== null,
      })),
    });
    const [updated] = await query<SiteRow>(
      `update sites set status = $2, hold = $3, category = $4, reports = $5, safe_votes = $6, danger_weight = $7, safe_weight = $8, updated_at = $9
       where key = $1 returning *`,
      [key, result.status, result.hold, result.category, result.reports, result.safeVotes, result.danger, result.safe, this.#now()]);
    return summary(updated!);
  }
}

const summary = (row: SiteRow): SiteSummary => ({
  hash: row.hash, status: row.status, reports: row.reports, safeVotes: row.safe_votes, category: row.category, disputed: false,
});
