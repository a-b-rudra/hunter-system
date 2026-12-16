export const SCHEMA_VERSION = 9;
export const DAILY_PENALTY = 5;
export const PENALTY_CAP = 50;
export const DIFFICULTIES = ["gentle", "standard", "hardcore"];

export const STAT_GUIDE = {
  strength: { label: "Strength", icon: "💪", meaning: "Physical effort", raises: "Strength missions like training, movement, and physical practice." },
  intelligence: { label: "Intelligence", icon: "▤", meaning: "Learning and practice", raises: "Learning missions like study, reading, and skill practice." },
  vitality: { label: "Vitality", icon: "♥", meaning: "Health and recovery", raises: "Wellbeing missions like movement, rest, and recovery." },
  discipline: { label: "Discipline", icon: "◷", meaning: "Steady follow-through", raises: "Missions that build consistency, routines, and follow-through." },
  focus: { label: "Focus", icon: "◎", meaning: "Undivided attention", raises: "Missions that need concentration or uninterrupted work." },
  creativity: { label: "Creativity", icon: "✧", meaning: "Making new things", raises: "Creative missions like writing, design, and making." },
};

export function statCatalog(state = {}) {
  const custom = Array.isArray(state.customStats) ? state.customStats : [];
  return {
    ...STAT_GUIDE,
    ...Object.fromEntries(custom.slice(0, 2).map((stat) => [stat.key, stat])),
  };
}

export const MISSION_PRESETS = [
  {
    id: "career", label: "Career", icon: "↗",
    missions: [
      { title: "Practice one useful skill for 15 minutes", description: "A small step toward the work you want.", xp: 20, gold: 5, stat: "intelligence", kind: "core" },
      { title: "Take one step toward a role you want", description: "Learn, prepare, or make a connection.", xp: 20, gold: 5, stat: "discipline", kind: "core" },
      { title: "Capture one win from today", description: "Notice progress you might otherwise miss.", xp: 10, gold: 3, stat: "focus", kind: "bonus" },
    ],
  },
  {
    id: "exam-prep", label: "Exam prep", icon: "▤",
    missions: [
      { title: "Review one topic for 15 minutes", description: "Keep the next study step small and clear.", xp: 20, gold: 5, stat: "intelligence", kind: "core" },
      { title: "Answer five practice questions", description: "Use recall to make learning stick.", xp: 20, gold: 5, stat: "focus", kind: "core" },
      { title: "Write down one thing to revisit", description: "Save a note for your next study session.", xp: 10, gold: 3, stat: "discipline", kind: "bonus" },
    ],
  },
  {
    id: "writing", label: "Writing", icon: "✎",
    missions: [
      { title: "Write for 15 minutes", description: "A few sentences count as a start.", xp: 20, gold: 5, stat: "creativity", kind: "core" },
      { title: "Revise one paragraph", description: "Make one small part clearer.", xp: 20, gold: 5, stat: "focus", kind: "core" },
      { title: "Capture one idea", description: "Keep a line, scene, or question for later.", xp: 10, gold: 3, stat: "creativity", kind: "bonus" },
    ],
  },
  {
    id: "fitness", label: "Fitness", icon: "⌁",
    missions: [
      { title: "Move for 20 minutes", description: "Walk, train, or choose movement that fits today.", xp: 20, gold: 5, stat: "vitality", kind: "core" },
      { title: "Stretch for five minutes", description: "A little mobility is worthwhile.", xp: 20, gold: 5, stat: "strength", kind: "core" },
      { title: "Prepare for your next workout", description: "Set out clothes or fill a water bottle.", xp: 10, gold: 3, stat: "discipline", kind: "bonus" },
    ],
  },
  {
    id: "creative", label: "Creative", icon: "✧",
    missions: [
      { title: "Make something for 15 minutes", description: "Sketch, build, play, or experiment.", xp: 20, gold: 5, stat: "creativity", kind: "core" },
      { title: "Study one creative reference", description: "Notice one idea you can learn from.", xp: 20, gold: 5, stat: "intelligence", kind: "core" },
      { title: "Save one idea for later", description: "Keep a prompt, image, or rough note.", xp: 10, gold: 3, stat: "focus", kind: "bonus" },
    ],
  },
  {
    id: "money", label: "Money", icon: "◇",
    missions: [
      { title: "Review today's spending", description: "A quick check-in is enough.", xp: 20, gold: 5, stat: "discipline", kind: "core" },
      { title: "Move a small amount toward savings", description: "Choose an amount that feels comfortable.", xp: 20, gold: 5, stat: "focus", kind: "core" },
      { title: "Check one bill or due date", description: "Keep one upcoming item visible.", xp: 10, gold: 3, stat: "intelligence", kind: "bonus" },
    ],
  },
  {
    id: "learning", label: "Learning", icon: "✦",
    missions: [
      { title: "Study for 15 minutes", description: "Choose one topic and begin.", xp: 20, gold: 5, stat: "intelligence", kind: "core" },
      { title: "Write three notes from what you learned", description: "Summarize ideas in your own words.", xp: 20, gold: 5, stat: "focus", kind: "core" },
      { title: "Recall one idea without your notes", description: "A quick memory check helps learning stick.", xp: 10, gold: 3, stat: "discipline", kind: "bonus" },
    ],
  },
];

