import { LoggerWithoutDebug, Wllama } from "../../vendor/wllama/index.js";
import { buildGoalGrammar, hasEnoughStorage } from "./contracts.js";

const wasmUrl = new URL("../../vendor/wllama/wasm/wllama.wasm", import.meta.url).href;
const quietLogger = Object.freeze({
  ...LoggerWithoutDebug,
  log() {},
  warn() {},
  error() {},
});

let engine = null;
let operation = null;
let operationTask = null;
let operationReason = "";
let loadedModelId = "";
let state = "idle";

function ensureEngine(model) {
  if (!engine) {
    engine = new Wllama({ default: wasmUrl }, {
      allowOffline: true,
      parallelDownloads: 1,
      suppressNativeLog: true,
      logger: quietLogger,
    });
    engine.setCompat(null);
  }
  return engine;
}

export async function init(model = null) {
  const current = ensureEngine(model);
  const models = await current.modelManager.getModels({ includeInvalid: true });
  return models.map((entry) => ({
    url: entry.url,
    valid: entry.validate() === "valid",
    sizeBytes: entry.size,
  }));
}

export async function load(model, onProgress = () => {}) {
  if (!model?.id || !model.url) throw new TypeError("Choose a valid Smart split model.");
  if (loadedModelId === model.id && engine?.isModelLoaded()) return status();
  await unload();
  const current = ensureEngine(model);
  const cachedModels = await current.modelManager.getModels({ includeInvalid: true });
  const cached = cachedModels.find((entry) => entry.url === model.url);
  const alreadyCached = cached?.validate() === "valid";
  if (!alreadyCached) {
    const estimate = await navigator.storage?.estimate?.();
    if (!hasEnoughStorage(estimate, model.sizeBytes)) {
      const error = new Error("Not enough free browser storage. Smart split needs 1.3× the model size available.");
      error.code = "LOW_STORAGE";
      throw error;
    }
  }
  const controller = new AbortController();
  operation = controller;
  operationReason = "";
  state = alreadyCached ? "loading" : "downloading";
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
    const nThreads = globalThis.crossOriginIsolated
      ? Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2))
      : 1;
    operationTask = current.loadModelFromUrl(model.url, {
      useCache: true,
      n_ctx: 2048,
      n_threads: nThreads,
      progressCallback: onProgress,
      signal: controller.signal,
    });
    await operationTask;
    loadedModelId = model.id;
    state = "ready";
    return status();
  } catch (error) {
    state = error.name === "AbortError" ? "cancelled" : "error";
    if (controller.signal.aborted && operationReason === "user") error.userCancelled = true;
    throw error;
  } finally {
    if (operation === controller) {
      operation = null;
      operationTask = null;
    }
  }
}

export async function generate(messages, opts = {}, onToken = () => {}) {
  if (!engine?.isModelLoaded()) throw new Error("The Smart split model is not loaded.");
  if (operation) throw new Error("Smart split is already busy.");
  const controller = new AbortController();
  operation = controller;
  operationReason = "";
  state = "generating";
  let tokenCount = 0;
  let text = "";
  const startedAt = performance.now();
  try {
    operationTask = engine.createChatCompletion({
      messages,
      stream: true,
      max_tokens: Math.min(400, Math.max(1, Number(opts.max_tokens) || 400)),
      temperature: 0.2,
      top_p: 0.9,
      penalty_repeat: 1.1,
      seed: Number.isInteger(opts.seed) ? opts.seed : undefined,
      grammar: buildGoalGrammar(opts.statIds || []),
      abortSignal: controller.signal,
      onData(chunk) {
        const value = chunk.choices?.[0]?.delta?.content || "";
        if (!value) return;
        text += value;
        tokenCount += 1;
        onToken({ tokenCount, text: value });
      },
    });
    await operationTask;
    return {
      text,
      tokenCount,
      elapsedMs: performance.now() - startedAt,
      tokensPerSecond: tokenCount / Math.max((performance.now() - startedAt) / 1000, 0.001),
      threadsActive: engine.isMultithread(),
    };
  } catch (error) {
    if (controller.signal.aborted && operationReason === "user") error.userCancelled = true;
    throw error;
  } finally {
    if (operation === controller) {
      operation = null;
      operationTask = null;
    }
    if (engine?.isModelLoaded()) state = "ready";
  }
}

export function abort(reason = "cancelled") {
  if (!operation) return false;
  operationReason = reason;
  operation.abort();
  state = "cancelled";
  return true;
}

export async function unload() {
  abort();
  const pending = operationTask;
  if (pending) {
    try {
      await pending;
    } catch (error) {
      if (error?.name !== "AbortError") throw error;
    }
  }
  if (engine?.isModelLoaded()) await engine.exit();
  loadedModelId = "";
  if (state !== "error") state = "idle";
}

export async function deleteModel(model) {
  await unload();
  const current = ensureEngine(model);
  const models = await current.modelManager.getModels({ includeInvalid: true });
  const cached = models.find((entry) => entry.url === model.url);
  if (cached) await cached.remove();
  state = "idle";
}

export function status() {
  return {
    state,
    modelId: loadedModelId,
    loaded: Boolean(engine?.isModelLoaded()),
    threadsActive: Boolean(engine?.isModelLoaded() && engine.isMultithread()),
    crossOriginIsolated: Boolean(globalThis.crossOriginIsolated),
  };
}
