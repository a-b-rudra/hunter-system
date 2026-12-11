# First-use audit

## Baseline and method

Before changing the app, opened the local site in Chromium at a 375 × 812 CSS-pixel viewport with the app's local data cleared. Startup wrote its empty initial state back to `hunter-system-v1`; the profile, missions, goals, rewards, and activity remained empty. Visually inspected screenshots of the first-run intake, Home/System, Quests, Dungeons, Shop, Log, and Settings.

The intake screenshot exposed a functional issue as well as a usability issue: on a fresh profile its tall dialog extends beyond the viewport, and its Cancel action could not be clicked or scrolled into view. The other tab screenshots were captured in their empty states. Contrast figures below compare solid text colors with the dark base or panel color; transparent gradients can vary slightly across a component.

## Findings by first-use path

### First launch and Home

- The first screen is an “Awakening intake” modal over an already populated, dense dashboard. It asks for a Hunter name, “north star,” daily hours, a deadline, units, and a stat before the user can do anything. The goal is described in terms of “dungeons” and “milestones”; raw stat names require prior game knowledge.
- The form is taller than the 812px viewport. Its actions are below the visible area, the dialog itself does not provide a scroll container, and Chromium could not bring Cancel into view. This blocks an obvious exit on first launch.
- After closing the dialog, Home says “Welcome back” to a new user and presents rank, XP, streak, Gold, six attributes, a weekly Boss, a heatmap, and a backup warning before a clear first action. Its empty-state action (“START YOUR AWAKENING”) is jargon-heavy and far down the page. Home content spans about 1,553 CSS pixels.
- XP, ranks, streak multiplier, Gold, stats, and the six stat abbreviations have no nearby plain-language explanation. The backup banner competes with the first-use path.

### Quests

- “Daily protocol,” “Core,” “Bonus,” “clear,” and the penalty explanation use game language without explaining what is required versus optional. The empty state suggests a repeatable action but does not offer a quick, guided starter.
- “NEW QUEST” opens a form requiring separate title, description, XP, Gold, type, and stat choices. This is a lot of setup for the first mission.
- Penalty text explains an XP deduction and streak reset before the user has learned how a normal day works.

### Dungeons

- “Dungeons,” “active gates,” and “milestones” obscure that this is a long-term goal planner. The user must infer how deadline, units, weekly pacing, and an XP/stat reward relate.
- “CREATE A DUNGEON” and “LOAD EXAMPLE” are competing empty-state actions; neither explains the smallest next step.

### Shop

- The title “Gold shop” and “REWARD EXCHANGE” introduce a game currency before explaining how it is earned or what “redeem” means. The empty state does not help the user understand when to set up a reward.

### Log

- “Hunter record,” “clear,” and “penalty” are specialized terms. The empty state routes to Quests but does not explain that the log is optional history.

### Settings

- “System configuration,” “player profile,” “north star,” and “danger zone” are unnecessarily thematic for routine settings.
- Backup, import, browser storage, profile editing, and destructive reset are presented together in a dense settings view. There is no introductory help or reminder that background notifications are unavailable.

### Navigation and interaction

- Six persistent tabs expose more choices than a new user needs: System, Quests, Dungeons, Shop, Log, and Settings. The labels “System” and “Dungeons” are not self-explanatory.
- Small all-caps labels dominate secondary information. The navigation labels are only 8–9px on mobile, and the menu does not offer contextual help.
- Most touch controls meet the 44px target, but small text, terse labels, and dense grouped forms make them harder to use than their target size suggests.

## Text below 14px

The current stylesheet has below-14px text throughout the live experience, not only in decoration. At the 375px breakpoint, the smallest rendered text is 7px. Affected groups include:

- Header: rank (8px), level/XP progress (9px), and username (11px).
- Home: backup warning/action (10px), eyebrow labels (10px), buttons (9px), metric labels/details (8–9px), stat codes/names (10px), Boss copy/metadata (9–12px), heatmap labels (9px), review copy (11px), and empty-state copy (13px).
- Quests: page subtitle (11px), summary (9px), Core/Bonus badges (8px), descriptions (11px), reward metadata (8px), empty copy (12px), and penalty guidance (11px).
- Dungeons: status/metadata/reward labels (9px) and descriptions/milestone labels (11–12px).
- Shop: balance labels (9px), descriptive copy (11–12px), and reward prices (11px).
- Log: timestamps (9px), type labels (8px), XP labels (9px), and entry titles (12px).
- Settings: supporting copy (10–12px), privacy footnote (8px), and backup/storage status labels (10px).
- Persistent navigation: 8px labels at mobile width.
- Forms and feedback: labels (10px), inputs (13px), optional/form notes (9–11px), toasts (12px), and Undo (10px).
- Several orbital rank labels are 7px on mobile.

These are below the requested 14px floor even where color contrast is otherwise sufficient.

## Contrast observations

- `#8d9bb2` muted text on `#050814` is approximately 7.10:1; `#7f8ba1` inactive navigation on that base is approximately 5.81:1. These palette pairs meet WCAG AA for normal text, but their rendered sizes are too small.
- White text on the primary button's lighter gradient stop `#1d7de3` is approximately 4.12:1, below the 4.5:1 normal-text target. The darker stop `#1260be` is approximately 6.10:1.
- The audit therefore found a concrete contrast failure in primary-button gradients, in addition to the pervasive text-size failures. Other translucent overlays and colored status badges need checking against their actual backgrounds during the visual fixes.

## Priority

1. Make first launch skippable, scroll-safe, and focused on one immediately completable mission.
2. Explain XP and the daily mission loop in plain language; move secondary systems out of the first screen.
3. Raise meaningful text to at least 14px and correct the primary-button contrast failure without losing the dark neon look.
4. Simplify the navigation and add contextual help for remaining game terms.
