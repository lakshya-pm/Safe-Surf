import popularText from '../../../data/popular-10k.txt';
import { assessHost, type Assessment } from '../../../shared/lookalike.ts';
import { siteKey, type NoSiteKey } from '../../../shared/site-key.ts';
import { CATEGORIES, type ListEntry } from '../../../shared/types.ts';
import { read, type OwnReport } from './store.ts';

let popular: Set<string> | null = null;
const isPopular = (domain: string) => (popular ??= new Set(popularText.split('\n'))).has(domain);

export type SiteView = {
  key: string;
  host: string;
  /** The domain to pause ad blocking on. */
  domain: string;
  page: boolean;
  level: 'danger' | 'caution' | 'clear';
  entry: ListEntry | null;
  own: OwnReport | null;
  lookalike: Assessment;
  trusted: boolean;
};

/** Everything this device knows about an address. No network requests. */
export async function view(url: string): Promise<SiteView | NoSiteKey> {
  const site = siteKey(url);
  if (!site.ok) return site;
  const host = new URL(url).hostname;
  const { community, mine, trusted, settings } = await read('community', 'mine', 'trusted', 'settings');
  const entry = community.find((candidate) => candidate.key === site.key) ?? null;
  const own = mine[site.key] ?? null;
  const lookalike: Assessment = settings.lookalikes && !site.page ? assessHost(host, isPopular) : { level: 'clear', points: 0, reasons: [] };
  const isTrusted = trusted.includes(site.key);
  const level = isTrusted ? 'clear'
    : entry?.status === 'danger' || own?.kind === 'danger' ? 'danger'
    : entry || lookalike.level === 'suspicious' ? 'caution'
    : 'clear';
  return { key: site.key, host, domain: site.domain, page: site.page, level, entry, own, lookalike, trusted: isTrusted };
}

export const countPeople = (count: number): string => `${count} ${count === 1 ? 'person' : 'people'}`;

export const describeEntry = (entry: ListEntry): string =>
  entry.reports > 0 ? `${countPeople(entry.reports)} reported this site, mostly as: ${CATEGORIES[entry.category].toLowerCase()}.` : 'A Safe Surf moderator confirmed this site is dangerous.';
