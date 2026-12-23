import { ask, type BannerContent } from './lib/messages.ts';

const HOST_ID = 'safe-surf-banner';

const STYLE = `
:host { all: initial; position: fixed; inset: 0 0 auto; z-index: 2147483647; display: block; }
section { background: #fff4d6; color: #33240a; border-bottom: 3px solid #b87900; font: 15px/1.45 system-ui, sans-serif; padding: 12px 20px;
  display: flex; flex-wrap: wrap; gap: 10px 24px; align-items: center; box-shadow: 0 6px 24px #0003; }
div { flex: 1 1 340px; }
strong { font-size: 16px; }
p { margin: 2px 0 0; }
nav { display: flex; flex-wrap: wrap; gap: 8px; }
button { font: 600 14px system-ui, sans-serif; border: 1px solid #7a5200; border-radius: 6px; padding: 8px 14px; background: transparent; color: #33240a; cursor: pointer; }
button.main { background: #33240a; color: #fff; border-color: #33240a; }
button:focus-visible { outline: 3px solid #0a6e74; outline-offset: 2px; }`;

function show(content: BannerContent) {
  document.getElementById(HOST_ID)?.remove();
  const host = document.createElement('div');
  host.id = HOST_ID;
  // Closed, so the page can't read or press anything inside.
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  const bar = document.createElement('section');
  bar.setAttribute('role', 'alert');
  const text = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = `Be careful with ${content.key}. ${content.title}.`;
  text.append(title, ...content.reasons.map((reason) => {
    const line = document.createElement('p');
    line.textContent = reason;
    return line;
  }));
  const actions = document.createElement('nav');
  const button = (label: string, className: string, action: 'banner-leave' | 'banner-close' | 'banner-trust') => {
    const element = document.createElement('button');
    element.textContent = label;
    element.className = className;
    element.addEventListener('click', (event) => {
      // Pages can fake clicks. Only a real one counts.
      if (!event.isTrusted) return;
      if (action !== 'banner-leave') host.remove();
      void ask({ type: action });
    });
    return element;
  };
  actions.append(button('Leave this site', 'main', 'banner-leave'), button('Close', '', 'banner-close'), button('I trust it', '', 'banner-trust'));
  bar.append(text, actions);
  root.append(style, bar);
  document.documentElement.append(host);
}

void ask<BannerContent | null>({ type: 'banner' }).then((content) => {
  if (content) show(content);
});
