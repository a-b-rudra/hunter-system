import { applyPendingPenalty, applyQuestReward, businessDayKey, completeComeback, createInitialState, daysBetween, goalPlan, guessMissionStat, levelFromXp, MISSION_PRESETS, rollover, SCHEMA_VERSION, STAT_GUIDE, undoQuestReward, weekKey } from "./rules.js";
import { loadState, saveState, STORAGE_KEY, validateImport } from "./state.js";
import { splitGoal } from "./chunker.js";
import { escapeHtml, render } from "./views.js";

const app = document.querySelector("#app");
const dialog = document.querySelector("#edit-dialog");
const toast = document.querySelector("#toast");
const importFile = document.querySelector("#import-file");
let state;
let undoSnapshot = null;
let toastTimer;
let storageInfo = "Storage estimate unavailable";
let introStep = 0;
let introVisible = false;
let selectedLifeArea = "career";
let selectedDifficulty = "standard";
let setupNameDraft = "";
let missionPressTimer;
let missionPressPoint;
let deferredInstallPrompt = null;

const id = () => globalThis.crypto?.randomUUID?.() || `hs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const today = () => businessDayKey();
const clone = (value) => structuredClone(value);

function persist() {
  state.schemaVersion = SCHEMA_VERSION;
  state = saveState(state);
}

function initInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    renderApp();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    state.settings.installed = true;
    persist();
    renderApp();
  });
}

function renderApp() {
  app.innerHTML = render(state, storageInfo, appExperience());
  if (navigator.storage?.estimate) {
    navigator.storage.estimate().then(({ usage = 0, quota = 0 }) => {
      storageInfo = `${formatBytes(usage)} used${quota ? ` of ${formatBytes(quota)}` : ""}`;
      if (location.hash === "#settings") app.innerHTML = render(state, storageInfo, appExperience());
    }).catch((error) => console.warn("Storage estimate unavailable.", error));
  }
}

function appExperience() {
  return {
    showIntro: introVisible || (!state.setupComplete && !state.introComplete),
    introStep,
    selectedLifeArea,
    selectedDifficulty,
    setupName: setupNameDraft,
    canInstall: Boolean(deferredInstallPrompt),
    isIos: /iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone,
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function showToast(message, actionLabel = "", action = null) {
  clearTimeout(toastTimer);
  toast.innerHTML = `<span>${escapeHtml(message)}</span>${actionLabel ? `<button type="button" class="toast-action">${escapeHtml(actionLabel)}</button>` : ""}`;
  toast.classList.add("visible");
  const button = toast.querySelector(".toast-action");
  if (button && action) button.addEventListener("click", action, { once: true });
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 5000);
}

function snapshotForUndo() {
  undoSnapshot = clone(state);
}

function showUndoToast(message) {
  showToast(message, "UNDO", () => {
    if (!undoSnapshot) return;
    state = clone(undoSnapshot);
    undoSnapshot = null;
    persist();
    renderApp();
    showToast("Change undone.");
  });
}

function offerHelpHint() {
  if (!state.setupComplete || state.settings.helpHintSeen) return;
  state.settings.helpHintSeen = true;
  persist();
  setTimeout(() => showToast("Tip: tap ? on any screen for plain-language help."), 1200);
}

function showError(error) {
  showToast(error instanceof Error ? error.message : "Something went wrong.");
}

function celebrate(kind = "mission") {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    app.classList.remove("celebrating", "celebrating-level", "celebrating-goal");
    void app.offsetWidth;
    app.classList.add(kind === "level-up" ? "celebrating-level" : kind === "goal" ? "celebrating-goal" : "celebrating");
    setTimeout(() => app.classList.remove("celebrating", "celebrating-level", "celebrating-goal"), 700);
  }
  if (!state.settings.soundEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    const audio = new AudioContextClass();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = kind === "level-up" ? 740 : kind === "goal" ? 620 : 520;
    gain.gain.setValueAtTime(0.06, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.18);
    oscillator.addEventListener("ended", () => audio.close(), { once: true });
  } catch (error) {
    console.warn("Celebration sound could not be played.", error);
  }
}

function downloadReminderCalendar() {
  const date = new Date();
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const content = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hunter System//Daily Reminder//EN",
    "BEGIN:VEVENT", `UID:hunter-system-${id()}@local`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART:${ymd}T090000`, "DURATION:PT15M", "RRULE:FREQ=DAILY",
    "SUMMARY:Hunter System daily check-in", "DESCRIPTION:Open Hunter System and choose one small mission.",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "hunter-system-reminder.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function installApp() {
  if (!deferredInstallPrompt) {
    showToast("Use your browser menu to install this app.");
    return;
  }
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  await prompt.prompt();
  const choice = await prompt.userChoice;
  if (choice.outcome === "accepted") {
    state.settings.installed = true;
    persist();
  }
  renderApp();
}

function currentDayRecord() {
  let record = state.days.find((day) => day.date === today());
  if (!record) {
    record = { date: today(), clears: 0 };
    state.days.push(record);
  }
  return record;
}

function beginActiveDay() {
  const key = today();
  const previous = state.settings.lastActiveDate;
  if (key !== previous) {
    const gap = previous ? daysBetween(previous, key) : 0;
    const skipped = Math.max(0, gap - 1);
    state.streak = previous && skipped <= 1 ? state.streak + 1 : 1;
    state.settings.lastActiveDate = key;
    state.settings.lastMissedCheckedDate = key;
    state.settings.missedDaysCharged = 0;
  }
}

