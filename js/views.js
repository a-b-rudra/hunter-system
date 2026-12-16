import { businessDayKey, compareMissionSchedule, daysBetween, goalPace, levelFromXp, missionAppliesOnDay, MISSION_PRESETS, rankForLevel, statCatalog, streakMultiplier, weekKey } from "./rules.js";


export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function activeTab() {
  return location.hash.slice(1) || "home";
}

function nav(active) {
  const selected = ["quests"].includes(active) ? "home" :
    ["log", "review", "settings"].includes(active) ? "me" : active;
  const tabs = [
    ["home", "⌂", "Today"],
    ["dungeons", "◈", "Goals"],
    ["shop", "◇", "Shop"],
    ["me", "☷", "Me"],
  ];
  return `<nav class="bottom-nav" aria-label="Main navigation">${tabs.map(([id, icon, label]) =>
    `<a class="nav-link ${selected === id ? "active" : ""}" href="#${id}" ${selected === id ? 'aria-current="page"' : ""}>
      <span class="nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>
    </a>`).join("")}</nav>`;
}

function helpButton() {
  return `<button class="help-fab" type="button" data-action="open-help" aria-label="Open help and glossary">?</button>`;
}

function topbar(state) {
  const level = levelFromXp(state.xp);
  const within = state.xp - (100 * level * (level - 1) / 2);
  const next = 100 * level;
  const progress = Math.min(100, Math.round(within / next * 100));
  const name = state.profile.name || "New Hunter";
  return `<header class="topbar">
    <a class="brand" href="#home" aria-label="Hunter System home"><span class="rune">ᛉ</span><span>HUNTER<span class="brand-light"> SYSTEM</span></span></a>
    <div class="top-user"><span class="rank-pill">${rankForLevel(level)}-RANK</span><span class="user-name">${escapeHtml(name)}</span></div>
    <div class="top-progress"><span>LV. ${level}</span><div class="progress-track"><span style="width:${progress}%"></span></div><span class="muted">${within}/${next} XP</span></div>
  </header>`;
}

function backupBanner(state) {
  const last = state.settings.lastBackupAt ? new Date(state.settings.lastBackupAt) : null;
  const old = !last || (Date.now() - last.getTime()) > 7 * 86400000;
  return old ? `<a class="backup-banner" href="#settings"><span aria-hidden="true">⌁</span> ${last ? "Your last backup is over 7 days old." : "Protect your progress — make your first backup."}<b>BACK UP →</b></a>` : "";
}

function eveningReminder(state) {
  const now = new Date();
  if (now.getHours() < 21) return "";
  const hasIncompleteCore = state.quests.some((quest) =>
    quest.kind !== "bonus" && !quest.done && missionAppliesOnDay(quest, businessDayKey()));
  return hasIncompleteCore
    ? `<aside class="evening-reminder"><div><strong>Evening check-in</strong><p>You still have a must-do mission left today. Choose a small next step, or leave it for tomorrow.</p></div><a class="button button-outline" href="#quests">VIEW MISSIONS</a></aside>`
    : "";
}

function recoveryCards(state) {
  const week = weekKey(businessDayKey());
  const shieldUsed = (state.settings.restShieldWeeks || []).includes(week);
  const penalty = state.settings.pendingPenalty;
  const comeback = state.settings.comebackPending;
  const shield = `<section class="shield-status ${shieldUsed ? "used" : ""}"><span aria-hidden="true">${shieldUsed ? "◌" : "◇"}</span><div><strong>${shieldUsed ? "Rest shield used this week" : "Rest shield ready"}</strong><p>One missed day each week is protected.</p></div></section>`;
  const penaltyCard = penalty ? `<section class="penalty-explanation"><p class="eyebrow">BEFORE APPLYING A PENALTY</p><h2>Here is what would happen.</h2><p>${penalty.missedDays} missed day${penalty.missedDays === 1 ? "" : "s"} were not covered by your rest shield. On ${escapeHtml(penalty.difficulty)} rules, applying this removes up to ${penalty.amount} XP, never below zero.${penalty.resetStreak ? " More than one unprotected missed day has reset your streak; the comeback mission can restore it." : " Your current streak is preserved."}</p><button class="button button-outline" data-action="apply-penalty">APPLY PENALTY</button></section>` : "";
  const comebackCard = comeback ? `<section class="comeback-card"><p class="eyebrow">ONE-TIME RECOVERY</p><h2>Your comeback mission</h2><p>Complete this small mission to restore your ${state.settings.streakBeforeMissed || state.streak || 1}-day streak. It does not change your XP.</p><button class="button button-primary" data-action="complete-comeback">COMPLETE COMEBACK</button></section>` : "";
  return `${shield}${penaltyCard}${comebackCard}`;
}

