# Chrome Web Store listing

Copy these into the developer dashboard. Policies checked on 23 December 2026, including the changes enforced since 1 August 2026: https://developer.chrome.com/blog/cws-policy-updates-2026

**Single purpose:** Protects people from harmful websites, using warnings from other people, and from ads and trackers.

**Short description:** Stops you before you open a site other people reported as a scam. Checks happen on your device. Also blocks ads and trackers.

**Description**

> Someone gets cheated by a fake shop. They report it in two clicks. Once enough independent people agree, everyone else is stopped before the page opens.
>
> - Report fake shops, phishing pages, scams and unsafe downloads
> - See how many people reported the site you're on
> - Get stopped before a dangerous site loads, or a banner when there is some doubt
> - A warning when an address imitates a bank or a well-known name
> - Ads and trackers blocked
>
> The sites you visit are checked on your device and never sent anywhere. There is no account. Community reporting is off until you agree to it.

**Privacy policy:** `https://<your-server>/privacy`

## Permissions

| Permission | Why |
| --- | --- |
| Access to all websites | Dangerous sites, ads and trackers can be anywhere, and the warning banner is shown on the page itself |
| `declarativeNetRequest` | Lets the browser stop listed sites, ads and trackers. The extension doesn't see the requests |
| `storage`, `unlimitedStorage` | Keeps settings and the downloaded lists. The phishing list can be larger than the normal limit |
| `alarms` | Updates the lists and retries reports that couldn't be sent |
| `scripting` | Shows the warning banner, and hides empty ad boxes |
| `activeTab` | Reads how many requests were blocked on the tab when you open the menu |

**Remote code:** none. The server sends lists of names only.

## Data use form

- **Web history:** yes. Only the name of a site you choose to report is sent.
- **User-generated content:** yes, if the form offers it. The optional note.
- Everything else: no.
- Not sold, not used for anything but the single purpose, not used for lending.
