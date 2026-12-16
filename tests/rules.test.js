import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  applyPendingPenalty, applyQuestReward, businessDayKey, completeComeback, createInitialState, daysBetween, levelFromXp,
  compareMissionSchedule, goalPace, goalPlan, guessMissionStat, migrate, missionAppliesOnDay, MISSION_PRESETS, rankForLevel, rollover, SCHEMA_VERSION, streakMultiplier, undoQuestReward, weekKey,
} from "../js/rules.js";
import { validateImport } from "../js/state.js";
import { splitGoal } from "../js/chunker.js";
import {
  adaptiveAdjustment, fixPresetOverload, loadBuiltInPresets, loadCustomPresets, mergeWithoutDuplicates, paceFromDeadline,
  presetOverload, PRESET_FILES, PRESET_STORAGE_KEY, removeByPresetId, saveCustomPresets, scalePreset,
  tierXp, validatePreset, validatePresetImport,
} from "../js/presets.js";

test("levels and ranks advance at their thresholds", () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(99), 1);
  assert.equal(levelFromXp(100), 2);
  assert.equal(levelFromXp(600), 4);
  assert.equal(rankForLevel(1), "E");
  assert.equal(rankForLevel(50), "S");
});

test("streak multiplier is bounded and linear before its cap", () => {
  assert.equal(streakMultiplier(0), 1);
  assert.equal(streakMultiplier(3), 1.15);
  assert.equal(streakMultiplier(100), 1.35);
});

test("rollover defers penalties and applies the weekly shield before charging missed days", () => {
  for (const [gap, expectedPenalty, expectedMissed] of [[1, 0, 0], [3, 10, 2], [10, 40, 8]]) {
    const state = createInitialState();
    state.xp = 200;
    state.streak = 4;
    state.settings.lastRolledDate = "2026-01-01";
    state.settings.lastActiveDate = "2026-01-01";
    const result = rollover(state, `2026-01-${String(gap + 2).padStart(2, "0")}`);
    const shieldedGap = gap === 1 ? 1 : gap === 3 ? 1 : 2;
    assert.equal(result.shieldedDays, shieldedGap);
    assert.equal(result.penalty, expectedPenalty);
    assert.equal(result.missedDays, expectedMissed);
    assert.equal(state.xp, 200);
    assert.equal(state.settings.pendingPenalty?.amount || 0, expectedPenalty);
    assert.equal(state.streak, gap <= 2 ? 4 : 0);
  }
});

test("daily rollover charges only newly missed days", () => {
  const state = createInitialState();
  state.xp = 100;
  state.settings.lastActiveDate = "2026-01-01";
  state.settings.lastRolledDate = "2026-01-01";
  assert.deepEqual(rollover(state, "2026-01-02"), { missedDays: 0, shieldedDays: 0, penalty: 0 });
  assert.deepEqual(rollover(state, "2026-01-03"), { missedDays: 0, shieldedDays: 1, penalty: 0 });
  assert.deepEqual(rollover(state, "2026-01-04"), { missedDays: 1, shieldedDays: 0, penalty: 5 });
  assert.equal(state.xp, 100);
  assert.equal(applyPendingPenalty(state).applied, 5);
  assert.equal(state.xp, 95);
});

test("daily rollover enforces a 50 XP cap across the full missed streak", () => {
  const state = createInitialState();
  state.xp = 100;
  state.settings.lastActiveDate = "2026-01-01";
  state.settings.lastRolledDate = "2026-01-01";
  let charged = 0;
  for (let day = 2; day <= 14; day += 1) {
    charged += rollover(state, `2026-01-${String(day).padStart(2, "0")}`).penalty;
  }
  assert.equal(charged, 45);
  assert.equal(state.settings.pendingPenalty.amount, 45);
  applyPendingPenalty(state);
  assert.equal(state.xp, 55);
});

test("penalty is capped and cannot make XP negative", () => {
  const state = createInitialState();
  state.xp = 3;
  state.settings.lastRolledDate = "2026-01-01";
  state.settings.lastActiveDate = "2026-01-01";
  const result = rollover(state, "2026-03-01");
  assert.equal(result.penalty, 50);
  assert.equal(state.xp, 3);
  assert.equal(applyPendingPenalty(state).applied, 3);
  assert.equal(state.xp, 0);
});

