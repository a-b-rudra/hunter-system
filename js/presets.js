import { goalPlan } from "./rules.js";

export const PRESET_STORAGE_KEY = "hunter-presets-v1";
export const PRESET_FILES = [
  "running.json", "gym-strength.json", "home-fitness.json", "trekking-prep.json",
  "coding-practice.json", "system-design.json", "build-and-ship.json",
  "finance-habits.json", "writing.json", "exam-prep.json", "reading.json",
  "language-learning.json", "content-creation.json", "career-job-search.json",
  "sleep-routine.json", "mindfulness.json", "digital-detox.json",
  "cooking-nutrition.json", "relationships.json",
];

const LEVEL_FACTORS = { beginner: 0.6, steady: 1, intense: 1.5 };
const TIERS = { easy: 10, medium: 20, hard: 40 };
const validText = (value) => typeof value === "string" && value.trim().length > 0;
const validTime = (value) => value === undefined || value === "" ||
  (typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));

export function validatePreset(preset, { builtIn = false } = {}) {
  const invalid = (message) => { throw new TypeError(`Invalid preset: ${message}`); };
  if (!preset || typeof preset !== "object" || Array.isArray(preset)) invalid("expected an object.");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(preset.id || "")) invalid("id must be a lowercase slug.");
  if (!Number.isInteger(preset.version) || preset.version < 1) invalid("version must be a positive integer.");
  if (!validText(preset.name) || !validText(preset.icon) || !validText(preset.description)) invalid("name, icon, and description are required.");
  if (!/^[A-Z][A-Z0-9_-]{1,15}$/.test(preset.stat || "")) invalid("stat must be an uppercase category.");
  if (!Array.isArray(preset.levels) || !["beginner", "steady", "intense"].every((level) => preset.levels.includes(level))) invalid("all three levels are required.");
  if (!Array.isArray(preset.missions)) invalid("missions must be an array.");
  for (const mission of preset.missions) {
    if (!mission || !validText(mission.name) || !Object.hasOwn(TIERS, mission.tier) ||
      typeof mission.core !== "boolean" || !Array.isArray(mission.repeatDays) ||
      mission.repeatDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      !Number.isFinite(mission.minutes) || mission.minutes < 0 ||
      !validTime(mission.timeOfDay) ||
      (mission.unit !== undefined && typeof mission.unit !== "string")) invalid("mission fields are malformed.");
  }
  if (!Array.isArray(preset.goals) || preset.goals.some((goal) =>
    !goal || !validText(goal.name) || !validText(goal.unit) ||
    !Number.isFinite(goal.totalUnits) || goal.totalUnits < 1 ||
    !Number.isFinite(goal.weeks) || goal.weeks < 1 ||
    !Number.isFinite(goal.xpEach) || goal.xpEach < 1 ||
    (goal.amountOptional !== undefined && typeof goal.amountOptional !== "boolean"))) invalid("goal fields are malformed.");
  if (!Array.isArray(preset.challenges) || !preset.challenges.length ||
    preset.challenges.some((challenge) => !validText(challenge))) invalid("at least one weekly challenge is required.");
  if (!Array.isArray(preset.rewards) || preset.rewards.some((reward) =>
    !reward || !validText(reward.name) || !Number.isFinite(reward.cost) || reward.cost < 1)) invalid("reward fields are malformed.");
  if (builtIn && (!preset.missions.length || preset.rewards.length !== 3)) invalid("built-in packs need missions and exactly three rewards.");
  return preset;
}

export async function loadBuiltInPresets(fetchImpl = fetch) {
  const loaded = await Promise.all(PRESET_FILES.map(async (filename) => {
    try {
      const response = await fetchImpl(new URL(`../presets/${filename}`, import.meta.url));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const preset = validatePreset(await response.json(), { builtIn: true });
      return preset;
    } catch (error) {
      console.warn(`Skipping unavailable or invalid built-in preset ${filename}.`, error);
      return null;
    }
  }));
  return loaded.filter(Boolean);
}

export function validatePresetImport(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new TypeError("The selected file is not valid JSON.");
  }
  return validatePreset(value);
}

export function loadCustomPresets(storage = localStorage) {
  const raw = storage.getItem(PRESET_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new TypeError("Custom presets must be a JSON array.");
    return parsed.map((preset) => validatePreset(preset));
  } catch (error) {
    console.error("Custom preset library could not be loaded.", error);
    return [];
  }
}

export function saveCustomPresets(presets, storage = localStorage) {
  const validated = presets.map((preset) => validatePreset(preset));
  storage.setItem(PRESET_STORAGE_KEY, JSON.stringify(validated));
  return validated;
}

