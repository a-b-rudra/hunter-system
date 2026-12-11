export const SCHEMA_VERSION = 1;
export const DAILY_PENALTY = 5;
export const PENALTY_CAP = 50;

export function xpForLevel(level) {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  return 100 * safeLevel * (safeLevel - 1) / 2;
}

export function levelFromXp(xp) {
  const total = Math.max(0, Number(xp) || 0);
  let level = 1;
  while (xpForLevel(level + 1) <= total) level += 1;
  return level;
}

export function rankForLevel(level) {
  if (level >= 50) return "S";
  if (level >= 35) return "A";
  if (level >= 22) return "B";
  if (level >= 12) return "C";
  if (level >= 5) return "D";
  return "E";
}

export function streakMultiplier(streak) {
  return 1 + Math.min(Math.max(0, Number(streak) || 0), 7) * 0.05;
}

export function businessDayKey(date = new Date()) {
  const shifted = new Date(date.getTime());
  shifted.setHours(shifted.getHours() - 4);
  const year = shifted.getFullYear();
  const month = String(shifted.getMonth() + 1).padStart(2, "0");
  const day = String(shifted.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function daysBetween(fromKey, toKey) {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function weekKey(dayKey) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  const weekday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - weekday);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function migrate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Backup must be a JSON object.");
  }
  const version = Number(input.schemaVersion ?? 0);
  if (version > SCHEMA_VERSION) throw new RangeError("This backup was made by a newer app version.");
  if (version < 0 || !Number.isInteger(version)) throw new TypeError("Invalid schema version.");
  const migrated = { ...input, schemaVersion: SCHEMA_VERSION };
  if (!migrated.profile || typeof migrated.profile !== "object") migrated.profile = { name: "", dreams: "", hoursPerDay: 1 };
  migrated.profile.name = typeof migrated.profile.name === "string" ? migrated.profile.name : "";
  migrated.profile.dreams = typeof migrated.profile.dreams === "string" ? migrated.profile.dreams : "";
  migrated.profile.hoursPerDay = Number(migrated.profile.hoursPerDay) || 1;
  if (!Array.isArray(migrated.goals)) migrated.goals = [];
  if (!Array.isArray(migrated.quests)) migrated.quests = [];
  if (!Array.isArray(migrated.items)) migrated.items = [];
  if (!Array.isArray(migrated.log)) migrated.log = [];
  if (!Array.isArray(migrated.days)) migrated.days = [];
  const statDefaults = { strength: 0, intelligence: 0, vitality: 0, discipline: 0, focus: 0, creativity: 0 };
  migrated.stats = { ...statDefaults, ...(migrated.stats && typeof migrated.stats === "object" ? migrated.stats : {}) };
  for (const key of Object.keys(statDefaults)) migrated.stats[key] = Math.max(0, Number(migrated.stats[key]) || 0);
  migrated.xp = Math.max(0, Number(migrated.xp) || 0);
  migrated.gold = Math.max(0, Number(migrated.gold) || 0);
  migrated.streak = Math.max(0, Number(migrated.streak) || 0);
  if (!Array.isArray(migrated.reviews)) migrated.reviews = [];
  migrated.settings = {
    lastBackupAt: null, lastRolledDate: null, lastActiveDate: null, lastTimezone: null, missedDaysCharged: 0,
    bossTarget: 10, bossClaims: [],
    ...(migrated.settings && typeof migrated.settings === "object" ? migrated.settings : {}),
  };
  if (!Array.isArray(migrated.settings.bossClaims)) migrated.settings.bossClaims = [];
  if (typeof migrated.onboardingComplete !== "boolean") migrated.onboardingComplete = Boolean(migrated.profile.name);
  return migrated;
}

export function createInitialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    profile: { name: "", dreams: "", hoursPerDay: 1 },
    xp: 0,
    gold: 0,
    streak: 0,
    stats: { strength: 0, intelligence: 0, vitality: 0, discipline: 0, focus: 0, creativity: 0 },
    quests: [],
    goals: [],
    items: [],
    days: [],
    log: [],
    reviews: [],
    settings: { lastBackupAt: null, lastRolledDate: null, lastActiveDate: null, lastTimezone: null, missedDaysCharged: 0 },
    onboardingComplete: false,
  };
}

export function rollover(state, today = businessDayKey()) {
  const last = state.settings.lastRolledDate;
  if (!last) {
    state.settings.lastRolledDate = today;
    return { missedDays: 0, penalty: 0 };
  }
  const missedDays = Math.max(0, daysBetween(last, today));
  if (!missedDays) return { missedDays: 0, penalty: 0 };

  const activeDate = state.settings.lastActiveDate || last;
  const missedTotal = Math.max(0, daysBetween(activeDate, today) - 1);
  const alreadyCharged = Math.max(0, Number(state.settings.missedDaysCharged) || 0);
  const chargeableMissed = Math.min(missedTotal, PENALTY_CAP / DAILY_PENALTY);
  const newMissed = Math.max(0, chargeableMissed - alreadyCharged);
  const penalty = Math.min(newMissed * DAILY_PENALTY, PENALTY_CAP);
  state.xp = Math.max(0, state.xp - penalty);
  state.streak = missedTotal <= 1 ? state.streak : 0;
  state.settings.missedDaysCharged = chargeableMissed;
  for (const quest of state.quests) {
    quest.done = false;
    delete quest.lastReward;
  }
  state.settings.lastRolledDate = today;
  if (newMissed) {
    state.log.unshift({
      id: `rollover-${today}`,
      date: today,
      type: "penalty",
      text: `${newMissed} missed day${newMissed === 1 ? "" : "s"} — ${penalty} XP penalty`,
      xp: -penalty,
    });
  }
  return { missedDays: newMissed, penalty };
}

export function questReward(quest, streak) {
  const multiplier = streakMultiplier(streak);
  return {
    xp: Math.round((Number(quest.xp) || 0) * multiplier),
    gold: Number(quest.gold) || 0,
    stat: quest.stat || "discipline",
  };
}

export function applyQuestReward(state, quest) {
  const reward = questReward(quest, state.streak);
  state.xp += reward.xp;
  state.gold += reward.gold;
  state.stats[reward.stat] = (state.stats[reward.stat] || 0) + reward.xp;
  state.settings.lastActiveDate = businessDayKey();
  state.settings.missedDaysCharged = 0;
  return reward;
}

export function undoQuestReward(state, reward) {
  state.xp = Math.max(0, state.xp - reward.xp);
  state.gold = Math.max(0, state.gold - reward.gold);
  state.stats[reward.stat] = Math.max(0, (state.stats[reward.stat] || 0) - reward.xp);
}