test("gentle mode avoids XP loss and offers streak recovery after a missed day", () => {
  const state = createInitialState();
  state.xp = 80;
  state.streak = 6;
  state.settings.difficulty = "gentle";
  state.settings.lastRolledDate = "2026-01-01";
  state.settings.lastActiveDate = "2026-01-01";
  const result = rollover(state, "2026-01-03");
  assert.equal(result.penalty, 0);
  assert.equal(state.settings.pendingPenalty, null);
  assert.equal(state.settings.comebackPending, true);
  assert.equal(state.xp, 80);
  assert.equal(completeComeback(state, "2026-01-03"), true);
  assert.equal(state.streak, 6);
  assert.equal(state.settings.comebackPending, false);
  assert.equal(completeComeback(state, "2026-01-03"), false);
});

test("hardcore mode doubles daily penalties and caps the pending total at 100 XP", () => {
  const state = createInitialState();
  state.xp = 200;
  state.settings.difficulty = "hardcore";
  state.settings.lastRolledDate = "2026-01-01";
  state.settings.lastActiveDate = "2026-01-01";
  rollover(state, "2026-03-01");
  assert.equal(state.settings.pendingPenalty.amount, 100);
  assert.equal(applyPendingPenalty(state).applied, 100);
  assert.equal(state.xp, 100);
});

test("quest undo reverses XP, gold and stat rewards", () => {
  const state = createInitialState();
  state.streak = 2;
  const reward = applyQuestReward(state, { xp: 20, gold: 4, stat: "focus" });
  assert.deepEqual(reward, { xp: 22, gold: 4, stat: "focus" });
  undoQuestReward(state, reward);
  assert.equal(state.xp, 0);
  assert.equal(state.gold, 0);
  assert.equal(state.stats.focus, 0);
});

test("week key uses Monday and handles a Sunday/Monday boundary", () => {
  assert.equal(weekKey("2026-06-07"), "2026-06-01");
  assert.equal(weekKey("2026-06-08"), "2026-06-08");
});

