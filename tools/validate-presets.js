import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PRESET_FILES, validatePreset } from "../js/presets.js";

const presetDirectory = new URL("../presets/", import.meta.url);
const diskFiles = readdirSync(presetDirectory).filter((file) => file.endsWith(".json")).sort();
const expectedFiles = [...PRESET_FILES].sort();
if (JSON.stringify(diskFiles) !== JSON.stringify(expectedFiles)) {
  throw new Error(`Preset files do not match the manifest. Found ${diskFiles.length}; expected ${expectedFiles.length}.`);
}

for (const filename of diskFiles) {
  const preset = JSON.parse(readFileSync(join(presetDirectory.pathname, filename), "utf8"));
  validatePreset(preset, { builtIn: true });
  if (`${preset.id}.json` !== filename) throw new Error(`${filename} does not match preset id ${preset.id}.`);
}

const worker = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
for (const filename of diskFiles) {
  if (!worker.includes(`"./presets/${filename}"`)) throw new Error(`${filename} is missing from the service-worker precache.`);
}
const workflow = readFileSync(new URL("../.github/workflows/pages.yml", import.meta.url), "utf8");
if (!workflow.includes("cp -R css js icons fonts presets _site/")) {
  throw new Error("The Pages workflow must stage the built-in presets.");
}
if (!worker.includes('const CACHE = "hunter-system-v1.7.1"')) {
  throw new Error("Bump the service-worker cache version for this preset release.");
}
console.log(`Validated ${diskFiles.length} built-in preset files.`);
