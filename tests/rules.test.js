import test from "node:test";
import assert from "node:assert/strict";
import {
  applyQuestReward, businessDayKey, createInitialState, daysBetween, levelFromXp,
  compareMissionSchedule, guessMissionStat, migrate, missionAppliesOnDay, MISSION_PRESETS, rankForLevel, rollover, streakMultiplier, undoQuestReward, weekKey,
} from "../js/rules.js";
import { validateImport } from "../js/state.js";
import { splitGoal } from "../js/chunker.js";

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

test("rollover applies a 5 XP penalty for one, three and ten fully missed days", () => {
  for (const [gap, expected] of [[1, 5], [3, 15], [10, 50]]) {
    const state = createInitialState();
    state.xp = 200;
    state.streak = 4;
    state.settings.lastRolledDate = "2026-01-01";
    state.settings.lastActiveDate = "2026-01-01";
    const result = rollover(state, `2026-01-${String(gap + 2).padStart(2, "0")}`);
    assert.equal(result.missedDays, gap);
    assert.equal(result.penalty, expected);
    assert.equal(state.xp, 200 - expected);
    assert.equal(state.streak, gap === 1 ? 4 : 0);
  }
});

test("daily rollover charges only newly missed days", () => {
  const state = createInitialState();
  state.xp = 100;
  state.settings.lastActiveDate = "2026-01-01";
  state.settings.lastRolledDate = "2026-01-01";
  assert.deepEqual(rollover(state, "2026-01-02"), { missedDays: 0, penalty: 0 });
  assert.deepEqual(rollover(state, "2026-01-03"), { missedDays: 1, penalty: 5 });
  assert.deepEqual(rollover(state, "2026-01-04"), { missedDays: 1, penalty: 5 });
  assert.equal(state.xp, 90);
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
  assert.equal(charged, 50);
  assert.equal(state.xp, 50);
});

test("penalty is capped and cannot make XP negative", () => {
  const state = createInitialState();
  state.xp = 3;
  state.settings.lastRolledDate = "2026-01-01";
  state.settings.lastActiveDate = "2026-01-01";
  const result = rollover(state, "2026-03-01");
  assert.equal(result.penalty, 50);
  assert.equal(state.xp, 0);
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
  assert.equal(state.schemaVersion, 4);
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
  const upgraded = migrate(saved);
  assert.equal(upgraded.schemaVersion, 4);
  assert.equal(upgraded.setupComplete, true);
  assert.equal(upgraded.introComplete, true);
  assert.equal(upgraded.profile.lifeArea, "");
  assert.equal(upgraded.profile.name, "Aria");
  assert.equal(upgraded.xp, 145);
  assert.equal(upgraded.gold, 12);
  assert.deepEqual(upgraded.quests, saved.quests);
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
  assert.equal(upgraded.schemaVersion, 4);
  assert.equal(upgraded.quests[0].done, true);
  assert.equal(upgraded.quests[0].time, "");
  assert.deepEqual(upgraded.quests[0].repeatDays, []);
  assert.equal(upgraded.quests[0].archived, false);
  assert.equal(upgraded.quests[0].skippedDate, "");
});

test("business-day key rolls over at 4 AM local time", () => {
  assert.equal(businessDayKey(new Date(2026, 0, 2, 3, 59)), "2026-01-01");
  assert.equal(businessDayKey(new Date(2026, 0, 2, 4, 0)), "2026-01-02");
});

test("day distance uses calendar dates rather than fixed local milliseconds", () => {
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2);
});

test("import validation accepts current and migratable backups, rejects invalid JSON shapes", () => {
  assert.equal(validateImport(JSON.stringify(createInitialState())).schemaVersion, 4);
  assert.equal(validateImport(JSON.stringify({ xp: 10 })).xp, 10);
  assert.throws(() => validateImport('{"schemaVersion":1}'), /valid Hunter System backup/);
  assert.throws(() => validateImport("[]"), /JSON object/);
  const invalidTime = createInitialState();
  invalidTime.quests = [{ id: "bad-time", title: "Study", xp: 20, gold: 5, stat: "intelligence", kind: "core", time: "25:00", repeatDays: [], archived: false, skippedDate: "" }];
  assert.throws(() => validateImport(JSON.stringify(invalidTime)), /valid Hunter System backup/);
});

test("goal chunking paces total units across the weeks until deadline", () => {
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 28);
  const deadlineKey = `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, "0")}-${String(deadline.getDate()).padStart(2, "0")}`;
  const milestones = splitGoal({
    id: "run-10k", deadline: deadlineKey, totalUnits: 12, xpPerUnit: 30, stat: "vitality",
  });
  assert.equal(milestones.length, 4);
  assert.deepEqual(milestones.map((unit) => unit.units), [3, 3, 3, 3]);
  assert.equal(milestones[0].xp, 30);
});