test("migration upgrades a legacy document and rejects future schemas", () => {
  const state = migrate({ xp: 10 });
  assert.equal(state.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(state.profile, { name: "", dreams: "", hoursPerDay: 1, lifeArea: "" });
  assert.throws(() => migrate({ schemaVersion: 999 }), /newer app version/);
});

test("schema migration preserves saved progress and skips first-run setup for existing players", () => {
  const saved = createInitialState();
  saved.schemaVersion = 1;
  saved.profile = { name: "Aria", dreams: "Finish a course", hoursPerDay: 2 };
  saved.onboardingComplete = true;
  delete saved.setupComplete;
  delete saved.introComplete;
  saved.xp = 145;
  saved.gold = 12;
  saved.quests = [{ id: "saved-quest", title: "Read", xp: 20, done: true }];
  saved.goals = [{ id: "legacy-goal", title: "Finish course", deadline: "2026-06-30", totalUnits: 8, units: [], createdAt: "2026-06-01T12:00:00.000Z" }];
  const upgraded = migrate(saved);
  assert.equal(upgraded.schemaVersion, SCHEMA_VERSION);
  assert.equal(upgraded.setupComplete, true);
  assert.equal(upgraded.introComplete, true);
  assert.equal(upgraded.profile.lifeArea, "");
  assert.equal(upgraded.profile.name, "Aria");
  assert.equal(upgraded.xp, 145);
  assert.equal(upgraded.gold, 12);
  assert.equal(upgraded.quests[0].done, true);
  assert.equal(upgraded.quests[0].repeatDays.length, 0);
  assert.equal(upgraded.goals[0].hoursPerDay, 2);
  assert.equal(upgraded.goals[0].createdDate, "2026-06-01");
  assert.deepEqual(upgraded.settings.weeklyPlan.focusMissionIds, []);
});

test("each first-run focus preset provides three editable starter missions", () => {
  assert.deepEqual(MISSION_PRESETS.map((preset) => preset.id), [
    "career", "exam-prep", "writing", "fitness", "creative", "money", "learning",
  ]);
  assert.ok(MISSION_PRESETS.every((preset) => preset.missions.length >= 2 && preset.missions.length <= 3));
});

test("mission stat suggestions follow common task keywords and default to discipline", () => {
  assert.equal(guessMissionStat("Read a chapter"), "intelligence");
  assert.equal(guessMissionStat("Go for a walk"), "vitality");
  assert.equal(guessMissionStat("Write a scene"), "creativity");
  assert.equal(guessMissionStat("Plan tomorrow"), "focus");
  assert.equal(guessMissionStat("Do the daily task"), "discipline");
});

test("mission repeat days, skip dates and times control today's plan ordering", () => {
  const monday = "2026-06-08";
  assert.equal(missionAppliesOnDay({ repeatDays: [1] }, monday), true);
  assert.equal(missionAppliesOnDay({ repeatDays: [1] }, "2026-06-09"), false);
  assert.equal(missionAppliesOnDay({ skippedDate: monday }, monday), false);
  assert.equal(missionAppliesOnDay({ archived: true }, monday), false);
  const scheduled = { time: "09:00", kind: "bonus" };
  const unscheduled = { time: "", kind: "core" };
  const earlier = { time: "08:30", kind: "core" };
  assert.ok(compareMissionSchedule(earlier, scheduled) < 0);
  assert.ok(compareMissionSchedule(scheduled, unscheduled) < 0);
});

test("schema migration adds mission schedule and archive defaults without changing mission progress", () => {
  const saved = createInitialState();
  saved.schemaVersion = 3;
  saved.quests = [{ id: "saved", title: "Read", xp: 20, gold: 5, stat: "intelligence", kind: "core", done: true, time: "25:00" }];
  const upgraded = migrate(saved);
  assert.equal(upgraded.schemaVersion, SCHEMA_VERSION);
  assert.equal(upgraded.quests[0].done, true);
  assert.equal(upgraded.quests[0].time, "");
  assert.deepEqual(upgraded.quests[0].repeatDays, []);
  assert.equal(upgraded.quests[0].archived, false);
  assert.equal(upgraded.quests[0].skippedDate, "");
});

test("schema migration preserves recovery settings and defaults new feedback preferences", () => {
  const saved = createInitialState();
  saved.schemaVersion = 5;
  saved.xp = 65;
  saved.streak = 4;
  saved.settings.difficulty = "hardcore";
  saved.settings.pendingPenalty = { amount: 40, missedDays: 2, resetStreak: true, difficulty: "hardcore", date: "2026-06-08" };
  saved.settings.comebackPending = true;
  saved.settings.streakBeforeMissed = 4;
  saved.settings.restShieldWeeks = ["2026-06-01", "invalid"];
  const upgraded = migrate(saved);
  assert.equal(upgraded.schemaVersion, SCHEMA_VERSION);
  assert.equal(upgraded.xp, 65);
  assert.equal(upgraded.settings.difficulty, "hardcore");
  assert.equal(upgraded.settings.pendingPenalty.amount, 40);
  assert.equal(upgraded.settings.comebackPending, true);
  assert.equal(upgraded.settings.streakBeforeMissed, 4);
  assert.deepEqual(upgraded.settings.restShieldWeeks, ["2026-06-01"]);
  assert.equal(upgraded.settings.soundEnabled, false);
  assert.equal(upgraded.settings.installPromptDismissed, false);
});

test("business-day key rolls over at 4 AM local time", () => {
  assert.equal(businessDayKey(new Date(2026, 0, 2, 3, 59)), "2026-01-01");
  assert.equal(businessDayKey(new Date(2026, 0, 2, 4, 0)), "2026-01-02");
});

test("day distance uses calendar dates rather than fixed local milliseconds", () => {
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2);
});

test("import validation accepts current and migratable backups, rejects invalid JSON shapes", () => {
  assert.equal(validateImport(JSON.stringify(createInitialState())).schemaVersion, SCHEMA_VERSION);
  assert.equal(validateImport(JSON.stringify({ xp: 10 })).xp, 10);
  assert.throws(() => validateImport('{"schemaVersion":1}'), /valid Hunter System backup/);
  assert.throws(() => validateImport("[]"), /JSON object/);
  const invalidTime = createInitialState();
  invalidTime.quests = [{ id: "bad-time", title: "Study", xp: 20, gold: 5, stat: "intelligence", kind: "core", time: "25:00", repeatDays: [], archived: false, skippedDate: "" }];
  assert.throws(() => validateImport(JSON.stringify(invalidTime)), /valid Hunter System backup/);
});

