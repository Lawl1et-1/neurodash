/**
 * Browser worker pool: splits a population across Web Workers. Results are
 * identical to single-threaded evaluation because each evaluation is a pure
 * function of (genome, level); only wall-clock time changes.
 */
export class WorkerPool {
  constructor(size = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1))) {
    this.size = size;
    this.workers = [];
    this.pending = new Map();
    this.jobSeq = 0;
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./eval_worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        const p = this.pending.get(e.data.jobId);
        if (p) { this.pending.delete(e.data.jobId); p.resolve(e.data.results); }
      };
      w.onerror = (e) => { for (const p of this.pending.values()) p.reject(e); this.pending.clear(); };
      this.workers.push(w);
    }
  }

  /** Returns an evaluator function usable by GeneticAlgorithm.evaluate. */
  evaluator(levelId, weights) {
    return async (genomes) => {
      const chunk = Math.ceil(genomes.length / this.size);
      const jobs = [];
      for (let i = 0; i < this.size; i++) {
        const part = genomes.slice(i * chunk, (i + 1) * chunk);
        if (!part.length) continue;
        const jobId = ++this.jobSeq;
        jobs.push(new Promise((resolve, reject) => {
          this.pending.set(jobId, { resolve, reject });
          this.workers[i].postMessage({ jobId, levelId, weights, genomes: part });
        }));
      }
      return (await Promise.all(jobs)).flat();
    };
  }

  terminate() { for (const w of this.workers) w.terminate(); this.workers = []; }
}