function weeklySummaryCard(state) {
  const monday = weekKey(businessDayKey());
  const previousDate = new Date(`${monday}T12:00:00`);
  previousDate.setDate(previousDate.getDate() - 7);
  const previousWeek = weekKey(previousDate.toLocaleDateString("en-CA"));
  const cleared = state.log.filter((entry) => entry.type === "quest" && entry.date && weekKey(entry.date) === previousWeek);
  if (!cleared.length) return "";
  const xp = cleared.reduce((sum, entry) => sum + Math.max(0, Number(entry.xp) || 0), 0);
  const catalog = statCatalog(state);
  const totals = cleared.reduce((result, entry) => {
    if (catalog[entry.stat]) result[entry.stat] = (result[entry.stat] || 0) + Math.max(0, Number(entry.xp) || 0);
    return result;
  }, {});
  const best = Object.keys(totals).sort((a, b) => totals[b] - totals[a])[0];
  return `<section class="weekly-summary-card"><p class="eyebrow">LAST WEEK</p><h2>Your progress, at a glance</h2><div class="summary-metrics"><span><strong>${cleared.length}</strong> missions</span><span><strong>${xp}</strong> XP</span><span><strong>${best ? escapeHtml(catalog[best].label) : "—"}</strong> best stat</span><span><strong>${state.streak}</strong> day streak now</span></div></section>`;
}

function installPrompt(state, experience) {
  if (!state.days.some((day) => day.clears > 0) || state.settings.installed || state.settings.installPromptDismissed) return "";
  const instructions = experience.canInstall
    ? `<button class="button button-primary" data-action="install-app">INSTALL APP</button>`
    : experience.isIos
      ? `<p>In Safari, tap Share, then <strong>Add to Home Screen</strong>.</p>`
      : `<p>Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</p>`;
  return `<section class="install-prompt"><button class="icon-button install-dismiss" data-action="dismiss-install" aria-label="Dismiss install suggestion">×</button><p class="eyebrow">TAKE IT WITH YOU</p><h2>Install Hunter System</h2><div>${instructions}</div></section>`;
}

function statCards(state) {
  return `<section class="stat-grid" aria-label="Hunter stats">${Object.entries(statCatalog(state)).map(([key, stat]) => `
    <button class="stat-chip" type="button" data-action="stat-help" data-stat="${key}" aria-label="${stat.label}: ${stat.meaning}. Tap to learn what raises it.">
      <span class="stat-icon" aria-hidden="true">${stat.icon}</span><span class="stat-label">${stat.label}</span><strong>${state.stats[key] || 0}</strong><span class="stat-meaning">${stat.meaning}</span>
      <span class="stat-line"><i style="width:${Math.min(100, Math.log10((state.stats[key] || 0) + 1) * 28)}%"></i></span></button>`).join("")}</section>`;
}

function weekCounts(state) {
  const thisWeek = weekKey(businessDayKey());
  const done = state.log.filter((item) => item.type === "quest" && item.date && weekKey(item.date) === thisWeek).length;
  const claimed = (state.settings.bossClaims || []).includes(thisWeek);
  return { done, target: Number(state.settings.bossTarget) || 10, claimed, week: thisWeek };
}

function heatmap(state) {
  const records = new Map(state.days.map((day) => [day.date, day]));
  const today = new Date(`${businessDayKey()}T12:00:00`);
  const cells = Array.from({ length: 28 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (27 - index));
    const key = date.toLocaleDateString("en-CA");
    const count = records.get(key)?.clears || 0;
    return `<span class="heat-cell heat-${Math.min(4, count)}" title="${key}: ${count} clears" aria-label="${key}: ${count} clears"></span>`;
  }).join("");
  return `<section class="panel heat-panel"><div class="section-heading"><div><p class="eyebrow">CONSISTENCY</p><h2>28-day activity</h2></div><span class="muted">LESS <i class="heat-swatch"></i> MORE</span></div><div class="heatmap" aria-label="28 day activity heatmap">${cells}</div></section>`;
}

function missionsForToday(state) {
  const date = businessDayKey();
  return state.quests.filter((quest) => missionAppliesOnDay(quest, date)).sort(compareMissionSchedule);
}

function missionTiming(quest) {
  if (!quest.time) return "";
  return `<span class="mission-time">${escapeHtml(quest.time)}</span>`;
}

