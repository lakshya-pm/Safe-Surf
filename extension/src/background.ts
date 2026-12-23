import { withPageSignals } from '../../shared/lookalike.ts';
import { parseSiteKey } from '../../shared/site-key.ts';
import * as api from './lib/api.ts';
import { describeEntry, view, type SiteView } from './lib/assess.ts';
import { updateCommunity, updateFeed } from './lib/lists.ts';
import type { BannerContent, Reply, Request } from './lib/messages.ts';
import { applyBlocking, applyFeed, applyOnce, applySites } from './lib/rules.ts';
import { addToSession, change, read, readSession, write, type Settings } from './lib/store.ts';

const COMMUNITY_MINUTES = 30;
const FEED_MINUTES = 12 * 60;

// --- Lists ----------------------------------------------------------------

async function refreshLists(which: 'community' | 'feed' | 'both' = 'both') {
  await Promise.all([
    which !== 'feed' && updateCommunity().then((changed) => (changed ? applySites() : undefined)),
    which !== 'community' && updateFeed().then((changed) => (changed ? applyFeed() : undefined)),
  ]);
}

function schedule() {
  void chrome.alarms.create('community', { periodInMinutes: COMMUNITY_MINUTES, delayInMinutes: COMMUNITY_MINUTES });
  void chrome.alarms.create('feed', { periodInMinutes: FEED_MINUTES, delayInMinutes: FEED_MINUTES });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'community') void refreshLists('community');
  if (alarm.name === 'feed') void refreshLists('feed');
  if (alarm.name === 'outbox') void sendOutbox();
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  schedule();
  await chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: true });
  await chrome.action.setBadgeBackgroundColor({ color: '#dfeaec' });
  await chrome.action.setBadgeTextColor({ color: '#0c2b33' });
  await Promise.all([applyBlocking(), applySites()]);
  if (reason === 'install') await chrome.tabs.create({ url: chrome.runtime.getURL('pages/welcome.html') });
  await refreshLists();
});

chrome.runtime.onStartup.addListener(() => {
  schedule();
  void refreshLists();
  void sendOutbox();
});

// --- Looking at pages -------------------------------------------------------

type Mark = 'safe' | 'caution' | 'danger';

async function mark(tabId: number, state: Mark) {
  const path = { 16: `/icons/${state}-16.png`, 32: `/icons/${state}-32.png` };
  await chrome.action.setIcon({ tabId, path });
  // Leaving the text out hands the badge back to the browser's count of blocked
  // requests. An empty text would hide that count.
  await chrome.action.setBadgeText(state === 'safe' ? { tabId } : { tabId, text: '!' });
}

async function look(tabId: number, url: string) {
  const site = await view(url);
  if (!('key' in site)) return mark(tabId, 'safe');
  const { once, dismissed } = await readSession();
  const opened = once.includes(site.key);
  if (site.level === 'danger' && !opened) {
    // The browser's own rules normally stop the page first. This covers pages that
    // change address without loading, and pages restored from memory.
    await chrome.tabs.update(tabId, { url: `${chrome.runtime.getURL('pages/warning.html')}#${url}` });
    return;
  }
  await mark(tabId, site.level === 'clear' ? 'safe' : site.level);
  if (site.level !== 'clear' && !opened && !dismissed.includes(site.key)) await place(tabId, 'banner.js');
  else if (site.level === 'clear' && site.lookalike.level === 'look' && !site.trusted) await place(tabId, 'watch.js');
}

const place = (tabId: number, file: string) =>
  chrome.scripting.executeScript({ target: { tabId }, files: [file], injectImmediately: true }).catch(() => undefined);

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  // The tab can close or move on while this runs, which is fine.
  if ((info.url || info.status === 'loading') && tab.url?.startsWith('http')) void look(tabId, tab.url).catch(() => undefined);
});

/** Tabs whose page asked for a password on a borderline address. Kept in memory: losing it only loses a banner. */
const raised = new Map<number, { key: string; reasons: string[] }>();
chrome.tabs.onRemoved.addListener((tabId) => raised.delete(tabId));

async function bannerFor(tab: chrome.tabs.Tab): Promise<BannerContent | null> {
  const site = await view(tab.url!);
  if (!('key' in site)) return null;
  const extra = raised.get(tab.id!);
  if (extra?.key === site.key) return { key: site.key, title: 'This may be an imitation', reasons: extra.reasons };
  if (site.level === 'clear') return null;
  return { key: site.key, title: site.entry ? 'People have reported this site' : 'This may be an imitation', reasons: reasonsFor(site) };
}

const reasonsFor = (site: SiteView) => [
  ...(site.entry ? [describeEntry(site.entry)] : []),
  ...(site.entry?.disputed ? ['The owner disputes this.'] : []),
  ...(site.lookalike.level === 'suspicious' ? site.lookalike.reasons : []),
];

// --- Reports ----------------------------------------------------------------

let sending: Promise<void> | null = null;

/** Sends waiting reports in order. Whatever can't be sent now is tried again later. */
function sendOutbox(): Promise<void> {
  sending ??= drain().finally(() => (sending = null));
  return sending;
}

