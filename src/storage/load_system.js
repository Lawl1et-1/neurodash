/**
 * Loading: resume a checkpoint, import a bundle, load an exported brain.
 */
import { gunzipJSON } from './compression.js';
import { decodeBundle } from './codec.js';
import { GeneticAlgorithm } from '../evolution/genetic_algorithm.js';
import { NEURON_TYPES } from '../ai/neuron.js';

export async function loadTraining(store, runId) {
  const st = await store.loadState(runId);
  if (!st) return null;
  return { meta: st.meta, ga: GeneticAlgorithm.fromJSON(await gunzipJSON(st.stateBytes)) };
}

/** Import a bundle file into a store. Returns the runId it was stored under. */
export async function importBundle(store, bytes, runId, { meta: extraMeta = {}, onProgress } = {}) {
  const { stateBytes, gens } = decodeBundle(bytes);
  const ml = new DataView(stateBytes.buffer, stateBytes.byteOffset, stateBytes.byteLength).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(stateBytes.subarray(4, 4 + ml)));
  const state = stateBytes.slice(4 + ml);
  const id = runId || meta.runId || `import-${Date.now()}`;
  // Validate before writing anything.
  GeneticAlgorithm.fromJSON(await gunzipJSON(state));
  for (let i = 0; i < gens.length; i++) {
    await store.putGeneration(id, gens[i].gen, gens[i].bytes.slice());
    onProgress?.(i + 1, gens.length);
  }
  await store.saveState(id, { ...meta, ...extraMeta, updated: Date.now() }, state);
  return id;
}

/** Parse and validate a brain JSON produced by exportBrain. */
export function parseBrain(json) {
  const obj = typeof json === 'string' ? JSON.parse(json) : json;
  const g = obj.format === 'neurodash-brain' ? obj.genome : obj.genome || obj;
  if (!g || !Array.isArray(g.networks)) throw new Error('Not a brain file');
  for (const net of g.networks) {
    for (const n of net.neurons) {
      if (typeof n.type === 'string') n.type = NEURON_TYPES.indexOf(n.type);
      if (!(n.type >= 0 && n.type < 6) || !Number.isInteger(n.dx) || !Number.isInteger(n.dy)) throw new Error('Invalid neuron in brain file');
    }
  }
  return { genome: g, meta: obj };
}
