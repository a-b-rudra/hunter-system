import { shouldFallback } from "./ai/contracts.js";

function ruleBasedSplit(goal) {
  const deadline = new Date(`${goal.deadline}T12:00:00`);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const daysLeft = Math.max(1, Math.ceil((deadline - today) / 86400000));
  const weeksLeft = Math.max(1, Math.ceil(daysLeft / 7));
  const total = Math.max(1, Number(goal.totalUnits) || 1);
  const units = Math.ceil(total / weeksLeft);
  const count = Math.ceil(total / units);
  return Array.from({ length: count }, (_, index) => ({
    id: `${goal.id}-unit-${index + 1}`,
    title: `Milestone ${index + 1}`,
    units: Math.min(units, total - index * units),
    xp: Math.max(1, Number(goal.xpPerUnit) || 25),
    stat: goal.stat || "focus",
    done: false,
  }));
}

function distribute(total, shares) {
  const raw = shares.map((share) => Math.max(1, total * share / 100));
  const values = raw.map(Math.floor);
  let remainder = total - values.reduce((sum, value) => sum + value, 0);
  const fractions = raw.map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let index = 0; remainder > 0; index += 1, remainder -= 1) {
    values[fractions[index % fractions.length].index] += 1;
  }
  while (remainder < 0) {
    const candidate = [...values.keys()].sort((a, b) => values[b] - values[a]).find((index) => values[index] > 1);
    if (candidate === undefined) break;
    values[candidate] -= 1;
    remainder += 1;
  }
  return values;
}

export function unitsFromDraft(goal, draft) {
  const totalUnits = Math.max(4, Math.min(500, Math.round(Number(draft.total_units) || 4)));
  const shares = draft.milestones.map((milestone) => milestone.share_percent);
  const amounts = distribute(totalUnits, shares);
  return draft.milestones.map((milestone, index) => ({
    id: `${goal.id}-ai-${index + 1}`,
    title: milestone.title,
    units: amounts[index],
    xp: Math.max(1, Number(goal.xpPerUnit) || 25),
    stat: goal.stat || "focus",
    done: false,
  }));
}

function basicDraft(goal, units) {
  const totalUnits = Math.max(4, Number(goal.totalUnits) || 4);
  const milestones = Array.from({ length: 4 }, (_, index) => ({
    title: units[Math.min(units.length - 1, Math.floor(index * units.length / 4))]?.title || `Milestone ${index + 1}`,
    share_percent: 25,
  }));
  const title = String(goal.title || "your goal").trim();
  return {
    summary: `Basic steps for ${title}`.slice(0, 80),
    unit_name: String(goal.description || "steps").slice(0, 30) || "steps",
    total_units: totalUnits,
    milestones,
    daily_missions: [
      { name: `Work on ${title}`.slice(0, 60), minutes: 20, tier: "medium", stat: goal.stat || "focus" },
      { name: `Review progress on ${title}`.slice(0, 60), minutes: 10, tier: "easy", stat: goal.stat || "focus" },
      { name: `Plan the next step for ${title}`.slice(0, 60), minutes: 10, tier: "easy", stat: goal.stat || "focus" },
    ],
    weekly_challenge: `Complete one step toward ${title}`.slice(0, 80),
  };
}

export async function splitGoal(goal, { smartSplit = null, onFallback = () => {} } = {}) {
  if (!smartSplit) return { units: ruleBasedSplit(goal), aiDraft: null, source: "basic" };
  try {
    const aiDraft = await smartSplit(goal);
    return { units: unitsFromDraft(goal, aiDraft), aiDraft, source: "ai" };
  } catch (error) {
    if (!shouldFallback(error)) throw error;
    onFallback(error);
    const units = ruleBasedSplit(goal);
    return { units, aiDraft: basicDraft(goal, units), source: "basic", error };
  }
}
