/**
 * Trainer: glues the GA, the evaluator, the archive and the save system.
 * One call to `step()` runs one full generation:
 *
 *   evaluate (headless, possibly parallel) -> rank/select/breed ->
 *   append generation to the archive -> checkpoint the GA state
 *
 * The checkpoint is written after the archive, so a crash can never leave a
 * saved state that points past the archived generations.
 */
import { GenerationArchive } from '../storage/history.js';
import { saveTraining } from '../storage/save_system.js';
import { evaluateGenome } from './evaluator.js';

/** Single-threaded evaluator (tests, fallback). */
export function localEvaluator(level, weights) {
  return async (genomes) => genomes.map((g) => {
    const r = evaluateGenome(g, level, weights);
    r.frames = null;
    return r;
  });
}

export class Trainer {
  constructor({ ga, store, runId, name, evalFn, saveEvery = 1 }) {
    this.ga = ga;
    this.store = store;
    this.runId = runId;
    this.name = name;
    this.evalFn = evalFn || localEvaluator(ga.level, ga.config.weights);
    this.archive = new GenerationArchive(store, runId, ga.level.checksum());
    this.saveEvery = saveEvery;
    this.lastArchiveBytes = 0;
  }

  async step() {
    const t0 = performance.now();
    await this.ga.evaluate(this.evalFn);
    const t1 = performance.now();
    const { stats, individuals } = this.ga.finishGeneration();
    stats.evalMs = Math.round(t1 - t0);
    this.lastArchiveBytes = await this.archive.append(stats.gen, individuals);
    if (this.ga.generation % this.saveEvery === 0) await this.save();
    return { stats, individuals, totalMs: performance.now() - t0 };
  }

  async save() { return saveTraining(this.store, this.runId, this.ga, this.name); }
}
