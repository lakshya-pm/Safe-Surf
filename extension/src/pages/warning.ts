import { CATEGORIES } from '../../../shared/types.ts';
import { describeEntry, view } from '../lib/assess.ts';
import { isOnFeed } from '../lib/lists.ts';
import { ask } from '../lib/messages.ts';
import { read } from '../lib/store.ts';
import { $, messageOf, paragraph } from './dom.ts';

// Everything in the address can be written by the site that was stopped, so
// it is only ever shown as text, and the lists are checked again here.
const url = location.href.slice(location.href.indexOf('#') + 1);

async function start() {
  // A page that loads this one in a frame could trick people into pressing its buttons.
  if (window.top !== window) return;
  const site = await view(url);
  const { settings } = await read('settings');
  $('main').hidden = false;
  if (!('key' in site)) return showClear('This page has no warning', '');

  $('site').textContent = site.key;
  const onFeed = await isOnFeed(site.host);
  if (site.level !== 'danger' && !onFeed) return showClear("This site isn't on the warning list", "That doesn't prove it is safe.");

  const { entry, own } = site;
  const reasons = [
    ...(entry ? [describeEntry(entry)] : []),
    ...(own?.kind === 'danger' ? [`You reported it: ${CATEGORIES[own.category ?? 'other'].toLowerCase()}.`] : []),
    ...(onFeed ? ['It is on a public list of phishing sites, which copy real websites to steal passwords and money.'] : []),
    ...(entry?.disputed ? ['The owner of this site disputes the warning. A moderator will look at it.'] : []),
  ];
  $('title').textContent = entry ? 'Other people warned about this site' : onFeed ? 'This is a known phishing site' : 'You reported this site';
  $('reasons').replaceChildren(...reasons.map(paragraph));
  $('help').hidden = !/^Asia\/(Kolkata|Calcutta)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
  $<HTMLAnchorElement>('dispute').href = `${settings.server}/dispute?u=${encodeURIComponent(site.key)}`;
  $('back').onclick = goBack;
  const open = (always: boolean) => async () => {
    try {
      await ask({ type: 'open-anyway', key: site.key, url, always });
    } catch (error) {
      $('problem').textContent = messageOf(error);
      $('problem').hidden = false;
    }
  };
  $('once').onclick = open(false);
  $('always').onclick = open(true);
  $('back').focus();
}

function showClear(title: string, text: string) {
  document.body.className = 'clear';
  $('title').textContent = title;
  $('reasons').replaceChildren(paragraph(text));
  $('help').hidden = true;
  document.querySelector('details')!.hidden = true;
  $('back').textContent = 'Go back';
  $('back').onclick = goBack;
}

function goBack() {
  if (history.length > 1) history.back();
  else void chrome.tabs.getCurrent().then((tab) => (tab?.id ? chrome.tabs.update(tab.id, { url: 'about:blank' }) : undefined));
}

void start();
