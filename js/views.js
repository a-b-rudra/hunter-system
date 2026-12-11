import { businessDayKey, levelFromXp, rankForLevel, streakMultiplier, weekKey } from "./rules.js";

const STAT_LABELS = {
  strength: "STR", intelligence: "INT", vitality: "VIT",
  discipline: "DIS", focus: "FOC", creativity: "CRE",
};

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
    ["home", "⌂", "System"],
    ["quests", "✦", "Quests"],
    ["dungeons", "◈", "Dungeons"],
    ["shop", "◇", "Shop"],
    ["log", "≋", "Log"],
    ["settings", "⚙", "Settings"],
  ];
  return `<nav class="bottom-nav" aria-label="Main navigation">${tabs.map(([id, icon, label]) =>
    `<a class="nav-link ${active === id ? "active" : ""}" href="#${id}" ${active === id ? 'aria-current="page"' : ""}>
      <span class="nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>
    </a>`).join("")}</nav>`;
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
  return `<section class="stat-grid" aria-label="Hunter stats">${Object.entries(STAT_LABELS).map(([key, short]) => `
    <article class="stat-chip"><span class="stat-code">${short}</span><strong>${state.stats[key] || 0}</strong><span class="stat-label">${key}</span>
    <span class="stat-line"><i style="width:${Math.min(100, Math.log10((state.stats[key] || 0) + 1) * 28)}%"></i></span></article>`).join("")}</section>`;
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

