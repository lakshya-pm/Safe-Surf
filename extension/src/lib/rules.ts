import { parseSiteKey } from '../../../shared/site-key.ts';
import { feedHosts } from './lists.ts';
import { DYNAMIC, PRIORITY, SESSION } from './rule-ids.ts';
import { read, readSession } from './store.ts';

type Rule = chrome.declarativeNetRequest.Rule;
const dnr = chrome.declarativeNetRequest;

const PAGE = ['main_frame'] as `${chrome.declarativeNetRequest.ResourceType}`[] as chrome.declarativeNetRequest.ResourceType[];
const PARTS = [
  'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'media', 'websocket', 'other',
] as `${chrome.declarativeNetRequest.ResourceType}`[] as chrome.declarativeNetRequest.ResourceType[];

/** Browsers allow 1,000 pattern rules. Page-level warnings share them with page-level permissions. */
const MAX_PAGE_RULES = 900;

const type = (name: `${chrome.declarativeNetRequest.RuleActionType}`) => name as chrome.declarativeNetRequest.RuleActionType;
/** The address goes after "#", so the browser passes it on untouched and it is never sent anywhere. */
const toWarning = { type: type('redirect'), redirect: { regexSubstitution: `${chrome.runtime.getURL('pages/warning.html')}#\\0` } };

/** Matches the page, anything under it, and any query, but not a longer name that starts the same. */
export const pagePattern = (key: string): string => `^https?://(?:www\\.)?${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[/?#].*)?$`;

function split(keys: string[]): { sites: string[]; pages: string[] } {
  const sites: string[] = [];
  const pages: string[] = [];
  for (const key of keys) {
    const parsed = parseSiteKey(key);
    if (parsed) (parsed.page ? pages : sites).push(key);
  }
  return { sites, pages };
}

const warnRule = (id: number, requestDomains: string[]): Rule => ({
  id, priority: PRIORITY.threat, action: toWarning, condition: { regexFilter: '^https?://.*', requestDomains, resourceTypes: PAGE },
});
const partsRule = (id: number, requestDomains: string[]): Rule => ({
  id, priority: PRIORITY.threat, action: { type: type('block') }, condition: { requestDomains, resourceTypes: PARTS },
});

/** Loaded separately because it is large and changes once a day. */
export async function applyFeed(): Promise<void> {
  const hosts = await feedHosts();
  await dnr.updateDynamicRules({
    removeRuleIds: [DYNAMIC.feedPage, DYNAMIC.feedParts],
    addRules: hosts.length ? [warnRule(DYNAMIC.feedPage, hosts), partsRule(DYNAMIC.feedParts, hosts)] : [],
  });
}

/** Rebuilds the rules for community warnings, the person's own reports, trusted sites and paused sites. */
export function applySites(): Promise<void> {
  // One at a time, because each run replaces the rules the previous one made.
  const next = running.then(rebuildSites);
  running = next.catch(() => undefined);
  return next;
}

let running: Promise<void> = Promise.resolve();

async function rebuildSites(): Promise<void> {
  const { community, mine, trusted, paused } = await read('community', 'mine', 'trusted', 'paused');
  const own = Object.entries(mine).filter(([, report]) => report.kind === 'danger').map(([key]) => key);
  const danger = split([...new Set([...own, ...community.filter((site) => site.status === 'danger').map((site) => site.key)])]);
  const allowed = split(trusted);

  const rules: Rule[] = [];
  if (danger.sites.length) rules.push(warnRule(DYNAMIC.sitePage, danger.sites), partsRule(DYNAMIC.siteParts, danger.sites));
  if (allowed.sites.length) {
    rules.push(
      { id: DYNAMIC.trustedPage, priority: PRIORITY.allow, action: { type: type('allowAllRequests') }, condition: { requestDomains: allowed.sites, resourceTypes: PAGE } },
      { id: DYNAMIC.trustedParts, priority: PRIORITY.allow, action: { type: type('allow') }, condition: { requestDomains: allowed.sites, resourceTypes: PARTS } },
    );
  }
  if (paused.length) {
    rules.push({ id: DYNAMIC.paused, priority: PRIORITY.pause, action: { type: type('allowAllRequests') }, condition: { requestDomains: paused, resourceTypes: PAGE } });
  }
  let id: number = DYNAMIC.pages;
  for (const key of [...allowed.pages, ...danger.pages].slice(0, MAX_PAGE_RULES)) {
    const condition = { regexFilter: pagePattern(key), isUrlFilterCaseSensitive: true, resourceTypes: PAGE };
    if (!(await dnr.isRegexSupported({ regex: condition.regexFilter, isCaseSensitive: true })).isSupported) continue;
    rules.push(allowed.pages.includes(key)
      ? { id: id++, priority: PRIORITY.allow, action: { type: type('allow') }, condition }
      : { id: id++, priority: PRIORITY.threat, action: toWarning, condition });
  }
  const old = (await dnr.getDynamicRules()).map((rule) => rule.id).filter((ruleId) => ruleId !== DYNAMIC.feedPage && ruleId !== DYNAMIC.feedParts);
  await dnr.updateDynamicRules({ removeRuleIds: old, addRules: rules });
}

/** Lets through what the person chose to open anyway, until the browser closes. */
export async function applyOnce(): Promise<void> {
  const { sites, pages } = split((await readSession()).once);
  const rules: Rule[] = pages.map((key, index) => ({
    id: SESSION.oncePages + index, priority: PRIORITY.allow, action: { type: type('allow') },
    condition: { regexFilter: pagePattern(key), isUrlFilterCaseSensitive: true, resourceTypes: PAGE },
  }));
  if (sites.length) {
    rules.push(
      { id: SESSION.onceSites, priority: PRIORITY.allow, action: { type: type('allowAllRequests') }, condition: { requestDomains: sites, resourceTypes: PAGE } },
    );
  }
  await dnr.updateSessionRules({ removeRuleIds: (await dnr.getSessionRules()).map((rule) => rule.id), addRules: rules });
}

/** Turns the ad and tracker lists on or off, and the style sheet that hides empty ad boxes. */
export async function applyBlocking(): Promise<void> {
  const { settings, paused } = await read('settings', 'paused');
  const lists = { ads: settings.ads, trackers: settings.trackers };
  const ids = Object.keys(lists) as (keyof typeof lists)[];
  await dnr.updateEnabledRulesets({ enableRulesetIds: ids.filter((id) => lists[id]), disableRulesetIds: ids.filter((id) => !lists[id]) });
  const script = 'hide-ads';
  if ((await chrome.scripting.getRegisteredContentScripts({ ids: [script] })).length) await chrome.scripting.unregisterContentScripts({ ids: [script] });
  if (!settings.ads) return;
  await chrome.scripting.registerContentScripts([{
    id: script, css: ['hide-ads.css'], matches: ['http://*/*', 'https://*/*'], runAt: 'document_start',
    ...(paused.length && { excludeMatches: paused.flatMap((domain) => [`*://${domain}/*`, `*://*.${domain}/*`]) }),
  }]);
}