async function drain() {
  for (;;) {
    const item = (await read('outbox')).outbox[0];
    if (!item) {
      await chrome.alarms.clear('outbox');
      return;
    }
    let refusal: string | null = null;
    try {
      await api.send(item);
    } catch (error) {
      const permanent = error instanceof api.ServerRefused && error.status !== 429;
      if (!permanent) {
        await chrome.alarms.create('outbox', { periodInMinutes: 5 });
        return;
      }
      refusal = error.message;
    }
    // A newer report about the same site may have replaced this one meanwhile.
    await change('outbox', (outbox) => outbox.filter((other) => JSON.stringify(other) !== JSON.stringify(item)));
    if (item.action === 'report') {
      await change('mine', (mine) => {
        const own = mine[item.key];
        if (!own) return mine;
        return { ...mine, [item.key]: refusal ? { ...own, state: 'refused', message: refusal } : { kind: own.kind, category: own.category, state: 'sent' } };
      });
    }
  }
}

// --- Requests from pages ------------------------------------------------------

const requireSite = (key: string) => {
  if (!parseSiteKey(key)) throw new Error("That address can't be used.");
};

async function handle(request: Request, sender: chrome.runtime.MessageSender): Promise<unknown> {
  // Scripts on web pages share a process with the page, so they get the short list only.
  const fromPage = !sender.url?.startsWith(chrome.runtime.getURL(''));
  const tab = sender.tab;
  if (fromPage) {
    if (!tab?.id || !tab.url) return null;
    switch (request.type) {
      case 'banner': return bannerFor(tab);
      case 'banner-close': {
        const site = await view(tab.url);
        if ('key' in site) await addToSession('dismissed', site.key);
        return null;
      }
      case 'banner-trust': {
        const site = await view(tab.url);
        if ('key' in site) await trust(site.key);
        return mark(tab.id, 'safe');
      }
      case 'banner-leave':
        return chrome.tabs.goBack(tab.id).catch(() => chrome.tabs.update(tab.id!, { url: 'about:blank' }));
      case 'asks': {
        const site = await view(tab.url);
        if (!('key' in site)) return null;
        const assessment = withPageSignals(site.lookalike, { password: request.password === true, card: request.card === true });
        if (assessment.level !== 'suspicious' || (await readSession()).dismissed.includes(site.key)) return null;
        raised.set(tab.id, { key: site.key, reasons: assessment.reasons });
        await mark(tab.id, 'caution');
        return place(tab.id, 'banner.js');
      }
      default: throw new Error('Not allowed.');
    }
  }

  switch (request.type) {
    case 'report': {
      requireSite(request.key);
      if (!(await read('settings')).settings.community) throw new Error('Turn on community features first.');
      const { key, kind, category, note } = request;
      await change('mine', (mine) => ({ ...mine, [key]: { kind, category, state: 'waiting' } }));
      await change('outbox', (outbox) => [...outbox.filter((item) => item.key !== key), { action: 'report', key, kind, category, note }]);
      // Saying a site is fine also stops its warnings for this person.
      await change('trusted', (trusted) => [...trusted.filter((other) => other !== key), ...(kind === 'safe' ? [key] : [])]);
      await applySites();
      await sendOutbox();
      return (await read('mine')).mine[key];
    }
    case 'withdraw': {
      if ((await read('mine')).mine[request.key]?.kind === 'safe') await change('trusted', (trusted) => trusted.filter((key) => key !== request.key));
      await change('mine', ({ [request.key]: _gone, ...rest }) => rest);
      await change('outbox', (outbox) => [...outbox.filter((item) => item.key !== request.key), { action: 'withdraw', key: request.key }]);
      await applySites();
      return sendOutbox();
    }
    case 'open-anyway': {
      requireSite(request.key);
      const target = new URL(request.url);
      if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new Error("That address can't be opened.");
      if (request.always) await trust(request.key);
      else {
        await addToSession('once', request.key);
        await applyOnce();
      }
      return tab?.id ? chrome.tabs.update(tab.id, { url: target.href }) : null;
    }
    case 'untrust':
      await change('trusted', (trusted) => trusted.filter((key) => key !== request.key));
      return applySites();
    case 'pause':
      await change('paused', (paused) => (request.paused ? [...new Set([...paused, request.domain])] : paused.filter((domain) => domain !== request.domain)));
      return Promise.all([applySites(), applyBlocking()]);
    case 'settings': return saveSettings(request.changes);
    case 'refresh-lists': return refreshLists();
    case 'forget-me': {
      await api.forgetMe();
      await write({ token: null, mine: {}, outbox: [] });
      return applySites();
    }
    default: throw new Error('Unknown request.');
  }
}

async function trust(key: string) {
  await change('trusted', (trusted) => [...new Set([...trusted, key])]);
  await applySites();
}

async function saveSettings(changes: Partial<Settings>) {
  const before = (await read('settings')).settings;
  if (changes.server !== undefined && changes.server !== before.server) {
    // Identity and lists belong to one server.
    await write({ token: null, outbox: [] });
    await change('communityState', (state) => ({ ...state, etag: null }));
    await change('feedState', (state) => ({ ...state, etag: null }));
  }
  await change('settings', (settings) => ({ ...settings, ...changes }));
  await applyBlocking();
  if (changes.server !== undefined) await refreshLists();
}

chrome.runtime.onMessage.addListener((request: Request, sender, respond: (reply: Reply) => void) => {
  handle(request, sender).then(
    (value) => respond({ ok: true, value: value ?? null }),
    (error: unknown) => respond({ ok: false, message: error instanceof Error ? error.message : 'Something went wrong.' }),
  );
  return true;
});
