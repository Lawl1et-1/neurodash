/**
 * Generation archive: every individual of every generation, stored as one
 * gzipped binary blob per generation (append-only), with a small LRU cache
 * of decoded generations for the inspection UI. Also hosts lineage queries.
 */
import { encodeGeneration, decodeGeneration } from './codec.js';
import { gzip, gunzip } from './compression.js';
import { toRecord } from '../evolution/genetic_algorithm.js';

export class GenerationArchive {
  constructor(store, runId, levelChecksum, cacheSize = 6) {
    this.store = store;
    this.runId = runId;
    this.levelChecksum = levelChecksum;
    this.cache = new Map();
    this.cacheSize = cacheSize;
  }

  /** Append a finished (evaluated) generation. */
  async append(gen, individuals) {
    const records = individuals.map((i) => (i.result ? toRecord(i) : i));
    const bytes = await gzip(encodeGeneration(gen, records, this.levelChecksum));
    await this.store.putGeneration(this.runId, gen, bytes);
    this._remember(gen, records);
    return bytes.length;
  }

  async generations() { return this.store.listGenerations(this.runId); }

  /** All records of a generation, or null if it was never archived. */
  async get(gen) {
    if (this.cache.has(gen)) {
      const r = this.cache.get(gen); this.cache.delete(gen); this.cache.set(gen, r); return r;
    }
    const bytes = await this.store.getGeneration(this.runId, gen);
    if (!bytes) return null;
    const { records, levelChecksum } = decodeGeneration(await gunzip(bytes));
    if (levelChecksum !== this.levelChecksum) throw new Error(`Generation ${gen} was recorded on a different level`);
    this._remember(gen, records);
    return records;
  }

  async individual(gen, id) {
    const recs = await this.get(gen);
    return recs ? recs.find((r) => r.id === id) || null : null;
  }

  /**
   * Ancestry tree of a record up to `depth` generations back. Parents always
   * live in the previous generation (elites are re-recorded as copies).
   */
  async lineage(record, depth = 4) {
    const node = { record, parents: [] };
    if (depth <= 0 || record.gen === 0) return node;
    for (const pid of record.parents) {
      const p = await this.individual(record.gen - 1, pid);
      if (p) node.parents.push(await this.lineage(p, depth - 1));
    }
    return node;
  }

  _remember(gen, records) {
    this.cache.set(gen, records);
    while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value);
  }
}

/** Extract plot series from the stats history. */
export function historySeries(history) {
  return {
    gen: history.map((h) => h.gen),
    best: history.map((h) => h.best),
    avg: history.map((h) => h.avg),
    worst: history.map((h) => h.worst),
    maxDistance: history.map((h) => h.maxDistance),
    completions: history.map((h) => h.completions),
  };
}

export function historyCSV(history) {
  const cols = ['gen', 'population', 'best', 'avg', 'median', 'worst', 'maxDistance', 'completions', 'completionRate', 'diversity', 'avgNetworks', 'avgNeurons', 'bestId'];
  return [cols.join(','), ...history.map((h) => cols.map((c) => h[c]).join(','))].join('\n');
}
