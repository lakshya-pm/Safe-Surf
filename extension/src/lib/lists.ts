import { parse } from 'tldts';
import { parseSiteKey } from '../../../shared/site-key.ts';
import { isCategory, type CommunityList, type ListEntry } from '../../../shared/types.ts';
import { read, write, type ListState } from './store.ts';

const FEED_CACHE = 'phishing-list';
const FEED_ENTRY = 'https://list.invalid/feed';

async function download(server: string, path: string, etag: string | null): Promise<Response | null> {
  const response = await fetch(server + path, {
    signal: AbortSignal.timeout(120_000), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    headers: etag ? { 'if-none-match': etag } : {},
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error(`The Safe Surf server answered ${response.status}.`);
  return response;
}

async function update(name: 'communityState' | 'feedState', path: string, save: (response: Response) => Promise<number>): Promise<boolean> {
  const { settings, [name]: before } = await read('settings', name);
  const state = before as ListState;
  try {
    const response = await download(settings.server, path, state.etag);
    const now = Date.now();
    if (!response) {
      await write({ [name]: { ...state, checkedAt: now, error: null } });
      return false;
    }
    const count = await save(response);
    await write({ [name]: { etag: response.headers.get('etag'), checkedAt: now, changedAt: now, count, error: null } });
    return true;
  } catch (error) {
    // The old list stays in force until a new one arrives in full.
    await write({ [name]: { ...state, error: error instanceof Error ? error.message : 'Unknown problem' } });
    return false;
  }
}

/** Returns true when the list changed. */
export const updateCommunity = () => update('communityState', '/v1/list/community', async (response) => {
  const { sites } = (await response.json()) as CommunityList;
  // The server is trusted to choose sites, not to send malformed rules.
  const valid = sites.filter((site): site is ListEntry =>
    typeof site?.key === 'string' && parseSiteKey(site.key) !== null && (site.status === 'caution' || site.status === 'danger') && isCategory(site.category) && Number.isInteger(site.reports));
  await write({ community: valid });
  return valid.length;
});

export const updateFeed = () => update('feedState', '/v1/list/feed', async (response) => {
  const hosts = (await response.text()).split('\n').filter((host) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host));
  const cache = await caches.open(FEED_CACHE);
  await cache.put(FEED_ENTRY, new Response(`\n${hosts.join('\n')}\n`));
  return hosts.length;
});

async function feedText(): Promise<string> {
  const stored = await (await caches.open(FEED_CACHE)).match(FEED_ENTRY);
  return stored ? stored.text() : '';
}

export const feedHosts = async (): Promise<string[]> => (await feedText()).split('\n').filter(Boolean);

/** True when the host, or a parent of it up to the registrable domain, is on the phishing list. */
export async function isOnFeed(host: string): Promise<boolean> {
  const text = await feedText();
  const domain = parse(host, { allowPrivateDomains: true }).domain ?? host;
  for (let name = host; ; name = name.slice(name.indexOf('.') + 1)) {
    if (text.includes(`\n${name}\n`)) return true;
    if (name === domain || !name.includes('.')) return false;
  }
}