export function guessMissionStat(text = "") {
  const title = String(text).toLowerCase();
  const matches = {
    strength: /\b(strength|lift|lifting|gym|train|training|workout|exercise)\b/,
    vitality: /\b(walk|walking|run|running|sleep|rest|health|water|stretch|recovery|meal)\b/,
    intelligence: /\b(read|reading|study|studying|learn|learning|practice|course|lesson|language|research|book)\b/,
    creativity: /\b(write|writing|draw|drawing|sketch|design|create|creating|make|making|compose|music|art)\b/,
    focus: /\b(focus|meditat|plan|planning|reflect|journal|concentrat)\b/,
  };
  for (const [stat, pattern] of Object.entries(matches)) {
    if (pattern.test(title)) return stat;
  }
  return "discipline";
}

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

function dateKeyOffset(dayKey, offset) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function weekKey(dayKey) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  const weekday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - weekday);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function missionAppliesOnDay(quest, dayKey) {
  const [year, month, day] = dayKey.split("-").map(Number);
  const weekday = new Date(year, month - 1, day, 12).getDay();
  return !quest.archived &&
    quest.skippedDate !== dayKey &&
    (!quest.repeatDays?.length || quest.repeatDays.includes(weekday));
}

export function compareMissionSchedule(a, b) {
  return (a.time || "99:99").localeCompare(b.time || "99:99") ||
    Number(a.kind === "bonus") - Number(b.kind === "bonus");
}

export function goalPlan(totalUnits, deadline, today = businessDayKey()) {
  const total = Math.max(1, Number(totalUnits) || 1);
  const daysRemaining = Math.max(0, daysBetween(today, deadline));
  const weeksRemaining = Math.max(1, Math.ceil(daysRemaining / 7));
  return {
    totalUnits: total,
    daysRemaining,
    weeksRemaining,
    weeklyTarget: Math.ceil(total / weeksRemaining),
    dailyTarget: Math.ceil(total / Math.max(1, daysRemaining)),
    finishDate: deadline,
  };
}