function todayPage(state, experience = {}) {
  const level = levelFromXp(state.xp);
  const multiplier = streakMultiplier(state.streak);
  const date = new Date(`${businessDayKey()}T12:00:00`);
  const missions = missionsForToday(state).filter((quest) => !quest.done);
  const next = missions[0];
  const within = state.xp - (100 * level * (level - 1) / 2);
  const nextLevelXp = 100 * level;
  const dateLabel = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const sundayPlan = date.getDay() === 0 ? `<section class="weekly-callout"><div><p class="eyebrow">SUNDAY RESET</p><strong>Take a few minutes to plan the week.</strong></div><a class="button button-outline" href="#review">OPEN WEEKLY PLAN</a></section>` : "";
  return `<main class="content today-content">
    <section class="today-heading">
      <div><p class="eyebrow">TODAY</p><h1>Hi, ${escapeHtml(state.profile.name || "Hunter")}.</h1><p class="today-date">${escapeHtml(dateLabel)}</p></div>
      <div class="today-streak"><span>STREAK</span><strong>${state.streak} <small>${state.streak === 1 ? "day" : "days"}</small></strong><span>${multiplier.toFixed(2)}× XP</span></div>
    </section>
    <section class="today-xp" aria-label="Level progress">
      <div class="today-xp-heading"><strong>Level ${level}</strong><span>${within} / ${nextLevelXp} XP</span></div>
      <div class="progress-track" role="progressbar" aria-label="XP to next level" aria-valuemin="0" aria-valuemax="${nextLevelXp}" aria-valuenow="${within}"><span style="width:${Math.min(100, Math.round(within / nextLevelXp * 100))}%"></span></div>
      <p>${Math.max(0, nextLevelXp - within)} XP to level ${level + 1}</p>
    </section>
    ${recoveryCards(state)}
    ${next ? `<section class="next-mission" aria-labelledby="next-mission-title"><p class="eyebrow">YOUR NEXT MISSION</p><span class="mission-type">${next.kind === "bonus" ? "EXTRA" : "MUST-DO"}</span>${missionTiming(next)}<h2 id="next-mission-title">${escapeHtml(next.title)}</h2><p>${escapeHtml(next.description || "A small step that moves you forward.")}</p><div class="mission-reward">+${next.xp} XP <span>·</span> +${next.gold} coins</div><button class="button button-primary complete-mission" data-action="toggle-quest" data-id="${escapeHtml(next.id)}">Complete mission</button></section>` : `<section class="empty-card today-empty"><span class="empty-rune">✦</span><h2>You're all caught up.</h2><p>Add a small mission when you're ready.</p><button class="button button-primary" data-action="add-quest">ADD A MISSION</button></section>`}
    ${missions.length > 1 ? `<section class="remaining-missions"><div class="section-heading"><div><p class="eyebrow">AFTER THIS</p><h2>Remaining missions</h2></div><span>${missions.length - 1}</span></div><div class="today-mission-list">${missions.slice(1).map((quest) => `<article class="today-mission"><div><span class="mission-type">${quest.kind === "bonus" ? "EXTRA" : "MUST-DO"}</span>${missionTiming(quest)}<h3>${escapeHtml(quest.title)}</h3><p>${escapeHtml(quest.description || "A small step that moves you forward.")}</p></div><button class="button button-outline" data-action="toggle-quest" data-id="${escapeHtml(quest.id)}">Complete</button></article>`).join("")}</div></section>` : ""}
    ${weeklySummaryCard(state)}
    ${installPrompt(state, experience)}
    <p class="manage-missions-link"><a href="#quests">View or edit all missions →</a></p>
    ${sundayPlan}
    ${state.quests.some((quest) => quest.done) ? `<p class="today-completed">${state.quests.filter((quest) => quest.done).length} mission${state.quests.filter((quest) => quest.done).length === 1 ? "" : "s"} completed today.</p>` : ""}
    ${backupBanner(state)}
  </main>`;
}

const INTRO_STEPS = [
  { title: "A small system for real life", text: "Choose a few actions that matter to you. Hunter System keeps your progress on this device and helps you build a steady routine.", icon: "ᛉ" },
  { title: "Every completed mission earns XP", text: "Complete a mission to earn XP and grow a stat. XP raises your level. Completing missions on consecutive days adds a small streak bonus.", icon: "✦" },
  { title: "Start with today's missions", text: "Must-do missions are your daily priorities. Extra missions are optional. Start with one small action; you can edit or add more later.", icon: "◷" },
  { title: "Missed days are recoverable", text: "Choose Gentle, Standard, or Hardcore during setup. A weekly rest shield protects one missed day, and any XP loss is explained before you decide to apply it.", icon: "◇" },
];

function introView(stepIndex = 0) {
  const step = INTRO_STEPS[Math.min(INTRO_STEPS.length - 1, Math.max(0, stepIndex))];
  const stepNumber = Math.min(INTRO_STEPS.length, Math.max(1, stepIndex + 1));
  return `<main class="guided-screen intro-screen"><section class="guided-card intro-card" aria-labelledby="intro-title">
    <a class="brand guided-brand" href="#home" aria-label="Hunter System"><span class="rune">ᛉ</span><span>HUNTER<span class="brand-light"> SYSTEM</span></span></a>
    <div class="intro-progress" aria-label="Introduction screen ${stepNumber} of ${INTRO_STEPS.length}">${INTRO_STEPS.map((_, index) => `<span class="${index < stepNumber ? "active" : ""}"></span>`).join("")}</div>
    <span class="intro-icon" aria-hidden="true">${step.icon}</span><p class="eyebrow">GETTING STARTED · ${stepNumber} OF ${INTRO_STEPS.length}</p>
    <h1 id="intro-title">${escapeHtml(step.title)}</h1><p class="intro-copy">${escapeHtml(step.text)}</p>
    <div class="guided-actions"><button class="button button-primary" data-action="intro-next">${stepNumber === INTRO_STEPS.length ? "Choose a focus" : "Continue"}</button><button class="button button-quiet" data-action="skip-intro">Skip intro</button></div>
  </section></main>`;
}

