import { createInitialState, migrate, SCHEMA_VERSION } from "./rules.js";

export const STORAGE_KEY = "hunter-system-v1";

export function loadState(storage = localStorage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return createInitialState();
  try {
    const state = migrate(JSON.parse(raw));
    if (JSON.stringify(state) !== raw) storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return state;
  } catch (error) {
    console.error("Hunter System data could not be loaded.", error);
    throw new Error("Saved data is invalid. Export or reset it from Settings.");
  }
}

export function saveState(state, storage = localStorage) {
  const valid = migrate(state);
  storage.setItem(STORAGE_KEY, JSON.stringify(valid));
  return valid;
}

export function validateImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new TypeError("The selected file is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new TypeError("Backup must be a JSON object.");
  }
  const version = Number(parsed.schemaVersion ?? 0);
  if (version >= 1 && version <= SCHEMA_VERSION) {
    const requiredArrays = ["quests", "goals", "items", "days", "log", "reviews"];
    const defaultStatNames = ["strength", "intelligence", "vitality", "discipline", "focus", "creativity"];
    const customStats = version >= 8 && Array.isArray(parsed.customStats) ? parsed.customStats : [];
    const statNames = [...defaultStatNames, ...customStats.map((stat) => stat?.key)];
    const validStat = (value) => statNames.includes(value);
    const validDayKey = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const validTime = (value) => value === "" || (typeof value === "string" &&
      /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
    const validDifficulty = (value) => ["gentle", "standard", "hardcore"].includes(value);
    const validQuest = (entry) => entry && typeof entry.id === "string" &&
      typeof entry.title === "string" && Number.isFinite(entry.xp) &&
      Number.isFinite(entry.gold) && ["core", "bonus"].includes(entry.kind) &&
      validStat(entry.stat) && (entry.description === undefined || typeof entry.description === "string");
    const validGoal = (entry) => entry && typeof entry.id === "string" &&
      typeof entry.title === "string" && validDayKey(entry.deadline) &&
      Array.isArray(entry.units) && entry.units.every((unit) =>
        unit && typeof unit.id === "string" && typeof unit.title === "string" &&
        Number.isFinite(unit.xp) && validStat(unit.stat) && typeof unit.done === "boolean");
    const validItem = (entry) => entry && typeof entry.id === "string" &&
      typeof entry.name === "string" && Number.isFinite(entry.cost) && entry.cost > 0;
    const validDay = (entry) => entry && validDayKey(entry.date) &&
      Number.isFinite(entry.clears) && entry.clears >= 0;
    const validLog = (entry) => entry && typeof entry.id === "string" &&
      validDayKey(entry.date) && typeof entry.type === "string" &&
      typeof entry.text === "string" && Number.isFinite(entry.xp);
    if (    !parsed.profile || typeof parsed.profile !== "object" ||
      typeof parsed.profile.name !== "string" ||
      typeof parsed.profile.dreams !== "string" ||
      !Number.isFinite(parsed.profile.hoursPerDay) ||
    (version >= 2 && (typeof parsed.profile.lifeArea !== "string" ||
      typeof parsed.setupComplete !== "boolean" || typeof parsed.introComplete !== "boolean")) ||
      !parsed.stats || typeof parsed.stats !== "object" ||
      !statNames.every((key) => Number.isFinite(parsed.stats[key])) ||
      !requiredArrays.every((key) => Array.isArray(parsed[key])) ||
      !parsed.quests.every(validQuest) ||
      (version >= 4 && !parsed.quests.every((quest) =>
        validTime(quest.time) &&
        Array.isArray(quest.repeatDays) &&
        quest.repeatDays.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
        typeof quest.archived === "boolean" &&
        typeof quest.skippedDate === "string")) ||
      !parsed.goals.every(validGoal) ||
      !parsed.items.every(validItem) ||
      !parsed.days.every(validDay) ||
      !parsed.log.every(validLog) ||
      !parsed.reviews.every((entry) => entry && typeof entry.week === "string") ||
      !parsed.settings || typeof parsed.settings !== "object" ||
      (version >= 3 && typeof parsed.settings.helpHintSeen !== "boolean") ||
      (version >= 5 && (!parsed.settings.weeklyPlan || typeof parsed.settings.weeklyPlan.week !== "string" ||
        (parsed.settings.weeklyPlan.week !== "" && !validDayKey(parsed.settings.weeklyPlan.week)) ||
        !Array.isArray(parsed.settings.weeklyPlan.focusMissionIds) ||
        parsed.settings.weeklyPlan.focusMissionIds.length > 3 ||
        !parsed.settings.weeklyPlan.focusMissionIds.every((id) => typeof id === "string") ||
        parsed.goals.some((goal) => !Number.isFinite(goal.hoursPerDay) || goal.hoursPerDay < 0.5 || goal.hoursPerDay > 24 ||
          !validDayKey(goal.createdDate)))) ||
      (version >= 6 && (!validDifficulty(parsed.settings.difficulty) ||
        typeof parsed.settings.comebackPending !== "boolean" ||
        !Number.isFinite(parsed.settings.streakBeforeMissed) || parsed.settings.streakBeforeMissed < 0 ||
        !(parsed.settings.lastMissedCheckedDate === null || validDayKey(parsed.settings.lastMissedCheckedDate)) ||
        !Array.isArray(parsed.settings.restShieldWeeks) ||
        !parsed.settings.restShieldWeeks.every(validDayKey) ||
        !(parsed.settings.pendingPenalty === null || (parsed.settings.pendingPenalty &&
          Number.isFinite(parsed.settings.pendingPenalty.amount) && parsed.settings.pendingPenalty.amount >= 0 &&
          Number.isFinite(parsed.settings.pendingPenalty.missedDays) && parsed.settings.pendingPenalty.missedDays >= 0 &&
          typeof parsed.settings.pendingPenalty.resetStreak === "boolean" &&
          validDifficulty(parsed.settings.pendingPenalty.difficulty) &&
          validDayKey(parsed.settings.pendingPenalty.date))))) ||
      (version >= 7 && ["soundEnabled", "installPromptDismissed", "installed"].some((key) =>
        typeof parsed.settings[key] !== "boolean")) ||
      (version >= 8 && (!Array.isArray(parsed.customStats) || parsed.customStats.length > 2 ||
        new Set(customStats.map((stat) => stat?.key)).size !== customStats.length ||
        !parsed.customStats.every((stat) => stat && typeof stat.key === "string" &&
          /^[a-z][a-z0-9_]{0,15}$/.test(stat.key) && !defaultStatNames.includes(stat.key) &&
          typeof stat.label === "string" && stat.label.trim() && typeof parsed.stats[stat.key] === "number") ||
        !Array.isArray(parsed.settings.installedPresets) ||
        !parsed.settings.installedPresets.every((preset) => preset && typeof preset.id === "string" &&
          typeof preset.name === "string") ||
        !parsed.settings.presetProgress || typeof parsed.settings.presetProgress !== "object" ||
        Array.isArray(parsed.settings.presetProgress))) ||
      (version >= 9 && (typeof parsed.settings.smartSplitEnabled !== "boolean" ||
        !(parsed.settings.smartSplitModelId === null ||
          ["qwen-lite", "qwen-standard", "llama-3.2-1b", "gemma-3-1b"].includes(parsed.settings.smartSplitModelId)))) ||
      (parsed.settings.lastRolledDate !== null && !validDayKey(parsed.settings.lastRolledDate)) ||
      (parsed.settings.lastActiveDate !== null && !validDayKey(parsed.settings.lastActiveDate)) ||
      (parsed.settings.lastBackupAt !== null &&
        (typeof parsed.settings.lastBackupAt !== "string" || Number.isNaN(Date.parse(parsed.settings.lastBackupAt)))) ||
      !Number.isFinite(parsed.xp) || parsed.xp < 0 ||
      !Number.isFinite(parsed.gold) || parsed.gold < 0 ||
      !Number.isFinite(parsed.streak) || parsed.streak < 0) {
      throw new TypeError("This file is not a valid Hunter System backup.");
    }
  } else if (version !== 0 || !("profile" in parsed || "xp" in parsed || "goals" in parsed)) {
    throw new TypeError("This file is not a valid Hunter System backup.");
  }
  const migrated = migrate(parsed);
  return migrated;
}