export function goalPace(goal, today = businessDayKey()) {
  const plan = goalPlan(goal.totalUnits, goal.deadline, today);
  const completedUnits = (goal.units || []).reduce((total, unit) =>
    total + (unit.done ? Math.max(1, Number(unit.units) || 1) : 0), 0);
  const remainingUnits = Math.max(0, plan.totalUnits - completedUnits);
  const weeklyTarget = Math.ceil(remainingUnits / plan.weeksRemaining);
  const dailyTarget = Math.ceil(remainingUnits / Math.max(1, plan.daysRemaining));
  const startDate = goal.createdDate || today;
  const totalDays = Math.max(1, daysBetween(startDate, goal.deadline));
  const elapsedDays = Math.min(totalDays, Math.max(0, daysBetween(startDate, today)));
  const expectedCompleted = Math.round(plan.totalUnits * elapsedDays / totalDays);
  const status = remainingUnits === 0
    ? (plan.daysRemaining > 0 ? "Ahead" : "On track")
    : plan.daysRemaining === 0
      ? "Behind"
      : completedUnits > expectedCompleted
        ? "Ahead"
        : completedUnits === expectedCompleted ? "On track" : "Behind";
  return { ...plan, completedUnits, remainingUnits, weeklyTarget, dailyTarget, status };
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
  migrated.profile.lifeArea = typeof migrated.profile.lifeArea === "string" ? migrated.profile.lifeArea : "";
  if (typeof migrated.onboardingComplete !== "boolean") migrated.onboardingComplete = Boolean(migrated.profile.name);
  if (!Array.isArray(migrated.goals)) migrated.goals = [];
  for (const goal of migrated.goals) {
    if (!goal || typeof goal !== "object") continue;
    goal.hoursPerDay = Math.min(24, Math.max(0.5, Number(goal.hoursPerDay) || Number(migrated.profile?.hoursPerDay) || 1));
    if (typeof goal.createdDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(goal.createdDate)) {
      goal.createdDate = typeof goal.createdAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(goal.createdAt)
        ? goal.createdAt.slice(0, 10)
        : businessDayKey();
    }
  }
  if (!Array.isArray(migrated.quests)) migrated.quests = [];
  for (const quest of migrated.quests) {
    if (!quest || typeof quest !== "object") continue;
    const timeParts = typeof quest.time === "string" ? quest.time.match(/^(\d{2}):(\d{2})$/) : null;
    quest.time = timeParts && Number(timeParts[1]) < 24 && Number(timeParts[2]) < 60 ? quest.time : "";
    quest.repeatDays = Array.isArray(quest.repeatDays)
      ? [...new Set(quest.repeatDays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))]
      : [];
    quest.archived = Boolean(quest.archived);
    if (typeof quest.skippedDate !== "string") quest.skippedDate = "";
  }
  if (!Array.isArray(migrated.items)) migrated.items = [];
  if (!Array.isArray(migrated.log)) migrated.log = [];
  if (!Array.isArray(migrated.days)) migrated.days = [];
  const statDefaults = { strength: 0, intelligence: 0, vitality: 0, discipline: 0, focus: 0, creativity: 0 };
  const customKeys = new Set(Object.keys(statDefaults));
  migrated.customStats = Array.isArray(migrated.customStats)
    ? migrated.customStats.filter((stat) => stat && typeof stat === "object" &&
      typeof stat.key === "string" && /^[a-z][a-z0-9_]{0,15}$/.test(stat.key) &&
      !customKeys.has(stat.key) && typeof stat.label === "string" && stat.label.trim() && customKeys.add(stat.key))
      .slice(0, 2).map((stat) => ({
        key: stat.key,
        label: stat.label.trim().slice(0, 24),
        icon: typeof stat.icon === "string" ? stat.icon.slice(0, 8) : "✦",
        meaning: typeof stat.meaning === "string" ? stat.meaning.slice(0, 80) : "A personal area of growth.",
        raises: typeof stat.raises === "string" ? stat.raises.slice(0, 120) : "Missions you choose for this area.",
      }))
    : [];
  const statValues = migrated.stats && typeof migrated.stats === "object" ? migrated.stats : {};
  migrated.stats = { ...statDefaults };
  for (const key of [...Object.keys(statDefaults), ...migrated.customStats.map((stat) => stat.key)]) {
    migrated.stats[key] = Math.max(0, Number(statValues[key]) || 0);
  }
  migrated.xp = Math.max(0, Number(migrated.xp) || 0);
  migrated.gold = Math.max(0, Number(migrated.gold) || 0);
  migrated.streak = Math.max(0, Number(migrated.streak) || 0);
  if (!Array.isArray(migrated.reviews)) migrated.reviews = [];
  migrated.setupComplete = typeof migrated.setupComplete === "boolean" ? migrated.setupComplete : Boolean(migrated.onboardingComplete);
  migrated.introComplete = typeof migrated.introComplete === "boolean" ? migrated.introComplete : Boolean(migrated.onboardingComplete);
  migrated.settings = {
    lastBackupAt: null, lastRolledDate: null, lastActiveDate: null, lastMissedCheckedDate: null, lastTimezone: null, missedDaysCharged: 0,
    bossTarget: 10, bossChallenge: "Complete your weekly missions", bossClaims: [], helpHintSeen: false,
    weeklyPlan: { week: "", focusMissionIds: [] },
    difficulty: "standard", pendingPenalty: null, comebackPending: false,
    streakBeforeMissed: 0, restShieldWeeks: [], soundEnabled: false,
    installPromptDismissed: false, installed: false,
    installedPresets: [], presetProgress: {},
    smartSplitEnabled: false, smartSplitModelId: null,
    ...(migrated.settings && typeof migrated.settings === "object" ? migrated.settings : {}),
  };
  if (!Array.isArray(migrated.settings.bossClaims)) migrated.settings.bossClaims = [];
  if (typeof migrated.settings.bossChallenge !== "string") migrated.settings.bossChallenge = "Complete your weekly missions";
  migrated.settings.installedPresets = Array.isArray(migrated.settings.installedPresets)
    ? migrated.settings.installedPresets.filter((preset) => preset && typeof preset.id === "string" &&
      typeof preset.name === "string").slice(0, 19)
    : [];
  migrated.settings.presetProgress = migrated.settings.presetProgress &&
    typeof migrated.settings.presetProgress === "object" && !Array.isArray(migrated.settings.presetProgress)
    ? migrated.settings.presetProgress
    : {};
  if (typeof migrated.settings.helpHintSeen !== "boolean") migrated.settings.helpHintSeen = false;
  if (!DIFFICULTIES.includes(migrated.settings.difficulty)) migrated.settings.difficulty = "standard";
  if (typeof migrated.settings.comebackPending !== "boolean") migrated.settings.comebackPending = false;
  for (const key of ["soundEnabled", "installPromptDismissed", "installed"]) {
    if (typeof migrated.settings[key] !== "boolean") migrated.settings[key] = false;
  }
  if (typeof migrated.settings.smartSplitEnabled !== "boolean") migrated.settings.smartSplitEnabled = false;
  if (migrated.settings.smartSplitModelId !== null &&
    !["qwen-lite", "qwen-standard", "llama-3.2-1b", "gemma-3-1b"].includes(migrated.settings.smartSplitModelId)) {
    migrated.settings.smartSplitModelId = null;
  }
  migrated.settings.streakBeforeMissed = Math.max(0, Number(migrated.settings.streakBeforeMissed) || 0);
  migrated.settings.restShieldWeeks = Array.isArray(migrated.settings.restShieldWeeks)
    ? [...new Set(migrated.settings.restShieldWeeks.filter((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)))].slice(-520)
    : [];
  if (typeof migrated.settings.lastMissedCheckedDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(migrated.settings.lastMissedCheckedDate)) {
    migrated.settings.lastMissedCheckedDate = null;
  }
  const pendingPenalty = migrated.settings.pendingPenalty;
  migrated.settings.pendingPenalty = pendingPenalty && Number.isFinite(pendingPenalty.amount) && pendingPenalty.amount >= 0
    ? {
      amount: pendingPenalty.amount,
      missedDays: Math.max(0, Number(pendingPenalty.missedDays) || 0),
      resetStreak: Boolean(pendingPenalty.resetStreak),
      difficulty: DIFFICULTIES.includes(pendingPenalty.difficulty) ? pendingPenalty.difficulty : migrated.settings.difficulty,
      date: typeof pendingPenalty.date === "string" ? pendingPenalty.date : businessDayKey(),
    }
    : null;
  const weeklyPlan = migrated.settings.weeklyPlan;
  migrated.settings.weeklyPlan = {
    week: typeof weeklyPlan?.week === "string" ? weeklyPlan.week : "",
    focusMissionIds: Array.isArray(weeklyPlan?.focusMissionIds) ? weeklyPlan.focusMissionIds.filter((value) => typeof value === "string").slice(0, 3) : [],
  };
  return migrated;
}