test("JSON export and import round-trip current progress and preferences", () => {
  const saved = createInitialState();
  saved.schemaVersion = SCHEMA_VERSION;
  saved.profile.name = "Aria";
  saved.xp = 245;
  saved.quests = [{ id: "mission-1", title: "Read a chapter", xp: 20, gold: 5, stat: "intelligence", kind: "core", done: true, description: "", time: "", repeatDays: [], archived: false, skippedDate: "" }];
  saved.settings.soundEnabled = true;
  saved.settings.difficulty = "gentle";
  saved.settings.lastBackupAt = "2026-06-08T09:00:00.000Z";
  const restored = validateImport(JSON.stringify(saved));
  assert.equal(restored.profile.name, "Aria");
  assert.equal(restored.xp, 245);
  assert.equal(restored.quests[0].done, true);
  assert.equal(restored.settings.soundEnabled, true);
  assert.equal(restored.settings.difficulty, "gentle");
  assert.equal(restored.settings.lastBackupAt, saved.settings.lastBackupAt);
});

test("goal chunking paces total units across the weeks until deadline", async () => {
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 28);
  const deadlineKey = `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, "0")}-${String(deadline.getDate()).padStart(2, "0")}`;
  const result = await splitGoal({
    id: "run-10k", deadline: deadlineKey, totalUnits: 12, xpPerUnit: 30, stat: "vitality",
  });
  const milestones = result.units;
  assert.equal(milestones.length, 4);
  assert.deepEqual(milestones.map((unit) => unit.units), [3, 3, 3, 3]);
  assert.equal(milestones[0].xp, 30);
});

test("goal planning derives weekly and daily targets from its deadline", () => {
  assert.deepEqual(goalPlan(16, "2026-06-29", "2026-06-01"), {
    totalUnits: 16,
    daysRemaining: 28,
    weeksRemaining: 4,
    weeklyTarget: 4,
    dailyTarget: 1,
    finishDate: "2026-06-29",
  });
});

test("goal pace reports ahead, on-track and behind progress against elapsed time", () => {
  const makeGoal = (count) => ({
    totalUnits: 12,
    createdDate: "2026-06-01",
    deadline: "2026-06-29",
    units: Array.from({ length: 12 }, (_, index) => ({ units: 1, done: index < count })),
  });
  assert.equal(goalPace(makeGoal(8), "2026-06-15").status, "Ahead");
  assert.equal(goalPace(makeGoal(6), "2026-06-15").status, "On track");
  assert.equal(goalPace(makeGoal(3), "2026-06-15").status, "Behind");
  assert.equal(goalPace(makeGoal(6), "2026-06-15").weeklyTarget, 3);
});

test("all built-in preset JSON files match the versioned schema", () => {
  const files = readdirSync(new URL("../presets/", import.meta.url)).filter((file) => file.endsWith(".json")).sort();
  assert.deepEqual(files, [...PRESET_FILES].sort());
  for (const filename of files) {
    const preset = JSON.parse(readFileSync(new URL(`../presets/${filename}`, import.meta.url), "utf8"));
    assert.equal(validatePreset(preset).id, filename.replace(/\.json$/, ""));
    assert.equal(preset.rewards.length, 3);
    assert.ok(preset.challenges.length >= 1);
  }
});

test("runtime preset loading skips an invalid file and continues with valid packs", async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const presets = await loadBuiltInPresets(async (url) => {
      const filename = new URL(url).pathname.split("/").at(-1);
      const preset = JSON.parse(readFileSync(new URL(`../presets/${filename}`, import.meta.url), "utf8"));
      return Response.json(filename === "running.json" ? { ...preset, rewards: [] } : preset);
    });
    assert.equal(presets.length, PRESET_FILES.length - 1);
    assert.equal(presets.some((preset) => preset.id === "running"), false);
  } finally {
    console.warn = warn;
  }
});

test("preset tiers keep fixed XP while level scaling changes minutes, weekly days, and units", () => {
  const running = JSON.parse(readFileSync(new URL("../presets/running.json", import.meta.url), "utf8"));
  const beginner = scalePreset(running, "beginner");
  const intense = scalePreset(running, "intense");
  assert.equal(tierXp("easy"), 10);
  assert.equal(tierXp("medium"), 20);
  assert.equal(tierXp("hard"), 40);
  assert.equal(beginner.missions[0].minutes, 20);
  assert.equal(beginner.missions[0].repeatDays.length, 2);
  assert.equal(beginner.goals[0].totalUnits, 7);
  assert.equal(intense.missions[0].minutes, 45);
  assert.equal(intense.missions[0].repeatDays.length, 5);
  assert.equal(intense.goals[0].totalUnits, 18);
});

