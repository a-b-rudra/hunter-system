import { businessDayKey, compareMissionSchedule, levelFromXp, missionAppliesOnDay, MISSION_PRESETS, rankForLevel, STAT_GUIDE, streakMultiplier, weekKey } from "./rules.js";

const STAT_LABELS = Object.fromEntries(Object.entries(STAT_GUIDE).map(([key, stat]) => [key, stat.label]));

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function activeTab() {
  return location.hash.slice(1) || "home";
}

function nav(active) {
  const tabs = [
    ["home", "⌂", "Today"],
    ["quests", "✦", "Missions"],
    ["dungeons", "◈", "Goals"],
    ["shop", "◇", "Shop"],
    ["log", "≋", "Log"],
    ["settings", "⚙", "Settings"],
  ];
  return `<nav class="bottom-nav" aria-label="Main navigation">${tabs.map(([id, icon, label]) =>
    `<a class="nav-link ${active === id ? "active" : ""}" href="#${id}" ${active === id ? 'aria-current="page"' : ""}>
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

function statCards(state) {
  return `<section class="stat-grid" aria-label="Hunter stats">${Object.entries(STAT_GUIDE).map(([key, stat]) => `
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

function todayPage(state) {
  const level = levelFromXp(state.xp);
  const multiplier = streakMultiplier(state.streak);
  const date = new Date(`${businessDayKey()}T12:00:00`);
  const missions = missionsForToday(state).filter((quest) => !quest.done);
  const next = missions[0];
  const within = state.xp - (100 * level * (level - 1) / 2);
  const nextLevelXp = 100 * level;
  const dateLabel = date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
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
    ${next ? `<section class="next-mission" aria-labelledby="next-mission-title"><p class="eyebrow">YOUR NEXT MISSION</p><span class="mission-type">${next.kind === "bonus" ? "EXTRA" : "MUST-DO"}</span>${missionTiming(next)}<h2 id="next-mission-title">${escapeHtml(next.title)}</h2><p>${escapeHtml(next.description || "A small step that moves you forward.")}</p><div class="mission-reward">+${next.xp} XP <span>·</span> +${next.gold} coins</div><button class="button button-primary complete-mission" data-action="toggle-quest" data-id="${escapeHtml(next.id)}">Complete mission</button></section>` : `<section class="empty-card today-empty"><span class="empty-rune">✦</span><h2>You're all caught up.</h2><p>Add a small mission when you're ready.</p><button class="button button-primary" data-action="add-quest">ADD A MISSION</button></section>`}
    ${missions.length > 1 ? `<section class="remaining-missions"><div class="section-heading"><div><p class="eyebrow">AFTER THIS</p><h2>Remaining missions</h2></div><span>${missions.length - 1}</span></div><div class="today-mission-list">${missions.slice(1).map((quest) => `<article class="today-mission"><div><span class="mission-type">${quest.kind === "bonus" ? "EXTRA" : "MUST-DO"}</span>${missionTiming(quest)}<h3>${escapeHtml(quest.title)}</h3><p>${escapeHtml(quest.description || "A small step that moves you forward.")}</p></div><button class="button button-outline" data-action="toggle-quest" data-id="${escapeHtml(quest.id)}">Complete</button></article>`).join("")}</div></section>` : ""}
    ${state.quests.some((quest) => quest.done) ? `<p class="today-completed">${state.quests.filter((quest) => quest.done).length} mission${state.quests.filter((quest) => quest.done).length === 1 ? "" : "s"} completed today.</p>` : ""}
    ${backupBanner(state)}
  </main>`;
}

const INTRO_STEPS = [
  { title: "A small system for real life", text: "Choose a few actions that matter to you. Hunter System keeps your progress on this device and helps you build a steady routine.", icon: "ᛉ" },
  { title: "Every completed mission earns XP", text: "Complete a mission to earn XP and grow a stat. XP raises your level. Completing missions on consecutive days adds a small streak bonus.", icon: "✦" },
  { title: "Start with today's missions", text: "Must-do missions are your daily priorities. Extra missions are optional. Start with one small action; you can edit or add more later.", icon: "◷" },
  { title: "Missed days are recoverable", text: "With Standard rules, a missed day costs 5 XP (up to 50). One missed day preserves your streak; two or more reset it. You can choose a gentler setting later.", icon: "◇" },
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

function setupWizard(state, selectedArea, setupName) {
  const selected = MISSION_PRESETS.find((area) => area.id === selectedArea) || MISSION_PRESETS[0];
  return `<main class="guided-screen setup-screen"><section class="guided-card setup-card" aria-labelledby="setup-title">
    <a class="brand guided-brand" href="#home" aria-label="Hunter System"><span class="rune">ᛉ</span><span>HUNTER<span class="brand-light"> SYSTEM</span></span></a>
    <p class="eyebrow">YOUR FIRST DAY</p><h1 id="setup-title">What would you like to focus on?</h1><p class="setup-intro">Pick one area. We'll add three small missions you can edit any time.</p>
    <div class="preset-grid" role="group" aria-label="Choose a life area">${MISSION_PRESETS.map((area) => `<button class="preset-option ${area.id === selected.id ? "selected" : ""}" type="button" data-action="select-area" data-area="${area.id}" aria-pressed="${area.id === selected.id}"><span aria-hidden="true">${area.icon}</span><strong>${escapeHtml(area.label)}</strong></button>`).join("")}</div>
    <label class="setup-name">What should we call you?<input name="setup-name" maxlength="40" value="${escapeHtml(setupName || "")}" placeholder="Your name (optional)" autocomplete="given-name"></label>
    <button class="button button-primary setup-confirm" data-action="setup-confirm">Start today's missions</button>
    <p class="setup-private">Your choices stay on this device.</p>
    <details class="preset-preview"><summary>Preview the ${selected.missions.length} ${escapeHtml(selected.label)} missions</summary><ul>${selected.missions.map((mission) => `<li>${escapeHtml(mission.title)}</li>`).join("")}</ul></details>
  </section></main>`;
}

function questCard(quest) {
  return `<article class="quest-card ${quest.done ? "is-done" : ""} ${quest.archived ? "is-archived" : ""}"><button class="quest-check" data-action="toggle-quest" data-id="${escapeHtml(quest.id)}" aria-label="${quest.done ? "Uncomplete" : "Complete"} ${escapeHtml(quest.title)}" aria-pressed="${Boolean(quest.done)}" ${quest.archived ? "disabled" : ""}>${quest.done ? "✓" : ""}</button>
    <div class="quest-main"><div class="quest-title-row"><h3>${escapeHtml(quest.title)}</h3><span class="quest-kind">${quest.kind === "bonus" ? "EXTRA" : "MUST-DO"}</span></div><div class="mission-meta">${missionTiming(quest)}${quest.skippedDate === businessDayKey() ? `<span class="mission-time">Skipped today</span>` : ""}</div><p>${escapeHtml(quest.description || "A step toward your next level.")}</p><div class="quest-reward"><span>✦ ${quest.xp} XP</span><span>◇ ${quest.gold} coins</span><span>${STAT_LABELS[quest.stat] || "Discipline"} +</span></div></div>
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
    <div class="quest-list">${core.length ? core.map(questCard).join("") : `<div class="empty-inline"><span>✦</span><p>No must-do missions yet. Add one small daily action.</p></div>`}</div>
    <div class="section-heading bonus-heading"><div><p class="eyebrow">OPTIONAL</p><h2>Extra missions</h2></div><button class="text-link" data-action="add-quest" data-kind="bonus">＋ ADD EXTRA</button></div>
    <div class="quest-list">${bonus.length ? bonus.map(questCard).join("") : `<div class="empty-inline"><span>◇</span><p>Extra missions are optional. Add one when you're ready.</p></div>`}</div>
    ${archived.length ? `<details class="archived-missions"><summary>Archived missions (${archived.length})</summary><div class="quest-list">${archived.map(questCard).join("")}</div></details>` : ""}
    <section class="panel penalty-note"><span class="note-icon">!</span><p><strong>Missed a day?</strong> With Standard rules, a missed day costs 5 XP, up to 50 XP. One missed day preserves your streak; two or more reset it. Open help for details.</p></section>
  </main>`;
}

function dungeonCard(goal) {
  const units = goal.units || [];
  const complete = units.filter((unit) => unit.done).length;
  const percent = units.length ? Math.round(complete / units.length * 100) : 0;
  return `<article class="dungeon-card"><div class="dungeon-top"><span class="dungeon-glyph">◈</span><span class="dungeon-status">${complete === units.length && units.length ? "COMPLETE" : "ACTIVE GOAL"}</span><button class="icon-button" data-action="edit-goal" data-id="${escapeHtml(goal.id)}" aria-label="Edit ${escapeHtml(goal.title)}">···</button></div>
    <h3>${escapeHtml(goal.title)}</h3><p>${escapeHtml(goal.description || "A long-term objective.")}</p><div class="dungeon-meta"><span>DEADLINE <b>${escapeHtml(goal.deadline || "Open")}</b></span><span>${units.length} STEPS</span></div>
    <div class="progress-track dungeon-progress"><span style="width:${percent}%"></span></div><div class="dungeon-footer"><span>${complete} / ${units.length} complete</span><span>${percent}%</span></div>
    <div class="milestone-list">${units.map((unit) => `<button class="milestone ${unit.done ? "done" : ""}" data-action="toggle-unit" data-goal="${escapeHtml(goal.id)}" data-id="${escapeHtml(unit.id)}" aria-pressed="${Boolean(unit.done)}"><span>${unit.done ? "✓" : "○"}</span><span>${escapeHtml(unit.title)}</span><small>+${unit.xp} XP</small></button>`).join("")}</div></article>`;
}

function dungeonsPage(state) {
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">LONG-TERM PLAN</p><h1>Long goals<span class="title-dot">.</span></h1><p>Dungeons are flavor for a goal you work on over time.</p></div><button class="button button-primary" data-action="add-goal">＋ ADD GOAL</button></div>
    ${state.goals.length ? `<div class="dungeon-grid">${state.goals.map(dungeonCard).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">◈</span><h2>No long goals yet.</h2><p>Set a goal and deadline. We'll divide it into smaller steps.</p><button class="button button-primary" data-action="add-goal">CREATE A LONG GOAL</button><button class="button button-quiet" data-action="example">LOAD EXAMPLE</button></section>`}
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
  const typeNames = { quest: "Mission", dungeon: "Long goal", boss: "Weekly challenge", shop: "Reward", review: "Review", penalty: "Missed-day penalty" };
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">YOUR ACTIVITY</p><h1>Activity log<span class="title-dot">.</span></h1><p>Your completed missions, rewards, and changes.</p></div><span class="record-count">${records.length} ENTRIES</span></div>
    ${records.length ? `<div class="timeline">${records.map((item) => `<article class="timeline-entry"><span class="timeline-mark ${item.type === "penalty" ? "negative" : ""}">${item.type === "penalty" ? "!" : "✦"}</span><div><div class="timeline-title"><strong>${escapeHtml(item.text)}</strong><time>${escapeHtml(item.date || "")}</time></div><span class="timeline-type">${escapeHtml(typeNames[item.type] || item.type || "Activity")}</span></div><span class="timeline-xp ${(item.xp || 0) < 0 ? "negative-text" : ""}">${item.xp ? `${item.xp > 0 ? "+" : ""}${item.xp} XP` : ""}</span></article>`).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">≋</span><h2>Your activity starts here.</h2><p>Completed missions, rewards, and changes will appear here.</p><a class="button button-outline" href="#quests">SEE MISSIONS</a></section>`}
  </main>`;
}

function settingsPage(state, storageInfo) {
  const backupDate = state.settings.lastBackupAt ? new Date(state.settings.lastBackupAt).toLocaleString() : "No backup yet";
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">YOUR SETTINGS</p><h1>Settings<span class="title-dot">.</span></h1><p>Your data stays on this device. Nothing is sent to a server.</p></div></div>
    <section class="settings-grid"><article class="panel settings-card"><p class="eyebrow">DATA & PRIVACY</p><h2>Your data, under your control.</h2><p>Hunter System stores all progress in this browser on this device. Export regularly so you can restore it later.</p>
      <div class="setting-row"><div><strong>Last backup</strong><span>${escapeHtml(backupDate)}</span></div><button class="button button-outline" data-action="export">EXPORT JSON</button></div>
      <div class="setting-row"><div><strong>Restore backup</strong><span>Import a Hunter System JSON file.</span></div><button class="button button-outline" data-action="import">IMPORT JSON</button></div>
      <div class="setting-row"><div><strong>Browser storage</strong><span>${escapeHtml(storageInfo)}</span></div><span class="local-badge">ON DEVICE</span></div>
    </article>
    <article class="panel settings-card"><p class="eyebrow">HELP</p><h2>Want a quick refresher?</h2><p>Review how missions, XP, streaks, and missed days work.</p><button class="button button-outline" data-action="open-intro">REOPEN INTRO</button></article>
    <article class="panel settings-card"><p class="eyebrow">PROFILE</p><h2>${escapeHtml(state.profile.name || "Hunter")}</h2><p>${escapeHtml(state.profile.dreams || "No personal goal added yet.")}</p><div class="setting-row"><div><strong>Daily time available</strong><span>${state.profile.hoursPerDay || 1} hours per day</span></div><button class="button button-outline" data-action="open-intake">EDIT PROFILE</button></div></article>
    <article class="panel settings-card stats-settings"><p class="eyebrow">YOUR PROGRESS</p><h2>Stats</h2><p>Each stat reflects the kind of effort behind your missions. Tap one to learn more.</p>${statCards(state)}</article>
    <article class="panel settings-card danger-card"><p class="eyebrow">DATA CONTROL</p><h2>Reset all progress</h2><p>This erases this device's saved data. Export a backup first if you may want it later.</p><button class="button button-danger" data-action="reset">RESET ALL DATA</button></article>
    </section><p class="privacy-footnote"><span>◉</span> PRIVATE BY DESIGN <i></i> NO ACCOUNTS <i></i> NO TRACKING</p>
  </main>`;
}

export function render(state, storageInfo = "Checking…", experience = {}) {
  if (experience.showIntro) return `${introView(experience.introStep)}${helpButton()}`;
  if (!state.setupComplete) return `${setupWizard(state, experience.selectedLifeArea, experience.setupName)}${helpButton()}`;
  const active = activeTab();
  const pages = { home: todayPage(state), quests: questsPage(state), dungeons: dungeonsPage(state), shop: shopPage(state), log: logPage(state), settings: settingsPage(state, storageInfo) };
  const view = pages[active] || pages.home;
  return `${topbar(state)}${view}${nav(pages[active] ? active : "home")}${helpButton()}`;
}
