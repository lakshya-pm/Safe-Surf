# Safe Surf

**When someone gets scammed by a website, the next person sees a warning first.**

Safe Surf is a browser extension that works like a spam-call blocker for websites. People report fake shops, phishing pages and scams. Once enough independent people agree, everyone else is stopped before the page opens.

![A full-page warning: other people warned about this site, 12 people reported it](docs/images/warning.png)

- **Report a site in a few clicks**, with no account.
- **Be stopped before the site loads.** The browser blocks it before sending a single request.
- **Hard to fake.** New, repeated and same-network reports count for little, and suspicious crowds wait for a moderator.
- **Fair to site owners.** Anyone can dispute a warning, and every moderator decision is public with its reason.
- **Private.** The sites you visit are checked on your device and never sent to the server.
- It also checks a public phishing list, flags addresses that imitate banks and well-known names, and blocks ads and trackers.

![The menu: reporting a site, a site to be careful with, and a dangerous site](docs/images/menu.png)

## Try it

You need Node 22.18 or later.

```bash
npm install
npm run build
npm run demo
```

Then open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the `dist` folder. The demo prints three example sites to visit: one blocked, one with a banner and one waiting for a moderator.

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

The fourth row is the real weak spot. [How it works](docs/how-it-works.md) explains it and what limits the damage.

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
| [`extension/`](extension) | Manifest V3 extension in TypeScript, for Chrome, Edge and Brave |
| [`server/`](server) | Fastify and Postgres: the API, public site pages, disputes and moderation |
| [`shared/`](shared) | Code both sides must agree on, such as what counts as one site |
| [`scripts/`](scripts) | The demo, the measurements, and the filter list converter |
| [`tests/`](tests) | Unit and server tests, and tests that drive real browsers against a real server |

```bash
npm test            # unit and server tests
npm run test:e2e    # two people with separate browsers, reporting and being warned
npm run typecheck
```

More: [how it works](docs/how-it-works.md), [putting it online](docs/hosting.md), [store listing](docs/store-listing.md).

## Versions

Version 2 is a rewrite. The original version from March 2025 is kept unchanged in this repository's history: [browse it here](../../tree/7fd3e13662df74ea6275edd302999a404eeb41b6).

## Credits

Ad and tracker rules come from [EasyList and EasyPrivacy](https://easylist.to/), and keep their license ([details](extension/rules/README.md)). The phishing list is [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database). Well-known sites come from Google's Chrome UX Report through [crux-top-lists](https://github.com/zakird/crux-top-lists).
