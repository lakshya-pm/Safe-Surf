import { CATEGORIES, type MyReport } from '../../../shared/types.ts';
import { myReports } from '../lib/api.ts';
import { ask } from '../lib/messages.ts';
import { read, type ListState, type OwnReport, type Settings } from '../lib/store.ts';
import { $, ago, messageOf } from './dom.ts';

type Switch = Exclude<keyof Settings, 'server'>;
const switches = [...document.querySelectorAll<HTMLInputElement>('[data-setting]')];
for (const input of switches) {
  input.onchange = () => void ask({ type: 'settings', changes: { [input.dataset['setting'] as Switch]: input.checked } });
}

function item(title: string, detail: string, action: string, work: () => Promise<unknown>): HTMLLIElement {
  const row = document.createElement('li');
  const text = document.createElement('div');
  const name = Object.assign(document.createElement('strong'), { className: 'address', textContent: title });
  text.append(name);
  if (detail) text.append(document.createElement('br'), Object.assign(document.createElement('span'), { className: 'soft', textContent: detail }));
  const button = Object.assign(document.createElement('button'), { className: 'link', textContent: action, ariaLabel: `${action}: ${title}` });
  button.onclick = async () => {
    button.disabled = true;
    await work();
    await render();
  };
  row.append(text, button);
  return row;
}

function outcomeOf(own: OwnReport, onServer: MyReport | undefined): string {
  const said = own.kind === 'danger' ? CATEGORIES[own.category ?? 'other'] : 'You said it is fine';
  const state = own.state === 'waiting' ? 'Waiting to be sent' : own.state === 'refused' ? own.message
    : onServer?.outcome === 'upheld' ? 'A moderator agreed with you' : onServer?.outcome === 'rejected' ? 'A moderator disagreed' : 'Sent';
  return `${said}. ${state}.`;
}

const describeList = (name: string, state: ListState) =>
  `${name}: ${state.count.toLocaleString()} ${state.count === 1 ? 'site' : 'sites'}, checked ${ago(state.checkedAt)}.${state.error ? ` Last try failed: ${state.error}` : ''}`;

async function render() {
  const { settings, mine, trusted, communityState, feedState } = await read('settings', 'mine', 'trusted', 'communityState', 'feedState');
  for (const input of switches) input.checked = settings[input.dataset['setting'] as Switch];
  $('community-state').textContent = describeList('Community warnings', communityState);
  $('feed-state').textContent = describeList('Public phishing list', feedState);
  $<HTMLInputElement>('server').value = settings.server;

  const keys = Object.keys(mine);
  const show = (onServer: MyReport[]) => $('reports').replaceChildren(...keys.map((key) =>
    item(key, outcomeOf(mine[key]!, onServer.find((report) => report.key === key)), 'Take it back', () => ask({ type: 'withdraw', key }))));
  $('no-reports').hidden = keys.length > 0;
  $('forget').hidden = keys.length === 0;
  show([]);
  $('no-trusted').hidden = trusted.length > 0;
  $('trusted').replaceChildren(...trusted.map((key) => item(key, '', 'Stop trusting', () => ask({ type: 'untrust', key }))));
  // Decisions are extra: the page is complete without the server.
  if (keys.length) await myReports().then(show, () => undefined);
}

$('refresh').onclick = async () => {
  $<HTMLButtonElement>('refresh').disabled = true;
  await ask({ type: 'refresh-lists' });
  $<HTMLButtonElement>('refresh').disabled = false;
  await render();
};

$('forget').onclick = async () => {
  try {
    await ask({ type: 'forget-me' });
    $('forgotten').textContent = 'Your reports were deleted from this browser and the server.';
  } catch (error) {
    $('forgotten').textContent = `Nothing was deleted. ${messageOf(error)}`;
  }
  await render();
};

$<HTMLFormElement>('server-form').onsubmit = async (event) => {
  event.preventDefault();
  const url = new URL($<HTMLInputElement>('server').value);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !local) {
    $('server-state').textContent = 'The address must start with https://';
    return;
  }
  $('server-state').textContent = 'Checking';
  try {
    const response = await fetch(`${url.origin}/health`, { signal: AbortSignal.timeout(70_000) });
    if (!response.ok || ((await response.json()) as { ok?: boolean }).ok !== true) throw new Error();
  } catch {
    $('server-state').textContent = 'No Safe Surf server answered there. Nothing was changed.';
    return;
  }
  await ask({ type: 'settings', changes: { server: url.origin } });
  $('server-state').textContent = 'Saved.';
  await render();
};

await render();