function recordLog(type, text, xp = 0, extra = {}) {
  state.log.unshift({ id: id(), date: today(), type, text, xp, ...extra });
  state.log = state.log.slice(0, 500);
}

function toggleQuest(quest) {
  if (quest.done) {
    snapshotForUndo();
    const reward = quest.lastReward;
    if (reward) {
      undoQuestReward(state, reward);
      state.streak = reward.previousStreak;
      state.settings.lastActiveDate = reward.previousActiveDate;
      state.settings.lastMissedCheckedDate = reward.previousMissedCheckedDate || null;
      state.settings.missedDaysCharged = Number(reward.previousMissedDaysCharged) || 0;
      const day = state.days.find((entry) => entry.date === reward.date);
      if (day) day.clears = Math.max(0, day.clears - 1);
      state.log = state.log.filter((entry) => entry.id !== reward.logId);
    }
    quest.done = false;
    delete quest.lastReward;
    persist();
    renderApp();
    showUndoToast("Mission unchecked.");
    return;
  }

  snapshotForUndo();
  const previousStreak = state.streak;
  const previousActiveDate = state.settings.lastActiveDate;
  const previousMissedCheckedDate = state.settings.lastMissedCheckedDate;
  const previousMissedDaysCharged = state.settings.missedDaysCharged;
  const levelBefore = levelFromXp(state.xp);
  beginActiveDay();
  const reward = applyQuestReward(state, quest);
  const day = currentDayRecord();
  day.clears += 1;
  const logId = id();
  state.log.unshift({ id: logId, date: today(), type: "quest", text: quest.title, xp: reward.xp, stat: quest.stat || "discipline" });
  quest.done = true;
  quest.lastReward = {
    ...reward, previousStreak, previousActiveDate, previousMissedCheckedDate,
    previousMissedDaysCharged,
    date: today(), logId,
  };
  persist();
  renderApp();
  celebrate(levelFromXp(state.xp) > levelBefore ? "level-up" : "mission");
  if (navigator.vibrate) navigator.vibrate(24);
  showUndoToast(`+${reward.xp} XP · +${reward.gold} coins`);
}

function openDialog(title, body, submitLabel, onSubmit, options = {}) {
  dialog.innerHTML = `<form method="dialog" class="modal-form" id="modal-form"><div class="modal-head"><div><p class="eyebrow">${escapeHtml(options.eyebrow || "DETAILS")}</p><h2 id="dialog-title">${escapeHtml(title)}</h2></div><button class="icon-button" type="button" data-action="close-dialog" aria-label="Close dialog">×</button></div>${body}<div class="modal-actions"><button class="button button-quiet" value="cancel" type="button" data-action="close-dialog">CLOSE</button><button class="button button-primary" type="submit">${escapeHtml(submitLabel)}</button></div></form>`;
  dialog.showModal();
  const form = dialog.querySelector("#modal-form");
  if (form.querySelector("[data-goal-preview]")) refreshGoalPreview(form);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      onSubmit(new FormData(form));
      dialog.close();
    } catch (error) {
      showError(error);
    }
  });
}

