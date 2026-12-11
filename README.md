# Hunter System

Hunter System is a private, offline-first solo life tracker. It is a static PWA: no framework, bundler, runtime npm packages, account, analytics, or data API. All player data lives in the browser's `localStorage` under `hunter-system-v1`.

Live app: <https://a-b-rudra.github.io/hunter-system/>

## First use

The four-screen introduction is skippable and can be reopened from **Me → Settings → Reopen intro**. Choose a life area and a penalty difficulty; the app adds starter missions, and the Today screen puts the next mission and its completion button first. New profiles can reach their first completed mission in three taps after skipping the intro.

Game words are flavor: a **Dungeon** is a long goal, a **Boss** is a weekly challenge, **Gold** is coins, **Core** is a must-do mission, and **Bonus** is an extra mission. The **Me** tab contains missions, the activity log, the weekly plan, settings, and backups.

Goals accept deadlines and units; their cards show completion and whether progress is ahead, on track, or behind. The weekly plan includes a review, one weekly challenge, and up to three focus missions.

## Missed days and reminders

Setup offers Gentle (no XP loss), Standard, and Hardcore. One missed day per week is protected by a rest shield. Any XP penalty is shown with a plain-language explanation and must be applied explicitly. When available, a one-time comeback mission can restore a streak. An in-app check-in appears after 9 PM when must-do missions remain incomplete.

Background push notifications are not included: they require a server. Settings can download a recurring daily reminder as an `.ics` calendar file. Mission-clear, level-up, and goal-completion celebrations respect reduced-motion preferences; optional sound is off by default.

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

Open **Me → Settings → Export JSON** regularly and store the downloaded file somewhere safe, such as a separate drive or password-protected cloud storage. The app reminds you when an export is more than seven days old. To restore, use **Import JSON** and confirm the overwrite. Reset deletes only the current browser's local data.

Clearing browser/site data, uninstalling a browser, or switching devices can remove local progress; keep a recent export.

## Updating

Push changes to `main`. GitHub Actions stages and publishes the static files to GitHub Pages. Each release bumps the service-worker cache version. Installed clients receive an **Update ready, reload** prompt after the new version is available. Schema migrations retain saved progress when settings or rules are added; keep a JSON backup before changing devices or clearing browser data.

## Project map

- `js/state.js` — versioned local persistence and backup validation
- `js/rules.js` — progression, rollover, penalties, and migration rules
- `js/chunker.js` — swappable, deterministic goal chunking
- `js/views.js` — accessible UI rendering
- `js/main.js` — interactions, navigation, and service worker registration
- `sw.js` — versioned offline cache and update lifecycle
- `tools/make-icons.js` — build-time SVG-to-PNG icon generation (Sharp is a dev dependency only)
