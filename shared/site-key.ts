import { parse } from 'tldts';

/**
 * A site key names the thing a report is about, and nothing more.
 *
 * Usually that is the registrable domain ("example.com"). On hosts where
 * anyone can publish, it is the narrowest part one publisher controls: a
 * subdomain ("shop.weebly.com") or a page ("docs.google.com/forms/d/e/ID").
 * Query strings, fragments and the rest of the path are never part of a key.
 */
export type SiteKey = {
  ok: true;
  key: string;
  /** Registrable domain, used to look up popularity. */
  domain: string;
  /** True when the key names one page on a shared platform. */
  page: boolean;
};

export type NoSiteKey = {
  ok: false;
  /**
   * unsupported: not a public website address.
   * platform: a shared platform, but not a page that can be reported.
   * profile: a social network, where a report would be about a person.
   */
  reason: 'unsupported' | 'platform' | 'profile';
};

/** Hosts that give each customer a subdomain but aren't in the Public Suffix List. */
const SUBDOMAIN_HOSTS = new Set([
  'weebly.com', 'glitch.me', 'godaddysites.com', 'wordpress.com', 'canva.site',
  'webflow.io', 'square.site', 'jimdosite.com', 'strikingly.com', 'yolasite.com',
  'ucoz.com', 'my.canva.site', 'mystrikingly.com', 'typeform.com', 'zapier.app',
]);

const ONE_SEGMENT = [/^\/[^/]+/];

/** Hosts where each page belongs to a different person. The match is the key's path. */
const PAGE_HOSTS: Record<string, RegExp[]> = {
  'sites.google.com': [/^\/(?!u\/|new\b)[^/]+\/[^/]+/],
  'docs.google.com': [/^\/forms\/d\/e\/[^/]+/, /^\/(?:forms|document|spreadsheets|presentation)\/d\/(?:e\/)?[^/]+/],
  'drive.google.com': [/^\/(?:file\/d|drive\/folders)\/[^/]+/],
  'storage.googleapis.com': ONE_SEGMENT,
  'firebasestorage.googleapis.com': [/^\/v0\/b\/[^/]+/],
  's3.amazonaws.com': ONE_SEGMENT,
  'forms.office.com': [/^\/r\/[^/]+/],
  'form.jotform.com': ONE_SEGMENT,
  'telegra.ph': ONE_SEGMENT,
  'github.com': [/^\/[^/]+\/[^/]+/],
  'raw.githubusercontent.com': [/^\/[^/]+\/[^/]+/],
  'gitlab.com': [/^\/[^/]+\/[^/]+/],
  'ipfs.io': [/^\/ip[fn]s\/[^/]+/],
  'forms.gle': ONE_SEGMENT,
  'bit.ly': ONE_SEGMENT,
  'tinyurl.com': ONE_SEGMENT,
  'cutt.ly': ONE_SEGMENT,
  'rb.gy': ONE_SEGMENT,
  'is.gd': ONE_SEGMENT,
  't.ly': ONE_SEGMENT,
  'shorturl.at': ONE_SEGMENT,
};

/** Reports here would name a person, and these services have their own report button. */
const PROFILE_DOMAINS = new Set([
  'facebook.com', 'instagram.com', 'x.com', 'twitter.com', 'threads.net', 'threads.com',
  'linkedin.com', 'youtube.com', 'tiktok.com', 'snapchat.com', 'reddit.com', 'pinterest.com',
  't.me', 'telegram.me', 'wa.me', 'whatsapp.com', 'discord.com', 'discord.gg', 'sharechat.com',
]);

const MAX_KEY_LENGTH = 300;

export function siteKey(input: string): SiteKey | NoSiteKey {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: 'unsupported' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'unsupported' };

  const host = url.hostname.replace(/\.$/, '');
  const parsed = parse(host, { allowPrivateDomains: true });
  if (parsed.isIp) {
    return isPublicIpv4(host) ? { ok: true, key: host, domain: host, page: false } : { ok: false, reason: 'unsupported' };
  }
  if (!parsed.isIcann && !parsed.isPrivate) return { ok: false, reason: 'unsupported' };

  const pageHost = host.replace(/^www\./, '');
  const patterns = PAGE_HOSTS[pageHost];
  if (patterns) {
    for (const pattern of patterns) {
      const path = pattern.exec(url.pathname)?.[0];
      if (path && pageHost.length + path.length <= MAX_KEY_LENGTH) {
        return { ok: true, key: pageHost + path, domain: parsed.domain ?? pageHost, page: true };
      }
    }
    return { ok: false, reason: 'platform' };
  }

  const domain = parsed.domain;
  if (!domain) return { ok: false, reason: 'platform' };
  if (PROFILE_DOMAINS.has(domain)) return { ok: false, reason: 'profile' };

  for (const shared of SUBDOMAIN_HOSTS) {
    if (host === shared || host === `www.${shared}`) return { ok: false, reason: 'platform' };
    if (host.endsWith(`.${shared}`)) {
      const label = host.slice(0, -shared.length - 1).split('.').at(-1);
      const key = `${label}.${shared}`;
      // The longest shared suffix wins, so "my.canva.site" is itself a platform.
      if (SUBDOMAIN_HOSTS.has(key)) continue;
      return { ok: true, key, domain: key, page: false };
    }
  }
  return { ok: true, key: domain, domain, page: false };
}

/** Parses a key back, and rejects anything that isn't exactly a key. */
export function parseSiteKey(key: string): SiteKey | null {
  if (key.length > MAX_KEY_LENGTH) return null;
  const parsed = siteKey(`https://${key}`);
  return parsed.ok && parsed.key === key ? parsed : null;
}

function isPublicIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return false;
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  return !(a === 100 && b >= 64 && b <= 127);
}