export function createInitialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    profile: { name: "", dreams: "", hoursPerDay: 1, lifeArea: "" },
    customStats: [],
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
    settings: { lastBackupAt: null, lastRolledDate: null, lastActiveDate: null, lastMissedCheckedDate: null, missedDaysCharged: 0, helpHintSeen: false, bossTarget: 10, bossChallenge: "Complete your weekly missions", bossClaims: [], weeklyPlan: { week: "", focusMissionIds: [] }, difficulty: "standard", pendingPenalty: null, comebackPending: false, streakBeforeMissed: 0, restShieldWeeks: [], soundEnabled: false, installPromptDismissed: false, installed: false, installedPresets: [], presetProgress: {}, smartSplitEnabled: false, smartSplitModelId: null },
    onboardingComplete: false,
    setupComplete: false,
    introComplete: false,
  };
}

export function rollover(state, today = businessDayKey()) {
  const last = state.settings.lastRolledDate;
  if (!last) {
    state.settings.lastRolledDate = today;
    state.settings.lastMissedCheckedDate ||= state.settings.lastActiveDate || dateKeyOffset(today, -1);
    return { missedDays: 0, shieldedDays: 0, penalty: 0 };
  }
  const missedDays = Math.max(0, daysBetween(last, today));
  if (!missedDays) return { missedDays: 0, shieldedDays: 0, penalty: 0 };

  const missedEnd = dateKeyOffset(today, -1);
  const missedStart = state.settings.lastMissedCheckedDate || state.settings.lastActiveDate || dateKeyOffset(last, -1);
  const missedTotal = Math.max(0, daysBetween(missedStart, missedEnd));
  const difficulty = DIFFICULTIES.includes(state.settings.difficulty) ? state.settings.difficulty : "standard";
  const penaltyPerDay = difficulty === "hardcore" ? DAILY_PENALTY * 2 : DAILY_PENALTY;
  const penaltyCap = difficulty === "hardcore" ? PENALTY_CAP * 2 : PENALTY_CAP;
  const shieldWeeks = new Set(state.settings.restShieldWeeks || []);
  const cursor = new Date(`${missedStart}T12:00:00`);
  let shieldedDays = 0;
  let unshieldedMissed = 0;
  for (let index = 0; index < missedTotal; index += 1) {
    cursor.setDate(cursor.getDate() + 1);
    const dayKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
    const missedWeek = weekKey(dayKey);
    if (!shieldWeeks.has(missedWeek)) {
      shieldWeeks.add(missedWeek);
      shieldedDays += 1;
    } else {
      unshieldedMissed += 1;
    }
  }
  state.settings.restShieldWeeks = [...shieldWeeks].slice(-520);
  state.settings.lastMissedCheckedDate = missedEnd;
  const alreadyCharged = Math.max(0, Number(state.settings.missedDaysCharged) || 0);
  const chargeableMissed = Math.min(alreadyCharged + unshieldedMissed, penaltyCap / penaltyPerDay);
  const newMissed = Math.max(0, chargeableMissed - alreadyCharged);
  const penalty = difficulty === "gentle" ? 0 : Math.min(newMissed * penaltyPerDay, penaltyCap);
  const previousStreak = Number(state.streak) || 0;
  const totalUnshielded = alreadyCharged + unshieldedMissed;
  if ((totalUnshielded > 1 || (difficulty === "gentle" && missedTotal > 0)) && !state.settings.comebackPending) {
    state.settings.streakBeforeMissed = previousStreak;
    state.settings.comebackPending = true;
  }
  state.streak = totalUnshielded <= 1 ? state.streak : 0;
  state.settings.missedDaysCharged = chargeableMissed;
  for (const quest of state.quests) {
    quest.done = false;
    delete quest.lastReward;
  }
  state.settings.lastRolledDate = today;
  if (penalty > 0) {
    const previousPenalty = state.settings.pendingPenalty;
    state.settings.pendingPenalty = {
      amount: (Number(previousPenalty?.amount) || 0) + penalty,
      missedDays: (Number(previousPenalty?.missedDays) || 0) + newMissed,
      resetStreak: Boolean(previousPenalty?.resetStreak) || unshieldedMissed > 1,
      difficulty,
      date: today,
    };
  }
  return { missedDays: newMissed, shieldedDays, penalty };
}

