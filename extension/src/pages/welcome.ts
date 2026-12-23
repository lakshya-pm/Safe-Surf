import { ask } from '../lib/messages.ts';
import { read } from '../lib/store.ts';
import { $ } from './dom.ts';

const { settings } = await read('settings');
$<HTMLAnchorElement>('privacy').href = `${settings.server}/privacy`;

function finish(text: string) {
  $('done').textContent = text;
  $('done').hidden = false;
}
$('agree').onclick = async () => {
  await ask({ type: 'settings', changes: { community: true } });
  finish('Community reporting is on. Click the Safe Surf icon in the toolbar to report a site.');
};
$('skip').onclick = async () => {
  await ask({ type: 'settings', changes: { community: false } });
  finish('Community reporting is off. You can turn it on in Settings, and you still get warnings.');
};
