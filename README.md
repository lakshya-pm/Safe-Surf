# Safe Surf

**When someone gets scammed by a website, the next person sees a warning first.**

Safe Surf is a browser extension that does for websites what Truecaller does for phone calls. People report fake shops, phishing pages and scams. Once enough independent people agree, everyone else is stopped before the page opens.

![Demo: Asha reports a fake shop from the extension's menu, more people report it, and Ravi is stopped before the shop loads](docs/demo.gif)

The same 40 seconds as a sharper video: [download demo.mp4](docs/demo.mp4?raw=true) (under 1 MB)

> [!IMPORTANT]
> This page and the video describe **version 2**, a rewrite that lives on the [`community-protection`](../../tree/community-protection) branch. The files listed above, on `master`, are still the **original version from March 2025**. Version 2 has not been merged or published yet.

## What it does

- **Report a site in a few clicks.** There is no account. Only the site's name, the kind of problem and your optional note are sent.
- **Stops you before a dangerous site loads.** The browser blocks it before sending it a single request. Sites with some doubt get a banner instead.
- **Is hard to fool.** New installs and repeated reports from one network count for little. A sudden crowd of new reporters waits for a moderator.
- **Is fair to site owners.** Anyone can dispute a warning, and every moderator decision is public with its reason.
- **Keeps your browsing private.** Addresses are checked on your device against downloaded lists. They are never sent to the server. The live counts in the menu ask for a whole group of sites at once, so they don't reveal which one you're on.
- **Helps before anyone has reported a site.** It checks a public phishing list, flags addresses that imitate banks and well-known names, and blocks ads and trackers.

| A site other people reported | Suspicious reports waiting for a moderator |
| --- | --- |
| ![Full-page warning: 7 people reported this site, mostly as a fake shop](docs/images/warning.png) | ![Moderation page: eight reports from brand-new installs, with a reason box and two buttons](docs/images/moderation.png) |

## Try it on your computer

You need [Node](https://nodejs.org) 22.18 or later, and Chrome, Edge or Brave.

```bash
git clone -b community-protection https://github.com/lakshya-pm/Safe-Surf.git
cd Safe-Surf
npm install
npm run build
npm run demo
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Choose **Load unpacked** and pick the `dist` folder.
3. Visit the three sites the demo prints: one is blocked, one shows a banner, and one waits for a moderator.

## How a report becomes a warning

```mermaid
flowchart LR
    A[Someone reports a site] --> B[Server weighs who reported it]
    B -->|a few trusted people| C[Banner: be careful]
    B -->|more, on different networks| D[Blocked before it loads]
    B -->|new installs, a well-known site or a disagreement| E[A moderator decides]
    E --> D & F[Cleared, with a public reason]
```

Every browser downloads the list of warned sites every 30 minutes and does the blocking itself. The scoring rules are explained in [how it works](../../blob/community-protection/docs/how-it-works.md).

## How well it works

Measured on 23 December 2026. Each number comes from a script or test in this repository unless it says otherwise.

**Fake reporters needed to put a warning on an innocent site** (`npm run measure:attacks`)

| Who reports | For a "be careful" banner | To get it blocked |
| --- | --- | --- |
| Ordinary people, installed over two weeks ago | 3 | 6 |
| Fake installs made today, one network or many | not with 10,000 | not with 10,000 |
| Fake installs aged 30 days, one network | not with 10,000 | not with 10,000 |
| Fake installs aged 30 days, a different network each | 3 | 6 |
| The same, after two of their reports were rejected | not with 10,000 | not with 10,000 |

The fourth row is the real weak spot. [How it works](../../blob/community-protection/docs/how-it-works.md) explains it and what limits the damage.

**Look-alike check** (`npm run measure:lookalikes`)

| Addresses | Warned | Warned if the page also asks for a password |
| --- | --- | --- |
| 989,044 ordinary websites | 0.009% | 0.19% |
| 4,947 phishing addresses, used while tuning | 11.5% | 10.0% |
| 468,729 scam addresses, not used for tuning | 1.2% | 7.1% |

It is tuned to almost never raise a false alarm, so it catches only a small share. It is a backup for sites nobody has reported yet, not the main protection.

**Large lists.** In a one-off test with a list of 468,067 sites, all 20 sampled sites were stopped without receiving a request. The list was in force 3.5 seconds after the download began, and opening a page took 43 ms with and without it. The same check with the real phishing list on 24 December 2026 (391,432 addresses) also stopped 20 of 20.

## How it is built

| Part | What it is |
| --- | --- |
| [`extension/`](../../tree/community-protection/extension) | Manifest V3 extension in TypeScript, for Chrome, Edge and Brave |
| [`server/`](../../tree/community-protection/server) | Fastify and Postgres: the API, public site pages, disputes and moderation |
| [`shared/`](../../tree/community-protection/shared) | Code both sides must agree on, such as what counts as one site |
| [`scripts/`](../../tree/community-protection/scripts) | The demo, the measurements, and the filter list converter |
| [`tests/`](../../tree/community-protection/tests) | Unit and server tests, and tests that drive real browsers against a real server |

```bash
npm test            # unit and server tests
npm run test:e2e    # two people with separate browsers, reporting and being warned
npm run typecheck
```

More: [how it works](../../blob/community-protection/docs/how-it-works.md), [putting it online](../../blob/community-protection/docs/hosting.md), [store listing](../../blob/community-protection/docs/store-listing.md).

## The original version

The files on this branch are the first version of Safe Surf, from March 2025: a Chrome extension with ad and tracker blocking, a status badge on each page, and a small report server (Node, Express and MongoDB). To run it, load this folder in `chrome://extensions`, and start the server as described in [`server/README.md`](server/README.md). Without that server, reports aren't shared.

## Credits

Ad and tracker rules come from [EasyList and EasyPrivacy](https://easylist.to/), and keep their license ([details](../../blob/community-protection/extension/rules/README.md)). The phishing list is [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database). Well-known sites come from Google's Chrome UX Report through [crux-top-lists](https://github.com/zakird/crux-top-lists).
