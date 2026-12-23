import { HASH_PREFIX_LENGTH, sha256Hex, solveWork } from '../../../shared/hash.ts';
import type { MyReport, SiteSummary } from '../../../shared/types.ts';
import { read, write, type OutboxItem } from './store.ts';

/** The server answered and said no. Trying the same thing again won't help. */
export class ServerRefused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { settings } = await read('settings');
  const response = await fetch(settings.server + path, {
    // Free hosting can take up to a minute to wake up.
    signal: AbortSignal.timeout(70_000), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...init,
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers },
  });
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
  if (response.ok && body) return body;
  if (response.status >= 500 || !body) throw new Error('The Safe Surf server is having trouble.');
  throw new ServerRefused(response.status, body.message ?? 'The Safe Surf server refused the request.');
}

/** Live counts for a site, asked for by the first characters of its hash only. */
export async function liveSummary(key: string): Promise<SiteSummary | null> {
  const hash = sha256Hex(key);
  const { sites } = await call<{ sites: SiteSummary[] }>(`/v1/range/${hash.slice(0, HASH_PREFIX_LENGTH)}`);
  return sites.find((site) => site.hash === hash) ?? null;
}

/** An install only gets an identity once it has something to report. */
async function token(): Promise<string> {
  const stored = (await read('token')).token;
  if (stored) return stored;
  const { challenge, bits } = await call<{ challenge: string; bits: number }>('/v1/challenge');
  const nonce = await solveWork(challenge, bits);
  const created = await call<{ token: string }>('/v1/installs', { method: 'POST', body: JSON.stringify({ challenge, nonce }) });
  await write({ token: created.token });
  return created.token;
}

async function signed<T>(path: string, init: RequestInit): Promise<T> {
  const attempt = async () => call<T>(path, { ...init, headers: { authorization: `Bearer ${await token()}` } });
  try {
    return await attempt();
  } catch (error) {
    if (!(error instanceof ServerRefused) || error.status !== 401) throw error;
    await write({ token: null });
    return attempt();
  }
}

export function send(item: OutboxItem): Promise<unknown> {
  if (item.action === 'withdraw') return signed(`/v1/reports?site=${encodeURIComponent(item.key)}`, { method: 'DELETE' });
  const { key, kind, category, note } = item;
  return signed('/v1/reports', { method: 'PUT', body: JSON.stringify({ site: key, kind, category, note }) });
}

export async function myReports(): Promise<MyReport[]> {
  if (!(await read('token')).token) return [];
  return (await signed<{ reports: MyReport[] }>('/v1/me/reports', {})).reports;
}

export async function forgetMe(): Promise<void> {
  const stored = (await read('token')).token;
  if (!stored) return;
  try {
    await call('/v1/me', { method: 'DELETE', headers: { authorization: `Bearer ${stored}` } });
  } catch (error) {
    // Already gone on the server, which is what was asked for.
    if (!(error instanceof ServerRefused) || error.status !== 401) throw error;
  }
}
