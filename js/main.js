import { applyPendingPenalty, applyQuestReward, businessDayKey, completeComeback, createInitialState, daysBetween, goalPlan, guessMissionStat, levelFromXp, MISSION_PRESETS, rollover, SCHEMA_VERSION, statCatalog, undoQuestReward, weekKey } from "./rules.js";
import { loadState, saveState, STORAGE_KEY, validateImport } from "./state.js";
import { splitGoal, unitsFromDraft } from "./chunker.js";
import { escapeHtml, render } from "./views.js";
import {
  adaptiveAdjustment, fixPresetOverload, loadBuiltInPresets, loadCustomPresets, mergeWithoutDuplicates,
  paceFromDeadline, PRESET_STORAGE_KEY, presetOverload, removeByPresetId, saveCustomPresets, scalePreset,
  tierXp, validatePreset, validatePresetImport,
} from "./presets.js";
import { extractJsonObject, validateGoalSplit, validateModelList } from "./ai/contracts.js";
import { buildPrompt } from "./ai/prompts.js";

const app = document.querySelector("#app");
const dialog = document.querySelector("#edit-dialog");
const toast = document.querySelector("#toast");
const importFile = document.querySelector("#import-file");
const presetImportFile = document.querySelector("#preset-import-file");
let state;
let undoSnapshot = null;
let toastTimer;
let storageInfo = "Storage estimate unavailable";
let introStep = 0;
let introVisible = false;
let selectedLifeArea = "career";
let selectedDifficulty = "standard";
let setupNameDraft = "";
let missionPressTimer;
let missionPressPoint;
let deferredInstallPrompt = null;
let builtInPresets = [];
let customPresets = [];
let presetEditorSource = null;
let aiModels = [];
let aiModule = null;
let aiStatus = { status: "checking", cachedModelIds: [], crossOriginIsolated: Boolean(globalThis.crossOriginIsolated) };
let aiDownloadController = null;
let aiProgressTimer = null;
let aiWorkingTimer = null;
let aiUnloadTimer = null;
let aiHiddenTimer = null;
let aiActiveDraft = null;
let smartProgressActive = false;
let smartSplitUserCancelled = false;
let smartSplitReturnValues = null;
let latestAiMetrics = null;

const id = () => globalThis.crypto?.randomUUID?.() || `hs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const today = () => businessDayKey();
const clone = (value) => structuredClone(value);

function persist() {
  state.schemaVersion = SCHEMA_VERSION;
  state = saveState(state);
}

function scheduleAiUnload() {
  clearTimeout(aiUnloadTimer);
  if (!aiModule || (dialog.open && dialog.querySelector("[data-smart-ai-active]"))) return;
  aiUnloadTimer = setTimeout(() => {
    aiModule.unload().catch((error) => console.warn("Smart split memory cleanup failed.", error));
  }, 120000);
}

function stopAiOnBackground() {
  clearTimeout(aiHiddenTimer);
  if (!document.hidden || !aiModule) return;
  aiHiddenTimer = setTimeout(() => {
    aiModule.unload().catch((error) => console.warn("Smart split background cleanup failed.", error));
  }, 30000);
}

function updateDownloadProgress({ loaded, total }) {
  aiStatus.download = { loaded, total, label: selectedAiModel()?.label || "model" };
  const progress = dialog.querySelector("[data-model-progress]");
  const text = dialog.querySelector("[data-model-progress-text]");
  if (progress) {
    progress.max = Math.max(1, total);
    progress.value = loaded;
  }
  if (text) text.textContent = `${formatBytes(loaded)} of ${formatBytes(total)}`;
  const percent = dialog.querySelector("[data-model-percent]");
  if (percent) percent.textContent = total > 0 ? `${Math.floor(loaded * 100 / total)}%` : "Preparing…";
}

function openModelDownloadConsent() {
  const model = selectedAiModel();
  if (!model) throw new Error("Choose a Smart split model first.");
  const size = formatBytes(model.sizeBytes);
  const body = `<section data-smart-ai-active><p>Smart split downloads <strong>${escapeHtml(model.label)}</strong> (${escapeHtml(size)}), licensed under ${escapeHtml(model.license)}.</p>
    <p>Use Wi-Fi. Model download and loading can use battery and warm your device.</p>
    <p>The model is stored in this browser on this device. Goal text stays local and is not sent anywhere.</p>
    <p>Interrupted downloads resume where supported by your browser and connection. Persistent storage will be requested.</p>
    <label class="check-field"><input type="checkbox" name="ai-consent" required> I understand and want to download this model.</label></section>`;
  openDialog("Set up Smart split", body, "DOWNLOAD MODEL", async (data) => {
    if (!data.get("ai-consent")) throw new Error("Confirm before downloading the model.");
    dialog.close();
    queueMicrotask(() => startSmartModelDownload(model).catch(showError));
    return false;
  }, { eyebrow: "EXPLICIT OPT-IN" });
}

function openModelDownloadProgress(model) {
  const body = `<section data-smart-ai-active aria-live="polite">
    <p>Downloading ${escapeHtml(model.label)}. The model is not precached with the app.</p>
    <progress class="ai-progress" data-model-progress max="1" value="0"></progress>
    <span data-model-percent>0%</span>
    <p data-model-progress-text>Preparing download…</p>
    <button class="button button-quiet" type="button" data-action="smart-model-cancel-download">CANCEL DOWNLOAD</button></section>`;
  openDialog("Downloading local model", body, "", () => false, { eyebrow: "SMART SPLIT", hideSubmit: true });
}

async function startSmartModelDownload(model) {
  const localAI = await getAiModule();
  aiDownloadController = { modelId: model.id };
  aiStatus.download = { loaded: 0, total: model.sizeBytes, label: model.label };
  openModelDownloadProgress(model);
  try {
    await localAI.load(model, updateDownloadProgress);
    aiStatus.status = "ready";
    aiStatus.cachedModelIds = [...new Set([...(aiStatus.cachedModelIds || []), model.id])];
    aiStatus.message = "";
    showToast(`${model.label} is ready for offline use.`);
  } catch (error) {
    aiStatus.status = error.code === "LOW_STORAGE" ? "error" : "error";
    aiStatus.message = error.code === "LOW_STORAGE"
      ? "Not enough free browser storage. Free space, then retry."
      : error.name === "AbortError"
        ? "Download paused. Retry to resume where supported."
        : error.name === "QuotaExceededError" || /quota|storage full/i.test(error.message)
          ? "Browser storage ran out of space. Free space, then retry."
        : /memory|out of memory|allocation/i.test(error.message)
          ? "This device did not have enough memory to load the model."
          : "The model download or load failed. Check your connection and retry.";
    if (!navigator.deviceMemory && model.id !== "qwen-lite") {
      state.settings.smartSplitModelId = "qwen-lite";
      persist();
      aiStatus.message += " Lite is selected for your next attempt.";
    }
    if (error.name === "AbortError") {
      showToast(aiStatus.message);
      return;
    }
    throw new Error(aiStatus.message);
  } finally {
    aiDownloadController = null;
    delete aiStatus.download;
    if (dialog.open) dialog.close();
    await refreshAiStatus();
    if (location.hash === "#settings") renderApp();
    scheduleAiUnload();
  }
}

async function deleteSmartModel() {
  const model = selectedAiModel();
  if (!model || !confirm(`Delete the downloaded ${model.label} model from this device?`)) return;
  await (await getAiModule()).deleteModel(model);
  aiStatus.cachedModelIds = (aiStatus.cachedModelIds || []).filter((id) => id !== model.id);
  aiStatus.status = "ready";
  renderApp();
  showToast("Local model deleted. You can download it again in Settings.");
}

async function runSampleGoal() {
  const model = selectedAiModel();
  if (!model || !smartSplitReady()) throw new Error("Download the selected model before trying a sample.");
  const localAI = await getAiModule();
  const sampleDeadline = new Date(`${today()}T12:00:00`);
  sampleDeadline.setDate(sampleDeadline.getDate() + 56);
  const goal = {
    title: "Prepare for a 5K run",
    description: "Build a steady beginner running routine.",
    deadline: `${sampleDeadline.getFullYear()}-${String(sampleDeadline.getMonth() + 1).padStart(2, "0")}-${String(sampleDeadline.getDate()).padStart(2, "0")}`,
    hoursPerDay: 0.5,
    level: "beginner",
    stat: "vitality",
  };
  const body = `<section data-smart-ai-active aria-live="polite"><p data-ai-tokens>Tokens: 0</p><p data-ai-elapsed>Starting sample…</p><button class="button button-quiet" type="button" data-action="smart-split-cancel">CANCEL</button></section>`;
  openDialog("Trying a sample goal", body, "", () => false, { eyebrow: "LOCAL MODEL", hideSubmit: true });
  smartProgressActive = true;
  const started = Date.now();
  aiWorkingTimer = setInterval(() => {
    const elapsed = dialog.querySelector("[data-ai-elapsed]");
    if (elapsed) elapsed.textContent = `Elapsed: ${Math.floor((Date.now() - started) / 1000)}s`;
  }, 1000);
  try {
    await generateValidatedDraft(goal);
    const result = latestAiMetrics;
    latestAiMetrics = null;
    const status = localAI.status();
    clearInterval(aiWorkingTimer);
    aiWorkingTimer = null;
    smartProgressActive = false;
    dialog.close();
    openDialog("Smart split test complete", `<p>Generated a valid sample draft in ${((result?.elapsedMs || 0) / 1000).toFixed(1)} seconds.</p>
      <p>${result?.tokenCount || 0} tokens · ${(result?.tokensPerSecond || 0).toFixed(1)} tokens/second.</p>
      <p>Cross-origin isolated: ${status.crossOriginIsolated ? "yes" : "no"}. Threads active: ${status.threadsActive ? "yes" : "no"}.</p>
      <p class="form-note">The sample goal and generated text were not saved.</p>`, "DONE", () => {});
  } catch (error) {
    clearInterval(aiWorkingTimer);
    aiWorkingTimer = null;
    smartProgressActive = false;
    if (error?.userCancelled) return;
    dialog.close();
    throw error;
  } finally {
    latestAiMetrics = null;
    scheduleAiUnload();
  }
}

function initInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    renderApp();
  });
  dialog.addEventListener("cancel", (event) => {
    if (smartProgressActive) {
      event.preventDefault();
      cancelSmartSplit();
    } else if (dialog.dataset.smartSplitReview === "true") {
      aiActiveDraft = null;
    }
  });
  dialog.addEventListener("close", () => {
    if (!dialog.open && dialog.dataset.smartSplitReview === "true") {
      aiActiveDraft = null;
      dialog.innerHTML = "";
      dialog.dataset.smartSplitReview = "";
    }
    scheduleAiUnload();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    state.settings.installed = true;
    persist();
    renderApp();
  });
}

function renderApp() {
  app.innerHTML = render(state, storageInfo, appExperience());
  if (navigator.storage?.estimate) {
    navigator.storage.estimate().then(({ usage = 0, quota = 0 }) => {
      storageInfo = `${formatBytes(usage)} used${quota ? ` of ${formatBytes(quota)}` : ""}`;
      if (location.hash === "#settings") app.innerHTML = render(state, storageInfo, appExperience());
    }).catch((error) => console.warn("Storage estimate unavailable.", error));
  }
}

function appExperience() {
  return {
    showIntro: introVisible || (!state.setupComplete && !state.introComplete),
    introStep,
    selectedLifeArea,
    selectedDifficulty,
    setupName: setupNameDraft,
    presets: presetLibrary(),
    canInstall: Boolean(deferredInstallPrompt),
    isIos: /iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone,
    smartSplit: {
      ...aiStatus,
      enabled: Boolean(state.settings.smartSplitEnabled),
      models: aiModels,
      download: aiDownloadController ? aiStatus.download : null,
    },
  }
}

async function ensureAiModels() {
  if (aiModels.length) return aiModels;
  const response = await fetch(new URL("./ai/models.json", import.meta.url));
  if (!response.ok) throw new Error("Smart split model options could not be loaded.");
  aiModels = validateModelList(await response.json());
  return aiModels;
}

async function getAiModule() {
  if (!aiModule) aiModule = await import("./ai/llm.js");
  return aiModule;
}

function selectedAiModel() {
  return aiModels.find((model) => model.id === state.settings.smartSplitModelId) || aiModels[0] || null;
}

async function refreshAiStatus() {
  if (!state || aiStatus.status === "checkingModels") return;
  aiStatus = { ...aiStatus, status: "checkingModels", crossOriginIsolated: Boolean(globalThis.crossOriginIsolated) };
  try {
    await ensureAiModels();
    const models = await (await getAiModule()).init();
    aiStatus = {
      status: "ready",
      cachedModelIds: aiModels.filter((model) => models.some((entry) => entry.url === model.url && entry.valid))
        .map((model) => model.id),
      crossOriginIsolated: Boolean(globalThis.crossOriginIsolated),
    };
  } catch (error) {
    aiStatus = {
      status: /storage|backend|OPFS|supported/i.test(error.message) ? "unsupported" : "error",
      cachedModelIds: [],
      message: error.message,
      crossOriginIsolated: Boolean(globalThis.crossOriginIsolated),
    };
  }
  if (location.hash === "#settings") renderApp();
}

function smartSplitReady() {
  return Boolean(state.settings.smartSplitEnabled &&
    aiStatus.cachedModelIds?.includes(state.settings.smartSplitModelId));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function showToast(message, actionLabel = "", action = null) {
  clearTimeout(toastTimer);
  toast.innerHTML = `<span>${escapeHtml(message)}</span>${actionLabel ? `<button type="button" class="toast-action">${escapeHtml(actionLabel)}</button>` : ""}`;
  toast.classList.add("visible");
  const button = toast.querySelector(".toast-action");
  if (button && action) button.addEventListener("click", action, { once: true });
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 5000);
}

function snapshotForUndo() {
  undoSnapshot = clone(state);
}

function showUndoToast(message) {
  showToast(message, "UNDO", () => {
    if (!undoSnapshot) return;
    state = clone(undoSnapshot);
    undoSnapshot = null;
    persist();
    renderApp();
    showToast("Change undone.");
  });
}

function offerHelpHint() {
  if (!state.setupComplete || state.settings.helpHintSeen) return;
  state.settings.helpHintSeen = true;
  persist();
  setTimeout(() => showToast("Tip: tap ? on any screen for plain-language help."), 1200);
}

function showError(error) {
  showToast(error instanceof Error ? error.message : "Something went wrong.");
}

function celebrate(kind = "mission") {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    app.classList.remove("celebrating", "celebrating-level", "celebrating-goal");
    void app.offsetWidth;
    app.classList.add(kind === "level-up" ? "celebrating-level" : kind === "goal" ? "celebrating-goal" : "celebrating");
    setTimeout(() => app.classList.remove("celebrating", "celebrating-level", "celebrating-goal"), 700);
  }
  if (!state.settings.soundEnabled) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    const audio = new AudioContextClass();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = kind === "level-up" ? 740 : kind === "goal" ? 620 : 520;
    gain.gain.setValueAtTime(0.06, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.18);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.18);
    oscillator.addEventListener("ended", () => audio.close(), { once: true });
  } catch (error) {
    console.warn("Celebration sound could not be played.", error);
  }
}

function downloadReminderCalendar() {
  const date = new Date();
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const content = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hunter System//Daily Reminder//EN",
    "BEGIN:VEVENT", `UID:hunter-system-${id()}@local`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART:${ymd}T090000`, "DURATION:PT15M", "RRULE:FREQ=DAILY",
    "SUMMARY:Hunter System daily check-in", "DESCRIPTION:Open Hunter System and choose one small mission.",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "hunter-system-reminder.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function installApp() {
  if (!deferredInstallPrompt) {
    showToast("Use your browser menu to install this app.");
    return;
  }
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  await prompt.prompt();
  const choice = await prompt.userChoice;
  if (choice.outcome === "accepted") {
    state.settings.installed = true;
    persist();
  }
  renderApp();
}