test("preset pace is calculated from units and remaining deadline weeks", () => {
  assert.equal(paceFromDeadline(12, "2026-07-01", "2026-06-01").weeklyTarget, 3);
});

test("preset overload guard warns on excess core missions and offers a one-tap fix", () => {
  const missions = Array.from({ length: 4 }, (_, index) => ({
    enabled: true, core: true, minutes: 25, repeatDays: [1, 2, 3, 4, 5],
    name: `Mission ${index + 1}`,
  }));
  assert.deepEqual(presetOverload(missions), {
    coreCount: 4, minutesPerDay: 72, overloaded: true, extraCoreCount: 1,
  });
  assert.equal(fixPresetOverload(missions).filter((mission) => mission.core).length, 3);
  const heavyMission = { enabled: true, core: false, minutes: 140, repeatDays: [] };
  assert.equal(presetOverload([heavyMission]).overloaded, true);
  assert.equal(fixPresetOverload([heavyMission])[0].enabled, false);
});

test("preset merges skip exact title duplicates without replacing existing missions", () => {
  const existing = [{ id: "saved", title: "Run 5K", xp: 99 }];
  const merged = mergeWithoutDuplicates(existing, [
    { id: "new", title: " run 5k " }, { id: "other", title: "Mobility" },
  ]);
  assert.deepEqual(merged, [existing[0], { id: "other", title: "Mobility" }]);
  assert.equal(existing[0].xp, 99);
});

test("removing a preset removes only its tagged items and adaptive adjustment scales targets", () => {
  const state = createInitialState();
  state.quests = [{ id: "a", presetId: "running" }, { id: "b" }];
  state.goals = [{ id: "g", presetId: "running" }, { id: "other" }];
  state.items = [{ id: "i", presetId: "running" }];
  state.settings.installedPresets = [{ id: "running", name: "Running" }];
  state.settings.presetProgress.running = { cleanDays: 2 };
  removeByPresetId(state, "running");
  assert.deepEqual(state.quests.map((quest) => quest.id), ["b"]);
  assert.deepEqual(state.goals.map((goal) => goal.id), ["other"]);
  assert.equal(state.items.length, 0);
  assert.equal(state.settings.installedPresets.length, 0);
  assert.equal(state.settings.presetProgress.running, undefined);
  assert.equal(adaptiveAdjustment(100, "easy"), 110);
  assert.equal(adaptiveAdjustment(100, "right"), 100);
  assert.equal(adaptiveAdjustment(100, "hard"), 85);
});

test("custom preset storage is separate and preset imports reject invalid schemas", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) || null,
    setItem: (key, value) => data.set(key, value),
  };
  const preset = JSON.parse(readFileSync(new URL("../presets/reading.json", import.meta.url), "utf8"));
  saveCustomPresets([preset], storage);
  assert.equal(data.has(PRESET_STORAGE_KEY), true);
  assert.equal(loadCustomPresets(storage)[0].id, "reading");
  assert.equal(validatePresetImport(JSON.stringify(preset)).id, "reading");
  assert.throws(() => validatePresetImport('{"id":"bad"}'), /Invalid preset/);
  assert.throws(() => validatePresetImport("not json"), /valid JSON/);
});

test("schema 7 upgrade preserves profile and progress while adding preset fields", () => {
  const saved = createInitialState();
  saved.schemaVersion = 7;
  saved.profile.name = "Aria";
  saved.xp = 215;
  saved.customStats = undefined;
  delete saved.settings.installedPresets;
  delete saved.settings.presetProgress;
  const upgraded = migrate(saved);
  assert.equal(upgraded.schemaVersion, SCHEMA_VERSION);
  assert.equal(upgraded.profile.name, "Aria");
  assert.equal(upgraded.xp, 215);
  assert.deepEqual(upgraded.customStats, []);
  assert.deepEqual(upgraded.settings.installedPresets, []);
  assert.deepEqual(upgraded.settings.presetProgress, {});
});