function home(state) {
  const level = levelFromXp(state.xp);
  const multiplier = streakMultiplier(state.streak);
  const boss = weekCounts(state);
  const today = new Date(`${businessDayKey()}T12:00:00`);
  const sunday = today.getDay() === 0;
  const reviewedWeek = state.reviews.some((entry) => entry.week === weekKey(businessDayKey()));
  const quests = state.quests.filter((quest) => !quest.done);
  return `<main class="content">
    ${backupBanner(state)}
    <section class="hero">
      <div class="hero-copy"><p class="eyebrow">YOUR DAILY STATUS</p><h1>Welcome back,<br><span>${escapeHtml(state.profile.name || "Hunter")}.</span></h1>
      <p class="hero-sub">Every small victory sharpens the blade.</p><a class="button button-primary" href="#quests">VIEW TODAY'S QUESTS <span aria-hidden="true">↗</span></a></div>
      <div class="level-orb"><div class="orb-inner"><span>LEVEL</span><strong>${level}</strong><small>${rankForLevel(level)} RANK</small></div></div>
      <div class="hero-corners" aria-hidden="true"></div>
    </section>
    <section class="metric-row" aria-label="Progress summary">
      <article class="metric"><span class="metric-icon blue">✦</span><div><span class="metric-label">TOTAL XP</span><strong>${state.xp.toLocaleString()}</strong><small>+${quests.length ? quests[0].xp : 0} next clear</small></div></article>
      <article class="metric"><span class="metric-icon amber">◷</span><div><span class="metric-label">CURRENT STREAK</span><strong>${state.streak} <small>days</small></strong><small class="good">${multiplier.toFixed(2)}× multiplier</small></div></article>
      <article class="metric"><span class="metric-icon gold">◇</span><div><span class="metric-label">GOLD</span><strong>${state.gold.toLocaleString()}</strong><small>Earned through action</small></div></article>
    </section>
    <div class="section-heading"><div><p class="eyebrow">CHARACTER BUILD</p><h2>Hunter attributes</h2></div><a class="text-link" href="#log">VIEW LOG →</a></div>
    ${statCards(state)}
    <div class="home-columns">
      <section class="panel boss-panel"><div class="section-heading"><div><p class="eyebrow">WEEKLY CHALLENGE</p><h2>Weekly boss</h2></div><span class="boss-mark">BOSS</span></div>
        <p>Clear ${boss.target} quests this week to defeat the gatekeeper.</p><div class="progress-track boss-progress"><span style="width:${Math.min(100, boss.done / boss.target * 100)}%"></span></div>
        <div class="boss-footer"><span>${boss.done} / ${boss.target} clears</span><strong>+250 XP · +100 G</strong></div>
        ${boss.done >= boss.target ? `<button class="button button-small boss-claim" data-action="claim-boss" data-week="${boss.week}" ${boss.claimed ? "disabled" : ""}>${boss.claimed ? "BOSS DEFEATED" : "CLAIM BOSS REWARD"}</button>` : ""}
      </section>
      ${heatmap(state)}
    </div>
    ${sunday && !reviewedWeek ? `<section class="review-callout"><span class="review-sigil">◎</span><div><p class="eyebrow">SUNDAY RESET</p><strong>Time for your weekly review.</strong><span>Keep what worked. Reforge what didn't.</span></div><button class="button button-outline" data-action="review">START REVIEW</button></section>` : ""}
    ${!state.goals.length && !state.quests.length ? `<section class="empty-card"><span class="empty-rune">ᛉ</span><h2>Your system is waiting.</h2><p>Set your first intention, then turn it into a dungeon.</p><button class="button button-primary" data-action="open-intake">START YOUR AWAKENING</button><button class="button button-quiet" data-action="example">LOAD EXAMPLE</button></section>` : ""}
  </main>`;
}

function questCard(quest) {
  return `<article class="quest-card ${quest.done ? "is-done" : ""}"><button class="quest-check" data-action="toggle-quest" data-id="${escapeHtml(quest.id)}" aria-label="${quest.done ? "Unclear" : "Clear"} ${escapeHtml(quest.title)}" aria-pressed="${Boolean(quest.done)}">${quest.done ? "✓" : ""}</button>
    <div class="quest-main"><div class="quest-title-row"><h3>${escapeHtml(quest.title)}</h3><span class="quest-kind">${quest.kind === "bonus" ? "BONUS" : "CORE"}</span></div><p>${escapeHtml(quest.description || "A step toward your next rank.")}</p><div class="quest-reward"><span>✦ ${quest.xp} XP</span><span>◇ ${quest.gold} G</span><span>${(STAT_LABELS[quest.stat] || "DIS")} +</span></div></div>
    <button class="icon-button" data-action="edit-quest" data-id="${escapeHtml(quest.id)}" aria-label="Edit ${escapeHtml(quest.title)}">···</button></article>`;
}

function questsPage(state) {
  const core = state.quests.filter((quest) => quest.kind !== "bonus");
  const bonus = state.quests.filter((quest) => quest.kind === "bonus");
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">DAILY PROTOCOL</p><h1>Quests<span class="title-dot">.</span></h1><p>Small wins compound into extraordinary change.</p></div><button class="button button-primary" data-action="add-quest">＋ NEW QUEST</button></div>
    <div class="quest-summary"><span><b>${state.quests.filter((q) => q.done).length}</b> completed</span><span>${state.streak} day streak</span><span>${streakMultiplier(state.streak).toFixed(2)}× XP</span></div>
    <div class="section-heading"><div><p class="eyebrow">NON-NEGOTIABLES</p><h2>Core quests</h2></div><span class="muted">${core.filter((q) => q.done).length}/${core.length} CLEAR</span></div>
    <div class="quest-list">${core.length ? core.map(questCard).join("") : `<div class="empty-inline"><span>✦</span><p>No core quests yet. Add one repeatable action.</p></div>`}</div>
    <div class="section-heading bonus-heading"><div><p class="eyebrow">EXTRA CREDIT</p><h2>Bonus quests</h2></div><button class="text-link" data-action="add-quest" data-kind="bonus">＋ ADD BONUS</button></div>
    <div class="quest-list">${bonus.length ? bonus.map(questCard).join("") : `<div class="empty-inline"><span>◇</span><p>Bonus quests are optional. Add one when you're ready.</p></div>`}</div>
    <section class="panel penalty-note"><span class="note-icon">!</span><p><strong>Missed a day?</strong> The system deducts 5 XP per missed day, up to 50 XP. A single missed day preserves your streak; two or more resets it.</p></section>
  </main>`;
}

function dungeonCard(goal) {
  const units = goal.units || [];
  const complete = units.filter((unit) => unit.done).length;
  const percent = units.length ? Math.round(complete / units.length * 100) : 0;
  return `<article class="dungeon-card"><div class="dungeon-top"><span class="dungeon-glyph">◈</span><span class="dungeon-status">${complete === units.length && units.length ? "CLEARED" : "ACTIVE GATE"}</span><button class="icon-button" data-action="edit-goal" data-id="${escapeHtml(goal.id)}" aria-label="Edit ${escapeHtml(goal.title)}">···</button></div>
    <h3>${escapeHtml(goal.title)}</h3><p>${escapeHtml(goal.description || "A long-term objective.")}</p><div class="dungeon-meta"><span>DEADLINE <b>${escapeHtml(goal.deadline || "Open")}</b></span><span>${units.length} MILESTONES</span></div>
    <div class="progress-track dungeon-progress"><span style="width:${percent}%"></span></div><div class="dungeon-footer"><span>${complete} / ${units.length} complete</span><span>${percent}%</span></div>
    <div class="milestone-list">${units.map((unit) => `<button class="milestone ${unit.done ? "done" : ""}" data-action="toggle-unit" data-goal="${escapeHtml(goal.id)}" data-id="${escapeHtml(unit.id)}" aria-pressed="${Boolean(unit.done)}"><span>${unit.done ? "✓" : "○"}</span><span>${escapeHtml(unit.title)}</span><small>+${unit.xp} XP</small></button>`).join("")}</div></article>`;
}

function dungeonsPage(state) {
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">LONG-RANGE MISSIONS</p><h1>Dungeons<span class="title-dot">.</span></h1><p>Break the impossible into the next possible step.</p></div><button class="button button-primary" data-action="add-goal">＋ NEW DUNGEON</button></div>
    ${state.goals.length ? `<div class="dungeon-grid">${state.goals.map(dungeonCard).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">◈</span><h2>No active gates.</h2><p>Capture a goal with a deadline. The system will split it into milestones.</p><button class="button button-primary" data-action="add-goal">CREATE A DUNGEON</button><button class="button button-quiet" data-action="example">LOAD EXAMPLE</button></section>`}
  </main>`;
}

function shopPage(state) {
  const items = state.items.length ? state.items : [];
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">REWARD EXCHANGE</p><h1>Gold shop<span class="title-dot">.</span></h1><p>Trade earned gold for something that matters to you.</p></div><div class="gold-balance"><span>YOUR BALANCE</span><strong>◇ ${state.gold}</strong></div></div>
    <div class="shop-toolbar"><p>Rewards are real-world treats you choose for yourself.</p><button class="button button-outline" data-action="add-item">＋ ADD REWARD</button></div>
    ${items.length ? `    <div class="shop-grid">${items.map((item) => `<article class="shop-card"><button class="icon-button shop-edit" data-action="edit-item" data-id="${escapeHtml(item.id)}" aria-label="Edit ${escapeHtml(item.name)}">···</button><span class="shop-art">${escapeHtml(item.emoji || "✧")}</span><p class="eyebrow">PERSONAL REWARD</p><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description || "A well-earned reward.")}</p><div class="shop-buy"><strong>◇ ${item.cost} G</strong><button class="button button-small" data-action="buy-item" data-id="${escapeHtml(item.id)}" ${state.gold < item.cost ? "disabled" : ""}>REDEEM</button></div></article>`).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">◇</span><h2>Your rewards, your rules.</h2><p>Add rewards you genuinely look forward to.</p><button class="button button-primary" data-action="add-item">CREATE FIRST REWARD</button></section>`}
  </main>`;
}

function logPage(state) {
  const records = state.log;
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">HUNTER RECORD</p><h1>Activity log<span class="title-dot">.</span></h1><p>Every clear, every lesson, all in one place.</p></div><span class="record-count">${records.length} ENTRIES</span></div>
    ${records.length ? `<div class="timeline">${records.map((item) => `<article class="timeline-entry"><span class="timeline-mark ${item.type === "penalty" ? "negative" : ""}">${item.type === "penalty" ? "!" : "✦"}</span><div><div class="timeline-title"><strong>${escapeHtml(item.text)}</strong><time>${escapeHtml(item.date || "")}</time></div><span class="timeline-type">${escapeHtml(item.type || "system").toUpperCase()}</span></div><span class="timeline-xp ${(item.xp || 0) < 0 ? "negative-text" : ""}">${item.xp ? `${item.xp > 0 ? "+" : ""}${item.xp} XP` : ""}</span></article>`).join("")}</div>` : `<section class="empty-card"><span class="empty-rune">≋</span><h2>Your story starts here.</h2><p>Quest clears, rewards, and penalties will appear in this record.</p><a class="button button-outline" href="#quests">OPEN QUESTS</a></section>`}
  </main>`;
}

function settingsPage(state, storageInfo) {
  const backupDate = state.settings.lastBackupAt ? new Date(state.settings.lastBackupAt).toLocaleString() : "No backup yet";
  return `<main class="content page-content"><div class="page-title"><div><p class="eyebrow">SYSTEM CONFIGURATION</p><h1>Settings<span class="title-dot">.</span></h1><p>Your data stays on this device. Nothing is sent to a server.</p></div></div>
    <section class="settings-grid"><article class="panel settings-card"><p class="eyebrow">DATA & PRIVACY</p><h2>Your data, under your control.</h2><p>Hunter System stores all progress in this browser on this device. Export regularly so you can restore it later.</p>
      <div class="setting-row"><div><strong>Last backup</strong><span>${escapeHtml(backupDate)}</span></div><button class="button button-outline" data-action="export">EXPORT JSON</button></div>
      <div class="setting-row"><div><strong>Restore backup</strong><span>Import a Hunter System JSON file.</span></div><button class="button button-outline" data-action="import">IMPORT JSON</button></div>
      <div class="setting-row"><div><strong>Browser storage</strong><span>${escapeHtml(storageInfo)}</span></div><span class="local-badge">ON DEVICE</span></div>
    </article>
    <article class="panel settings-card"><p class="eyebrow">PLAYER PROFILE</p><h2>${escapeHtml(state.profile.name || "New Hunter")}</h2><p>${escapeHtml(state.profile.dreams || "No north star added yet.")}</p><div class="setting-row"><div><strong>Daily availability</strong><span>${state.profile.hoursPerDay || 1} hours per day</span></div><button class="button button-outline" data-action="open-intake">EDIT PROFILE</button></div></article>
    <article class="panel settings-card danger-card"><p class="eyebrow">DANGER ZONE</p><h2>Reset all progress</h2><p>This erases this device's saved data. Export a backup first if you may want it later.</p><button class="button button-danger" data-action="reset">RESET ALL DATA</button></article>
    </section><p class="privacy-footnote"><span>◉</span> PRIVATE BY DESIGN <i></i> NO ACCOUNTS <i></i> NO TRACKING</p>
  </main>`;
}

export function render(state, storageInfo = "Checking…") {
  const active = activeTab();
  const pages = { home: home(state), quests: questsPage(state), dungeons: dungeonsPage(state), shop: shopPage(state), log: logPage(state), settings: settingsPage(state, storageInfo) };
  const view = pages[active] || pages.home;
  return `${topbar(state)}${view}${nav(pages[active] ? active : "home")}`;
}