function currentDayRecord() {
  let record = state.days.find((day) => day.date === today());
  if (!record) {
    record = { date: today(), clears: 0 };
    state.days.push(record);
  }
  return record;
}

function beginActiveDay() {
  const key = today();
  const previous = state.settings.lastActiveDate;
  if (key !== previous) {
    const gap = previous ? daysBetween(previous, key) : 0;
    const skipped = Math.max(0, gap - 1);
    state.streak = previous && skipped <= 1 ? state.streak + 1 : 1;
    state.settings.lastActiveDate = key;
    state.settings.lastMissedCheckedDate = key;
    state.settings.missedDaysCharged = 0;
  }
}

function recordLog(type, text, xp = 0, extra = {}) {
  state.log.unshift({ id: id(), date: today(), type, text, xp, ...extra });
  state.log = state.log.slice(0, 500);
}

function toggleQuest(quest) {
  if (quest.done) {
    snapshotForUndo();
    const reward = quest.lastReward;
    if (reward) {
      undoQuestReward(state, reward);
      state.streak = reward.previousStreak;
      state.settings.lastActiveDate = reward.previousActiveDate;
      state.settings.lastMissedCheckedDate = reward.previousMissedCheckedDate || null;
      state.settings.missedDaysCharged = Number(reward.previousMissedDaysCharged) || 0;
      const day = state.days.find((entry) => entry.date === reward.date);
      if (day) day.clears = Math.max(0, day.clears - 1);
      state.log = state.log.filter((entry) => entry.id !== reward.logId);
    }
    quest.done = false;
    delete quest.lastReward;
    if (quest.presetId && state.settings.presetProgress[quest.presetId]) {
      state.settings.presetProgress[quest.presetId].cleanDays =
        new Set(state.log.filter((entry) => entry.type === "quest" && entry.presetId === quest.presetId).map((entry) => entry.date)).size;
    }
    persist();
    renderApp();
    showUndoToast("Mission unchecked.");
    return;
  }

  snapshotForUndo();
  const previousStreak = state.streak;
  const previousActiveDate = state.settings.lastActiveDate;
  const previousMissedCheckedDate = state.settings.lastMissedCheckedDate;
  const previousMissedDaysCharged = state.settings.missedDaysCharged;
  const levelBefore = levelFromXp(state.xp);
  beginActiveDay();
  const reward = applyQuestReward(state, quest);
  const day = currentDayRecord();
  day.clears += 1;
  const logId = id();
  state.log.unshift({ id: logId, date: today(), type: "quest", text: quest.title, xp: reward.xp, stat: quest.stat || "discipline", presetId: quest.presetId, questId: quest.id });
  quest.done = true;
  if (quest.presetId && state.settings.presetProgress[quest.presetId]) {
    state.settings.presetProgress[quest.presetId].cleanDays =
      new Set(state.log.filter((entry) => entry.type === "quest" && entry.presetId === quest.presetId).map((entry) => entry.date)).size;
  }
  quest.lastReward = {
    ...reward, previousStreak, previousActiveDate, previousMissedCheckedDate,
    previousMissedDaysCharged,
    date: today(), logId,
  };
  persist();
  renderApp();
  celebrate(levelFromXp(state.xp) > levelBefore ? "level-up" : "mission");
  if (navigator.vibrate) navigator.vibrate(24);
  showUndoToast(`+${reward.xp} XP · +${reward.gold} coins`);
}

function openDialog(title, body, submitLabel, onSubmit, options = {}) {
  if (dialog.open) dialog.close();
  dialog.dataset.smartSplitReview = "";
  dialog.innerHTML = `<form method="dialog" class="modal-form" id="modal-form"><div class="modal-head"><div><p class="eyebrow">${escapeHtml(options.eyebrow || "DETAILS")}</p><h2 id="dialog-title">${escapeHtml(title)}</h2></div><button class="icon-button" type="button" data-action="close-dialog" aria-label="Close dialog">×</button></div>${body}<div class="modal-actions"><button class="button button-quiet" value="cancel" type="button" data-action="close-dialog">CLOSE</button>${options.hideSubmit ? "" : `<button class="button button-primary" type="submit">${escapeHtml(submitLabel)}</button>`}</div></form>`;
  dialog.showModal();
  const form = dialog.querySelector("#modal-form");
  if (form.querySelector("[data-goal-preview]")) refreshGoalPreview(form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    form.setAttribute("aria-busy", "true");
    try {
      const shouldClose = await onSubmit(new FormData(form));
      if (shouldClose !== false && dialog.open) dialog.close();
    } catch (error) {
      showError(error);
    } finally {
      if (submit?.isConnected) submit.disabled = false;
      if (form.isConnected) form.removeAttribute("aria-busy");
    }
  });
}

function presetLibrary() {
  return [...builtInPresets, ...customPresets];
}

function openPresetGallery() {
  const cards = presetLibrary().map((preset) => {
    const isCustom = preset.id.startsWith("my-");
    const count = `${preset.missions.length} missions, ${preset.goals.length} long goal${preset.goals.length === 1 ? "" : "s"}`;
    return `<article class="preset-library-card" data-preset-card data-search="${escapeHtml(`${preset.name} ${preset.description} ${preset.stat}`.toLowerCase())}">
      <span class="preset-library-icon" aria-hidden="true">${escapeHtml(preset.icon)}</span><div><h3>${escapeHtml(preset.name)}</h3><p>${escapeHtml(preset.description)}</p><small>${escapeHtml(count)}</small></div>
      <button class="button button-outline" type="button" data-action="pick-preset" data-id="${escapeHtml(preset.id)}">Customize</button>
      ${isCustom ? `<div class="preset-library-tools"><button type="button" class="text-link" data-action="edit-custom-preset" data-id="${escapeHtml(preset.id)}">Edit</button><button type="button" class="text-link" data-action="duplicate-custom-preset" data-id="${escapeHtml(preset.id)}">Duplicate</button><button type="button" class="text-link" data-action="export-custom-preset" data-id="${escapeHtml(preset.id)}">Export</button><button type="button" class="text-link" data-action="delete-custom-preset" data-id="${escapeHtml(preset.id)}">Delete</button></div>` : ""}
    </article>`;
  }).join("");
  const body = `<label class="field">Search starter packs<input name="preset-search" type="search" placeholder="Try running, study, writing…"></label>
    <div class="preset-library-grid">${cards || `<p>No valid presets are available right now.</p>`}</div>
    <div class="preset-library-actions"><button type="button" class="button button-primary" data-action="create-custom-preset">CREATE FROM SCRATCH</button><button type="button" class="button button-outline" data-action="import-custom-preset">IMPORT PRESET JSON</button></div>
    <p class="form-note">Preset packs are starter ideas. You can edit or remove their missions, goals, and rewards at any time.</p>`;
  openDialog("Preset library", body, "DONE", () => {}, { eyebrow: "LOCAL STARTER PACKS" });
}

function defaultCustomPreset() {
  const key = `my-custom-${Date.now().toString(36)}`;
  return {
    id: key, version: 1, name: "My starter pack", icon: "✦", description: "A plan built around your priorities.",
    stat: "WILL", levels: ["beginner", "steady", "intense"],
    missions: [{ name: "Make progress for 20 min", tier: "medium", core: true, repeatDays: [1, 2, 3, 4, 5], minutes: 20 }],
    goals: [{ name: "Make steady progress", unit: "steps", totalUnits: 8, weeks: 8, xpEach: 25 }],
    challenges: ["Complete one meaningful step"],
    rewards: [{ name: "A small treat", cost: 40 }, { name: "A relaxing break", cost: 80 }, { name: "A bigger celebration", cost: 150 }],
  };
}

function dateAfterDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function presetStatKey(stat) {
  return ({ BODY: "strength", CODE: "intelligence", MIND: "intelligence", PEN: "creativity", CRAFT: "creativity", WILL: "discipline", WEALTH: "wealth" })[stat] || "discipline";
}

