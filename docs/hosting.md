# Putting Safe Surf online

The server needs Node 22.18 or later and Postgres. This uses the free plans of Neon (database) and Render (server).

1. Create a Neon project and copy its connection string.
2. On Render choose **New > Blueprint** and pick this repository. It reads `render.yaml`. Paste the connection string as `DATABASE_URL` and make up an `ADMIN_PASSWORD` of at least 16 characters.
3. Open `https://<your-server>/health`. It should answer `"ok": true`, and `feed` should grow above 0 within a few minutes.
4. Build the extension for that server: `npm run package -- --api https://<your-server>`. This makes `safe-surf-2.0.0.zip` for the Chrome Web Store.

With the full phishing list loaded, the server used about 275 MB of memory, which fits the 512 MB of a free Render server.

Render's free servers sleep when nobody uses them and take up to a minute to wake. The extension waits, and warnings already downloaded keep working meanwhile.

## Settings

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres address. Without it, an embedded database in `.data/` is used (not allowed in production) |
| `SECRET` | At least 32 random characters. Changing it signs moderators out and resets network matching |
| `ADMIN_PASSWORD` | Password for `/moderate`. Leave it out to switch moderation off |
| `CLIENT_IP_HEADER` | The header your host uses for the visitor's address, or `none`. A wrong value lets people fake their network |
| `FEED_URL`, `FEED_NAME` | Another public phishing list, one host per line. An empty `FEED_URL` switches it off |

## Moderating

Open `/moderate`. Sites wait there when most reporters are new, when people disagree, when the site is well known, or when someone disputes a warning. Your reason is shown publicly.

## Keeping lists current

`npm run lists:filters` and `npm run lists:popular` rebuild the ad rules and the list of well-known sites. Do this before each release.