export function applyPendingPenalty(state) {
  const pending = state.settings.pendingPenalty;
  if (!pending) return { applied: 0, requested: 0, missedDays: 0 };
  const applied = Math.min(Math.max(0, Number(state.xp) || 0), pending.amount);
  state.xp = Math.max(0, state.xp - applied);
  state.settings.pendingPenalty = null;
  return { applied, requested: pending.amount, missedDays: pending.missedDays };
}

export function completeComeback(state, today = businessDayKey()) {
  if (!state.settings.comebackPending) return false;
  state.streak = Math.max(1, Number(state.settings.streakBeforeMissed) || 0, Number(state.streak) || 0);
  state.settings.comebackPending = false;
  state.settings.streakBeforeMissed = 0;
  state.settings.lastActiveDate = today;
  state.settings.lastMissedCheckedDate = today;
  state.settings.missedDaysCharged = 0;
  return true;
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
  state.settings.lastMissedCheckedDate = state.settings.lastActiveDate;
  state.settings.missedDaysCharged = 0;
  return reward;
}

export function undoQuestReward(state, reward) {
  state.xp = Math.max(0, state.xp - reward.xp);
  state.gold = Math.max(0, state.gold - reward.gold);
  state.stats[reward.stat] = Math.max(0, (state.stats[reward.stat] || 0) - reward.xp);
}
