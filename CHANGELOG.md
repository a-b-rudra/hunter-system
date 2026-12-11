# Changelog

## 2026-12-11

### Preset Library

- Added 19 versioned, read-only built-in packs with runtime and test-time schema validation and offline precaching.
- Added searchable customization, Beginner/Steady/Intense scaling, overload and schedule checks, and duplicate-safe merging.
- Added preset tagging and removal with undo, custom preset storage/import/export, editable stat selection, and the optional on-device Wealth stat.
- Added two-week adaptive check-ins, 21-day next-level suggestions, and per-pack weekly progress.
- Migrated profiles to schema 8 without resetting saved progress; custom packs remain separately stored under `hunter-presets-v1`.
- Bumped the service-worker cache to `hunter-system-v1.7.0`.

## 2026-12-11

### Phase 4 — Goal breakdown and weekly planning

- Added goal-deadline planning previews, progress percentage, and pace labels.
- Added a weekly review with a challenge target and three focus missions.
- Migrated existing goal data without resetting saved progress.

### Phase 5 — Fair missed-day recovery

- Added Gentle, Standard, and Hardcore difficulty, one weekly rest shield, deferred XP penalties, and comeback recovery.
- Added a plain-language penalty review card and an in-app 9 PM must-do reminder.
- Added schema 6 migration for recovery settings.

### Phase 6 — Feedback and habit support

- Added reduced-motion-aware mission, level, and goal celebrations with optional sound, off by default.
- Added a weekly summary and install guidance after a first mission is completed.
- Added a recurring calendar reminder download; background push is explicitly excluded.
- Added schema 7 migration for sound and install preferences.

### Phase 7 — Navigation and polish

- Simplified bottom navigation to Today, Goals, Shop, and Me.
- Moved the activity log, weekly plan, missions, and settings under Me.
- Updated the first-use and backup guidance.