function setupWizard(state, selectedArea, setupName, selectedDifficulty) {
  const selected = MISSION_PRESETS.find((area) => area.id === selectedArea) || MISSION_PRESETS[0];
  return `<main class="guided-screen setup-screen"><section class="guided-card setup-card" aria-labelledby="setup-title">
    <a class="brand guided-brand" href="#home" aria-label="Hunter System"><span class="rune">ᛉ</span><span>HUNTER<span class="brand-light"> SYSTEM</span></span></a>
    <p class="eyebrow">YOUR FIRST DAY</p><h1 id="setup-title">What would you like to focus on?</h1><p class="setup-intro">Pick one area. We'll add three small missions you can edit any time.</p>
    <div class="preset-grid" role="group" aria-label="Choose a life area">${MISSION_PRESETS.map((area) => `<button class="preset-option ${area.id === selected.id ? "selected" : ""}" type="button" data-action="select-area" data-area="${area.id}" aria-pressed="${area.id === selected.id}"><span aria-hidden="true">${area.icon}</span><strong>${escapeHtml(area.label)}</strong></button>`).join("")}</div>
    <fieldset class="difficulty-choices"><legend>Choose your penalty difficulty</legend>${[
      ["gentle", "Gentle", "No XP loss; a comeback can restore a streak."],
      ["standard", "Standard", "5 XP per missed day, up to 50."],
      ["hardcore", "Hardcore", "10 XP per missed day, up to 100."],
    ].map(([value, label, description]) => `<label><input type="radio" name="setup-difficulty" value="${value}" ${selectedDifficulty === value ? "checked" : ""}><span><strong>${label}</strong><small>${description}</small></span></label>`).join("")}</fieldset>
    <label class="setup-name">What should we call you?<input name="setup-name" maxlength="40" value="${escapeHtml(setupName || "")}" placeholder="Your name (optional)" autocomplete="given-name"></label>
    <button class="button button-primary setup-confirm" data-action="setup-confirm">Start today's missions</button>
    <button class="button button-outline" data-action="browse-presets">Browse preset packs</button>
    <p class="setup-private">Your choices stay on this device.</p>
    <details class="preset-preview"><summary>Preview the ${selected.missions.length} ${escapeHtml(selected.label)} missions</summary><ul>${selected.missions.map((mission) => `<li>${escapeHtml(mission.title)}</li>`).join("")}</ul></details>
  </section></main>`;
}

function questCard(quest, state) {
  const stat = statCatalog(state)[quest.stat]?.label || "Discipline";
  return `<article class="quest-card ${quest.done ? "is-done" : ""} ${quest.archived ? "is-archived" : ""}"><button class="quest-check" data-action="toggle-quest" data-id="${escapeHtml(quest.id)}" aria-label="${quest.done ? "Uncomplete" : "Complete"} ${escapeHtml(quest.title)}" aria-pressed="${Boolean(quest.done)}" ${quest.archived ? "disabled" : ""}>${quest.done ? "✓" : ""}</button>
    <div class="quest-main"><div class="quest-title-row"><h3>${escapeHtml(quest.title)}</h3><span class="quest-kind">${quest.kind === "bonus" ? "EXTRA" : "MUST-DO"}</span></div><div class="mission-meta">${missionTiming(quest)}${quest.skippedDate === businessDayKey() ? `<span class="mission-time">Skipped today</span>` : ""}</div><p>${escapeHtml(quest.description || "A step toward your next level.")}</p><div class="quest-reward"><span>✦ ${quest.xp} XP</span><span>◇ ${quest.gold} coins</span><span>${escapeHtml(stat)} +</span></div></div>
    <button class="icon-button" data-action="mission-menu" data-id="${escapeHtml(quest.id)}" aria-label="Mission options for ${escapeHtml(quest.title)}">···</button></article>`;
}