function refreshGoalPreview(form) {
  const preview = form.querySelector("[data-goal-preview]");
  if (!preview) return;
  const deadline = String(form.elements.deadline.value || "");
  const totalUnits = Number(form.elements.totalUnits.value) || 1;
  const summary = preview.querySelector(".goal-preview-summary");
  if (!deadline) {
    summary.textContent = "Add a deadline to see your weekly target, daily suggestion, and finish date.";
    return;
  }
  const plan = goalPlan(totalUnits, deadline);
  const hoursPerDay = Math.max(0.5, Number(form.elements.hours.value) || 1);
  const minutesPerUnit = Math.round(hoursPerDay * 60 / plan.dailyTarget);
  const finishDate = new Date(`${plan.finishDate}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  summary.textContent = `${plan.weeklyTarget} units per week · daily suggestion: ${plan.dailyTarget} unit${plan.dailyTarget === 1 ? "" : "s"} (${minutesPerUnit} min/unit from your ${hoursPerDay}h/day) · target finish ${finishDate}`;
}

function openHelp() {
  const terms = [
    ["XP", "Experience points earned by completing missions. XP raises your level."],
    ["Level and rank", "Your level grows as you earn XP. Rank is a themed badge for level milestones."],
    ["Streak", "The number of consecutive days you complete a mission. A longer streak adds a small XP bonus."],
    ["Must-do (Core)", "A daily priority. You decide what counts as essential."],
    ["Extra (Bonus)", "An optional mission for days when you have more time."],
    ["Long goal (Dungeon)", "A bigger goal with a deadline, divided into smaller steps."],
    ["Weekly challenge (Boss)", "A weekly target that rewards you when you reach it."],
    ["Coins (Gold)", "A reward balance earned from missions and spent in the shop."],
    ["Stats", "Six areas that show what kind of effort your missions build. Choose a stat when you create a mission."],
    ["Missed days", "Standard rules remove 5 XP per missed day, up to 50. One missed day preserves your streak; two or more reset it."],
  ];
  const body = `<dl class="help-glossary">${terms.map(([term, meaning]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(meaning)}</dd></div>`).join("")}</dl><p class="form-note">Your progress is stored only in this browser on this device.</p>`;
  openDialog("Quick help", body, "CLOSE HELP", () => {}, { eyebrow: "PLAIN-LANGUAGE GUIDE" });
}

function openStatHelp(statKey) {
  const stat = STAT_GUIDE[statKey];
  if (!stat) throw new Error("That stat is not available.");
  openDialog(stat.label, `<p class="stat-help-meaning">${escapeHtml(stat.meaning)}.</p><p>${escapeHtml(stat.raises)}</p>`, "GOT IT", () => {}, { eyebrow: "WHAT THIS STAT MEANS" });
}

function openIntake(editing = false) {
  const profile = state.profile;
  const goalFields = editing ? "" : `<div class="field-row"><label class="field">First goal deadline<input type="date" name="deadline" value="${escapeHtml(state.goals[0]?.deadline || "")}"></label>
      <label class="field">Goal units<input type="number" name="totalUnits" min="1" value="${Number(state.goals[0]?.totalUnits) || 12}" required></label></div>
    <label class="field">First goal <span class="optional">OPTIONAL</span><input name="goalTitle" maxlength="80" value="${escapeHtml(state.goals[0]?.title || "")}" placeholder="e.g. Run my first 10K"></label>
    <label class="field">Goal stat<input name="stat" value="${escapeHtml(state.goals[0]?.stat || "focus")}" list="stat-options"><datalist id="stat-options"><option value="strength"><option value="intelligence"><option value="vitality"><option value="discipline"><option value="focus"><option value="creativity"></datalist></label>`;
  const body = `<label class="field">Your name<input name="name" maxlength="40" required value="${escapeHtml(profile.name)}" placeholder="What should we call you?"></label>
    <label class="field">What matters to you?<textarea name="dreams" rows="2" maxlength="300" placeholder="What are you building toward?">${escapeHtml(profile.dreams)}</textarea></label>
    <label class="field">Daily time available<input type="number" name="hours" min="0.5" max="24" step="0.5" value="${Number(profile.hoursPerDay) || 1}" required></label>
    ${goalFields}
    ${editing ? "" : `<p class="form-note">Your long goal is divided into smaller weekly steps. Nothing leaves this device.</p>`}`;
  openDialog(editing ? "Edit your profile" : "Set up your profile", body, editing ? "SAVE PROFILE" : "BEGIN", (data) => {
    const name = String(data.get("name") || "").trim();
    if (!name) throw new Error("Please enter a Hunter name.");
    state.profile = { ...profile, name, dreams: String(data.get("dreams") || "").trim(), hoursPerDay: Number(data.get("hours")) || 1 };
    const title = String(data.get("goalTitle") || "").trim();
    const deadline = String(data.get("deadline") || "");
    if (title && !deadline && !state.goals.length) throw new Error("Add a deadline for your first long goal.");
    if (title && deadline && !state.goals.length) {
      const goal = {
        id: id(), title, description: state.profile.dreams, deadline,
        totalUnits: Math.max(1, Number(data.get("totalUnits")) || 1),
        xpPerUnit: 30, stat: safeStat(data.get("stat")), createdAt: new Date().toISOString(),
      };
      goal.units = splitGoal(goal);
      state.goals.push(goal);
    }
    state.onboardingComplete = true;
    state.setupComplete = true;
    state.introComplete = true;
    if (!state.settings.lastRolledDate) state.settings.lastRolledDate = today();
    persist();
    renderApp();
    showToast(editing ? "Profile updated." : "System initialized. Let's begin.");
  });
}

function finishIntro() {
  introVisible = false;
  introStep = 0;
  state.introComplete = true;
  persist();
  renderApp();
}

function finishSetup() {
  const selected = MISSION_PRESETS.find((area) => area.id === selectedLifeArea);
  if (!selected) throw new Error("Choose a focus area to continue.");
  const name = String(app.querySelector('[name="setup-name"]')?.value || "").trim();
  const difficulty = app.querySelector('[name="setup-difficulty"]:checked')?.value;
  selectedDifficulty = ["gentle", "standard", "hardcore"].includes(difficulty) ? difficulty : "standard";
  state.profile = { ...state.profile, name: name || state.profile.name || "Hunter", lifeArea: selected.id };
  state.settings.difficulty = selectedDifficulty;
  if (!state.quests.length) {
    state.quests = selected.missions.map((mission) => ({
      ...mission, id: id(), done: false,
    }));
  }
  state.onboardingComplete = true;
  state.setupComplete = true;
  state.introComplete = true;
  if (!state.settings.lastRolledDate) state.settings.lastRolledDate = today();
  persist();
  location.hash = "#home";
  renderApp();
  showToast("Your first missions are ready.");
  offerHelpHint();
}

function safeStat(value) {
  const valid = ["strength", "intelligence", "vitality", "discipline", "focus", "creativity"];
  return valid.includes(String(value)) ? String(value) : "focus";
}

function addQuest(kind = "core", existing = null) {
  const quest = existing || { title: "", description: "", xp: 20, gold: 5, stat: "discipline", kind };
  const selectedDifficulty = [10, 20, 40].includes(Number(quest.xp)) ? Number(quest.xp) : null;
  const difficulties = [[10, "Easy"], [20, "Medium"], [40, "Hard"]];
  const templates = MISSION_PRESETS.flatMap((area) => area.missions.map((mission, index) =>
    `<option value="${area.id}:${index}">${escapeHtml(area.label)} — ${escapeHtml(mission.title)}</option>`)).join("");
  const days = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]];
  const body = `<label class="field">What will you do?<input name="title" required maxlength="70" value="${escapeHtml(quest.title)}" placeholder="e.g. Read for 20 minutes"></label>
    <fieldset class="difficulty-picker"><legend>Choose a size</legend>${difficulties.map(([xp, label]) => `<label class="difficulty-option"><input type="radio" name="difficulty" value="${xp}" ${selectedDifficulty === xp ? "checked" : ""}><span>${label}<strong>${xp} XP</strong></span></label>`).join("")}</fieldset>
    <label class="field">Stat<select name="stat">${Object.entries(STAT_GUIDE).map(([key, stat]) => `<option value="${key}" ${quest.stat === key ? "selected" : ""}>${stat.label}</option>`).join("")}</select></label>
    <details class="advanced-fields"><summary>Advanced options</summary>
      <label class="field">Start from a template<select name="template"><option value="">Choose an optional template</option>${templates}</select></label>
      <label class="field">Description<input name="description" maxlength="120" value="${escapeHtml(quest.description || "")}" placeholder="Optional reminder"></label>
      <div class="field-row"><label class="field">Coins earned<input name="gold" type="number" min="0" max="1000" value="${Number(quest.gold) || 0}" required></label><label class="field">Mission type<select name="kind"><option value="core" ${quest.kind === "core" ? "selected" : ""}>Must-do</option><option value="bonus" ${quest.kind === "bonus" ? "selected" : ""}>Extra</option></select></label></div>
      <label class="field">Time of day (optional)<input name="time" type="time" value="${escapeHtml(quest.time || "")}"></label>
      <fieldset class="repeat-days"><legend>Repeat on (leave blank for every day)</legend>${days.map(([value, label]) => `<label><input type="checkbox" name="repeatDays" value="${value}" ${quest.repeatDays?.includes(Number(value)) ? "checked" : ""}><span>${label}</span></label>`).join("")}</fieldset>
    </details>`;
  openDialog(existing ? "Edit this mission" : "Add a mission", body, existing ? "SAVE MISSION" : "ADD MISSION", (data) => {
    const title = String(data.get("title") || "").trim();
    if (!title) throw new Error("Mission name can't be empty.");
    const updated = {
      ...quest,
      title,
      description: String(data.get("description") || "").trim(),
      xp: Math.max(1, Number(data.get("difficulty")) || Number(quest.xp) || 20),
      gold: Math.max(0, Number(data.get("gold")) || 0),
      kind: String(data.get("kind") || quest.kind || "core"),
      stat: safeStat(data.get("stat")),
      time: String(data.get("time") || ""),
      repeatDays: data.getAll("repeatDays").map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    };
    if (existing) Object.assign(existing, updated);
    else state.quests.push({ ...updated, id: id(), done: false, archived: false, skippedDate: "" });
    persist();
    renderApp();
    showToast(existing ? "Mission updated." : "Mission added.");
  });
}

function openMissionMenu(quest) {
  const actionButton = (action, label, style = "") =>
    `<button class="button ${style}" type="button" data-action="mission-menu-action" data-id="${escapeHtml(quest.id)}" data-mission-action="${action}">${label}</button>`;
  const body = `<div class="mission-menu-actions">${actionButton("edit", "Edit mission", "button-outline")}${quest.archived ? actionButton("restore", "Restore mission", "button-outline") : `${quest.done ? "" : actionButton("skip", "Skip today", "button-quiet")}${actionButton("archive", "Archive mission", "button-quiet")}`}${actionButton("delete", "Delete mission", "button-danger")}</div>`;
  openDialog("Mission options", body, "DONE", () => {});
}

function handleMissionMenuAction(button) {
  const quest = state.quests.find((entry) => entry.id === button.dataset.id);
  if (!quest) throw new Error("This mission is no longer available.");
  const action = button.dataset.missionAction;
  dialog.close();
  if (action === "edit") {
    addQuest(quest.kind, quest);
  } else if (action === "restore") {
    quest.archived = false;
    persist();
    renderApp();
    showToast("Mission restored.");
  } else if (action === "skip") {
    snapshotForUndo();
    quest.skippedDate = today();
    persist();
    renderApp();
    showUndoToast("Mission skipped for today.");
  } else if (action === "archive") {
    snapshotForUndo();
    quest.archived = true;
    persist();
    renderApp();
    showUndoToast("Mission archived.");
  } else if (action === "delete") {
    snapshotForUndo();
    state.quests = state.quests.filter((entry) => entry.id !== quest.id);
    persist();
    renderApp();
    showUndoToast("Mission deleted.");
  }
}

function addGoal(existing = null) {
  const goal = existing || { title: "", description: "", deadline: "", totalUnits: 12, xpPerUnit: 30, stat: "focus", hoursPerDay: state.profile.hoursPerDay || 1 };
  const body = `<label class="field">Goal name<input name="title" required maxlength="80" value="${escapeHtml(goal.title)}" placeholder="e.g. Learn conversational Japanese"></label>
    <label class="field">Why it matters<input name="description" maxlength="150" value="${escapeHtml(goal.description || "")}" placeholder="A short reminder of the bigger picture"></label>
    <div class="field-row"><label class="field">Deadline<input type="date" name="deadline" value="${escapeHtml(goal.deadline)}" required></label><label class="field">Total units<input type="number" name="totalUnits" value="${Number(goal.totalUnits) || 1}" min="1" required></label></div>
    <label class="field">Hours available per day<input name="hours" type="number" min="0.5" max="24" step="0.5" value="${Number(goal.hoursPerDay) || 1}" required></label>
    <div class="field-row"><label class="field">XP per step<input name="xp" type="number" min="1" max="1000" value="${Number(goal.xpPerUnit) || 30}" required></label><label class="field">Stat<select name="stat">${Object.entries(STAT_GUIDE).map(([key, stat]) => `<option value="${key}" ${goal.stat === key ? "selected" : ""}>${stat.label}</option>`).join("")}</select></label></div>
    <section class="goal-preview" data-goal-preview><p class="eyebrow">YOUR PLAN</p><p class="goal-preview-summary"></p></section>
    ${existing ? `<label class="field check-field"><input type="checkbox" name="delete"> Delete this long goal</label>` : ""}`;
  openDialog(existing ? "Edit long goal" : "Add a long goal", body, existing ? "SAVE GOAL" : "CREATE GOAL", (data) => {
    if (existing && data.get("delete")) {
      snapshotForUndo();
      state.goals = state.goals.filter((entry) => entry.id !== existing.id);
      persist();
      renderApp();
      showUndoToast("Long goal deleted.");
      return;
    }
    const title = String(data.get("title") || "").trim();
    const deadline = String(data.get("deadline") || "");
    if (!title || !deadline) throw new Error("Enter a goal name and deadline.");
    const edited = {
      ...goal,
      title,
      description: String(data.get("description") || "").trim(),
      deadline,
      totalUnits: Math.max(1, Number(data.get("totalUnits")) || 1),
      hoursPerDay: Math.max(0.5, Number(data.get("hours")) || 1),
      xpPerUnit: Math.max(1, Number(data.get("xp")) || 1),
      stat: safeStat(data.get("stat")),
    };
    if (existing) {
      const priorDone = existing.units.filter((unit) => unit.done).map((unit) => unit.id);
      edited.units = splitGoal(edited).map((unit) => ({ ...unit, done: priorDone.includes(unit.id) }));
      Object.assign(existing, edited);
    } else {
      edited.id = id();
      edited.units = splitGoal(edited);
      edited.createdAt = new Date().toISOString();
      edited.createdDate = today();
      state.goals.push(edited);
    }
    persist();
    renderApp();
    showToast(existing ? "Long goal updated." : "Long goal added.");
  });
}

function addShopItem(existing = null) {
  const item = existing || { name: "", description: "", cost: 50, emoji: "✧" };
  const body = `<label class="field">Reward name<input name="name" required maxlength="50" value="${escapeHtml(item.name)}" placeholder="A slow Sunday morning"></label>
    <label class="field">Description<input name="description" maxlength="100" value="${escapeHtml(item.description || "")}" placeholder="Make it something you'll enjoy"></label>
    <div class="field-row"><label class="field">Coin cost<input name="cost" type="number" min="1" max="10000" value="${Number(item.cost) || 50}" required></label><label class="field">Symbol<input name="emoji" maxlength="4" value="${escapeHtml(item.emoji || "✧")}"></label></div>
    ${existing ? `<label class="field check-field"><input type="checkbox" name="delete"> Delete this reward</label>` : ""}`;
  openDialog(existing ? "Edit reward" : "Add a reward", body, existing ? "SAVE REWARD" : "ADD TO SHOP", (data) => {
    if (existing && data.get("delete")) {
      snapshotForUndo();
      state.items = state.items.filter((entry) => entry.id !== existing.id);
      persist();
      renderApp();
      showUndoToast("Reward deleted.");
      return;
    }
    const name = String(data.get("name") || "").trim();
    if (!name) throw new Error("Reward name can't be empty.");
    const updated = { ...item, name, description: String(data.get("description") || "").trim(), cost: Math.max(1, Number(data.get("cost")) || 1), emoji: String(data.get("emoji") || "✧").slice(0, 4) };
    if (existing) Object.assign(existing, updated);
    else state.items.push({ ...updated, id: id() });
    persist();
    renderApp();
    showToast(existing ? "Reward updated." : "Reward added.");
  });
}

function loadExample() {
  if (!confirm("Load example data? This replaces the current Hunter System progress.")) return;
  const fresh = createInitialState();
  fresh.profile = { name: "Aria", dreams: "Build a life with energy, focus, and room to create.", hoursPerDay: 2 };
  fresh.onboardingComplete = true;
  fresh.setupComplete = true;
  fresh.introComplete = true;
  fresh.settings.lastRolledDate = today();
  fresh.settings.lastActiveDate = today();
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 56);
  const date = `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, "0")}-${String(deadline.getDate()).padStart(2, "0")}`;
  const goal = { id: id(), title: "Complete a 10K", description: "Train with patience and consistency.", deadline: date, totalUnits: 16, xpPerUnit: 30, stat: "vitality" };
  goal.units = splitGoal(goal);
  fresh.goals.push(goal);
  fresh.quests = [
    { id: id(), title: "Move with intention", description: "A walk, run, or strength session.", xp: 25, gold: 8, stat: "vitality", kind: "core", done: false },
    { id: id(), title: "Read 10 pages", description: "Feed the mind before the scroll.", xp: 20, gold: 5, stat: "intelligence", kind: "core", done: false },
    { id: id(), title: "Make something", description: "Even 15 minutes counts.", xp: 15, gold: 4, stat: "creativity", kind: "bonus", done: false },
  ];
  fresh.items = [
    { id: id(), name: "Unhurried coffee", description: "A quiet break with your favorite cup.", cost: 40, emoji: "☕" },
    { id: id(), name: "New book", description: "Pick the one you've been eyeing.", cost: 180, emoji: "▤" },
  ];
  state = fresh;
  persist();
  renderApp();
  showToast("Example loaded. Make it your own.");
}