function presetEditorBody(preset, level = "steady", custom = false) {
  const scaled = scalePreset(preset, level);
  const catalog = statCatalog(state);
  const defaultDays = preset.missions.find((mission) => mission.core)?.repeatDays.length || 7;
  const firstCoreMinutes = preset.missions.find((mission) => mission.core)?.minutes || preset.missions[0].minutes;
  const statKey = catalog[presetStatKey(preset.stat)] ? presetStatKey(preset.stat) : "discipline";
  const missionRows = preset.missions.map((mission, index) => {
    const scaledMission = scaled.missions[index];
    return `<fieldset class="preset-edit-row"><legend>Mission ${index + 1}</legend>
      <label class="check-field"><input type="checkbox" name="mission-enabled-${index}" checked> Include this mission</label>
      <label class="field">Name<input name="mission-name-${index}" maxlength="80" value="${escapeHtml(mission.name)}" required></label>
      <div class="field-row"><label class="field">Minutes<input name="mission-minutes-${index}" type="number" min="1" max="600" value="${scaledMission.minutes}" required></label><label class="field">Tier<select name="mission-tier-${index}">${[["easy", "Easy (10 XP)"], ["medium", "Medium (20 XP)"], ["hard", "Hard (40 XP)"]].map(([value, label]) => `<option value="${value}" ${mission.tier === value ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>
      <label class="check-field"><input type="checkbox" name="mission-core-${index}" ${mission.core ? "checked" : ""}> Must-do mission</label>
      <label class="field">Repeat days <small>Use 0–6 for Sun–Sat, separated by commas.</small><input name="mission-days-${index}" value="${scaledMission.repeatDays.join(",")}" placeholder="1,3,5"></label>
      <label class="field">Time of day (optional)<input name="mission-time-${index}" type="time" value="${escapeHtml(mission.timeOfDay || "")}"></label>
    </fieldset>`;
  }).join("");
  const goalRows = preset.goals.map((goal, index) => `<fieldset class="preset-edit-row"><legend>Long goal ${index + 1}</legend>
    <label class="check-field"><input type="checkbox" name="goal-enabled-${index}" checked> Include this long goal</label>
    <label class="field">Name<input name="goal-name-${index}" maxlength="90" value="${escapeHtml(goal.name)}" required></label>
    <div class="field-row"><label class="field">Total units<input name="goal-units-${index}" type="number" min="1" max="100000" value="${scaled.goals[index].totalUnits}" required></label><label class="field">Target date<input name="goal-deadline-${index}" type="date" value="${dateAfterDays(goal.weeks * 7)}" required></label></div>
    ${goal.amountOptional ? `<label class="field">Optional amount (kept on this device)<input name="goal-amount-${index}" type="number" min="0" step="0.01" placeholder="Leave blank if you prefer"></label>` : ""}
    <p class="form-note" data-goal-pace="${index}"></p></fieldset>`).join("");
  const rewardRows = preset.rewards.map((reward, index) => `<fieldset class="preset-edit-row preset-reward-row"><label class="check-field"><input type="checkbox" name="reward-enabled-${index}" checked> Include reward ${index + 1}</label>
    <div class="field-row"><label class="field">Name<input name="reward-name-${index}" maxlength="70" value="${escapeHtml(reward.name)}" required></label><label class="field">Cost<input name="reward-cost-${index}" type="number" min="1" max="100000" value="${reward.cost}" required></label></div></fieldset>`).join("");
  return `<label class="field">Pack name<input name="preset-name" maxlength="60" value="${escapeHtml(preset.name)}" required></label>
    <label class="field">Level<select name="preset-level">${[["beginner", "Beginner · lighter start"], ["steady", "Steady · standard pace"], ["intense", "Intense · higher targets"]].map(([value, label]) => `<option value="${value}" ${value === level ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <fieldset class="preset-days"><legend>Days per week</legend>${Array.from({ length: 7 }, (_, index) => index + 1).map((count) => `<label><input type="radio" name="preset-days" value="${count}" ${count === defaultDays ? "checked" : ""}><span>${count}</span></label>`).join("")}</fieldset>
    <label class="field">Minutes per session <output data-minutes-output>${firstCoreMinutes}</output><input name="preset-minutes" type="range" min="1" max="120" step="1" value="${firstCoreMinutes}"></label>
    <label class="field">Stat<select name="preset-stat">${Object.entries(catalog).map(([key, stat]) => `<option value="${escapeHtml(key)}" ${key === statKey ? "selected" : ""}>${escapeHtml(stat.label)}</option>`).join("")}${!catalog.wealth ? `<option value="wealth" ${preset.stat === "WEALTH" ? "selected" : ""}>Wealth (adds one stat)</option>` : ""}</select></label>
    <h3 class="preset-editor-heading">Missions</h3>${missionRows}
    <h3 class="preset-editor-heading">Long goals</h3>${goalRows || `<p class="form-note">This pack has no long goals.</p>`}
    <h3 class="preset-editor-heading">Weekly challenge</h3><label class="field">Choose one<select name="preset-challenge">${preset.challenges.map((challenge) => `<option value="${escapeHtml(challenge)}">${escapeHtml(challenge)}</option>`).join("")}<option value="__custom__">Write my own</option></select></label>
    <label class="field">Custom challenge <span class="optional">OPTIONAL</span><input name="preset-custom-challenge" maxlength="100" placeholder="Write a weekly challenge"></label>
    <h3 class="preset-editor-heading">Rewards</h3>${rewardRows}
    ${preset.id === "finance-habits" || preset.stat === "WEALTH" ? `<p class="financial-notice">Educational habits only, not financial advice. Amounts you enter stay on this device.</p>` : ""}
    <section class="preset-summary" data-preset-summary aria-live="polite"></section>
    <p class="preset-overload-warning" data-preset-overload hidden>That is a heavy plan. Keep no more than three must-do missions and about 120 minutes a day. <button type="button" class="text-link" data-action="fix-preset-overload">Move extra must-dos to extra and trim optional load</button></p>
    <p class="preset-overlap-warning" data-preset-overlap hidden>Two missions share the same time. You can still add the pack, but consider changing one time.</p>
    ${custom ? `<label class="check-field"><input type="checkbox" name="save-custom-preset" checked> Save changes to My Presets</label>` : `<label class="check-field"><input type="checkbox" name="save-custom-preset"> Save as my preset</label>`}
    <p class="form-note">Weekly pace updates from each goal's target date. Turn any mission or reward off before adding.</p>`;
}

function presetFormMissions(form, preset) {
  return preset.missions.map((mission, index) => {
    const daysValue = String(form.elements[`mission-days-${index}`]?.value || "").trim();
    const repeatDays = daysValue ? [...new Set(daysValue.split(",").map((value) => Number(value.trim()))
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))] : [];
    return {
      ...mission,
      enabled: Boolean(form.elements[`mission-enabled-${index}`]?.checked),
      editorIndex: index,
      name: String(form.elements[`mission-name-${index}`]?.value || "").trim(),
      tier: String(form.elements[`mission-tier-${index}`]?.value || mission.tier),
      core: Boolean(form.elements[`mission-core-${index}`]?.checked),
      repeatDays,
      minutes: Math.max(1, Number(form.elements[`mission-minutes-${index}`]?.value) || 1),
      timeOfDay: String(form.elements[`mission-time-${index}`]?.value || ""),
    };
  });
}

function updatePresetEditorSummary(form) {
  const preset = presetEditorSource;
  if (!preset) return;
  const missions = presetFormMissions(form, preset);
  const overload = presetOverload(missions);
  const included = missions.filter((mission) => mission.enabled);
  const times = included.map((mission) => mission.timeOfDay).filter(Boolean);
  const duplicateTimes = new Set(times.filter((time, index) => times.indexOf(time) !== index));
  const summary = form.querySelector("[data-preset-summary]");
  const warning = form.querySelector("[data-preset-overload]");
  const overlap = form.querySelector("[data-preset-overlap]");
  const level = String(form.elements["preset-level"]?.value || "steady");
  const days = Number(form.querySelector('[name="preset-days"]:checked')?.value) || 7;
  const minutes = Number(form.elements["preset-minutes"]?.value) || 1;
  const scaled = scalePreset(preset, level, days, minutes);
  const scaledCore = scaled.missions.find((mission) => mission.core);
  const firstGoal = scaled.goals[0];
  if (summary) summary.textContent = `${included.length} missions · ${overload.minutesPerDay} min/day average · ${overload.coreCount} must-do · ${level} preview: ${scaledCore?.minutes || minutes} min/session${firstGoal ? ` · ${firstGoal.totalUnits} first-goal units` : ""}`;
  if (warning) warning.hidden = !overload.overloaded;
  if (overlap) overlap.hidden = !duplicateTimes.size;
  const output = form.querySelector("[data-minutes-output]");
  if (output) output.value = form.elements["preset-minutes"]?.value || "";
  preset.goals.forEach((goal, index) => {
    const target = form.querySelector(`[data-goal-pace="${index}"]`);
    const deadline = form.elements[`goal-deadline-${index}`]?.value;
    const units = Number(form.elements[`goal-units-${index}`]?.value) || 0;
    if (!target) return;
    target.textContent = deadline && units > 0
      ? `${paceFromDeadline(units, deadline).weeklyTarget} units per week · on-track pace`
      : "Choose a future target date to see weekly pace.";
  });
}

function syncPresetScaleInputs(form) {
  const preset = presetEditorSource;
  if (!preset) return;
  const level = String(form.elements["preset-level"]?.value || "steady");
  const days = Number(form.querySelector('[name="preset-days"]:checked')?.value) || 7;
  const minutes = Number(form.elements["preset-minutes"]?.value) || 1;
  const scaled = scalePreset(preset, level, days, minutes);
  scaled.missions.forEach((mission, index) => {
    const minutesInput = form.elements[`mission-minutes-${index}`];
    const daysInput = form.elements[`mission-days-${index}`];
    if (minutesInput) minutesInput.value = String(mission.minutes);
    if (daysInput) daysInput.value = mission.repeatDays.join(",");
  });
  scaled.goals.forEach((goal, index) => {
    const unitsInput = form.elements[`goal-units-${index}`];
    if (unitsInput) unitsInput.value = String(goal.totalUnits);
  });
  updatePresetEditorSummary(form);
}

function readPresetEditor(form, preset) {
  const selectedMissions = presetFormMissions(form, preset).filter((mission) => mission.enabled);
  const overload = presetOverload(selectedMissions);
  if (overload.overloaded) throw new Error("Please use the one-tap fix or reduce the number of must-do missions and daily minutes before adding this pack.");
  for (const mission of selectedMissions) {
    if (!mission.name) throw new Error("Every selected mission needs a name.");
    const rawDays = String(form.elements[`mission-days-${mission.editorIndex}`]?.value || "").trim();
    const dayTokens = rawDays ? rawDays.split(",").map((value) => value.trim()) : [];
    if (dayTokens.some((value) => !/^[0-6]$/.test(value)) || new Set(dayTokens).size !== dayTokens.length) {
      throw new Error("Repeat days must be unique comma-separated numbers from 0 to 6.");
    }
    if (mission.timeOfDay && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(mission.timeOfDay)) {
      throw new Error("Enter a valid time of day.");
    }
  }
  const goals = preset.goals.map((goal, index) => {
    if (!form.elements[`goal-enabled-${index}`]?.checked) return null;
    const title = String(form.elements[`goal-name-${index}`]?.value || "").trim();
    const deadline = String(form.elements[`goal-deadline-${index}`]?.value || "");
    const totalUnits = Number(form.elements[`goal-units-${index}`]?.value) || 0;
    if (!title || !deadline || deadline <= today() || totalUnits < 1) throw new Error("Each selected long goal needs a name, positive unit count, and future date.");
    const pace = goalPlan(totalUnits, deadline);
    const rawAmount = form.elements[`goal-amount-${index}`]?.value;
    const amount = rawAmount === undefined || rawAmount === "" ? undefined : Number(rawAmount);
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0)) throw new Error("Optional amounts must be zero or more.");
    return { ...goal, title, deadline, totalUnits, weeks: pace.weeksRemaining, ...(amount === undefined ? {} : { amount }) };
  }).filter(Boolean);
  const challengeChoice = String(form.elements["preset-challenge"]?.value || preset.challenges[0]);
  const customChallenge = String(form.elements["preset-custom-challenge"]?.value || "").trim();
  const challenge = challengeChoice === "__custom__" ? customChallenge : challengeChoice;
  if (!challenge) throw new Error("Choose or write a weekly challenge.");
  const rewards = preset.rewards.map((reward, index) => form.elements[`reward-enabled-${index}`]?.checked ? {
    ...reward,
    name: String(form.elements[`reward-name-${index}`]?.value || "").trim(),
    cost: Number(form.elements[`reward-cost-${index}`]?.value) || 0,
  } : null).filter(Boolean);
  if (rewards.some((reward) => !reward.name || reward.cost < 1)) throw new Error("Selected rewards need a name and a positive coin cost.");
  return {
    name: String(form.elements["preset-name"]?.value || preset.name).trim(),
    level: String(form.elements["preset-level"]?.value || "steady"),
    stat: String(form.elements["preset-stat"]?.value || "discipline"),
    missions: selectedMissions,
    goals,
    challenge,
    rewards,
    saveCustom: Boolean(form.elements["save-custom-preset"]?.checked),
  };
}

function saveAsCustomPreset(preset, result, source) {
  const sourceIsCustom = source.id.startsWith("my-");
  let customId = sourceIsCustom ? source.id : `my-${source.id}`;
  if (!sourceIsCustom && customPresets.some((entry) => entry.id === customId)) customId = `my-${source.id}-${Date.now().toString(36)}`;
  const statCategory = ({ strength: "BODY", vitality: "BODY", intelligence: "CODE", creativity: "PEN", discipline: "WILL", focus: "WILL", wealth: "WEALTH" })[result.stat] || preset.stat;
  const custom = validatePreset({
    id: customId, version: 1, name: result.name || preset.name,
    icon: preset.icon, description: preset.description,
    stat: statCategory, levels: ["beginner", "steady", "intense"],
    missions: result.missions.map(({ enabled, xp, editorIndex, ...mission }) => mission),
    goals: result.goals.map(({ deadline, amount, ...goal }) => ({ ...goal, weeks: Math.max(1, Math.ceil(daysBetween(today(), deadline) / 7)) })),
    challenges: [result.challenge],
    rewards: result.rewards,
  });
  const exists = customPresets.some((entry) => entry.id === custom.id);
  customPresets = exists
    ? customPresets.map((entry) => entry.id === custom.id ? custom : entry)
    : [...customPresets, custom];
  saveCustomPresets(customPresets);
}

async function applyPresetEditor(form, preset, source) {
  const result = readPresetEditor(form, preset);
  let statKey = result.stat;
  if (statKey === "wealth" && !state.customStats.some((stat) => stat.key === "wealth")) {
    if (Object.keys(statCatalog(state)).length >= 8) throw new Error("You already use the maximum of eight stats. Remove a custom stat before adding Wealth.");
    state.customStats.push({ key: "wealth", label: "Wealth", icon: "◇", meaning: "Thoughtful money habits", raises: "Finance habit missions and goals." });
    state.stats.wealth = 0;
  }
  if (!Object.hasOwn(statCatalog(state), statKey)) throw new Error("Choose a valid stat for this preset.");

  const newQuests = result.missions.map((mission) => ({
    id: id(), title: mission.name, description: `From ${result.name}.`,
    xp: tierXp(mission.tier), gold: 5, stat: statKey, kind: mission.core ? "core" : "bonus",
    done: false, time: mission.timeOfDay || "", repeatDays: mission.repeatDays,
    archived: false, skippedDate: "", presetId: source.id, minutes: mission.minutes,
  }));
  const beforeQuestCount = state.quests.length;
  state.quests = mergeWithoutDuplicates(state.quests, newQuests);
  const missionsAdded = state.quests.length - beforeQuestCount;
  const newGoals = await Promise.all(result.goals.map(async (goal) => {
    const target = { id: id(), title: goal.title, description: goal.unit, deadline: goal.deadline,
      totalUnits: goal.totalUnits, xpPerUnit: goal.xpEach, stat: statKey,
      hoursPerDay: state.profile.hoursPerDay || 1, createdDate: today(), presetId: source.id,
      ...(goal.amount === undefined ? {} : { amount: goal.amount }) };
    target.units = (await splitGoal(target)).units;
    return target;
  }));
  state.goals = mergeWithoutDuplicates(state.goals, newGoals);
  const newItems = result.rewards.map((reward) => ({
    id: id(), name: reward.name, cost: reward.cost, emoji: source.icon,
    description: `Reward from ${result.name}.`, presetId: source.id,
  }));
  state.items = mergeWithoutDuplicates(state.items, newItems);
  if (!(state.settings.installedPresets || []).some((entry) => entry.id === source.id)) {
    state.settings.installedPresets.push({ id: source.id, name: result.name, icon: source.icon });
  }
  state.settings.presetProgress[source.id] ||= {
    installedAt: today(), lastCheckIn: today(), lastCleanDay: "", cleanDays: 0,
    level: result.level, challenge: result.challenge,
  };
  state.settings.presetProgress[source.id].level = result.level;
  state.settings.presetProgress[source.id].challenge = result.challenge;
  state.settings.bossChallenge = result.challenge;
  if (result.saveCustom) saveAsCustomPreset(preset, result, source);
  state.profile.lifeArea ||= source.id;
  state.setupComplete = true;
  state.introComplete = true;
  state.onboardingComplete = true;
  if (!state.settings.lastRolledDate) state.settings.lastRolledDate = today();
  persist();
  if (location.hash === "" || location.hash === "#home") location.hash = "#home";
  renderApp();
  dialog.close();
  showToast(`${missionsAdded} mission${missionsAdded === 1 ? "" : "s"} added. You can edit this pack any time.`);
  offerHelpHint();
}

function openPresetEditor(preset, options = {}) {
  const source = options.source || preset;
  presetEditorSource = preset;
  const body = presetEditorBody(preset, options.level || "steady", Boolean(options.custom));
  openDialog(options.custom ? `Edit ${preset.name}` : `Customize ${preset.name}`, body, "ADD THIS PACK", async () => {
    await applyPresetEditor(dialog.querySelector("#modal-form"), preset, source);
  }, { eyebrow: "MAKE IT FIT YOUR WEEK" });
  updatePresetEditorSummary(dialog.querySelector("#modal-form"));
}

function openPresetCheckIn(presetId) {
  const installed = state.settings.installedPresets.find((entry) => entry.id === presetId);
  const progress = state.settings.presetProgress[presetId];
  if (!installed || !progress) return;
  const body = `<p>How has <strong>${escapeHtml(installed.name)}</strong> felt over the last two weeks?</p>
    <fieldset class="difficulty-choices"><legend>Choose one</legend>${[["easy", "Too easy"], ["right", "About right"], ["hard", "Too hard"]].map(([value, label]) => `<label><input type="radio" name="adapt-rating" value="${value}" ${value === "right" ? "checked" : ""}><span><strong>${label}</strong></span></label>`).join("")}</fieldset>
    <p class="form-note" data-adaptive-preview>About right keeps your current targets.</p>`;
  openDialog("Two-week check-in", body, "REVIEW CHANGE", (form) => {
    const rating = String(form.get("adapt-rating") || "right");
    const change = rating === "easy" ? 10 : rating === "hard" ? -15 : 0;
    const description = change ? `${change > 0 ? "Increase" : "Reduce"} tagged mission minutes and unfinished goal units by ${Math.abs(change)}%.` : "Keep the current targets.";
    if (!confirm(`${description} Apply this change?`)) return;
    if (change) {
      for (const quest of state.quests.filter((entry) => entry.presetId === presetId)) {
        quest.minutes = adaptiveAdjustment(quest.minutes || 1, rating);
      }
      for (const goal of state.goals.filter((entry) => entry.presetId === presetId)) {
        const completed = goal.units.filter((unit) => unit.done);
        const completedCount = completed.reduce((sum, unit) => sum + (Number(unit.units) || 1), 0);
        const total = adaptiveAdjustment(goal.totalUnits, rating);
        const remaining = Math.max(0, total - completedCount);
        goal.totalUnits = Math.max(completedCount, total);
        const weeks = Math.max(1, Math.ceil(daysBetween(today(), goal.deadline) / 7));
        const unitsPerStep = Math.max(1, Math.ceil(remaining / weeks));
        const rest = [];
        for (let left = remaining, index = 0; left > 0; index += 1) {
          const amount = Math.min(unitsPerStep, left);
          rest.push({ id: `${goal.id}-adapt-${today()}-${index}`, title: `Milestone ${completed.length + index + 1}`, units: amount, xp: goal.xpPerUnit, stat: goal.stat, done: false });
          left -= amount;
        }
        goal.units = [...completed, ...rest];
      }
    }
    progress.lastCheckIn = today();
    progress.lastRating = rating;
    persist();
    renderApp();
    showToast(change ? `Preset targets updated: ${description}` : "Thanks. Your preset targets are unchanged.");
  }, { eyebrow: "ADAPTIVE CHECK-IN" });
}

function exportPreset(preset) {
  const blob = new Blob([JSON.stringify(preset, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const fileUrl = URL.createObjectURL(blob);
  link.href = fileUrl;
  link.download = `${preset.id}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
  showToast("Preset JSON exported.");
}

function importCustomPreset(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = validatePresetImport(String(reader.result || ""));
      const custom = { ...imported, id: imported.id.startsWith("my-") ? imported.id : `my-${imported.id}` };
      validatePreset(custom);
      const index = customPresets.findIndex((entry) => entry.id === custom.id);
      if (index >= 0 && !confirm(`Replace your custom preset "${custom.name}"?`)) return;
      const previousPresets = clone(customPresets);
      customPresets = index >= 0
        ? customPresets.map((entry) => entry.id === custom.id ? custom : entry)
        : [...customPresets, custom];
      saveCustomPresets(customPresets);
      showToast("Custom preset imported on this device.", index >= 0 ? "UNDO" : "", index >= 0 ? () => {
        customPresets = previousPresets;
        saveCustomPresets(customPresets);
        showToast("Preset import undone.");
      } : null);
      openPresetGallery();
    } catch (error) {
      showError(error);
    }
  });
  reader.addEventListener("error", () => showToast("Could not read the selected preset file."), { once: true });
  reader.readAsText(file);
}

function removeInstalledPreset(presetId) {
  const installed = state.settings.installedPresets.find((entry) => entry.id === presetId);
  if (!installed || !confirm(`Remove all missions, goals, and rewards from "${installed.name}"? Progress on other packs will stay.`)) return;
  snapshotForUndo();
  removeByPresetId(state, presetId);
  persist();
  renderApp();
  showUndoToast(`${installed.name} pack removed.`);
}

function refreshGoalPreview(form) {
  const preview = form.querySelector("[data-goal-preview]");
  if (!preview) return;
  const deadline = String(form.elements.deadline.value || "");
  const totalUnits = Number(form.elements.totalUnits.value) || 1;
  const summary = preview.querySelector(".goal-preview-summary");
  if (!deadline) {
    summary.textContent = "Add a deadline to see your weekly target, daily suggestion, and finish date.";
    return;
  }
  const plan = goalPlan(totalUnits, deadline);
  const hoursPerDay = Math.max(0.5, Number(form.elements.hours.value) || 1);
  const minutesPerUnit = Math.round(hoursPerDay * 60 / plan.dailyTarget);
  const finishDate = new Date(`${plan.finishDate}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  summary.textContent = `${plan.weeklyTarget} units per week · daily suggestion: ${plan.dailyTarget} unit${plan.dailyTarget === 1 ? "" : "s"} (${minutesPerUnit} min/unit from your ${hoursPerDay}h/day) · target finish ${finishDate}`;
}

function openHelp() {
  const terms = [
    ["XP", "Experience points earned by completing missions. XP raises your level."],
    ["Level and rank", "Your level grows as you earn XP. Rank is a themed badge for level milestones."],
    ["Streak", "The number of consecutive days you complete a mission. A longer streak adds a small XP bonus."],
    ["Must-do (Core)", "A daily priority. You decide what counts as essential."],
    ["Extra (Bonus)", "An optional mission for days when you have more time."],
    ["Long goal (Dungeon)", "A bigger goal with a deadline, divided into smaller steps."],
    ["Weekly challenge (Boss)", "A weekly target that rewards you when you reach it."],
    ["Coins (Gold)", "A reward balance earned from missions and spent in the shop."],
    ["Stats", "Six areas that show what kind of effort your missions build. Choose a stat when you create a mission."],
    ["Missed days", "Standard rules remove 5 XP per missed day, up to 50. One missed day preserves your streak; two or more reset it."],
  ];
  const body = `<dl class="help-glossary">${terms.map(([term, meaning]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(meaning)}</dd></div>`).join("")}</dl><p class="form-note">Your progress is stored only in this browser on this device.</p>`;
  openDialog("Quick help", body, "CLOSE HELP", () => {}, { eyebrow: "PLAIN-LANGUAGE GUIDE" });
}

function openStatHelp(statKey) {
  const stat = statCatalog(state)[statKey];
  if (!stat) throw new Error("That stat is not available.");
  openDialog(stat.label, `<p class="stat-help-meaning">${escapeHtml(stat.meaning)}.</p><p>${escapeHtml(stat.raises)}</p>`, "GOT IT", () => {}, { eyebrow: "WHAT THIS STAT MEANS" });
}

function openIntake(editing = false) {
  const profile = state.profile;
  const goalFields = editing ? "" : `<div class="field-row"><label class="field">First goal deadline<input type="date" name="deadline" value="${escapeHtml(state.goals[0]?.deadline || "")}"></label>
      <label class="field">Goal units<input type="number" name="totalUnits" min="1" value="${Number(state.goals[0]?.totalUnits) || 12}" required></label></div>
    <label class="field">First goal <span class="optional">OPTIONAL</span><input name="goalTitle" maxlength="80" value="${escapeHtml(state.goals[0]?.title || "")}" placeholder="e.g. Run my first 10K"></label>
    <label class="field">Goal stat<input name="stat" value="${escapeHtml(state.goals[0]?.stat || "focus")}" list="stat-options"><datalist id="stat-options"><option value="strength"><option value="intelligence"><option value="vitality"><option value="discipline"><option value="focus"><option value="creativity"></datalist></label>`;
  const body = `<label class="field">Your name<input name="name" maxlength="40" required value="${escapeHtml(profile.name)}" placeholder="What should we call you?"></label>
    <label class="field">What matters to you?<textarea name="dreams" rows="2" maxlength="300" placeholder="What are you building toward?">${escapeHtml(profile.dreams)}</textarea></label>
    <label class="field">Daily time available<input type="number" name="hours" min="0.5" max="24" step="0.5" value="${Number(profile.hoursPerDay) || 1}" required></label>
    ${goalFields}
    ${editing ? "" : `<p class="form-note">Your long goal is divided into smaller weekly steps. Nothing leaves this device.</p>`}`;
  openDialog(editing ? "Edit your profile" : "Set up your profile", body, editing ? "SAVE PROFILE" : "BEGIN", async (data) => {
    const name = String(data.get("name") || "").trim();
    if (!name) throw new Error("Please enter a Hunter name.");
    state.profile = { ...profile, name, dreams: String(data.get("dreams") || "").trim(), hoursPerDay: Number(data.get("hours")) || 1 };
    const title = String(data.get("goalTitle") || "").trim();
    const deadline = String(data.get("deadline") || "");
    if (title && !deadline && !state.goals.length) throw new Error("Add a deadline for your first long goal.");
    if (title && deadline && !state.goals.length) {
      const goal = {
        id: id(), title, description: state.profile.dreams, deadline,
        totalUnits: Math.max(1, Number(data.get("totalUnits")) || 1),
        xpPerUnit: 30, stat: safeStat(data.get("stat")), createdAt: new Date().toISOString(),
      };
      goal.units = (await splitGoal(goal)).units;
      state.goals.push(goal);
    }
    state.onboardingComplete = true;
    state.setupComplete = true;
    state.introComplete = true;
    if (!state.settings.lastRolledDate) state.settings.lastRolledDate = today();
    persist();
    renderApp();
    showToast(editing ? "Profile updated." : "System initialized. Let's begin.");
  });
}

function finishIntro() {
  introVisible = false;
  introStep = 0;
  state.introComplete = true;
  persist();
  renderApp();
}

function finishSetup() {
  const selected = MISSION_PRESETS.find((area) => area.id === selectedLifeArea);
  if (!selected) throw new Error("Choose a focus area to continue.");
  const name = String(app.querySelector('[name="setup-name"]')?.value || "").trim();
  const difficulty = app.querySelector('[name="setup-difficulty"]:checked')?.value;
  selectedDifficulty = ["gentle", "standard", "hardcore"].includes(difficulty) ? difficulty : "standard";
  state.profile = { ...state.profile, name: name || state.profile.name || "Hunter", lifeArea: selected.id };
  state.settings.difficulty = selectedDifficulty;
  if (!state.quests.length) {
    state.quests = selected.missions.map((mission) => ({
      ...mission, id: id(), done: false,
    }));
  }
  state.onboardingComplete = true;
  state.setupComplete = true;
  state.introComplete = true;
  if (!state.settings.lastRolledDate) state.settings.lastRolledDate = today();
  persist();
  location.hash = "#home";
  renderApp();
  showToast("Your first missions are ready.");
  offerHelpHint();
}

function safeStat(value) {
  return Object.hasOwn(statCatalog(state), String(value)) ? String(value) : "focus";
}

function addQuest(kind = "core", existing = null) {
  const quest = existing || { title: "", description: "", xp: 20, gold: 5, stat: "discipline", kind };
  const selectedDifficulty = [10, 20, 40].includes(Number(quest.xp)) ? Number(quest.xp) : null;
  const difficulties = [[10, "Easy"], [20, "Medium"], [40, "Hard"]];
  const templates = MISSION_PRESETS.flatMap((area) => area.missions.map((mission, index) =>
    `<option value="${area.id}:${index}">${escapeHtml(area.label)} — ${escapeHtml(mission.title)}</option>`)).join("");
  const days = [["1", "Mon"], ["2", "Tue"], ["3", "Wed"], ["4", "Thu"], ["5", "Fri"], ["6", "Sat"], ["0", "Sun"]];
  const body = `<label class="field">What will you do?<input name="title" required maxlength="70" value="${escapeHtml(quest.title)}" placeholder="e.g. Read for 20 minutes"></label>
    <fieldset class="difficulty-picker"><legend>Choose a size</legend>${difficulties.map(([xp, label]) => `<label class="difficulty-option"><input type="radio" name="difficulty" value="${xp}" ${selectedDifficulty === xp ? "checked" : ""}><span>${label}<strong>${xp} XP</strong></span></label>`).join("")}</fieldset>
    <label class="field">Stat<select name="stat">${Object.entries(statCatalog(state)).map(([key, stat]) => `<option value="${key}" ${quest.stat === key ? "selected" : ""}>${stat.label}</option>`).join("")}</select></label>
    ${existing ? "" : `<button type="button" class="button button-outline" data-action="browse-presets">FROM A PRESET PACK</button>`}
    <details class="advanced-fields"><summary>Advanced options</summary>
      <label class="field">Start from a template<select name="template"><option value="">Choose an optional template</option>${templates}</select></label>
      <label class="field">Description<input name="description" maxlength="120" value="${escapeHtml(quest.description || "")}" placeholder="Optional reminder"></label>
      <div class="field-row"><label class="field">Coins earned<input name="gold" type="number" min="0" max="1000" value="${Number(quest.gold) || 0}" required></label><label class="field">Mission type<select name="kind"><option value="core" ${quest.kind === "core" ? "selected" : ""}>Must-do</option><option value="bonus" ${quest.kind === "bonus" ? "selected" : ""}>Extra</option></select></label></div>
      <label class="field">Time of day (optional)<input name="time" type="time" value="${escapeHtml(quest.time || "")}"></label>
      <fieldset class="repeat-days"><legend>Repeat on (leave blank for every day)</legend>${days.map(([value, label]) => `<label><input type="checkbox" name="repeatDays" value="${value}" ${quest.repeatDays?.includes(Number(value)) ? "checked" : ""}><span>${label}</span></label>`).join("")}</fieldset>
    </details>`;
  openDialog(existing ? "Edit this mission" : "Add a mission", body, existing ? "SAVE MISSION" : "ADD MISSION", (data) => {
    const title = String(data.get("title") || "").trim();
    if (!title) throw new Error("Mission name can't be empty.");
    const updated = {
      ...quest,
      title,
      description: String(data.get("description") || "").trim(),
      xp: Math.max(1, Number(data.get("difficulty")) || Number(quest.xp) || 20),
      gold: Math.max(0, Number(data.get("gold")) || 0),
      kind: String(data.get("kind") || quest.kind || "core"),
      stat: safeStat(data.get("stat")),
      time: String(data.get("time") || ""),
      repeatDays: data.getAll("repeatDays").map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    };
    if (existing) Object.assign(existing, updated);
    else state.quests.push({ ...updated, id: id(), done: false, archived: false, skippedDate: "" });
    persist();
    renderApp();
    showToast(existing ? "Mission updated." : "Mission added.");
  });
}

function openMissionMenu(quest) {
  const actionButton = (action, label, style = "") =>
    `<button class="button ${style}" type="button" data-action="mission-menu-action" data-id="${escapeHtml(quest.id)}" data-mission-action="${action}">${label}</button>`;
  const body = `<div class="mission-menu-actions">${actionButton("edit", "Edit mission", "button-outline")}${quest.archived ? actionButton("restore", "Restore mission", "button-outline") : `${quest.done ? "" : actionButton("skip", "Skip today", "button-quiet")}${actionButton("archive", "Archive mission", "button-quiet")}`}${actionButton("delete", "Delete mission", "button-danger")}</div>`;
  openDialog("Mission options", body, "DONE", () => {});
}

function handleMissionMenuAction(button) {
  const quest = state.quests.find((entry) => entry.id === button.dataset.id);
  if (!quest) throw new Error("This mission is no longer available.");
  const action = button.dataset.missionAction;
  dialog.close();
  if (action === "edit") {
    addQuest(quest.kind, quest);
  } else if (action === "restore") {
    quest.archived = false;
    persist();
    renderApp();
    showToast("Mission restored.");
  } else if (action === "skip") {
    snapshotForUndo();
    quest.skippedDate = today();
    persist();
    renderApp();
    showUndoToast("Mission skipped for today.");
  } else if (action === "archive") {
    snapshotForUndo();
    quest.archived = true;
    persist();
    renderApp();
    showUndoToast("Mission archived.");
  } else if (action === "delete") {
    snapshotForUndo();
    state.quests = state.quests.filter((entry) => entry.id !== quest.id);
    persist();
    renderApp();
    showUndoToast("Mission deleted.");
  }
}

function addGoal(existing = null, initial = null) {
  const goal = existing || {
    title: initial?.title || "", description: initial?.description || "", deadline: initial?.deadline || "",
    totalUnits: initial?.totalUnits || 12, xpPerUnit: initial?.xpPerUnit || 30, stat: initial?.stat || "focus", level: initial?.level || "steady",
    hoursPerDay: initial?.hoursPerDay || state.profile.hoursPerDay || 1,
  };
  const body = `  <label class="field">Goal name<input name="title" required maxlength="80" value="${escapeHtml(goal.title)}" placeholder="e.g. Learn conversational Japanese"></label>
    <label class="field">Why it matters<input name="description" maxlength="150" value="${escapeHtml(goal.description || "")}" placeholder="A short reminder of the bigger picture"></label>
  <label class="field">What you count<input name="unitName" maxlength="30" value="${escapeHtml(goal.unitName || "units")}" placeholder="e.g. chapters, runs, sessions"></label>
    <div class="field-row"><label class="field">Deadline<input type="date" name="deadline" value="${escapeHtml(goal.deadline)}" required></label><label class="field">Total units<input type="number" name="totalUnits" value="${Number(goal.totalUnits) || 1}" min="1" required></label></div>
    <label class="field">Hours available per day<input name="hours" type="number" min="0.5" max="24" step="0.5" value="${Number(goal.hoursPerDay) || 1}" required></label>
    <div class="field-row"><label class="field">XP per step<input name="xp" type="number" min="1" max="1000" value="${Number(goal.xpPerUnit) || 30}" required></label><label class="field">Stat<select name="stat">${Object.entries(statCatalog(state)).map(([key, stat]) => `<option value="${key}" ${goal.stat === key ? "selected" : ""}>${stat.label}</option>`).join("")}</select></label></div>
    ${!existing ? `<label class="field">Plan intensity<select name="level"><option value="beginner" ${goal.level === "beginner" ? "selected" : ""}>Beginner</option><option value="steady" ${goal.level !== "beginner" && goal.level !== "intense" ? "selected" : ""}>Steady</option><option value="intense" ${goal.level === "intense" ? "selected" : ""}>Intense</option></select></label>` : ""}
    <section class="goal-preview" data-goal-preview><p class="eyebrow">YOUR PLAN</p><p class="goal-preview-summary"></p></section>
    ${!existing && smartSplitReady() ? `<button type="button" class="button button-outline smart-split-button" data-action="smart-split-suggest">SUGGEST STEPS WITH SMART SPLIT</button>` : ""}
    ${existing ? `<label class="field check-field"><input type="checkbox" name="delete"> Delete this long goal</label>` : ""}`;
  openDialog(existing ? "Edit long goal" : "Add a long goal", body, existing ? "SAVE GOAL" : "CREATE GOAL", async (data) => {
    if (existing && data.get("delete")) {
      snapshotForUndo();
      state.goals = state.goals.filter((entry) => entry.id !== existing.id);
      persist();
      renderApp();
      showUndoToast("Long goal deleted.");
      return;
    }
    const title = String(data.get("title") || "").trim();
    const deadline = String(data.get("deadline") || "");
    if (!title || !deadline) throw new Error("Enter a goal name and deadline.");
    const edited = {
      ...goal,
      title,
      description: String(data.get("description") || "").trim(),
      unitName: String(data.get("unitName") || "units").trim().slice(0, 30) || "units",
      deadline,
      totalUnits: Math.max(1, Number(data.get("totalUnits")) || 1),
      hoursPerDay: Math.max(0.5, Number(data.get("hours")) || 1),
      xpPerUnit: Math.max(1, Number(data.get("xp")) || 1),
      stat: safeStat(data.get("stat")),
    };
    if (existing) {
      const priorDone = existing.units.filter((unit) => unit.done).map((unit) => unit.id);
      edited.units = (await splitGoal(edited)).units.map((unit) => ({ ...unit, done: priorDone.includes(unit.id) }));
      Object.assign(existing, edited);
    } else {
      edited.id = id();
      edited.units = (await splitGoal(edited)).units;
      edited.createdAt = new Date().toISOString();
      edited.createdDate = today();
      state.goals.push(edited);
    }
    persist();
    renderApp();
    showToast(existing ? "Long goal updated." : "Long goal added.");
  });
}

function draftFromForm(form) {
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  const deadline = String(data.get("deadline") || "");
  if (!title || !deadline) throw new Error("Enter a goal name and deadline before asking Smart split.");
  if (daysBetween(today(), deadline) < 0) throw new Error("Choose a future deadline for Smart split.");
  return {
    title,
    description: String(data.get("description") || "").trim(),
    deadline,
    totalUnits: Math.max(1, Number(data.get("totalUnits")) || 1),
    hoursPerDay: Math.max(0.5, Number(data.get("hours")) || 1),
    xpPerUnit: Math.max(1, Number(data.get("xp")) || 30),
    stat: safeStat(data.get("stat")),
    level: String(data.get("level") || "steady"),
  };
}

function openSmartWorking() {
  smartProgressActive = true;
  const body = `<section class="smart-working" data-smart-ai-active aria-live="polite">
    <p class="form-note">Your goal is processed on this device. No progress estimate is shown because generation time varies.</p>
    <p class="ai-working-elapsed" data-ai-elapsed>Elapsed: 0s</p><p class="ai-working-tokens" data-ai-tokens>Tokens: 0</p>
    <button class="button button-quiet" type="button" data-action="smart-split-cancel">CANCEL</button></section>`;
  openDialog("Smart split is working", body, "PLEASE WAIT", () => false, { eyebrow: "LOCAL MODEL" });
  const started = Date.now();
  aiWorkingTimer = setInterval(() => {
    const elapsed = dialog.querySelector("[data-ai-elapsed]");
    if (elapsed) elapsed.textContent = `Elapsed: ${Math.floor((Date.now() - started) / 1000)}s`;
  }, 1000);
}

function closeSmartWorking() {
  clearInterval(aiWorkingTimer);
  aiWorkingTimer = null;
  smartProgressActive = false;
  if (dialog.open) dialog.close();
}

function cancelSmartSplit() {
  smartSplitUserCancelled = true;
  clearTimeout(aiProgressTimer);
  aiModule?.abort("user");
  closeSmartWorking();
  const values = smartSplitReturnValues;
  smartSplitReturnValues = null;
  if (values) addGoal(null, values);
}

async function generateValidatedDraft(goal) {
  const model = selectedAiModel();
  if (!model || !smartSplitReady()) throw new Error("Smart split model is no longer available. Open Settings to download it again.");
  const localAI = await getAiModule();
  const cachedModels = await localAI.init();
  if (!cachedModels.some((entry) => entry.url === model.url && entry.valid)) {
    const error = new Error("The downloaded model is missing or incomplete.");
    error.code = "MODEL_MISSING";
    throw error;
  }
  await localAI.load(model, () => {});
  const statOptions = Object.entries(statCatalog(state)).map(([statId, stat]) => ({ id: statId, label: stat.label }));
  const promptInput = {
    title: goal.title,
    deadline: goal.deadline,
    hoursPerDay: goal.hoursPerDay,
    level: ({ beginner: "Beginner", steady: "Steady", intense: "Intense" })[goal.level] || "Steady",
    stats: statOptions,
    presetContext: goal.description,
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt = buildPrompt(promptInput, attempt > 0);
    const generated = await localAI.generate([
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ], { max_tokens: 400, statIds: statOptions.map((stat) => stat.id) }, ({ tokenCount }) => {
      const count = dialog.querySelector("[data-ai-tokens]");
      if (count) count.textContent = `Tokens: ${tokenCount}`;
    });
    latestAiMetrics = {
      tokenCount: generated.tokenCount,
      elapsedMs: generated.elapsedMs,
      tokensPerSecond: generated.tokensPerSecond,
      threadsActive: generated.threadsActive,
    };
    try {
      return validateGoalSplit(extractJsonObject(generated.text), statOptions.map((stat) => stat.id));
    } catch (error) {
      if (attempt === 1) throw error;
    }
  }
  throw new Error("Smart split could not make a valid draft.");
}

function openSmartSplitReview(goal, draft, source, failureMessage = "") {
  aiActiveDraft = draft;
  const stats = Object.entries(statCatalog(state)).map(([key, stat]) => ({ key, label: stat.label }));
  const milestoneFields = draft.milestones.map((milestone, index) => `<fieldset class="ai-edit-row"><legend>Milestone ${index + 1}</legend>
    <label class="field">Title<input name="milestone-title-${index}" maxlength="60" required value="${escapeHtml(milestone.title)}"></label>
    <label class="field">Share %<input name="milestone-share-${index}" type="number" min="1" max="100" step="1" required value="${milestone.share_percent}"></label></fieldset>`).join("");
  const missionFields = draft.daily_missions.map((mission, index) => `<fieldset class="ai-edit-row"><legend>Daily mission ${index + 1}</legend>
    <label class="field">Mission<input name="mission-name-${index}" maxlength="60" required value="${escapeHtml(mission.name)}"></label>
    <div class="field-row"><label class="field">Minutes<input name="mission-minutes-${index}" type="number" min="5" max="120" value="${mission.minutes}" required></label>
    <label class="field">Tier<select name="mission-tier-${index}">${["easy", "medium", "hard"].map((tier) => `<option value="${tier}" ${mission.tier === tier ? "selected" : ""}>${tier}</option>`).join("")}</select></label></div>
    <label class="field">Stat<select name="mission-stat-${index}">${stats.map((stat) => `<option value="${stat.key}" ${mission.stat === stat.key ? "selected" : ""}>${escapeHtml(stat.label)}</option>`).join("")}</select></label></fieldset>`).join("");
  const body = `<section data-smart-review data-smart-ai-active><p class="ai-draft-badge">${source === "ai" ? "AI draft" : "Basic split"}</p>
    ${failureMessage ? `<p class="ai-fallback-note" role="status">${escapeHtml(failureMessage)}</p>` : ""}
    <p class="form-note">${escapeHtml(draft.summary)}</p>
    <label class="field">Goal name<input name="goal-title" maxlength="80" required value="${escapeHtml(goal.title)}"></label>
    <label class="field">Why it matters<input name="goal-description" maxlength="150" value="${escapeHtml(goal.description)}"></label>
    <label class="field">What you count<input name="goal-unit-name" maxlength="30" required value="${escapeHtml(draft.unit_name)}"></label>
    <div class="field-row"><label class="field">Deadline<input type="date" name="goal-deadline" value="${escapeHtml(goal.deadline)}" required></label>
      <label class="field">Total units<input type="number" name="goal-total-units" min="4" max="500" value="${Math.max(4, draft.total_units)}" required></label></div>
    <p class="form-note">The app calculates weekly pace from the deadline. XP is based on your chosen step reward.</p>
    <h3>Milestones</h3>${milestoneFields}<h3>Daily mission suggestions</h3>${missionFields}
    <label class="field">Weekly challenge<input name="weekly-challenge" maxlength="80" required value="${escapeHtml(draft.weekly_challenge)}"></label>
    <p class="form-note">Nothing is saved until you accept. Review and edit every suggestion first.</p>
    <button class="button button-quiet" type="button" data-action="smart-split-reject">REJECT DRAFT</button></section>`;
  openDialog("Review Smart split", body, "ACCEPT DRAFT", (data) => {
    const statIds = Object.keys(statCatalog(state));
    const editedDraft = validateGoalSplit({
      summary: draft.summary,
      unit_name: String(data.get("goal-unit-name") || ""),
      total_units: Number(data.get("goal-total-units")),
      milestones: draft.milestones.map((_, index) => ({
        title: String(data.get(`milestone-title-${index}`) || ""),
        share_percent: Number(data.get(`milestone-share-${index}`)),
      })),
      daily_missions: draft.daily_missions.map((_, index) => ({
        name: String(data.get(`mission-name-${index}`) || ""),
        minutes: Number(data.get(`mission-minutes-${index}`)),
        tier: String(data.get(`mission-tier-${index}`) || ""),
        stat: String(data.get(`mission-stat-${index}`) || ""),
      })),
      weekly_challenge: String(data.get("weekly-challenge") || ""),
    }, statIds);
    const title = String(data.get("goal-title") || "").trim();
    const deadline = String(data.get("goal-deadline") || "");
    if (!title || !deadline || daysBetween(today(), deadline) < 0) throw new Error("Enter a goal name and a future deadline.");
    const savedGoal = {
      ...goal,
      id: id(),
      title,
      description: String(data.get("goal-description") || "").trim(),
      unitName: editedDraft.unit_name,
      deadline,
      totalUnits: Math.max(4, editedDraft.total_units),
      createdAt: new Date().toISOString(),
      createdDate: today(),
    };
    savedGoal.units = unitsFromDraft(savedGoal, editedDraft);
    const missions = editedDraft.daily_missions.map((mission) => ({
      id: id(),
      title: mission.name,
      description: `Suggested for ${title}`,
      xp: tierXp(mission.tier),
      gold: 5,
      stat: mission.stat,
      kind: "core",
      minutes: mission.minutes,
      time: "",
      repeatDays: [],
      archived: false,
      skippedDate: "",
    }));
    state.goals.push(savedGoal);
    for (const mission of missions) {
      if (!state.quests.some((quest) => quest.title.toLowerCase() === mission.title.toLowerCase())) state.quests.push(mission);
    }
    state.settings.bossChallenge = editedDraft.weekly_challenge;
    state.settings.smartSplitEnabled = true;
    aiActiveDraft = null;
    persist();
    renderApp();
    showToast(source === "ai" ? "Smart split accepted. Goal and mission suggestions added." : "Basic split accepted. Goal and mission suggestions added.");
  }, { eyebrow: "CHECK BEFORE SAVING" });
  dialog.dataset.smartSplitReview = "true";
  dialog.querySelector('[name="goal-title"]')?.focus();
}

async function suggestGoalSteps(button) {
  if (!smartSplitReady()) throw new Error("Smart split is not ready. Download a model in Settings first.");
  const form = button.closest("form");
  const goal = draftFromForm(form);
  smartSplitReturnValues = goal;
  smartSplitUserCancelled = false;
  openSmartWorking();
  let timedOut = false;
  let localAI = null;
  try {
    localAI = await getAiModule();
  } catch {
    aiStatus.status = "error";
  }
  aiProgressTimer = setTimeout(() => {
    timedOut = true;
    localAI?.abort("timeout");
  }, 180000);
  let result;
  try {
    result = await splitGoal(goal, {
      smartSplit: localAI ? generateValidatedDraft : async () => { throw new Error("On-device model runtime could not be loaded."); },
      onFallback(error) {
        aiStatus.status = "error";
        aiStatus.message = error?.code === "LOW_STORAGE"
          ? error.message
          : error?.name === "AbortError" && !smartSplitUserCancelled
            ? "Smart split timed out or was interrupted."
            : "Smart split could not create a valid draft.";
      },
    });
  } catch (error) {
    if (smartSplitUserCancelled || error?.userCancelled) return;
    throw error;
  } finally {
    clearTimeout(aiProgressTimer);
    aiProgressTimer = null;
  }
  if (smartSplitUserCancelled) return;
  clearInterval(aiWorkingTimer);
  smartProgressActive = false;
  smartSplitReturnValues = null;
  if (dialog.open) dialog.close();
  if (result.source === "ai") {
    const localStatus = localAI.status();
    aiStatus.threadsActive = localStatus.threadsActive;
    aiStatus.crossOriginIsolated = localStatus.crossOriginIsolated;
  }
  const fallbackReason = result.error?.code === "LOW_STORAGE"
    ? "Free storage is below 1.3× the selected model size."
    : result.error?.code === "MODEL_MISSING"
      ? "The model was deleted or is incomplete. Download it again in Settings."
      : timedOut || result.error?.name === "AbortError"
        ? "The request timed out or the model was interrupted."
        : /memory|out of memory|allocation/i.test(result.error?.message || "")
          ? "This device did not have enough memory for that model."
          : /valid JSON|JSON object|mission tier|stat that/i.test(result.error?.message || "")
            ? "The model returned an invalid draft after one retry."
            : result.error?.message || aiStatus.message || "Check model storage and try again.";
  const fallbackMessage = result.source === "basic"
    ? `Smart split unavailable, used basic split. ${fallbackReason}`
    : "";
  openSmartSplitReview(goal, result.aiDraft, result.source, fallbackMessage);
  if (result.source === "basic") showToast(fallbackMessage);
  scheduleAiUnload();
}

function addShopItem(existing = null) {
  const item = existing || { name: "", description: "", cost: 50, emoji: "✧" };
  const body = `<label class="field">Reward name<input name="name" required maxlength="50" value="${escapeHtml(item.name)}" placeholder="A slow Sunday morning"></label>
    <label class="field">Description<input name="description" maxlength="100" value="${escapeHtml(item.description || "")}" placeholder="Make it something you'll enjoy"></label>
    <div class="field-row"><label class="field">Coin cost<input name="cost" type="number" min="1" max="10000" value="${Number(item.cost) || 50}" required></label><label class="field">Symbol<input name="emoji" maxlength="4" value="${escapeHtml(item.emoji || "✧")}"></label></div>
    ${existing ? `<label class="field check-field"><input type="checkbox" name="delete"> Delete this reward</label>` : ""}`;
  openDialog(existing ? "Edit reward" : "Add a reward", body, existing ? "SAVE REWARD" : "ADD TO SHOP", (data) => {
    if (existing && data.get("delete")) {
      snapshotForUndo();
      state.items = state.items.filter((entry) => entry.id !== existing.id);
      persist();
      renderApp();
      showUndoToast("Reward deleted.");
      return;
    }
    const name = String(data.get("name") || "").trim();
    if (!name) throw new Error("Reward name can't be empty.");
    const updated = { ...item, name, description: String(data.get("description") || "").trim(), cost: Math.max(1, Number(data.get("cost")) || 1), emoji: String(data.get("emoji") || "✧").slice(0, 4) };
    if (existing) Object.assign(existing, updated);
    else state.items.push({ ...updated, id: id() });
    persist();
    renderApp();
    showToast(existing ? "Reward updated." : "Reward added.");
  });
}

async function loadExample() {
  if (!confirm("Load example data? This replaces the current Hunter System progress.")) return;
  const fresh = createInitialState();
  fresh.profile = { name: "Aria", dreams: "Build a life with energy, focus, and room to create.", hoursPerDay: 2 };
  fresh.onboardingComplete = true;
  fresh.setupComplete = true;
  fresh.introComplete = true;
  fresh.settings.lastRolledDate = today();
  fresh.settings.lastActiveDate = today();
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 56);
  const date = `${deadline.getFullYear()}-${String(deadline.getMonth() + 1).padStart(2, "0")}-${String(deadline.getDate()).padStart(2, "0")}`;
  const goal = { id: id(), title: "Complete a 10K", description: "Train with patience and consistency.", deadline: date, totalUnits: 16, xpPerUnit: 30, stat: "vitality" };
  goal.units = (await splitGoal(goal)).units;
  fresh.goals.push(goal);
  fresh.quests = [
    { id: id(), title: "Move with intention", description: "A walk, run, or strength session.", xp: 25, gold: 8, stat: "vitality", kind: "core", done: false },
    { id: id(), title: "Read 10 pages", description: "Feed the mind before the scroll.", xp: 20, gold: 5, stat: "intelligence", kind: "core", done: false },
    { id: id(), title: "Make something", description: "Even 15 minutes counts.", xp: 15, gold: 4, stat: "creativity", kind: "bonus", done: false },
  ];
  fresh.items = [
    { id: id(), name: "Unhurried coffee", description: "A quiet break with your favorite cup.", cost: 40, emoji: "☕" },
    { id: id(), name: "New book", description: "Pick the one you've been eyeing.", cost: 180, emoji: "▤" },
  ];
  state = fresh;
  persist();
  renderApp();
  showToast("Example loaded. Make it your own.");
}

function addRewardGold(cost) {
  state.gold -= cost;
  recordLog("shop", `Redeemed a reward for ${cost} coins`, 0);
}

function openReview() {
  const body = `<label class="field">What went well this week?<textarea name="wins" maxlength="500" rows="3" placeholder="Name the wins, even the small ones."></textarea></label>
    <label class="field">What will you adjust?<textarea name="adjustment" maxlength="500" rows="3" placeholder="One thoughtful change for next week."></textarea></label>
    <label class="field">One focus for next week<input name="focus" maxlength="100" placeholder="Your next clear"></label>`;
  openDialog("Weekly review", body, "SAVE REVIEW", (data) => {
    const week = weekKey(today());
    state.reviews = state.reviews.filter((entry) => entry.week !== week);
    state.reviews.unshift({ week, wins: String(data.get("wins") || "").trim(), adjustment: String(data.get("adjustment") || "").trim(), focus: String(data.get("focus") || "").trim(), at: new Date().toISOString() });
    recordLog("review", "Completed weekly review");
    persist();
    renderApp();
    showToast("Review saved. New week, fresh start.");
  });
}

function saveWeeklyPlan() {
  const selectedIds = [...app.querySelectorAll('[name="weekly-missions"]:checked')].map((input) => input.value);
  if (selectedIds.length !== 3) throw new Error("Choose exactly three focus missions.");
  const activeIds = new Set(state.quests.filter((quest) => !quest.archived).map((quest) => quest.id));
  if (selectedIds.some((missionId) => !activeIds.has(missionId))) throw new Error("Choose three active missions.");
  const challengeTarget = Number(app.querySelector('[name="challenge-target"]:checked')?.value);
  if (!Number.isInteger(challengeTarget) || challengeTarget < 1 || challengeTarget > 1000) throw new Error("Choose a weekly challenge size.");
  const thisWeek = weekKey(today());
  const previousDate = new Date(`${thisWeek}T12:00:00`);
  previousDate.setDate(previousDate.getDate() - 7);
  const previousWeek = weekKey(previousDate.toLocaleDateString("en-CA"));
  const wins = String(app.querySelector('[name="weekly-wins"]')?.value || "").trim();
  const adjustment = String(app.querySelector('[name="weekly-adjustment"]')?.value || "").trim();
  state.settings.bossTarget = challengeTarget;
  state.settings.weeklyPlan = { week: thisWeek, focusMissionIds: selectedIds };
  state.reviews = state.reviews.filter((review) => review.week !== previousWeek);
  state.reviews.unshift({
    week: previousWeek,
    wins,
    adjustment,
    focus: selectedIds.map((missionId) => state.quests.find((quest) => quest.id === missionId)?.title || "").filter(Boolean).join(", "),
    at: new Date().toISOString(),
  });
  recordLog("review", "Saved weekly plan");
  persist();
  renderApp();
  showToast("Weekly plan saved.");
}

function exportData() {
  const backup = clone(state);
  backup.settings.lastBackupAt = new Date().toISOString();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  const fileUrl = URL.createObjectURL(blob);
  link.href = fileUrl;
  link.download = `hunter-system-backup-${today()}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
  state.settings.lastBackupAt = backup.settings.lastBackupAt;
  persist();
  renderApp();
  showToast("Backup exported to this device.");
}

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = validateImport(String(reader.result || ""));
      if (!confirm("Import this backup and overwrite the data currently on this device?")) return;
      state = imported;
      persist();
      renderApp();
      showToast("Backup restored.");
    } catch (error) {
      showError(error);
    }
  });
  reader.addEventListener("error", () => showToast("Could not read the selected backup file."), { once: true });
  reader.readAsText(file);
}

