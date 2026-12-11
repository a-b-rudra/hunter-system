# Hunter System

Hunter System is a private, offline-first solo life tracker. It is a static PWA: no framework, bundler, runtime npm packages, account, analytics, or data API. All player data lives in the browser's `localStorage` under `hunter-system-v1`.

## Run locally

Serve this folder over HTTP (service workers do not work from `file://`):

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000). For development, run the focused rules suite with `npm test`. Regenerate the committed PNG icons with `npm run icons`.

## Install

- **Android Chrome:** open the live site, tap the browser menu, then **Install app** (or **Add to Home screen**).
- **iOS Safari:** open the live site, tap **Share**, then **Add to Home Screen**.

The app and its fonts are cached on first visit. After the first successful load, the core experience works offline.

## Backups

Open **Settings → Export JSON** regularly and store the downloaded file somewhere safe, such as a separate drive or password-protected cloud storage. The app reminds you when an export is more than seven days old. To restore, use **Settings → Import JSON** and confirm the overwrite. Reset deletes only the current browser's local data.

Clearing browser/site data, uninstalling a browser, or switching devices can remove local progress; keep a recent export.

## Updating

Push changes to `main`. GitHub Actions stages and publishes the static files to GitHub Pages. Installed clients receive an **Update ready, reload** prompt after the new version is available. If Pages is enabled for the repository, the site URL is `https://<user>.github.io/<repo>/`.

## Project map

- `js/state.js` — versioned local persistence and backup validation
- `js/rules.js` — progression, rollover, penalties, and migration rules
- `js/chunker.js` — swappable, deterministic goal chunking
- `js/views.js` — accessible UI rendering
- `js/main.js` — interactions, navigation, and service worker registration
- `sw.js` — versioned offline cache and update lifecycle
- `tools/make-icons.js` — build-time SVG-to-PNG icon generation (Sharp is a dev dependency only)
