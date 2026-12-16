import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildGoalGrammar, extractJsonObject, hasEnoughStorage, normalizeMilestoneShares, validateGoalSplit, validateModelList } from "../js/ai/contracts.js";
import { buildPrompt } from "../js/ai/prompts.js";
import { splitGoal } from "../js/chunker.js";
import { createInitialState, migrate, SCHEMA_VERSION } from "../js/rules.js";
import { validateImport } from "../js/state.js";

const modelList = JSON.parse(readFileSync(new URL("../js/ai/models.json", import.meta.url), "utf8"));
const stats = ["focus", "vitality", "intelligence"];

function validDraft() {
  return {
    summary: "Build a steady 5K routine",
    unit_name: "runs",
    total_units: 16,
    milestones: [
      { title: "Start moving", share_percent: 25 },
      { title: "Build distance", share_percent: 25 },
      { title: "Practice pace", share_percent: 25 },
      { title: "Run the 5K", share_percent: 25 },
    ],
    daily_missions: [
      { name: "Run easy", minutes: 25, tier: "easy", stat: "vitality" },
      { name: "Review one run", minutes: 10, tier: "easy", stat: "focus" },
      { name: "Practice intervals", minutes: 30, tier: "medium", stat: "vitality" },
    ],
    weekly_challenge: "Finish one comfortable long run",
  };
}

test("Smart split prompt is pure, includes three concise worked examples, and stays below its token budget", () => {
  const prompt = buildPrompt({
    title: "Prepare for an exam",
    deadline: "2027-02-01",
    hoursPerDay: 1.5,
    level: "Beginner",
    stats: [{ id: "intelligence", label: "Intelligence" }, { id: "focus", label: "Focus" }],
    presetContext: "Exam preparation",
  });
  const combined = `${prompt.system}\n${prompt.user}`;
  assert.match(prompt.system, /convert a goal into small concrete tasks/i);
  assert.match(prompt.system, /only JSON/i);
  assert.match(prompt.user, /Exam:/);
  assert.match(prompt.user, /Running:/);
  assert.match(prompt.user, /Coding:/);
  assert.ok(combined.length / 4 < 900);
  assert.match(prompt.user, /finishable in one sitting/);
  assert.match(prompt.user, /intelligence \(Intelligence\), focus \(Focus\)/);
});

test("JSON extractor returns the first object and handles braces inside quoted strings", () => {
  assert.deepEqual(extractJsonObject('Here is a draft: ```json\n{"summary":"steps {one}","nested":{"ok":true}}\n``` ignored'), {
    summary: "steps {one}",
    nested: { ok: true },
  });
  assert.throws(() => extractJsonObject("no object here"), /no valid JSON object/);
});

test("Smart split validation clamps numeric ranges and normalizes close milestone totals", () => {
  const input = validDraft();
  input.summary = "s".repeat(90);
  input.total_units = 900;
  input.daily_missions[0].minutes = 999;
  input.milestones.forEach((milestone) => { milestone.share_percent = 24; });
  const valid = validateGoalSplit(input, stats);
  assert.equal(valid.summary.length, 80);
  assert.equal(valid.total_units, 500);
  assert.equal(valid.daily_missions[0].minutes, 120);
  assert.equal(valid.milestones.reduce((sum, item) => sum + item.share_percent, 0), 100);
  assert.throws(() => validateGoalSplit({ ...validDraft(), daily_missions: validDraft().daily_missions.slice(0, 2) }, stats), /exactly three/);
  assert.throws(() => validateGoalSplit({ ...validDraft(), daily_missions: [{ ...validDraft().daily_missions[0], stat: "not-a-stat" }, ...validDraft().daily_missions.slice(1)] }, stats), /stat/);
  assert.throws(() => validateGoalSplit({ ...validDraft(), milestones: validDraft().milestones.map((item) => ({ ...item, share_percent: 10 })) }, stats), /add up to 100/);
});

test("milestone shares normalize only when close to 100 percent", () => {
  assert.equal(normalizeMilestoneShares([
    { share_percent: 24 }, { share_percent: 24 }, { share_percent: 24 }, { share_percent: 24 },
  ]).reduce((sum, value) => sum + value, 0), 100);
  assert.throws(() => normalizeMilestoneShares([
    { share_percent: 20 }, { share_percent: 20 }, { share_percent: 20 }, { share_percent: 20 },
  ]), /add up to 100/);
});

