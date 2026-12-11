export function splitGoal(goal) {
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