function addRewardGold(cost) {
  state.gold -= cost;
  recordLog("shop", `Redeemed a reward for ${cost} coins`, 0);
}

function openReview() {
  const body = `<label class="field">What went well this week?<textarea name="wins" maxlength="500" rows="3" placeholder="Name the wins, even the small ones."></textarea></label>
    <label class="field">What will you adjust?<textarea name="adjustment" maxlength="500" rows="3" placeholder="One thoughtful change for next week."></textarea></label>
    <label class="field">One focus for next week<input name="focus" maxlength="100" placeholder="Your next clear"></label>`;
  openDialog("Weekly review", body, "SAVE REVIEW", (data) => {
    const week = weekKey(today());
    state.reviews = state.reviews.filter((entry) => entry.week !== week);
    state.reviews.unshift({ week, wins: String(data.get("wins") || "").trim(), adjustment: String(data.get("adjustment") || "").trim(), focus: String(data.get("focus") || "").trim(), at: new Date().toISOString() });
    recordLog("review", "Completed weekly review");
    persist();
    renderApp();
    showToast("Review saved. New week, fresh start.");
  });
}

function saveWeeklyPlan() {
  const selectedIds = [...app.querySelectorAll('[name="weekly-missions"]:checked')].map((input) => input.value);
  if (selectedIds.length !== 3) throw new Error("Choose exactly three focus missions.");
  const activeIds = new Set(state.quests.filter((quest) => !quest.archived).map((quest) => quest.id));
  if (selectedIds.some((missionId) => !activeIds.has(missionId))) throw new Error("Choose three active missions.");
  const challengeTarget = Number(app.querySelector('[name="challenge-target"]:checked')?.value);
  if (!Number.isInteger(challengeTarget) || challengeTarget < 1 || challengeTarget > 1000) throw new Error("Choose a weekly challenge size.");
  const thisWeek = weekKey(today());
  const previousDate = new Date(`${thisWeek}T12:00:00`);
  previousDate.setDate(previousDate.getDate() - 7);
  const previousWeek = weekKey(previousDate.toLocaleDateString("en-CA"));
  const wins = String(app.querySelector('[name="weekly-wins"]')?.value || "").trim();
  const adjustment = String(app.querySelector('[name="weekly-adjustment"]')?.value || "").trim();
  state.settings.bossTarget = challengeTarget;
  state.settings.weeklyPlan = { week: thisWeek, focusMissionIds: selectedIds };
  state.reviews = state.reviews.filter((review) => review.week !== previousWeek);
  state.reviews.unshift({
    week: previousWeek,
    wins,
    adjustment,
    focus: selectedIds.map((missionId) => state.quests.find((quest) => quest.id === missionId)?.title || "").filter(Boolean).join(", "),
    at: new Date().toISOString(),
  });
  recordLog("review", "Saved weekly plan");
  persist();
  renderApp();
  showToast("Weekly plan saved.");
}