function questsPage(state) {
  const activeMissions = state.quests.filter((quest) => !quest.archived);
  const core = activeMissions.filter((quest) => quest.kind !== "bonus");
  const bonus = activeMissions.filter((quest) => quest.kind === "bonus");
  const archived = state.quests.filter((quest) => quest.archived);
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">TODAY'S PLAN</p><h1>Missions<span class="title-dot">.</span></h1><p>Choose a few clear actions for today.</p></div><button class="button button-primary" data-action="add-quest">＋ ADD MISSION</button></div>
    <div class="quest-summary"><span><b>${state.quests.filter((q) => q.done).length}</b> completed</span><span>${state.streak} day streak</span><span>${streakMultiplier(state.streak).toFixed(2)}× XP</span></div>
    <div class="section-heading"><div><p class="eyebrow">PRIORITIES</p><h2>Must-do missions</h2></div><span class="muted">${core.filter((q) => q.done).length}/${core.length} done</span></div>
    <div class="quest-list">${core.length ? core.map((quest) => questCard(quest, state)).join("") : `<div class="empty-inline"><span>✦</span><p>No must-do missions yet. Add one small daily action.</p></div>`}</div>
    <div class="section-heading bonus-heading"><div><p class="eyebrow">OPTIONAL</p><h2>Extra missions</h2></div><button class="text-link" data-action="add-quest" data-kind="bonus">＋ ADD EXTRA</button></div>
    <div class="quest-list">${bonus.length ? bonus.map((quest) => questCard(quest, state)).join("") : `<div class="empty-inline"><span>◇</span><p>Extra missions are optional. Add one when you're ready.</p></div>`}</div>
    ${archived.length ? `<details class="archived-missions"><summary>Archived missions (${archived.length})</summary><div class="quest-list">${archived.map((quest) => questCard(quest, state)).join("")}</div></details>` : ""}
    <section class="panel penalty-note"><span class="note-icon">!</span><p><strong>Missed a day?</strong> ${state.settings.difficulty === "gentle" ? "Gentle rules never remove XP. A comeback mission can restore your streak." : `${state.settings.difficulty === "hardcore" ? "Hardcore" : "Standard"} rules use a weekly rest shield. Any XP loss is shown for review before it is applied.`}</p></section>
  </main>`;
}

function dungeonCard(goal) {
  const units = goal.units || [];
  const pace = goalPace(goal);
  const percent = pace.totalUnits ? Math.min(100, Math.round(pace.completedUnits / pace.totalUnits * 100)) : 0;
  const finishDate = new Date(`${pace.finishDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const unitName = goal.unitName || "units";
  return `<article class="dungeon-card"><div class="dungeon-top"><span class="dungeon-glyph">◈</span><span class="dungeon-status">${pace.completedUnits >= pace.totalUnits ? "COMPLETE" : "ACTIVE GOAL"}</span><button class="icon-button" data-action="edit-goal" data-id="${escapeHtml(goal.id)}" aria-label="Edit ${escapeHtml(goal.title)}">···</button></div>
    <h3>${escapeHtml(goal.title)}</h3><p>${escapeHtml(goal.description || "A long-term objective.")}</p><div class="dungeon-meta"><span>TARGET FINISH <b>${escapeHtml(finishDate)}</b></span><span>${pace.totalUnits} ${escapeHtml(goal.unitName || "UNITS")}</span></div>
    <div class="progress-track dungeon-progress"><span style="width:${percent}%"></span></div><div class="dungeon-footer"><span>${pace.completedUnits} / ${pace.totalUnits} ${escapeHtml(unitName)} complete</span><span>${percent}%</span></div>
    <div class="goal-pace"><span>${pace.weeklyTarget} ${escapeHtml(unitName)} / week · ${pace.dailyTarget} / day</span><strong class="pace-${pace.status.toLowerCase().replace(" ", "-")}">${pace.status}</strong></div>
    <p class="goal-time-budget">${Number(goal.hoursPerDay) || 1} hours available per day</p>
    <div class="milestone-list">${units.map((unit) => `<button class="milestone ${unit.done ? "done" : ""}" data-action="toggle-unit" data-goal="${escapeHtml(goal.id)}" data-id="${escapeHtml(unit.id)}" aria-pressed="${Boolean(unit.done)}"><span>${unit.done ? "✓" : "○"}</span><span>${escapeHtml(unit.title)} · ${Number(unit.units) || 1} ${escapeHtml(unitName)}</span><small>+${unit.xp} XP</small></button>`).join("")}</div></article>`;
}

function installedPresetCards(state, library) {
  const thisWeek = weekKey(businessDayKey());
  return (state.settings.installedPresets || []).map((installed) => {
    const preset = library.find((entry) => entry.id === installed.id);
    const progress = state.settings.presetProgress?.[installed.id] || {};
    const cleared = state.log.filter((entry) => entry.type === "quest" && entry.presetId === installed.id && entry.date && weekKey(entry.date) === thisWeek);
    const checkInDue = progress.lastCheckIn && daysBetween(progress.lastCheckIn, businessDayKey()) >= 14;
    const nextLevel = progress.level === "beginner" ? "steady" : progress.level === "steady" ? "intense" : "";
    return `<article class="panel installed-preset-card"><div class="preset-library-icon" aria-hidden="true">${escapeHtml(installed.icon || preset?.icon || "✦")}</div><div><h3>${escapeHtml(installed.name)}</h3><p>${cleared.length} mission${cleared.length === 1 ? "" : "s"} completed this week · ${escapeHtml(progress.level || "steady")} level</p>
      ${checkInDue ? `<button class="button button-outline" data-action="preset-checkin" data-id="${escapeHtml(installed.id)}">TWO-WEEK CHECK-IN</button>` : ""}
      ${progress.cleanDays >= 21 && nextLevel && preset ? `<p class="form-note">21 clean days reached. Ready to try ${escapeHtml(nextLevel)}?</p><button class="text-link" data-action="preset-next-tier" data-id="${escapeHtml(installed.id)}" data-level="${nextLevel}">Preview ${nextLevel} targets</button>` : ""}
      </div><button class="icon-button" data-action="remove-preset" data-id="${escapeHtml(installed.id)}" aria-label="Remove ${escapeHtml(installed.name)} preset">···</button></article>`;
  }).join("");
}

function dungeonsPage(state, experience) {
  const installed = installedPresetCards(state, experience.presets || []);
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">LONG-TERM PLAN</p><h1>Long goals<span class="title-dot">.</span></h1><p>Dungeons are flavor for a goal you work on over time.</p></div><div class="page-title-actions"><button class="button button-outline" data-action="browse-presets">BROWSE PRESETS</button><button class="button button-primary" data-action="add-goal">＋ ADD GOAL</button></div></div>
    ${installed ? `<section class="installed-presets"><div class="section-heading"><div><p class="eyebrow">YOUR STARTER PACKS</p><h2>Preset progress</h2></div></div>${installed}</section>` : ""}
    ${state.goals.length ? `<div class="dungeon-grid">${state.goals.map(dungeonCard).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">◈</span><h2>No long goals yet.</h2><p>Set a goal and deadline. We'll divide it into smaller steps.</p><button class="button button-primary" data-action="add-goal">CREATE A LONG GOAL</button><button class="button button-quiet" data-action="browse-presets">BROWSE STARTER PACKS</button><button class="button button-quiet" data-action="example">LOAD EXAMPLE</button></section>`}
  </main>`;
}

function shopPage(state) {
  const items = state.items.length ? state.items : [];
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">REWARDS</p><h1>Reward shop<span class="title-dot">.</span></h1><p>Trade coins for a treat you choose for yourself.</p></div><div class="gold-balance"><span>YOUR COINS</span><strong>◇ ${state.gold}</strong></div></div>
    <div class="shop-toolbar"><p>Choose a real-world reward you'll look forward to.</p><button class="button button-outline" data-action="add-item">＋ ADD REWARD</button></div>
    ${items.length ? `    <div class="shop-grid">${items.map((item) => `<article class="shop-card"><button class="icon-button shop-edit" data-action="edit-item" data-id="${escapeHtml(item.id)}" aria-label="Edit ${escapeHtml(item.name)}">···</button><span class="shop-art">${escapeHtml(item.emoji || "✧")}</span><p class="eyebrow">PERSONAL REWARD</p><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description || "A well-earned reward.")}</p><div class="shop-buy"><strong>◇ ${item.cost} coins</strong><button class="button button-small" data-action="buy-item" data-id="${escapeHtml(item.id)}" ${state.gold < item.cost ? "disabled" : ""}>GET REWARD</button></div></article>`).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">◇</span><h2>Your rewards, your rules.</h2><p>Add rewards you genuinely look forward to.</p><button class="button button-primary" data-action="add-item">CREATE FIRST REWARD</button></section>`}
  </main>`;
}

function logPage(state) {
  const records = state.log;
  const typeNames = { quest: "Mission", dungeon: "Long goal", boss: "Weekly challenge", shop: "Reward", review: "Review", penalty: "Missed-day penalty", comeback: "Comeback" };
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">YOUR ACTIVITY</p><h1>Activity log<span class="title-dot">.</span></h1><p>Your completed missions, rewards, and changes.</p></div><span class="record-count">${records.length} ENTRIES</span></div>
    ${records.length ? `<div class="timeline">${records.map((item) => `<article class="timeline-entry"><span class="timeline-mark ${item.type === "penalty" ? "negative" : ""}">${item.type === "penalty" ? "!" : "✦"}</span><div><div class="timeline-title"><strong>${escapeHtml(item.text)}</strong><time>${escapeHtml(item.date || "")}</time></div><span class="timeline-type">${escapeHtml(typeNames[item.type] || item.type || "Activity")}</span></div><span class="timeline-xp ${(item.xp || 0) < 0 ? "negative-text" : ""}">${item.xp ? `${item.xp > 0 ? "+" : ""}${item.xp} XP` : ""}</span></article>`).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">≋</span><h2>Your activity starts here.</h2><p>Completed missions, rewards, and changes will appear here.</p><a class="button button-outline" href="#quests">SEE MISSIONS</a></section>`}
  </main>`;
}

function settingsPage(state, storageInfo, experience = {}) {
  const backupDate = state.settings.lastBackupAt ? new Date(state.settings.lastBackupAt).toLocaleString() : "No backup yet";
  const smart = experience.smartSplit || {};
  const selectedModel = smart.models?.find((model) => model.id === state.settings.smartSplitModelId);
  const modelCached = Boolean(selectedModel && smart.cachedModelIds?.includes(selectedModel.id));
  const modelSize = selectedModel ? `${(selectedModel.sizeBytes / 1024 / 1024).toFixed(0)} MB` : "Choose a model";
  const aiStatus = smart.status?.startsWith("checking") ? "Checking local model storage…" :
    smart.status === "unsupported" ? "This browser does not support the required local model storage." :
      modelCached ? "Downloaded on this device." : smart.status === "error" ? "The model could not be loaded. You can retry." : "Not downloaded.";
  const modelOptions = (smart.models || []).map((model) =>
    `<option value="${escapeHtml(model.id)}" ${model.id === state.settings.smartSplitModelId ? "selected" : ""}>${escapeHtml(model.label)} · ${(model.sizeBytes / 1024 / 1024).toFixed(0)} MB · ${escapeHtml(model.license)}</option>`).join("");
  const downloadProgress = smart.download ? `<div class="ai-download-progress" aria-live="polite">
      <label for="ai-download-progress">Downloading ${escapeHtml(smart.download.label)}</label>
      <progress id="ai-download-progress" max="${smart.download.total || 1}" value="${smart.download.loaded || 0}"></progress>
      <span>${(smart.download.loaded / 1024 / 1024).toFixed(1)} MB of ${(smart.download.total / 1024 / 1024).toFixed(1)} MB</span>
      <button class="button button-quiet" data-action="smart-model-cancel">CANCEL DOWNLOAD</button></div>` : "";
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">YOUR SETTINGS</p><h1>Settings<span class="title-dot">.</span></h1><p>Your data stays on this device. Nothing is sent to a server.</p></div></div>
    <section class="settings-grid"><article class="panel settings-card"><p class="eyebrow">DATA & PRIVACY</p><h2>Your data, under your control.</h2><p>Hunter System stores all progress in this browser on this device. Export regularly so you can restore it later.</p>
      <div class="setting-row"><div><strong>Last backup</strong><span>${escapeHtml(backupDate)}</span></div><button class="button button-outline" data-action="export">EXPORT JSON</button></div>
      <div class="setting-row"><div><strong>Restore backup</strong><span>Import a Hunter System JSON file.</span></div><button class="button button-outline" data-action="import">IMPORT JSON</button></div>
      <div class="setting-row"><div><strong>Browser storage</strong><span>${escapeHtml(storageInfo)}</span></div><span class="local-badge">ON DEVICE</span></div>
    </article>
    <article class="panel settings-card smart-split-settings"><p class="eyebrow">ON-DEVICE AI</p><h2>Smart split</h2><p>Download a model once. Goals and prompts never leave this device.</p>
      <div class="setting-row"><div><strong>Enable Smart split</strong><span>Opt in to locally generated goal steps.</span></div><button class="button button-outline" data-action="smart-split-toggle" aria-pressed="${Boolean(state.settings.smartSplitEnabled)}">${state.settings.smartSplitEnabled ? "ENABLED" : "OFF"}</button></div>
      <label class="field">Model<select name="smart-split-model" ${smart.models?.length ? "" : "disabled"}>${modelOptions}</select></label>
      ${selectedModel ? `<p class="form-note">${escapeHtml(selectedModel.license)} · ${modelSize}. ${escapeHtml(selectedModel.chatTemplateNote)}</p>` : ""}
      <p class="form-note">${escapeHtml(smart.message || aiStatus)}${smart.crossOriginIsolated === false ? " This page is not cross-origin isolated; the single-thread mode will be slower." : ""}</p>
      ${downloadProgress || `<div class="setting-row"><div><strong>Local model</strong><span>${modelCached ? `${modelSize} stored in browser OPFS.` : "Nothing downloads until you choose to start."}</span></div><button class="button button-outline" data-action="${modelCached ? "smart-model-delete" : "smart-model-download"}" ${selectedModel ? "" : "disabled"}>${modelCached ? "DELETE MODEL" : smart.status === "error" ? "RETRY DOWNLOAD" : "DOWNLOAD MODEL"}</button></div>`}
      <div class="setting-row"><div><strong>Change model</strong><span>Select another model above, then download it.</span></div><button class="button button-outline" data-action="smart-model-switch" ${smart.models?.length ? "" : "disabled"}>SWITCH MODEL</button></div>
      ${modelCached && state.settings.smartSplitEnabled ? `<button class="button button-outline" data-action="smart-model-test">TRY A SAMPLE GOAL</button>` : ""}
      <p class="form-note">Large download: use Wi-Fi. Model loading can warm the device and use battery. Lite is best for low-memory phones. ${smart.crossOriginIsolated === false ? "Single-thread mode is slower." : ""}</p>
      <p class="form-note">The model download connects to Hugging Face. Goal text is processed locally and is never uploaded.</p>
    </article>
    <article class="panel settings-card"><p class="eyebrow">HELP</p><h2>Want a quick refresher?</h2><p>Review how missions, XP, streaks, and missed days work.</p><button class="button button-outline" data-action="open-intro">REOPEN INTRO</button></article>
    <article class="panel settings-card"><p class="eyebrow">REMINDERS & FEEDBACK</p><h2>Keep a gentle routine.</h2><p>Background push reminders need a server and are not included. You can add a recurring reminder to your calendar instead.</p><div class="setting-row"><div><strong>Daily calendar reminder</strong><span>Downloads a recurring .ics event at 9:00 AM.</span></div><button class="button button-outline" data-action="reminder-ics">DOWNLOAD .ICS</button></div><div class="setting-row"><div><strong>Celebration sound</strong><span>Optional short sound when a mission is cleared.</span></div><button class="button button-outline" data-action="toggle-sound" aria-pressed="${Boolean(state.settings.soundEnabled)}">${state.settings.soundEnabled ? "SOUND ON" : "SOUND OFF"}</button></div></article>
    <article class="panel settings-card"><p class="eyebrow">PROFILE</p><h2>${escapeHtml(state.profile.name || "Hunter")}</h2><p>${escapeHtml(state.profile.dreams || "No personal goal added yet.")}</p><div class="setting-row"><div><strong>Daily time available</strong><span>${state.profile.hoursPerDay || 1} hours per day</span></div><button class="button button-outline" data-action="open-intake">EDIT PROFILE</button></div></article>
    <article class="panel settings-card stats-settings"><p class="eyebrow">YOUR PROGRESS</p><h2>Stats</h2><p>Each stat reflects the kind of effort behind your missions. Tap one to learn more.</p>${statCards(state)}</article>
    <article class="panel settings-card danger-card"><p class="eyebrow">DATA CONTROL</p><h2>Reset all progress</h2><p>This erases this device's saved data. Export a backup first if you may want it later.</p><button class="button button-danger" data-action="reset">RESET ALL DATA</button></article>
    </section><p class="privacy-footnote"><span>◉</span> PRIVATE BY DESIGN <i></i> NO ACCOUNTS <i></i> NO TRACKING</p>
  </main>`;
}

function mePage() {
  const links = [
    ["quests", "✦", "Missions", "Add, edit, or reschedule daily missions."],
    ["log", "≋", "Activity log", "See completed missions and rewards."],
    ["review", "◷", "Weekly plan", "Review the week and choose your focus."],
    ["settings", "⚙", "Settings & backups", "Manage privacy, reminders, and backups."],
  ];
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">YOUR SPACE</p><h1>Me<span class="title-dot">.</span></h1><p>Your history, weekly review, and app settings.</p></div></div><section class="me-links">${links.map(([href, icon, title, description]) => `<a class="me-link-card" href="#${href}"><span class="me-link-icon" aria-hidden="true">${icon}</span><span><strong>${title}</strong><small>${description}</small></span><b aria-hidden="true">→</b></a>`).join("")}</section></main>`;
}

function weeklyPlanningPage(state) {
  const catalog = statCatalog(state);
  const thisWeek = weekKey(businessDayKey());
  const previousDate = new Date(`${thisWeek}T12:00:00`);
  previousDate.setDate(previousDate.getDate() - 7);
  const previousWeek = weekKey(previousDate.toLocaleDateString("en-CA"));
  const lastWeekLog = state.log.filter((item) => item.type === "quest" && item.date && weekKey(item.date) === previousWeek);
  const xp = lastWeekLog.reduce((total, item) => total + Math.max(0, Number(item.xp) || 0), 0);
  const statTotals = lastWeekLog.reduce((totals, item) => {
    if (catalog[item.stat]) totals[item.stat] = (totals[item.stat] || 0) + Math.max(0, Number(item.xp) || 0);
    return totals;
  }, {});
  const bestStat = Object.keys(statTotals).sort((a, b) => statTotals[b] - statTotals[a])[0];
  const priorReview = state.reviews.find((review) => review.week === previousWeek) || {};
  const plan = state.settings.weeklyPlan || {};
  const selectedMissions = plan.week === thisWeek ? plan.focusMissionIds || [] : [];
  const challengeTarget = Number(state.settings.bossTarget) || 10;
  const challengeOptions = [...new Set([5, 10, 15, challengeTarget])].sort((a, b) => a - b);
  const challenge = weekCounts(state);
  const activeMissions = state.quests.filter((quest) => !quest.archived);
  const body = `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">WEEKLY RESET</p><h1>Plan your week<span class="title-dot">.</span></h1><p>Review last week, then choose a manageable focus for this one.</p></div></div>
    <section class="panel weekly-review-summary"><p class="eyebrow">LAST WEEK</p><h2>What moved forward?</h2><div class="summary-metrics"><span><strong>${lastWeekLog.length}</strong> missions completed</span><span><strong>${xp}</strong> XP earned</span><span><strong>${bestStat ? escapeHtml(catalog[bestStat].label) : "—"}</strong> strongest stat</span></div>
      <label class="field">What went well?<textarea name="weekly-wins" rows="2" maxlength="500">${escapeHtml(priorReview.wins || "")}</textarea></label>
      <label class="field">What would you adjust?<textarea name="weekly-adjustment" rows="2" maxlength="500">${escapeHtml(priorReview.adjustment || "")}</textarea></label>
    </section>
    <section class="panel weekly-plan-settings"><p class="eyebrow">THIS WEEK</p><h2>Choose one weekly challenge</h2><p>Current focus: ${escapeHtml(state.settings.bossChallenge || "Complete your weekly missions")}</p><div class="challenge-options" role="group" aria-label="Weekly challenge size">${challengeOptions.map((target) => `<label><input type="radio" name="challenge-target" value="${target}" ${challengeTarget === target ? "checked" : ""}><span>${target} missions</span></label>`).join("")}</div>
      <p class="weekly-challenge-progress">${challenge.done} of ${challenge.target} missions completed${challenge.claimed ? " · reward collected" : ""}</p>
      ${challenge.done >= challenge.target && !challenge.claimed ? `<button class="button button-outline" data-action="claim-boss" data-week="${escapeHtml(thisWeek)}">CLAIM WEEKLY REWARD</button>` : ""}
    </section>
    <section class="panel weekly-plan-settings"><p class="eyebrow">THREE FOCUS MISSIONS</p><h2>What will matter most?</h2><p>Select three active missions to keep in view this week.</p>
      ${activeMissions.length < 3 ? `<p class="focus-warning">Add at least three active missions before choosing your weekly focus. <a href="#quests">Add missions</a>.</p>` : ""}
      <div class="focus-mission-options">${activeMissions.map((quest) => `<label><input type="checkbox" name="weekly-missions" value="${escapeHtml(quest.id)}" ${selectedMissions.includes(quest.id) ? "checked" : ""}><span>${escapeHtml(quest.title)}</span></label>`).join("")}</div>
    </section>
    <button class="button button-primary save-weekly-plan" data-action="save-weekly-plan">SAVE WEEKLY PLAN</button>
  </main>`;
  return body;
}

export function render(state, storageInfo = "Checking…", experience = {}) {
  if (experience.showIntro) return `${introView(experience.introStep)}${helpButton()}`;
  if (!state.setupComplete) return `${setupWizard(state, experience.selectedLifeArea, experience.setupName, experience.selectedDifficulty)}${helpButton()}`;
  const active = activeTab();
  const pages = { home: todayPage(state, experience), quests: questsPage(state), dungeons: dungeonsPage(state, experience), shop: shopPage(state), me: mePage(), log: logPage(state), settings: settingsPage(state, storageInfo, experience), review: weeklyPlanningPage(state) };
  const view = pages[active] || pages.home;
  return `${topbar(state)}${eveningReminder(state)}${view}${nav(pages[active] ? active : "home")}${helpButton()}`;
}
