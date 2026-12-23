import { CATEGORIES, type Category, type SiteSummary } from '../../../shared/types.ts';
import { liveSummary } from '../lib/api.ts';
import { countPeople, describeEntry, view, type SiteView } from '../lib/assess.ts';
import { isOnFeed } from '../lib/lists.ts';
import { ask } from '../lib/messages.ts';
import { FIRST_ALLOW_ID } from '../lib/rule-ids.ts';
import { read } from '../lib/store.ts';
import { $, ago, messageOf, paragraph } from './dom.ts';

const UNSUPPORTED = {
  unsupported: ['Nothing to check here', 'Safe Surf works on public websites.'],
  platform: ['Shared website', 'Many people publish here, so Safe Surf warns about single pages, not the whole site.'],
  profile: ['Social network', "Reports here would be about a person. Use the site's own report button."],
} as const;

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const address = warningTarget(tab?.url) ?? tab?.url ?? '';

/** On our own warning page, the menu is about the site that was stopped. */
function warningTarget(url: string | undefined): string | null {
  const prefix = `${chrome.runtime.getURL('pages/warning.html')}#`;
  return url?.startsWith(prefix) ? url.slice(prefix.length) : null;
}

function showVerdict(tone: 'danger' | 'caution' | 'plain', title: string, reasons: string[]) {
  $('verdict').className = `verdict ${tone}`;
  $('title').textContent = title;
  $('reasons').replaceChildren(...reasons.map(paragraph));
}

function describe(site: SiteView, onFeed: boolean): void {
  const own = site.own?.kind === 'danger' ? ['You reported this site.'] : [];
  const community = site.entry ? [describeEntry(site.entry), ...(site.entry.disputed ? ['The owner disputes this.'] : [])] : [];
  const listed = onFeed ? ['It is on a public list of phishing sites.'] : [];
  if (site.trusted) return showVerdict('plain', 'You trust this site', site.entry || onFeed ? ['Warnings are off for it.', ...community, ...listed] : []);
  if (site.level === 'danger' || onFeed) return showVerdict('danger', 'Dangerous', [...own, ...community, ...listed]);
  if (site.level === 'caution') return showVerdict('caution', 'Be careful', [...community, ...(site.lookalike.level === 'suspicious' ? site.lookalike.reasons : [])]);
  showVerdict('plain', 'No warnings', ["That doesn't prove it is safe."]);
}

function describeLive(site: SiteView, live: SiteSummary | null) {
  if (site.entry) return '';
  if (!live || live.reports === 0) return 'Nobody has reported this site.';
  if (live.status === 'review') return `${countPeople(live.reports)} reported this site. A moderator will look at it.`;
  return `${countPeople(live.reports)} reported this site. That isn't enough to warn others yet.`;
}

const OWN_STATE = { waiting: 'It will be sent when the server can be reached.', sent: '', refused: '' };

async function render() {
  const site = await view(address);
  const { settings, communityState, paused } = await read('settings', 'communityState', 'paused');
  $('fresh').textContent = communityState.checkedAt ? `List checked ${ago(communityState.checkedAt)}` : 'Community list not downloaded yet';

  if (!('key' in site)) {
    const [title, text] = UNSUPPORTED[site.reason];
    showVerdict('plain', title, [text]);
    $('community').hidden = true;
    $('blocking').hidden = true;
    return;
  }

  $('host').textContent = site.key;
  $('sends').textContent = site.key;
  describe(site, await isOnFeed(site.host));

  $('invite').hidden = settings.community;
  $('own').hidden = !settings.community || !site.own;
  $('choices').hidden = !settings.community || Boolean(site.own) || !$('form').hidden;
  $('fine').hidden = site.trusted;
  if (site.own) {
    const said = site.own.kind === 'danger' ? `You reported it: ${CATEGORIES[site.own.category ?? 'other'].toLowerCase()}.` : 'You said this site is fine.';
    $('own-text').textContent = [said, OWN_STATE[site.own.state], site.own.state === 'refused' ? site.own.message : ''].filter(Boolean).join(' ');
  }

  const on = settings.ads || settings.trackers;
  $('blocking').hidden = !on;
  $<HTMLInputElement>('block').checked = !paused.includes(site.domain);
  if (on) await showBlocked(paused.includes(site.domain));

  $('block').onchange = async () => {
    await ask({ type: 'pause', domain: site.domain, paused: !$<HTMLInputElement>('block').checked });
    if (tab?.id) await chrome.tabs.reload(tab.id);
    await render();
  };
  $('report').onclick = () => openForm(true);
  $('cancel').onclick = () => openForm(false);
  $('fine').onclick = () => submit(site.key, 'safe', null, null);
  $('withdraw').onclick = () => attempt(() => ask({ type: 'withdraw', key: site.key }));
  $<HTMLFormElement>('form').onsubmit = (event) => {
    event.preventDefault();
    const category = new FormData(event.target as HTMLFormElement).get('category') as Category;
    void submit(site.key, 'danger', category, $<HTMLTextAreaElement>('note').value.trim() || null);
  };
  return site;
}

function openForm(open: boolean) {
  $('form').hidden = !open;
  $('choices').hidden = open;
  // Browsers cut menus off at 600 pixels, and the form needs the room.
  $('blocking').classList.toggle('away', open);
  if (open) $('categories').querySelector('input')?.focus();
}

async function submit(key: string, kind: 'danger' | 'safe', category: Category | null, note: string | null) {
  openForm(false);
  await attempt(() => ask({ type: 'report', key, kind, category, note }));
}

async function attempt(work: () => Promise<unknown>) {
  $('problem').hidden = true;
  const buttons = document.querySelectorAll('button');
  buttons.forEach((button) => (button.disabled = true));
  $('live').textContent = 'Sending';
  try {
    await work();
  } catch (error) {
    $('problem').textContent = messageOf(error);
    $('problem').hidden = false;
  }
  buttons.forEach((button) => (button.disabled = false));
  await start();
}

/** Counts come from the browser itself, for this tab only. */
async function showBlocked(isPaused: boolean) {
  if (isPaused) {
    $('blocked').textContent = 'Ad and tracker blocking is off here';
    $('blocked-detail').textContent = '';
    return;
  }
  const matched = tab?.id ? await chrome.declarativeNetRequest.getMatchedRules({ tabId: tab.id }).catch(() => null) : null;
  if (!matched) return;
  const count = (list: string) => matched.rulesMatchedInfo.filter(({ rule }) => rule.rulesetId === list && rule.ruleId < FIRST_ALLOW_ID).length;
  const [ads, trackers] = [count('ads'), count('trackers')];
  $('blocked').textContent = `${ads + trackers} blocked on this page`;
  $('blocked-detail').textContent = ads + trackers ? `${ads} for ads, ${trackers} for tracking` : '';
}

async function start() {
  const site = await render();
  $('live').textContent = '';
  if (!site) return;
  const { settings } = await read('settings');
  if (!settings.community) return;
  try {
    $('live').textContent = describeLive(site, await liveSummary(site.key));
  } catch {
    $('live').textContent = "Can't reach the server for live counts. Downloaded warnings still work.";
  }
}

for (const [value, label] of Object.entries(CATEGORIES)) {
  const row = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'category', value, required: true });
  row.append(input, label);
  $('categories').append(row);
}
$('join').onclick = () => void chrome.tabs.create({ url: chrome.runtime.getURL('pages/welcome.html') });
$('settings').onclick = () => void chrome.runtime.openOptionsPage();
await start();