function resetAll() {
  openDialog("Erase all local data?", `<p class="danger-copy">This permanently deletes all progress saved in this browser. To confirm, type <strong>RESET</strong>.</p><label class="field">Confirmation<input name="confirmation" autocomplete="off" required></label>`, "ERASE EVERYTHING", (data) => {
    if (String(data.get("confirmation") || "") !== "RESET") throw new Error("Type RESET exactly to confirm.");
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(PRESET_STORAGE_KEY);
    customPresets = [];
    state = createInitialState();
    renderApp();
    showToast("Local data erased.");
  }, { eyebrow: "IRREVERSIBLE ACTION" });
}

function handleAction(button) {
  const action = button.dataset.action;
  const targetId = button.dataset.id;
  if (action === "intro-next") {
    if (introStep < 3) {
      introStep += 1;
      renderApp();
    } else finishIntro();
  } else if (action === "skip-intro") finishIntro();
  else if (action === "select-area") {
    if (!MISSION_PRESETS.some((area) => area.id === button.dataset.area)) throw new Error("Choose one of the listed focus areas.");
    selectedLifeArea = button.dataset.area;
    renderApp();
  } else if (action === "setup-confirm") finishSetup();
  else if (action === "browse-presets") openPresetGallery();
  else if (action === "pick-preset") {
    const preset = presetLibrary().find((entry) => entry.id === targetId);
    if (!preset) throw new Error("That preset is no longer available.");
    openPresetEditor(preset);
  } else if (action === "create-custom-preset") openPresetEditor(defaultCustomPreset(), { custom: true });
  else if (action === "edit-custom-preset") {
    const preset = customPresets.find((entry) => entry.id === targetId);
    if (preset) openPresetEditor(preset, { custom: true });
  } else if (action === "duplicate-custom-preset") {
    const preset = customPresets.find((entry) => entry.id === targetId);
    if (preset) {
      const duplicate = { ...clone(preset), id: `my-${preset.id.replace(/^my-/, "")}-copy-${Date.now().toString(36)}`, name: `${preset.name} copy` };
      openPresetEditor(duplicate, { custom: true, source: duplicate });
    }
  } else if (action === "delete-custom-preset") {
    const preset = customPresets.find((entry) => entry.id === targetId);
    if (preset && confirm(`Delete your custom preset "${preset.name}"? Installed missions are not changed.`)) {
      const previousPresets = clone(customPresets);
      customPresets = customPresets.filter((entry) => entry.id !== targetId);
      saveCustomPresets(customPresets);
      openPresetGallery();
      showToast("Custom preset deleted.", "UNDO", () => {
        customPresets = previousPresets;
        saveCustomPresets(customPresets);
        openPresetGallery();
      });
    }
  } else if (action === "export-custom-preset") {
    const preset = customPresets.find((entry) => entry.id === targetId);
    if (preset) exportPreset(preset);
  } else if (action === "import-custom-preset") {
    if (dialog.open) dialog.close();
    presetImportFile.click();
  } else if (action === "remove-preset") removeInstalledPreset(targetId);
  else if (action === "preset-checkin") openPresetCheckIn(targetId);
  else if (action === "preset-next-tier") {
    const preset = presetLibrary().find((entry) => entry.id === targetId);
    if (preset) openPresetEditor(preset, { level: button.dataset.level || "steady" });
  } else if (action === "fix-preset-overload") {
    const form = button.closest("form");
    const fixed = fixPresetOverload(presetFormMissions(form, presetEditorSource));
    for (const mission of fixed) {
      const field = form.elements[`mission-core-${mission.editorIndex}`];
      const enabled = form.elements[`mission-enabled-${mission.editorIndex}`];
      if (field) field.checked = mission.core;
      if (enabled) enabled.checked = mission.enabled;
    }
    updatePresetEditorSummary(form);
  }
  else if (action === "apply-penalty") {
    const result = applyPendingPenalty(state);
    if (!result.requested) return;
    recordLog("penalty", `${result.missedDays} missed day${result.missedDays === 1 ? "" : "s"} — ${result.applied} XP loss`, -result.applied);
    persist();
    renderApp();
    showToast(result.applied ? `Penalty applied: ${result.applied} XP.` : "Penalty reviewed; no XP was available to remove.");
  } else if (action === "complete-comeback") {
    snapshotForUndo();
    if (!completeComeback(state)) return;
    recordLog("comeback", "Completed the comeback mission; streak restored", 0);
    persist();
    renderApp();
    showUndoToast("Streak restored.");
  } else if (action === "dismiss-install") {
    state.settings.installPromptDismissed = true;
    persist();
    renderApp();
  } else if (action === "install-app") {
    installApp().catch(showError);
  } else if (action === "toggle-sound") {
    state.settings.soundEnabled = !state.settings.soundEnabled;
    persist();
    renderApp();
    showToast(`Celebration sound ${state.settings.soundEnabled ? "on" : "off"}.`);
  } else if (action === "reminder-ics") {
    downloadReminderCalendar();
    showToast("Recurring calendar reminder downloaded.");
  }
  else if (action === "open-intro") {
    introVisible = true;
    introStep = 0;
    renderApp();
  } else if (action === "open-help") openHelp();
  else if (action === "stat-help") openStatHelp(button.dataset.stat);
  else if (action === "close-dialog") {
    if (aiDownloadController) {
      aiModule?.abort("user");
      dialog.close();
    } else if (smartProgressActive) cancelSmartSplit();
    else {
      aiActiveDraft = null;
      dialog.close();
    }
  }
  else if (action === "smart-split-suggest") suggestGoalSteps(button).catch(showError);
  else if (action === "smart-split-cancel") cancelSmartSplit();
  else if (action === "smart-split-reject") {
    aiActiveDraft = null;
    dialog.close();
    showToast("Smart split draft discarded.");
  }
  else if (action === "smart-split-toggle") {
    state.settings.smartSplitEnabled = !state.settings.smartSplitEnabled;
    persist();
    renderApp();
    showToast(`Smart split ${state.settings.smartSplitEnabled ? "enabled" : "off"}.`);
    if (state.settings.smartSplitEnabled || location.hash === "#settings") refreshAiStatus().catch(showError);
  }
  else if (action === "smart-model-download") openModelDownloadConsent();
  else if (action === "smart-model-cancel-download") {
    aiModule?.abort("user");
    if (dialog.open) dialog.close();
  }
  else if (action === "smart-model-delete") deleteSmartModel().catch(showError);
  else if (action === "smart-model-switch") dialog.querySelector('[name="smart-split-model"]')?.focus();
  else if (action === "smart-model-test") runSampleGoal().catch(showError);
  else if (action === "open-intake") openIntake(true);
  else if (action === "example") loadExample().catch(showError);
  else if (action === "add-quest") addQuest(button.dataset.kind || "core");
  else if (action === "mission-menu") {
    const quest = state.quests.find((entry) => entry.id === targetId);
    if (quest) openMissionMenu(quest);
  } else if (action === "mission-menu-action") {
    handleMissionMenuAction(button);
  } else if (action === "edit-quest") {
    const quest = state.quests.find((entry) => entry.id === targetId);
    if (quest) addQuest(quest.kind, quest);
  } else if (action === "toggle-quest") {
    const quest = state.quests.find((entry) => entry.id === targetId);
    if (quest) toggleQuest(quest);
  } else if (action === "add-goal") addGoal();
  else if (action === "edit-goal") {
    const goal = state.goals.find((entry) => entry.id === targetId);
    if (goal) addGoal(goal);
  } else if (action === "toggle-unit") {
    const goal = state.goals.find((entry) => entry.id === button.dataset.goal);
    const unit = goal?.units.find((entry) => entry.id === targetId);
    if (!unit) return;
    if (!unit.done) {
      snapshotForUndo();
      const levelBefore = levelFromXp(state.xp);
      const goalWasComplete = goal.units.every((entry) => entry.done);
      beginActiveDay();
      unit.done = true;
      const reward = { xp: unit.xp, gold: 0, stat: unit.stat };
      state.xp += reward.xp;
      state.stats[reward.stat] = (state.stats[reward.stat] || 0) + reward.xp;
      currentDayRecord().clears += 1;
      recordLog("dungeon", `${goal.title}: ${unit.title}`, reward.xp);
      persist();
      renderApp();
      if (levelFromXp(state.xp) > levelBefore) celebrate("level-up");
      else if (!goalWasComplete && goal.units.every((entry) => entry.done)) celebrate("goal");
      showUndoToast(`+${reward.xp} XP · step complete`);
    } else {
      snapshotForUndo();
      unit.done = false;
      state.xp = Math.max(0, state.xp - unit.xp);
      state.stats[unit.stat] = Math.max(0, (state.stats[unit.stat] || 0) - unit.xp);
      const day = state.days.find((entry) => entry.date === today());
      if (day) day.clears = Math.max(0, day.clears - 1);
      const match = state.log.findIndex((entry) => entry.type === "dungeon" && entry.text === `${goal.title}: ${unit.title}` && entry.date === today());
      if (match >= 0) state.log.splice(match, 1);
      persist();
      renderApp();
      showUndoToast("Milestone unchecked.");
    }
  } else if (action === "add-item") addShopItem();
  else if (action === "buy-item") {
    const item = state.items.find((entry) => entry.id === targetId);
    if (!item || state.gold < item.cost) return;
    snapshotForUndo();
    addRewardGold(item.cost);
    persist();
    renderApp();
    showUndoToast(`Enjoy your ${item.name}!`);
  } else if (action === "claim-boss") {
    const week = button.dataset.week;
    const counts = state.log.filter((entry) => entry.type === "quest" && entry.date && weekKey(entry.date) === week).length;
    if (counts < (Number(state.settings.bossTarget) || 10) || (state.settings.bossClaims || []).includes(week)) return;
    state.settings.bossClaims = [...(state.settings.bossClaims || []), week];
    state.xp += 250;
    state.gold += 100;
    recordLog("boss", "Completed the weekly challenge", 250);
    persist();
    renderApp();
    showToast("Weekly challenge complete! +250 XP · +100 coins");
  } else if (action === "edit-item") {
    const item = state.items.find((entry) => entry.id === targetId);
    if (item) addShopItem(item);
  } else if (action === "review") openReview();
  else if (action === "save-weekly-plan") saveWeeklyPlan();
  else if (action === "export") exportData();
  else if (action === "import") importFile.click();
  else if (action === "reset") resetAll();
}

function onAppClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  event.preventDefault();
  try {
    handleAction(button);
  } catch (error) {
    showError(error);
  }
}

function initServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").then((registration) => {
    if (registration.waiting) offerUpdate(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
  }).catch((error) => console.error("Service worker registration failed.", error));
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload());
}

function offerUpdate(worker) {
  showToast("Update ready.", "RELOAD", () => worker.postMessage({ type: "SKIP_WAITING" }));
}

function handleRollover() {
  const key = today();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  const changedTimezone = state.settings.lastTimezone && state.settings.lastTimezone !== timezone;
  if (changedTimezone) {
    state.settings.lastRolledDate = key;
    state.settings.lastActiveDate = key;
    state.settings.lastMissedCheckedDate = key;
    state.settings.missedDaysCharged = 0;
  }
  rollover(state, key);
  state.settings.lastTimezone = timezone;
  persist();
}

try {
  builtInPresets = await loadBuiltInPresets();
  customPresets = loadCustomPresets();
  state = loadState();
  await ensureAiModels();
  if (!state.settings.smartSplitModelId) {
    const memory = Number(navigator.deviceMemory);
    state.settings.smartSplitModelId = Number.isFinite(memory) && memory > 0 && memory < 6
      ? "qwen-lite"
      : "qwen-standard";
    persist();
  }
  selectedDifficulty = state.settings.difficulty || "standard";
  handleRollover();
  renderApp();
  app.addEventListener("click", onAppClick);
  app.addEventListener("change", (event) => {
    if (event.target.name === "smart-split-model") {
      if (!aiModels.some((model) => model.id === event.target.value)) {
        showError(new Error("Choose one of the listed Smart split models."));
        return;
      }
      state.settings.smartSplitModelId = event.target.value;
      persist();
      if (aiModule) aiModule.unload().catch((error) => console.warn("Could not switch local model.", error));
      aiStatus = { ...aiStatus, status: "checking", message: "", crossOriginIsolated: Boolean(globalThis.crossOriginIsolated) };
      renderApp();
      refreshAiStatus().catch(showError);
      return;
    }
    if (event.target.name === "setup-difficulty") {
      selectedDifficulty = event.target.value;
      return;
    }
    if (event.target.name !== "weekly-missions" || !event.target.checked) return;
    if (app.querySelectorAll('[name="weekly-missions"]:checked').length > 3) {
      event.target.checked = false;
      showToast("Choose up to three focus missions.");
    }
  });
  app.addEventListener("pointerdown", (event) => {
    const card = event.target.closest(".quest-card");
    if (event.pointerType !== "touch" || !card || event.target.closest("button")) return;
    missionPressPoint = { x: event.clientX, y: event.clientY };
    missionPressTimer = setTimeout(() => {
      missionPressTimer = null;
      const menu = card.querySelector('[data-action="mission-menu"]');
      if (menu) handleAction(menu);
    }, 650);
  });
  app.addEventListener("pointermove", (event) => {
    if (!missionPressPoint) return;
    if (Math.hypot(event.clientX - missionPressPoint.x, event.clientY - missionPressPoint.y) > 10) {
      clearTimeout(missionPressTimer);
      missionPressTimer = null;
      missionPressPoint = null;
    }
  });
  for (const eventName of ["pointerup", "pointercancel"]) {
    app.addEventListener(eventName, () => {
      clearTimeout(missionPressTimer);
      missionPressTimer = null;
      missionPressPoint = null;
    });
  }
  app.addEventListener("input", (event) => {
    if (event.target.name === "setup-name") setupNameDraft = event.target.value;
  });
  dialog.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    event.preventDefault();
    try {
      handleAction(button);
    } catch (error) {
      showError(error);
    }
  });
  dialog.addEventListener("input", (event) => {
    const form = event.target.form;
    if (event.target.name === "preset-search") {
      const query = event.target.value.trim().toLowerCase();
      dialog.querySelectorAll("[data-preset-card]").forEach((card) => {
        card.hidden = !card.dataset.search.includes(query);
      });
    }
    if (form?.querySelector("[data-goal-preview]")) refreshGoalPreview(form);
    if (form?.querySelector("[data-preset-summary]")) updatePresetEditorSummary(form);
    if (event.target.name === "title" && dialog.querySelector('[name="difficulty"]')) {
      const stat = dialog.querySelector('[name="stat"]');
      if (stat && stat.dataset.userChosen !== "true") stat.value = guessMissionStat(event.target.value);
    }
  });
  dialog.addEventListener("change", (event) => {
    const form = event.target.form;
    if (event.target.name === "stat") {
      event.target.dataset.userChosen = "true";
      return;
    }
    if (form?.querySelector("[data-goal-preview]")) refreshGoalPreview(form);
    if (form?.querySelector("[data-preset-summary]")) {
      if (["preset-level", "preset-minutes"].includes(event.target.name) || event.target.name === "preset-days") {
        syncPresetScaleInputs(form);
      } else {
        updatePresetEditorSummary(form);
      }
      return;
    }
    if (event.target.name !== "template" || !event.target.value) return;
    const [areaId, rawIndex] = event.target.value.split(":");
    const area = MISSION_PRESETS.find((entry) => entry.id === areaId);
    const mission = area?.missions[Number(rawIndex)];
    if (!mission) return;
    form.elements.title.value = mission.title;
    form.elements.description.value = mission.description;
    form.elements.gold.value = mission.gold;
    form.elements.kind.value = mission.kind;
    form.elements.stat.value = mission.stat;
    form.elements.stat.dataset.userChosen = "true";
    const difficulty = [...form.querySelectorAll('[name="difficulty"]')]
      .sort((a, b) => Math.abs(Number(a.value) - mission.xp) - Math.abs(Number(b.value) - mission.xp))[0];
    if (difficulty) difficulty.checked = true;
  });
  window.addEventListener("hashchange", () => {
    renderApp();
    if (location.hash === "#settings") refreshAiStatus().catch(showError);
    else scheduleAiUnload();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopAiOnBackground();
      return;
    }
    clearTimeout(aiHiddenTimer);
    aiHiddenTimer = null;
    if (!document.hidden) {
      handleRollover();
      renderApp();
    }
  });
  importFile.addEventListener("change", () => {
    importData(importFile.files?.[0]);
    importFile.value = "";
  });
  presetImportFile.addEventListener("change", () => {
    importCustomPreset(presetImportFile.files?.[0]);
    presetImportFile.value = "";
  });
  document.addEventListener("pointerdown", () => {
    if (navigator.storage?.persist) navigator.storage.persist().then((persisted) => {
      if (!persisted) console.info("Browser storage persistence was not granted.");
    }).catch((error) => console.warn("Could not request persistent storage.", error));
  }, { once: true, passive: true });
  document.addEventListener("keydown", () => {
    if (navigator.storage?.persist) navigator.storage.persist().then((persisted) => {
      if (!persisted) console.info("Browser storage persistence was not granted.");
    }).catch((error) => console.warn("Could not request persistent storage.", error));
  }, { once: true });
  initServiceWorker();
  initInstallPrompt();
  if (state.settings.smartSplitEnabled || location.hash === "#settings") refreshAiStatus().catch(showError);
  setupNameDraft = state.profile.name || "";
  selectedLifeArea = state.profile.lifeArea || "career";
  offerHelpHint();
} catch (error) {
  app.innerHTML = `<main class="fatal-error"><span class="rune">ᛉ</span><h1>System data unavailable</h1><p>${escapeHtml(error.message)}</p><a href="#settings" class="button button-outline">SETTINGS</a></main>`;
}
