# Hunter System

Hunter System is a private, offline-first solo life tracker. It is a static PWA: no framework, bundler, runtime npm packages, account, analytics, or data API. All player data lives in the browser's `localStorage` under `hunter-system-v1`.

Live app: <https://a-b-rudra.github.io/hunter-system/>

## First use

The four-screen introduction is skippable and can be reopened from **Me → Settings → Reopen intro**. Choose a life area and a penalty difficulty; the app adds starter missions, and the Today screen puts the next mission and its completion button first. New profiles can reach their first completed mission in three taps after skipping the intro.

Game words are flavor: a **Dungeon** is a long goal, a **Boss** is a weekly challenge, **Gold** is coins, **Core** is a must-do mission, and **Bonus** is an extra mission. The **Me** tab contains missions, the activity log, the weekly plan, settings, and backups.

Goals accept deadlines and units; their cards show completion and whether progress is ahead, on track, or behind. The weekly plan includes a review, one weekly challenge, and up to three focus missions.

## Preset Library

Open **Goals → Browse presets**, **Quick add → From a preset pack**, or choose **Browse preset packs** during setup. The library has 19 offline starter packs. Customize their level, days, session length, stat, missions, deadlines, weekly challenge, and rewards before adding. Easy, Medium, and Hard missions award 10, 20, and 40 XP. Beginner, Steady, and Intense scale time, weekly frequency, and goal units.

Preset additions merge into your profile; exact mission, goal, and reward name duplicates are skipped. Added items are tagged so you can remove one whole pack with undo. Built-in JSON files are read-only and cached for offline use. Your custom packs are stored separately in `hunter-presets-v1`; edit, duplicate, delete, import, and export them from the gallery. Preset imports are schema-validated. Finance packs are educational habits, not financial advice; optional target amounts remain in this device's profile.

Each added pack includes a two-week check-in. Review the proposed 10% increase or 15% reduction before applying it. After 21 logged clean days, the Goals tab suggests the next level. Weekly preset progress is shown alongside your long goals.

## Smart split (optional, on-device)

In **Me → Settings → Smart split**, enable the feature and explicitly download a model before using **Suggest steps** in the goal editor. The Standard Qwen2.5 1.5B model is about 1.1 GB; Lite is about 470 MB and is the safer first choice on low-memory phones. Both default Qwen models use Apache-2.0. Other listed models have their own license terms, shown before download. Use Wi-Fi: downloading and inference can use significant storage, battery, and heat. The app checks for 1.3× the model size in free browser storage and requests persistent storage.

The model downloads once into browser-managed on-device storage. Goals, prompts, and generated text stay on this device. Hugging Face is contacted only to download the model; there is no analytics or goal upload. Smart split is opt-in and does not replace the basic rule-based goal splitter. Review and edit the draft before accepting it; if local inference fails, the basic split remains available.

The vendored `@wllama/wllama` 4.1.0 runtime already runs inference in its own worker. This release contains its unified WASM build (the package no longer ships separate single- and multi-thread files); the library selects single- or multi-thread execution based on browser isolation. The existing service worker adds COOP/COEP headers to navigation responses so supported browsers can isolate the page. GitHub Pages cannot configure response headers itself, and some browsers or storage modes may not support the faster multi-thread mode. No CDN compatibility WASM is used; unsupported runtimes fall back to the basic splitter.

Settings shows whether the local model is available, lets you switch or delete it, and can run a sample goal to report tokens/second and threading. The model is not part of the service-worker cache; use **Delete model** to remove it. See [docs/AI-BENCHMARK.md](./docs/AI-BENCHMARK.md) for the tested and unverified device matrix.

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
- `js/ai/` — opt-in local Smart split prompts, validation, model catalog, and wllama wrapper
- `vendor/wllama/` — pinned, locally served inference runtime and unified WASM
- `js/presets.js` and `presets/*.json` — preset validation, local library logic, and built-in packs
- `js/views.js` — accessible UI rendering
- `js/main.js` — interactions, navigation, and service worker registration
- `sw.js` — versioned offline cache and update lifecycle
- `tools/make-icons.js` — build-time SVG-to-PNG icon generation (Sharp is a dev dependency only)
- `tools/validate-presets.js` — build/test-time preset schema validation