function exportData() {
  const backup = clone(state);
  backup.settings.lastBackupAt = new Date().toISOString();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const fileUrl = URL.createObjectURL(blob);
  link.href = fileUrl;
  link.download = `hunter-system-backup-${today()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
  state.settings.lastBackupAt = backup.settings.lastBackupAt;
  persist();
  renderApp();
  showToast("Backup exported to this device.");
}

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = validateImport(String(reader.result || ""));
      if (!confirm("Import this backup and overwrite the data currently on this device?")) return;
      state = imported;
      persist();
      renderApp();
      showToast("Backup restored.");
    } catch (error) {
      showError(error);
    }
  });
  reader.addEventListener("error", () => showToast("Could not read the selected backup file."), { once: true });
  reader.readAsText(file);
}

function resetAll() {
  openDialog("Erase all local data?", `<p class="danger-copy">This permanently deletes all progress saved in this browser. To confirm, type <strong>RESET</strong>.</p><label class="field">Confirmation<input name="confirmation" autocomplete="off" required></label>`, "ERASE EVERYTHING", (data) => {
    if (String(data.get("confirmation") || "") !== "RESET") throw new Error("Type RESET exactly to confirm.");
    localStorage.removeItem(STORAGE_KEY);
    state = createInitialState();
    renderApp();
    showToast("Local data erased.");
  }, { eyebrow: "IRREVERSIBLE ACTION" });
}

function handleAction(button) {
  const action = button.dataset.action;
  const targetId = button.dataset.id;
  if (action === "intro-next") {
    if (introStep < 3) {
      introStep += 1;
      renderApp();
    } else finishIntro();
  } else if (action === "skip-intro") finishIntro();
  else if (action === "select-area") {
    if (!MISSION_PRESETS.some((area) => area.id === button.dataset.area)) throw new Error("Choose one of the listed focus areas.");
    selectedLifeArea = button.dataset.area;
    renderApp();
  } else if (action === "setup-confirm") finishSetup();
  else if (action === "apply-penalty") {
    const result = applyPendingPenalty(state);
    if (!result.requested) return;
    recordLog("penalty", `${result.missedDays} missed day${result.missedDays === 1 ? "" : "s"} — ${result.applied} XP loss`, -result.applied);
    persist();
    renderApp();
    showToast(result.applied ? `Penalty applied: ${result.applied} XP.` : "Penalty reviewed; no XP was available to remove.");
  } else if (action === "complete-comeback") {
    snapshotForUndo();
    if (!completeComeback(state)) return;
    recordLog("comeback", "Completed the comeback mission; streak restored", 0);
    persist();
    renderApp();
    showUndoToast("Streak restored.");
  } else if (action === "dismiss-install") {
    state.settings.installPromptDismissed = true;
    persist();
    renderApp();
  } else if (action === "install-app") {
    installApp().catch(showError);
  } else if (action === "toggle-sound") {
    state.settings.soundEnabled = !state.settings.soundEnabled;
    persist();
    renderApp();
    showToast(`Celebration sound ${state.settings.soundEnabled ? "on" : "off"}.`);
  } else if (action === "reminder-ics") {
    downloadReminderCalendar();
    showToast("Recurring calendar reminder downloaded.");
  }
  else if (action === "open-intro") {
    introVisible = true;
    introStep = 0;
    renderApp();
  } else if (action === "open-help") openHelp();
  else if (action === "stat-help") openStatHelp(button.dataset.stat);
  else if (action === "close-dialog") dialog.close();
  else if (action === "open-intake") openIntake(true);
  else if (action === "example") loadExample();
  else if (action === "add-quest") addQuest(button.dataset.kind || "core");
  else if (action === "mission-menu") {
    const quest = state.quests.find((entry) => entry.id === targetId);
    if (quest) openMissionMenu(quest);
  } else if (action === "mission-menu-action") {
    handleMissionMenuAction(button);
  } else if (action === "edit-quest") {
    const quest = state.quests.find((entry) => entry.id === targetId);
    if (quest) addQuest(quest.kind, quest);
  } else if (action === "toggle-quest") {
    const quest = state.quests.find((entry) => entry.id === targetId);
    if (quest) toggleQuest(quest);
  } else if (action === "add-goal") addGoal();
  else if (action === "edit-goal") {
    const goal = state.goals.find((entry) => entry.id === targetId);
    if (goal) addGoal(goal);
  } else if (action === "toggle-unit") {
    const goal = state.goals.find((entry) => entry.id === button.dataset.goal);
    const unit = goal?.units.find((entry) => entry.id === targetId);
    if (!unit) return;
    if (!unit.done) {
      snapshotForUndo();
      const levelBefore = levelFromXp(state.xp);
      const goalWasComplete = goal.units.every((entry) => entry.done);
      beginActiveDay();
      unit.done = true;
      const reward = { xp: unit.xp, gold: 0, stat: unit.stat };
      state.xp += reward.xp;
      state.stats[reward.stat] = (state.stats[reward.stat] || 0) + reward.xp;
      currentDayRecord().clears += 1;
      recordLog("dungeon", `${goal.title}: ${unit.title}`, reward.xp);
      persist();
      renderApp();
      if (levelFromXp(state.xp) > levelBefore) celebrate("level-up");
      else if (!goalWasComplete && goal.units.every((entry) => entry.done)) celebrate("goal");
      showUndoToast(`+${reward.xp} XP · step complete`);
    } else {
      snapshotForUndo();
      unit.done = false;
      state.xp = Math.max(0, state.xp - unit.xp);
      state.stats[unit.stat] = Math.max(0, (state.stats[unit.stat] || 0) - unit.xp);
      const day = state.days.find((entry) => entry.date === today());
      if (day) day.clears = Math.max(0, day.clears - 1);
      const match = state.log.findIndex((entry) => entry.type === "dungeon" && entry.text === `${goal.title}: ${unit.title}` && entry.date === today());
      if (match >= 0) state.log.splice(match, 1);
      persist();
      renderApp();
      showUndoToast("Milestone unchecked.");
    }
  } else if (action === "add-item") addShopItem();
  else if (action === "buy-item") {
    const item = state.items.find((entry) => entry.id === targetId);
    if (!item || state.gold < item.cost) return;
    snapshotForUndo();
    addRewardGold(item.cost);
    persist();
    renderApp();
    showUndoToast(`Enjoy your ${item.name}!`);
  } else if (action === "claim-boss") {
    const week = button.dataset.week;
    const counts = state.log.filter((entry) => entry.type === "quest" && entry.date && weekKey(entry.date) === week).length;
    if (counts < (Number(state.settings.bossTarget) || 10) || (state.settings.bossClaims || []).includes(week)) return;
    state.settings.bossClaims = [...(state.settings.bossClaims || []), week];
    state.xp += 250;
    state.gold += 100;
    recordLog("boss", "Completed the weekly challenge", 250);
    persist();
    renderApp();
    showToast("Weekly challenge complete! +250 XP · +100 coins");
  } else if (action === "edit-item") {
    const item = state.items.find((entry) => entry.id === targetId);
    if (item) addShopItem(item);
  } else if (action === "review") openReview();
  else if (action === "save-weekly-plan") saveWeeklyPlan();
  else if (action === "export") exportData();
  else if (action === "import") importFile.click();
  else if (action === "reset") resetAll();
}

function onAppClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  event.preventDefault();
  try {
    handleAction(button);
  } catch (error) {
    showError(error);
  }
}

function initServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").then((registration) => {
    if (registration.waiting) offerUpdate(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
  }).catch((error) => console.error("Service worker registration failed.", error));
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload());
}

function offerUpdate(worker) {
  showToast("Update ready.", "RELOAD", () => worker.postMessage({ type: "SKIP_WAITING" }));
}

function handleRollover() {
  const key = today();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  const changedTimezone = state.settings.lastTimezone && state.settings.lastTimezone !== timezone;
  if (changedTimezone) {
    state.settings.lastRolledDate = key;
    state.settings.lastActiveDate = key;
    state.settings.lastMissedCheckedDate = key;
    state.settings.missedDaysCharged = 0;
  }
  rollover(state, key);
  state.settings.lastTimezone = timezone;
  persist();
}

try {
  state = loadState();
  selectedDifficulty = state.settings.difficulty || "standard";
  handleRollover();
  renderApp();
  app.addEventListener("click", onAppClick);
  app.addEventListener("change", (event) => {
    if (event.target.name === "setup-difficulty") {
      selectedDifficulty = event.target.value;
      return;
    }
    if (event.target.name !== "weekly-missions" || !event.target.checked) return;
    if (app.querySelectorAll('[name="weekly-missions"]:checked').length > 3) {
      event.target.checked = false;
      showToast("Choose up to three focus missions.");
    }
  });
  app.addEventListener("pointerdown", (event) => {
    const card = event.target.closest(".quest-card");
    if (event.pointerType !== "touch" || !card || event.target.closest("button")) return;
    missionPressPoint = { x: event.clientX, y: event.clientY };
    missionPressTimer = setTimeout(() => {
      missionPressTimer = null;
      const menu = card.querySelector('[data-action="mission-menu"]');
      if (menu) handleAction(menu);
    }, 650);
  });
  app.addEventListener("pointermove", (event) => {
    if (!missionPressPoint) return;
    if (Math.hypot(event.clientX - missionPressPoint.x, event.clientY - missionPressPoint.y) > 10) {
      clearTimeout(missionPressTimer);
      missionPressTimer = null;
      missionPressPoint = null;
    }
  });
  for (const eventName of ["pointerup", "pointercancel"]) {
    app.addEventListener(eventName, () => {
      clearTimeout(missionPressTimer);
      missionPressTimer = null;
      missionPressPoint = null;
    });
  }
  app.addEventListener("input", (event) => {
    if (event.target.name === "setup-name") setupNameDraft = event.target.value;
  });
  dialog.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    event.preventDefault();
    try {
      handleAction(button);
    } catch (error) {
      showError(error);
    }
  });
  dialog.addEventListener("input", (event) => {
    if (event.target.form?.querySelector("[data-goal-preview]")) refreshGoalPreview(event.target.form);
    if (event.target.name !== "title" || !dialog.querySelector('[name="difficulty"]')) return;
    const stat = dialog.querySelector('[name="stat"]');
    if (stat && stat.dataset.userChosen !== "true") stat.value = guessMissionStat(event.target.value);
  });
  dialog.addEventListener("change", (event) => {
    if (event.target.name === "stat") {
      event.target.dataset.userChosen = "true";
      return;
    }
    if (event.target.form?.querySelector("[data-goal-preview]")) refreshGoalPreview(event.target.form);
    if (event.target.name !== "template" || !event.target.value) return;
    const [areaId, rawIndex] = event.target.value.split(":");
    const area = MISSION_PRESETS.find((entry) => entry.id === areaId);
    const mission = area?.missions[Number(rawIndex)];
    if (!mission) return;
    const form = event.target.form;
    form.elements.title.value = mission.title;
    form.elements.description.value = mission.description;
    form.elements.gold.value = mission.gold;
    form.elements.kind.value = mission.kind;
    form.elements.stat.value = mission.stat;
    form.elements.stat.dataset.userChosen = "true";
    const difficulty = [...form.querySelectorAll('[name="difficulty"]')]
      .sort((a, b) => Math.abs(Number(a.value) - mission.xp) - Math.abs(Number(b.value) - mission.xp))[0];
    if (difficulty) difficulty.checked = true;
  });
  window.addEventListener("hashchange", renderApp);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      handleRollover();
      renderApp();
    }
  });
  importFile.addEventListener("change", () => {
    importData(importFile.files?.[0]);
    importFile.value = "";
  });
  document.addEventListener("pointerdown", () => {
    if (navigator.storage?.persist) navigator.storage.persist().then((persisted) => {
      if (!persisted) console.info("Browser storage persistence was not granted.");
    }).catch((error) => console.warn("Could not request persistent storage.", error));
  }, { once: true, passive: true });
  document.addEventListener("keydown", () => {
    if (navigator.storage?.persist) navigator.storage.persist().then((persisted) => {
      if (!persisted) console.info("Browser storage persistence was not granted.");
    }).catch((error) => console.warn("Could not request persistent storage.", error));
  }, { once: true });
  initServiceWorker();
  initInstallPrompt();
  setupNameDraft = state.profile.name || "";
  selectedLifeArea = state.profile.lifeArea || "career";
  offerHelpHint();
} catch (error) {
  app.innerHTML = `<main class="fatal-error"><span class="rune">ᛉ</span><h1>System data unavailable</h1><p>${escapeHtml(error.message)}</p><a href="#settings" class="button button-outline">SETTINGS</a></main>`;
}
