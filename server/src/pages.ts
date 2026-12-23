import { CATEGORIES, type Category } from '../../shared/types.ts';
import { LIMITS, type Community, type DisputeRow } from './community.ts';
import { html, type Html } from './html.ts';

const LOGO = html`<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#0a6e74" d="M32 3 57 12v19c0 15-10 25-25 30C17 56 7 46 7 31V12z"/><path fill="#fff" d="M13 37c6 0 7-9 14-13 7-3 14 0 16 6-4-2-8-1-9 2-2 4 3 8 10 7 3 0 5-1 7-2-2 7-8 12-19 17-9-4-16-9-19-17z"/></svg>`;

const MONTHS = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

export function page(title: string, body: Html): string {
  return html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><link rel="stylesheet" href="/style.css"></head><body>
<header><a class="brand" href="/">${LOGO}<span>Safe Surf</span></a><a href="/dispute">Dispute a warning</a><a href="/privacy">Privacy</a></header>
<main>${body}</main>
<footer>Warnings come from people's reports and a public phishing list. They can be wrong, and anyone can dispute them.</footer>
</body></html>`.text;
}

const lookupForm = (value = '') => html`<form class="lookup" action="/site" method="get">
  <div><label for="u">Check a website</label><input id="u" name="u" value="${value}" placeholder="example.com" autocapitalize="none" autocomplete="off" spellcheck="false" required></div>
  <button>Check</button></form>`;

export function home(totals: { listed: number; reports: number; decided: number }, feed: { size: number; name: string }): string {
  return page('Safe Surf: community warnings about bad websites', html`
<h1>When someone gets scammed by a website, the next person should see a warning.</h1>
<p>Safe Surf is a browser extension. You report a bad site in two clicks. Once enough independent people agree, everyone who opens it is stopped first. <a href="https://github.com/lakshya-pm/Safe-Surf">Get the extension</a></p>
${lookupForm()}
<table>
<tr><th scope="row">Sites with a community warning</th><td>${totals.listed.toLocaleString('en-IN')}</td></tr>
<tr><th scope="row">Reports people have made</th><td>${totals.reports.toLocaleString('en-IN')}</td></tr>
<tr><th scope="row">Sites decided by a moderator</th><td>${totals.decided.toLocaleString('en-IN')}</td></tr>
${feed.size > 0 && html`<tr><th scope="row">Phishing addresses from ${feed.name}</th><td>${feed.size.toLocaleString('en-IN')}</td></tr>`}
</table>
<h2>How a report becomes a warning</h2>
<p>One person can't list a site. New reporters count for little, several reports from one connection count for less than two people, and old reports fade. A sudden rush of new reporters, or a report about a well-known site, waits for a moderator.</p>
<h2>What it knows about you</h2>
<p>The list of bad sites is downloaded to your browser and checked there, so the sites you visit are never sent here. <a href="/privacy">Read exactly what is stored</a>.</p>`);
}

export function sitePage(key: string, site: Awaited<ReturnType<Community['site']>>, feedName: string): string {
  const { row, inFeed, decisions, disputed } = site;
  const status = row?.status ?? 'none';
  const category = row?.category ? CATEGORIES[row.category] : null;
  const reported = row?.reports ? `${people(row.reports)} reported it${category ? `, mostly as: ${category.toLowerCase()}` : ''}.` : '';
  const verdict =
    status === 'danger' ? html`<div class="verdict danger"><strong>Dangerous</strong><p>${row!.decision === 'listed' ? 'A moderator confirmed this site is dangerous.' : ''} ${reported}</p></div>`
    : inFeed ? html`<div class="verdict danger"><strong>Dangerous</strong><p>This address is on the ${feedName} public phishing list. ${reported}</p></div>`
    : status === 'caution' ? html`<div class="verdict caution"><strong>Be careful</strong><p>${reported}</p></div>`
    : status === 'review' ? html`<div class="verdict"><strong>Waiting for a moderator</strong><p>${reported} Nobody is being warned yet.</p></div>`
    : row?.decision === 'cleared' ? html`<div class="verdict calm"><strong>Cleared by a moderator</strong><p>Earlier reports about this site were checked and set aside.</p></div>`
    : html`<div class="verdict"><strong>No warning</strong><p>${row?.reports ? `${reported} That isn't enough to warn others.` : 'Nobody has reported this site.'} That doesn't prove it is safe.</p></div>`;
  return page(`${key} on Safe Surf`, html`
<h1 class="address">${key}</h1>
${verdict}
${disputed && html`<p class="notice">The owner of this domain disputes the warning. A moderator will look at it.</p>`}
${(status !== 'none' || inFeed) && html`<p><a href="/dispute?u=${encodeURIComponent(key)}">Is this wrong? Dispute it</a></p>`}
${decisions.length > 0 && html`<h2>Moderator decisions</h2><table>${decisions.map((decision) => html`<tr><td>${MONTHS.format(decision.decided_at)}</td><td>${decision.action === 'listed' ? 'Confirmed dangerous' : 'Cleared'}</td><td>${decision.reason}</td></tr>`)}</table>`}
<h2>Check another</h2>${lookupForm()}`);
}

export function message(title: string, text: string, value?: string): string {
  return page(title, html`<h1>${title}</h1><p>${text}</p>${value !== undefined && lookupForm(value)}`);
}

export function disputeForm(key: string, error?: string, text = ''): string {
  return page('Dispute a warning', html`<h1>Dispute a warning</h1>
<p>Tell us why Safe Surf is wrong about a site. You don't need an account and we don't ask for your email. You get a private link to follow the answer.</p>
${error && html`<p class="notice" role="alert">${error}</p>`}
<form method="post" action="/dispute">
<label for="site">Address shown in the warning</label><input id="site" name="site" value="${key}" autocapitalize="none" spellcheck="false" required>
<label for="message">Why is the warning wrong?</label><textarea id="message" name="message" minlength="20" maxlength="${LIMITS.disputeLength}" required>${text}</textarea>
<p class="soft">Only moderators read this. Leave out personal details.</p>
<button>Send dispute</button></form>`);
}