export function tierXp(tier) {
  if (!Object.hasOwn(TIERS, tier)) throw new TypeError("Choose an easy, medium, or hard mission tier.");
  return TIERS[tier];
}

function scaledDays(days, factor, anchor = 0) {
  const count = Math.max(1, Math.min(7, Math.round(days * factor)));
  const selected = [];
  for (let index = 0; index < count; index += 1) {
    const day = (anchor + Math.floor(index * 7 / count)) % 7;
    selected.push(day);
  }
  return selected;
}

export function scalePreset(preset, level = "steady", daysPerWeek = null, minutesPerSession = null) {
  validatePreset(preset);
  const factor = LEVEL_FACTORS[level];
  if (!factor) throw new TypeError("Choose Beginner, Steady, or Intense.");
  const firstCoreMinutes = Math.max(1, preset.missions.find((mission) => mission.core)?.minutes || preset.missions[0].minutes);
  const sessionFactor = minutesPerSession === null ? 1 : Math.max(0.1, minutesPerSession / firstCoreMinutes);
  const missions = preset.missions.map((mission) => {
    const baseDays = daysPerWeek ?? (mission.repeatDays.length || 7);
    const baseMinutes = mission.minutes * sessionFactor;
    const scaledMinutes = baseMinutes * factor;
    const minutes = scaledMinutes < 10
      ? Math.max(1, Math.round(scaledMinutes))
      : Math.max(5, Math.round(scaledMinutes / 5) * 5);
    return {
      ...mission,
      tier: mission.tier,
      xp: tierXp(mission.tier),
      minutes,
      repeatDays: scaledDays(baseDays, factor, Math.min(...(mission.repeatDays.length ? mission.repeatDays : [0]))),
    };
  });
  const goals = preset.goals.map((goal) => ({
    ...goal,
    totalUnits: Math.max(1, Math.round(goal.totalUnits * factor)),
  }));
  return { ...preset, missions, goals, level, factor };
}

export function paceFromDeadline(totalUnits, deadline, today) {
  return goalPlan(totalUnits, deadline, today);
}

export function presetOverload(missions) {
  const selected = missions.filter((mission) => mission.enabled !== false);
  const coreCount = selected.filter((mission) => mission.core).length;
  const minutesPerDay = Math.ceil(selected.reduce((total, mission) => {
    const repeats = mission.repeatDays?.length || 7;
    return total + Math.max(0, Number(mission.minutes) || 0) * repeats / 7;
  }, 0));
  return {
    coreCount,
    minutesPerDay,
    overloaded: coreCount > 3 || minutesPerDay > 120,
    extraCoreCount: Math.max(0, coreCount - 3),
  };
}

export function fixPresetOverload(missions) {
  let remainingCore = 3;
  const fixed = missions.map((mission) => {
    if (mission.enabled === false || !mission.core) return { ...mission };
    remainingCore -= 1;
    return { ...mission, core: remainingCore >= 0 };
  });
  const dailyMinutes = (mission) =>
    Math.max(0, Number(mission.minutes) || 0) * (mission.repeatDays?.length || 7) / 7;
  let totalMinutes = fixed.filter((mission) => mission.enabled !== false).reduce((sum, mission) => sum + dailyMinutes(mission), 0);
  const optionalFirst = fixed.filter((mission) => mission.enabled !== false)
    .sort((a, b) => Number(a.core) - Number(b.core) || dailyMinutes(b) - dailyMinutes(a));
  for (const mission of optionalFirst) {
    if (totalMinutes <= 120) break;
    mission.enabled = false;
    totalMinutes -= dailyMinutes(mission);
  }
  return fixed;
}

export function mergeWithoutDuplicates(existing, additions) {
  const merged = [...existing];
  const known = new Set(existing.map((item) => String(item.title || item.name || "").trim().toLowerCase()));
  for (const item of additions) {
    const key = String(item.title || item.name || "").trim().toLowerCase();
    if (!known.has(key)) {
      merged.push(item);
      known.add(key);
    }
  }
  return merged;
}

export function removeByPresetId(state, presetId) {
  for (const key of ["quests", "goals", "items"]) {
    state[key] = (state[key] || []).filter((item) => item.presetId !== presetId);
  }
  state.settings.installedPresets = (state.settings.installedPresets || []).filter((item) => item.id !== presetId);
  delete state.settings.presetProgress?.[presetId];
  return state;
}

export function adaptiveAdjustment(value, rating) {
  const multiplier = rating === "easy" ? 1.1 : rating === "hard" ? 0.85 : rating === "right" ? 1 : null;
  if (multiplier === null) throw new TypeError("Choose Too easy, Right, or Too hard.");
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) throw new TypeError("Adaptive targets must be a non-negative number.");
  return Math.max(1, Math.round(numeric * multiplier));
}
