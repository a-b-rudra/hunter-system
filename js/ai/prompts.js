const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function buildPrompt({ title, deadline, hoursPerDay, level, stats, presetContext = "" }, retry = false) {
  const statList = stats.map((stat) => `${stat.id} (${stat.label})`).join(", ");
  const system = "You convert a goal into small concrete tasks. Output only JSON matching the requested shape. Do not give advice outside the JSON.";
  const examples = [
    "Exam: 4 units: review one topic, practice questions, mock test, final review.",
    "Running: 4 units: easy distance, steady distance, long run, goal-pace run.",
    "Coding: 4 units: arrays, trees, graphs, timed practice.",
  ].join("\n");
  const user = `Goal: ${clean(title, 160)}
Deadline: ${clean(deadline, 20)}
Time available daily: ${Math.max(0.5, Math.min(24, Number(hoursPerDay) || 1))} hours
Level: ${clean(level, 16)}
Allowed stat IDs: ${statList}
${presetContext ? `Preset context: ${clean(presetContext, 100)}\n` : ""}Make tasks finishable in one sitting. Use concrete verbs, never vague advice. Pick a sensible total_units from 1 to 500; the app calculates pacing and XP. Return exactly four milestones whose share_percent adds to 100, three daily_missions, and one weekly_challenge. Mission tiers are easy, medium, hard; stat must be one of the allowed IDs. Keep all text short.
Examples:
${examples}
Return these exact keys and no others: summary, unit_name, total_units, milestones[{title,share_percent} x4], daily_missions[{name,minutes,tier,stat} x3], weekly_challenge.${retry ? "\nReturn valid JSON only; correct every field and the milestone percentages." : ""}`;
  return { system, user };
}