export function disputePage(ref: string, dispute: DisputeRow, canVerify: boolean, checked?: boolean): string {
  const state = { open: 'Waiting for a moderator', accepted: 'Accepted: the warning was removed', declined: 'Declined: the warning stays' }[dispute.state];
  return page('Your dispute', html`<h1>${state}</h1>
<p>Site: <span class="address">${dispute.site_key}</span></p>
${dispute.reply && html`<p class="notice">${dispute.reply}</p>`}
<p><strong>Save this page's address.</strong> It is the only way back to this dispute.</p>
${dispute.state === 'open' && canVerify && (dispute.verified_at
    ? html`<h2>Ownership confirmed</h2><p>Your dispute is at the front of the queue and the warning now says it is disputed.</p>`
    : html`<h2>Own this domain? Move to the front</h2>
<p>Add this TXT record to your domain's DNS settings, then press the button. DNS changes can take an hour to show up.</p>
<p class="notice"><code>safe-surf=${dispute.dns_token}</code></p>
${checked === false && html`<p role="alert">The record isn't visible yet. Try again later.</p>`}
<form method="post" action="/dispute/${ref}/verify"><button class="quiet">Check the record</button></form>`)}`);
}

export function login(failed: boolean): string {
  return page('Moderator sign-in', html`<h1>Moderator sign-in</h1>
${failed && html`<p class="notice" role="alert">That password is wrong.</p>`}
<form method="post" action="/moderate/login"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button>Sign in</button></form>`);
}

const HOLDS: Record<string, string> = {
  popular: 'This is a well-known site, so reports alone never list it.',
  'new-installs': 'Most of these reports come from brand-new installs. It may be a pile-on.',
  contested: 'Established people disagree about this site.',
};

export function moderate(queue: Awaited<ReturnType<Community['queue']>>): string {
  return page('Moderation', html`<h1>${queue.length ? `${queue.length} ${queue.length === 1 ? 'site needs' : 'sites need'} a decision` : 'Nothing is waiting'}</h1>
<p>Your reason is shown publicly. A decision also raises or lowers how much each reporter counts from now on.</p>
${queue.map(({ site, notes, disputes, inFeed }) => html`<section class="case">
<h2 class="address">${site.key}</h2>
<p>${people(site.reports)} reported it, ${people(site.safe_votes)} said it's fine. ${site.hold && HOLDS[site.hold]} ${inFeed && 'It is on the public phishing list.'}</p>
${notes.length > 0 && html`<table>${notes.map((note) => html`<tr><td>${CATEGORIES[note.category as Category]}</td><td>${note.note}</td></tr>`)}</table>`}
${disputes.map((dispute) => html`<p class="notice"><strong>${dispute.verified_at ? 'Dispute from the confirmed domain owner' : 'Dispute, ownership not confirmed'}</strong><br>${dispute.message}</p>`)}
${decisionForm(site.key)}</section>`)}
<h2>Decide about another site</h2>${decisionForm('')}
<form method="post" action="/moderate/logout"><button class="quiet">Sign out</button></form>`);
}

const decisionForm = (key: string) => {
  const id = key || 'other';
  return html`<form method="post" action="/moderate/decide">
${key ? html`<input type="hidden" name="site" value="${key}">` : html`<label for="site-other">Address</label><input id="site-other" name="site" placeholder="example.com" required>`}
<label for="reason-${id}">Reason</label><input id="reason-${id}" name="reason" maxlength="300" required>
<div class="actions"><button name="action" value="listed">Confirm dangerous</button><button class="quiet" name="action" value="cleared">Clear it</button></div></form>`;
};

export function privacy(feedName: string): string {
  return page('Privacy', html`<h1>What Safe Surf knows about you</h1>
<p>Safe Surf has no accounts, no analytics and no ads. It never sells or shares data.</p>
<h2>While you browse</h2>
<p>Your browser downloads the list of bad sites and compares addresses on your own device. The sites you visit are not sent to this server. Neither is anything you type.</p>
<h2>When you open the Safe Surf menu</h2>
<p>If you turned on community features, it asks for the latest report counts. It sends the first ${4} characters of a scrambled form of the site's name. About one in 65,000 website names share those characters, so the request doesn't say which site you are on.</p>
<h2>When you report a site</h2>
<p>These are sent and stored:</p>
<ul>
<li>The site, such as example.com. On shared services such as Google Forms it is that one page. The rest of the address is never sent.</li>
<li>The category you picked, and your note if you wrote one. Links, emails and long numbers are removed from notes. Only moderators see notes. They are erased after a decision, or after ${LIMITS.noteDays} days.</li>
<li>The hour you reported it.</li>
<li>A random code that belongs to your copy of the extension. It is created the first time you report something, and isn't connected to your name or browser account.</li>
<li>A one-way code made from your network and the site, used to notice many reports from one place. It is different for every site and is erased after ${LIMITS.networkTagDays} days. Your IP address itself is not stored.</li>
</ul>
<h2>When you dispute a warning</h2>
<p>Your message is stored and shown to moderators. No email address is needed.</p>
<h2>Deleting your data</h2>
<p>Settings has a "Delete my reports" button. It removes your random code and every report made with it from this server straight away.</p>
<h2>Other companies</h2>
<p>The hosting company that runs this server handles connections to it, including IP addresses. The phishing list comes from ${feedName}, and this server downloads it for everyone, so they never see you.</p>`);
}
