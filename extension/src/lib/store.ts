import type { Category, ListEntry, ReportKind } from '../../../shared/types.ts';

declare const DEFAULT_SERVER: string;

export type Settings = {
  /** Reporting and live counts. Off until the person agrees on the welcome page. */
  community: boolean;
  ads: boolean;
  trackers: boolean;
  lookalikes: boolean;
  server: string;
};

export type OwnReport = {
  kind: ReportKind;
  category: Category | null;
  /** waiting: not sent yet. sent: the server has it. refused: the server said no, see message. */
  state: 'waiting' | 'sent' | 'refused';
  message?: string;
};

export type OutboxItem =
  | { action: 'report'; key: string; kind: ReportKind; category: Category | null; note: string | null }
  | { action: 'withdraw'; key: string };

export type ListState = { etag: string | null; checkedAt: number | null; changedAt: number | null; count: number; error: string | null };
const emptyList: ListState = { etag: null, checkedAt: null, changedAt: null, count: 0, error: null };

type Stored = {
  settings: Settings;
  community: ListEntry[];
  communityState: ListState;
  feedState: ListState;
  mine: Record<string, OwnReport>;
  trusted: string[];
  paused: string[];
  outbox: OutboxItem[];
  token: string | null;
};

const DEFAULTS: Stored = {
  settings: { community: false, ads: true, trackers: true, lookalikes: true, server: DEFAULT_SERVER },
  community: [], communityState: emptyList, feedState: emptyList, mine: {}, trusted: [], paused: [], outbox: [], token: null,
};

export async function read<K extends keyof Stored>(...keys: K[]): Promise<Pick<Stored, K>> {
  const found = await chrome.storage.local.get(keys);
  const result = {} as Pick<Stored, K>;
  for (const key of keys) {
    const value = found[key] as Stored[K] | undefined;
    result[key] = key === 'settings' ? ({ ...DEFAULTS.settings, ...(value as Settings | undefined) } as Stored[K]) : (value ?? DEFAULTS[key]);
  }
  return result;
}

export const write = (values: Partial<Stored>): Promise<void> => chrome.storage.local.set(values);

let queue: Promise<unknown> = Promise.resolve();

/** Read-change-write that can't interleave with another one in the same context. */
export function change<K extends keyof Stored>(key: K, edit: (value: Stored[K]) => Stored[K]): Promise<Stored[K]> {
  const next = queue.then(async () => {
    const value = edit((await read(key))[key]);
    await write({ [key]: value } as Partial<Stored>);
    return value;
  });
  queue = next.catch(() => undefined);
  return next;
}

/** Forgotten when the browser closes: sites opened anyway, and banners closed. */
type SessionStored = { once: string[]; dismissed: string[] };

export async function readSession(): Promise<SessionStored> {
  const found = await chrome.storage.session.get(['once', 'dismissed']);
  return { once: (found['once'] as string[] | undefined) ?? [], dismissed: (found['dismissed'] as string[] | undefined) ?? [] };
}

export async function addToSession(key: keyof SessionStored, value: string): Promise<string[]> {
  const current = (await readSession())[key];
  const next = current.includes(value) ? current : [...current, value];
  await chrome.storage.session.set({ [key]: next });
  return next;
}
