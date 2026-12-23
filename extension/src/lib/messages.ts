import type { Category, ReportKind } from '../../../shared/types.ts';
import type { Settings } from './store.ts';

/** Everything pages may ask the background worker to do. */
export type Request =
  | { type: 'report'; key: string; kind: ReportKind; category: Category | null; note: string | null }
  | { type: 'withdraw'; key: string }
  | { type: 'open-anyway'; key: string; url: string; always: boolean }
  | { type: 'untrust'; key: string }
  | { type: 'pause'; domain: string; paused: boolean }
  | { type: 'settings'; changes: Partial<Settings> }
  | { type: 'refresh-lists' }
  | { type: 'forget-me' }
  // From the scripts placed on questionable pages. They may only ask about their own tab.
  | { type: 'banner' }
  | { type: 'banner-close' }
  | { type: 'banner-trust' }
  | { type: 'banner-leave' }
  | { type: 'asks'; password: boolean; card: boolean };

export type Reply<T = unknown> = { ok: true; value: T } | { ok: false; message: string };

export type BannerContent = { key: string; title: string; reasons: string[] };

export async function ask<T = unknown>(request: Request): Promise<T> {
  const reply = await chrome.runtime.sendMessage<Request, Reply<T>>(request);
  if (!reply.ok) throw new Error(reply.message);
  return reply.value;
}
