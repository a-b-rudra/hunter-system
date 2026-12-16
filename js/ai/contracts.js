const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

export function extractJsonObject(text) {
  if (typeof text !== "string") throw new TypeError("Smart split did not return text.");
  let start = -1;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (start < 0) {
      if (character === "{") {
        start = index;
        depth = 1;
      }
      continue;
    }
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === "\"") quoted = false;
      continue;
    }
    if (character === "\"") quoted = true;
    else if (character === "{") depth += 1;
    else if (character === "}" && --depth === 0) {
      try {
        const result = JSON.parse(text.slice(start, index + 1));
        if (result && typeof result === "object" && !Array.isArray(result)) return result;
      } catch {
        start = -1;
      }
    }
  }
  throw new TypeError("Smart split returned no valid JSON object.");
}

function text(value, field, maxLength) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(`Smart split is missing ${field}.`);
  return value.trim().slice(0, maxLength);
}

function numeric(value, field, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`Smart split has an invalid ${field}.`);
  return clamp(value, min, max);
}

export function normalizeMilestoneShares(milestones) {
  if (!Array.isArray(milestones) || milestones.length !== 4) {
    throw new TypeError("Smart split must include exactly four milestones.");
  }
  const values = milestones.map((milestone) => numeric(milestone?.share_percent, "milestone share", 1, 100));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (Math.abs(total - 100) > 5) throw new TypeError("Milestone shares must add up to 100%.");
  const exact = values.map((value) => value * 100 / total);
  const result = exact.map(Math.floor);
  let remainder = 100 - result.reduce((sum, value) => sum + value, 0);
  exact.map((value, index) => ({ index, fraction: value - result[index] }))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, remainder)
    .forEach(({ index }) => { result[index] += 1; });
  return result;
}

export function validateGoalSplit(value, statIds) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Smart split returned an invalid draft.");
  }
  const allowedStats = new Set(statIds);
  if (!allowedStats.size) throw new TypeError("No profile stats are available for Smart split.");
  if (!Array.isArray(value.daily_missions) || value.daily_missions.length !== 3) {
    throw new TypeError("Smart split must include exactly three daily missions.");
  }
  const shares = normalizeMilestoneShares(value.milestones);
  const tiers = new Set(["easy", "medium", "hard"]);
  const milestones = value.milestones.map((milestone, index) => ({
    title: text(milestone?.title, "milestone title", 60),
    share_percent: shares[index],
  }));
  const daily_missions = value.daily_missions.map((mission) => {
    if (!mission || typeof mission !== "object" || !tiers.has(mission.tier)) {
      throw new TypeError("Smart split returned an invalid mission tier.");
    }
    if (typeof mission.stat !== "string" || !allowedStats.has(mission.stat)) {
      throw new TypeError("Smart split used a stat that is not in this profile.");
    }
    return {
      name: text(mission.name, "mission name", 60),
      minutes: numeric(mission.minutes, "mission minutes", 5, 120),
      tier: mission.tier,
      stat: mission.stat,
    };
  });
  return {
    summary: text(value.summary, "summary", 80),
    unit_name: text(value.unit_name, "unit name", 30),
    total_units: numeric(value.total_units, "total units", 1, 500),
    milestones,
    daily_missions,
    weekly_challenge: text(value.weekly_challenge, "weekly challenge", 80),
  };
}

export function hasEnoughStorage(estimate, sizeBytes, multiplier = 1.3) {
  if (!estimate || !Number.isFinite(estimate.quota) || !Number.isFinite(estimate.usage) ||
      !Number.isFinite(sizeBytes) || sizeBytes <= 0) return false;
  return Math.max(0, estimate.quota - estimate.usage) >= sizeBytes * multiplier;
}

export function validateModelList(models) {
  if (!Array.isArray(models) || models.length !== 4) throw new TypeError("Expected four Smart split models.");
  const ids = new Set();
  for (const model of models) {
    let url;
    try {
      url = new URL(model.url);
    } catch {
      throw new TypeError("Smart split model URL is invalid.");
    }
    if (!model || typeof model.id !== "string" || !/^[a-z0-9.-]+$/.test(model.id) || ids.has(model.id) ||
        typeof model.label !== "string" || !model.label.trim() ||
        url.protocol !== "https:" || url.hostname !== "huggingface.co" ||
        !url.pathname.toLowerCase().endsWith(".gguf") ||
        !Number.isSafeInteger(model.sizeBytes) || model.sizeBytes <= 0 ||
        typeof model.license !== "string" || !model.license.trim() ||
        model.contextSize !== 2048 || typeof model.chatTemplateNote !== "string" ||
        !/Q4_K_M/i.test(url.pathname)) {
      throw new TypeError("Smart split model list contains an invalid entry.");
    }
    ids.add(model.id);
  }
  if (!ids.has("qwen-lite") || !ids.has("qwen-standard")) {
    throw new TypeError("Smart split requires Lite and Standard Qwen models.");
  }
  return models;
}

export function buildGoalGrammar(statIds) {
  const ids = [...new Set(statIds)].filter((value) => /^[a-z][a-z0-9_]{0,15}$/.test(value));
  if (!ids.length) throw new TypeError("No valid stat IDs are available.");
  const stats = ids.map((value) => JSON.stringify(value)).join(" | ");
  return String.raw`root ::= "{" ws "\"summary\"" ws ":" ws string "," ws "\"unit_name\"" ws ":" ws string "," ws "\"total_units\"" ws ":" ws integer "," ws "\"milestones\"" ws ":" ws "[" ws milestone "," ws milestone "," ws milestone "," ws milestone ws "]" "," ws "\"daily_missions\"" ws ":" ws "[" ws mission "," ws mission "," ws mission ws "]" "," ws "\"weekly_challenge\"" ws ":" ws string ws "}"
milestone ::= "{" ws "\"title\"" ws ":" ws string "," ws "\"share_percent\"" ws ":" ws integer ws "}"
mission ::= "{" ws "\"name\"" ws ":" ws string "," ws "\"minutes\"" ws ":" ws integer "," ws "\"tier\"" ws ":" ws ("\"easy\"" | "\"medium\"" | "\"hard\"") "," ws "\"stat\"" ws ":" ws (${stats}) ws "}"
string ::= "\"" char* "\""
char ::= [^"\\] | "\\" (["\\/bfnrt] | "u" [0-9a-fA-F] [0-9a-fA-F] [0-9a-fA-F] [0-9a-fA-F])
integer ::= [0-9]+
ws ::= [ \t\n\r]*`;
}

export function shouldFallback(error) {
  return Boolean(error) && !(error.name === "AbortError" && error.userCancelled === true);
}
