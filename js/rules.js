export const SCHEMA_VERSION = 4;
export const DAILY_PENALTY = 5;
export const PENALTY_CAP = 50;

export const STAT_GUIDE = {
  strength: { label: "Strength", icon: "💪", meaning: "Physical effort", raises: "Strength missions like training, movement, and physical practice." },
  intelligence: { label: "Intelligence", icon: "▤", meaning: "Learning and practice", raises: "Learning missions like study, reading, and skill practice." },
  vitality: { label: "Vitality", icon: "♥", meaning: "Health and recovery", raises: "Wellbeing missions like movement, rest, and recovery." },
  discipline: { label: "Discipline", icon: "◷", meaning: "Steady follow-through", raises: "Missions that build consistency, routines, and follow-through." },
  focus: { label: "Focus", icon: "◎", meaning: "Undivided attention", raises: "Missions that need concentration or uninterrupted work." },
  creativity: { label: "Creativity", icon: "✧", meaning: "Making new things", raises: "Creative missions like writing, design, and making." },
};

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
  migrated.stats = { ...statDefaults, ...(migrated.stats && typeof migrated.stats === "object" ? migrated.stats : {}) };
  for (const key of Object.keys(statDefaults)) migrated.stats[key] = Math.max(0, Number(migrated.stats[key]) || 0);
  migrated.xp = Math.max(0, Number(migrated.xp) || 0);
  migrated.gold = Math.max(0, Number(migrated.gold) || 0);
  migrated.streak = Math.max(0, Number(migrated.streak) || 0);
  if (!Array.isArray(migrated.reviews)) migrated.reviews = [];
  migrated.setupComplete = typeof migrated.setupComplete === "boolean" ? migrated.setupComplete : Boolean(migrated.onboardingComplete);
  migrated.introComplete = typeof migrated.introComplete === "boolean" ? migrated.introComplete : Boolean(migrated.onboardingComplete);
  migrated.settings = {
    lastBackupAt: null, lastRolledDate: null, lastActiveDate: null, lastTimezone: null, missedDaysCharged: 0,
    bossTarget: 10, bossClaims: [], helpHintSeen: false,
    ...(migrated.settings && typeof migrated.settings === "object" ? migrated.settings : {}),
  };
  if (!Array.isArray(migrated.settings.bossClaims)) migrated.settings.bossClaims = [];
  if (typeof migrated.settings.helpHintSeen !== "boolean") migrated.settings.helpHintSeen = false;
  return migrated;
}

export function createInitialState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    profile: { name: "", dreams: "", hoursPerDay: 1, lifeArea: "" },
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
    settings: { lastBackupAt: null, lastRolledDate: null, lastActiveDate: null, lastTimezone: null, missedDaysCharged: 0, helpHintSeen: false },
    onboardingComplete: false,
    setupComplete: false,
    introComplete: false,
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
