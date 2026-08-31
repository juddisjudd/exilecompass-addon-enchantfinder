import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// Imports anoint recipes from a Lailloken/Exile-UI checkout (MIT-licensed)
// and writes the normalized JSON this add-on bundles:
//   data/english/anoints.json    -> data/anoints.poe1.json  (amulets + rings)
//   data/english/anoints 2.json  -> data/anoints.poe2.json  (amulet notables)
// Recipe numbers are 1-based indices into the oil / distilled-emotion tier
// lists (see src/data.ts). Every shape assumption is checked so an upstream
// format change fails this script instead of shipping an empty finder.
//
// Usage: node tools/build-data.mjs [--source <path-to-Exile-UI>]
//        (default: ../Exile-UI next to this repo, or $EXILE_UI_DIR)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const POE1_OIL_COUNT = 14;
const POE2_EMOTION_COUNT = 13;

function sourceDir() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--source' && args[i + 1]) return path.resolve(args[i + 1]);
  }
  if (process.env.EXILE_UI_DIR) return path.resolve(process.env.EXILE_UI_DIR);
  return path.resolve(ROOT, '..', 'Exile-UI');
}

function fail(message) {
  console.error(`build-data: ${message}`);
  process.exit(1);
}

function parseRecipe(raw, max, context) {
  if (typeof raw !== 'string') fail(`${context}: recipe is not a string`);
  const indices = raw.split(',').map((part) => Number(part.trim()));
  if (indices.some((n) => !Number.isInteger(n) || n < 1 || n > max)) {
    fail(`${context}: recipe "${raw}" has an index outside 1..${max}`);
  }
  return indices;
}

function parseEntries(record, recipeSize, maxIndex, context) {
  const entries = [];
  for (const [key, value] of Object.entries(record)) {
    if (key.startsWith('_')) continue;
    if (!value || typeof value !== 'object') fail(`${context}/${key}: not an object`);
    const recipe = parseRecipe(value.recipe, maxIndex, `${context}/${key}`);
    if (recipe.length !== recipeSize) {
      fail(`${context}/${key}: expected ${recipeSize} recipe components, got ${recipe.length}`);
    }
    const stats = value.stats;
    if (!Array.isArray(stats) || stats.length === 0 || stats.some((s) => typeof s !== 'string' || !s.trim())) {
      fail(`${context}/${key}: stats must be a non-empty string array`);
    }
    const trimmed = stats.map((s) => s.trim());
    // Ring (blight tower) enchants have no names — upstream keys them by
    // number — so their first stat line becomes the row title.
    const named = !/^\d+$/.test(key);
    entries.push(
      named ? { name: key, recipe, stats: trimmed } : { name: trimmed[0], recipe, stats: trimmed.slice(1) },
    );
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  return entries;
}

async function readSource(dir, file) {
  const full = path.join(dir, 'data', 'english', file);
  let raw;
  try {
    raw = await readFile(full, 'utf8');
  } catch {
    fail(`cannot read ${full} — pass --source <path-to-Exile-UI-checkout>`);
  }
  return JSON.parse(raw);
}

async function main() {
  const source = sourceDir();

  const poe1Raw = await readSource(source, 'anoints.json');
  const poe2Raw = await readSource(source, 'anoints 2.json');

  const amulets = parseEntries(poe1Raw.amulets ?? {}, 3, POE1_OIL_COUNT, 'poe1/amulets');
  const rings = parseEntries(poe1Raw.rings ?? {}, 2, POE1_OIL_COUNT, 'poe1/rings');
  const notables = parseEntries(poe2Raw, 3, POE2_EMOTION_COUNT, 'poe2');

  // Counts as of Aug 2026: 472 amulets, 90 rings, 873 notables. A sharp drop
  // means the upstream shape changed, not the game.
  if (amulets.length < 400) fail(`poe1 amulets: only ${amulets.length} entries`);
  if (rings.length < 60) fail(`poe1 rings: only ${rings.length} entries`);
  if (notables.length < 700) fail(`poe2 notables: only ${notables.length} entries`);

  const attribution = 'Lailloken/Exile-UI (MIT)';
  const poe1 = {
    version: 1,
    source: attribution,
    sourceTimestamp: poe1Raw._timestamp ?? null,
    groups: [
      { id: 'amulet', label: 'Amulets', recipeSize: 3, entries: amulets },
      { id: 'ring', label: 'Rings', recipeSize: 2, entries: rings },
    ],
  };
  const poe2 = {
    version: 1,
    source: attribution,
    sourceTimestamp: poe2Raw._timestamp ?? null,
    groups: [{ id: 'amulet', label: 'Amulet Notables', recipeSize: 3, entries: notables }],
  };

  const outDir = path.join(ROOT, 'data');
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'anoints.poe1.json'), `${JSON.stringify(poe1)}\n`);
  await writeFile(path.join(outDir, 'anoints.poe2.json'), `${JSON.stringify(poe2)}\n`);
  console.log(
    `Wrote data/anoints.poe1.json (${amulets.length} amulets, ${rings.length} rings) and ` +
      `data/anoints.poe2.json (${notables.length} notables) from ${source}`,
  );
}

await main();
