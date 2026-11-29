/**
 * Saving: training checkpoints (config, generation, RNG, population,
 * history, champion), single-file bundles that also embed the whole
 * generation archive, and best-brain exports.
 */
import { gzipJSON } from './compression.js';
import { encodeBundle } from './codec.js';
import { describeGenome } from '../ai/brain.js';

export function trainingMeta(ga, name) {
  const last = ga.history[ga.history.length - 1];
  return {
    name: name || `run ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    levelId: ga.level.id,
    generation: ga.generation,
    populationSize: ga.config.populationSize,
    best: ga.champion?.fitness ?? null,
    completed: !!ga.champion?.completed,
    lastBest: last?.best ?? null,
    updated: Date.now(),
  };
}

/** Checkpoint the GA state (the archive is appended separately, per generation). */
export async function saveTraining(store, runId, ga, name) {
  const meta = trainingMeta(ga, name);
  await store.saveState(runId, meta, await gzipJSON(ga.toJSON()));
  return meta;
}

/** One self-contained file: training state + every archived generation. */
export async function exportBundle(store, runId) {
  const st = await store.loadState(runId);
  if (!st) throw new Error(`No saved training "${runId}"`);
  const gens = [];
  for (const gen of await store.listGenerations(runId)) gens.push({ gen, bytes: await store.getGeneration(runId, gen) });
  const metaBytes = new TextEncoder().encode(JSON.stringify(st.meta));
  // State section = [u32 metaLen][meta JSON][gzipped state]
  const head = new Uint8Array(4 + metaBytes.length + st.stateBytes.length);
  new DataView(head.buffer).setUint32(0, metaBytes.length, true);
  head.set(metaBytes, 4);
  head.set(st.stateBytes, 4 + metaBytes.length);
  return encodeBundle(head, gens);
}

/** Portable JSON of one brain (human-readable types). */
export function exportBrain(record) {
  return {
    format: 'neurodash-brain',
    version: 1,
    id: record.id ?? null,
    generation: record.gen ?? null,
    fitness: record.fitness ?? null,
    genome: record.genome,
    readable: describeGenome(record.genome),
  };
}
