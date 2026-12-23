# How Safe Surf works

## The path of a report

1. You press "Report this site". The extension reduces the address to a **site key**: `example.com`, or one page such as `docs.google.com/forms/d/e/ID` on services where anyone can publish.
2. The first report creates an anonymous install. The browser solves a small puzzle (about a million hashes) so that creating installs in bulk costs computing time.
3. The server stores the report, recalculates the site's score in the same transaction, and updates its status.
4. Every extension downloads the list of warned sites every 30 minutes and hands it to the browser's own blocking engine (`declarativeNetRequest`). A listed site is stopped before any request is sent to it.

If the server can't be reached, the report waits in the browser and is retried every five minutes. Lists already downloaded keep working.

## Why browsing stays private

The extension compares addresses with lists on the device. Visiting a site causes no request to the server, and a browser test checks that.

Opening the menu asks for live counts by sending the first four hex characters of the SHA-256 of the site key. The server answers with every reported site in that group, and the extension picks its own. This is the same idea as Have I Been Pwned's password range search.

## How reports become warnings

The rules are in [`server/src/score.ts`](../server/src/score.ts), one file with no database code.

| Rule | Reason |
| --- | --- |
| A new install counts 0.2, rising to 0.5 over two weeks | Fake installs have to be prepared long in advance |
| Reports that moderators upheld raise a person's weight towards 1 | Careful reporters matter more |
| Two rejected reports, and more rejected than upheld, set it to 0 | Liars stop counting |
| Each further report from one network counts half the one before | Many people share one address on mobile networks, so they aren't ignored |
| Weight halves every 60 days | Cleaned-up sites recover without asking |
| 1.2 points from 3 networks gives a banner, 2.8 from 5 networks a block | Two people can never warn everyone |
| Mostly new installs, a contested site, or a well-known site waits for a moderator | These are the cases where a formula gets it wrong |

Run `npm run measure:attacks` to see how many fake reporters each kind of attack needs.

**Known limit.** Someone who prepares three installs on three separate networks and waits a week or more can put a "be careful" banner on a small site, and six can get it blocked. Disputes and moderator decisions undo that, and those installs then stop counting. No anonymous system can fully prevent it.

## Disputes

Anyone can dispute a warning without an account. A domain owner can prove ownership with a DNS record. That moves the dispute to the front and marks the warning as disputed. It doesn't remove the warning, because scammers own their domains too. Every moderator decision is public, with its reason.

## Other protection

- **Public phishing list.** The server downloads [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) twice a day, drops well-known sites and whole platforms from it, and passes it on. People who reported a site before the list had it gain standing.
- **Look-alike check.** Hostnames are compared with 45 often-imitated names, many of them Indian banks and services. It shows a banner, never a block. It knows that `.bank.in` and `.gov.in` can only be registered by banks and government.
- **Ads and trackers.** Rules converted from EasyList and EasyPrivacy.

## What it doesn't do

- It doesn't take reports about social media profiles or phone numbers, because those are about people.
- It doesn't block video ads that come from the same address as the video, such as YouTube's.
- Rate limits are kept in memory, so the server is meant to run as one instance.
- Chrome, Edge and Brave only. Firefox needs a different background script.