test("GBNF requires four milestones, three missions, and only the profile's stat ids", () => {
  const grammar = buildGoalGrammar(stats);
  assert.match(grammar, /ws milestone "," ws milestone "," ws milestone "," ws milestone/);
  assert.match(grammar, /ws mission "," ws mission "," ws mission/);
  assert.match(grammar, /"focus" \| "vitality" \| "intelligence"/);
  assert.throws(() => buildGoalGrammar([]), /No valid stat IDs/);
});

test("Smart split failures use the basic chunker, while an explicit cancel is not converted into a draft", async () => {
  const goal = { id: "test-goal", title: "Learn Python", deadline: "2027-02-01", totalUnits: 12, xpPerUnit: 30, stat: "intelligence" };
  let observed = null;
  const fallback = await splitGoal(goal, {
    smartSplit: async () => { throw new Error("test failure"); },
    onFallback: (error) => { observed = error.message; },
  });
  assert.equal(fallback.source, "basic");
  assert.equal(fallback.units.length > 0, true);
  assert.equal(observed, "test failure");
  assert.equal(fallback.aiDraft.milestones.length, 4);
  const cancellation = Object.assign(new Error("cancelled"), { name: "AbortError", userCancelled: true });
  await assert.rejects(splitGoal(goal, { smartSplit: async () => { throw cancellation; } }), /cancelled/);
});

test("model storage guard requires 1.3 times the selected file and rejects unknown estimates", () => {
  assert.equal(hasEnoughStorage({ quota: 4_000, usage: 1_000 }, 2_000), true);
  assert.equal(hasEnoughStorage({ quota: 3_599, usage: 1_000 }, 2_000), false);
  assert.equal(hasEnoughStorage(null, 2_000), false);
});

test("all four model records match the schema and use public Hugging Face GGUF URLs", () => {
  assert.equal(validateModelList(modelList).length, 4);
  assert.equal(modelList.find((model) => model.id === "qwen-lite").sizeBytes, 491400032);
  assert.equal(modelList.find((model) => model.id === "qwen-standard").license, "Apache-2.0");
  assert.throws(() => validateModelList([
    { ...modelList[0], url: "https://example.com/model.gguf" },
    ...modelList.slice(1),
  ]), /invalid entry/);
});

test("schema 8 migration preserves progress and defaults Smart split to opt-out", () => {
  const state = createInitialState();
  state.schemaVersion = 8;
  delete state.settings.smartSplitEnabled;
  delete state.settings.smartSplitModelId;
  state.profile.name = "Aria";
  state.xp = 425;
  state.goals = [{ id: "g1", title: "Read a book", deadline: "2027-02-01", totalUnits: 8, xpPerUnit: 20, stat: "intelligence", units: [] }];
  const migrated = migrate(state);
  assert.equal(migrated.schemaVersion, SCHEMA_VERSION);
  assert.equal(migrated.xp, 425);
  assert.equal(migrated.goals[0].title, "Read a book");
  assert.equal(migrated.settings.smartSplitEnabled, false);
  assert.equal(migrated.settings.smartSplitModelId, null);
  const backup = createInitialState();
  backup.schemaVersion = 8;
  backup.xp = 425;
  backup.settings.smartSplitEnabled = undefined;
  backup.settings.smartSplitModelId = undefined;
  const imported = validateImport(JSON.stringify(backup));
  assert.equal(imported.xp, 425);
  assert.equal(imported.settings.smartSplitEnabled, false);
  assert.equal(imported.settings.smartSplitModelId, null);
  imported.settings.smartSplitEnabled = true;
  imported.settings.smartSplitModelId = "qwen-lite";
  const roundTrip = validateImport(JSON.stringify(imported));
  assert.equal(roundTrip.settings.smartSplitEnabled, true);
  assert.equal(roundTrip.settings.smartSplitModelId, "qwen-lite");
});

test("CSP allows only same-origin and verified model hosts; precache contains runtime but no model weights", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(policy);
  const connect = policy.match(/connect-src ([^;]+)/)?.[1].split(/\s+/);
  assert.deepEqual(connect, ["'self'", "https://huggingface.co", "https://us.aws.cdn.hf.co"]);
  assert.doesNotMatch(policy, /\*/);
  assert.match(worker, /Cross-Origin-Opener-Policy/);
  assert.match(worker, /Cross-Origin-Embedder-Policy/);
  assert.match(worker, /vendor\/wllama\/wasm\/wllama\.wasm/);
  assert.doesNotMatch(worker, /\.gguf/i);
});
