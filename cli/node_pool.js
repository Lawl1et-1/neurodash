/**
 * Node worker_threads pool, same protocol as the browser WorkerPool.
 */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

if (!isMainThread) {
  const { getLevel } = await import('../src/game/levels.js');
  const { evaluateGenome } = await import('../src/evolution/evaluator.js');
  parentPort.on('message', ({ jobId, levelId, weights, genomes }) => {
    const level = getLevel(levelId);
    const results = genomes.map((g) => { const r = evaluateGenome(g, level, weights); r.frames = null; return r; });
    parentPort.postMessage({ jobId, results });
  });
}

export class NodePool {
  constructor(size) {
    this.size = size;
    this.seq = 0;
    this.pending = new Map();
    this.workers = Array.from({ length: size }, () => {
      const w = new Worker(fileURLToPath(import.meta.url));
      w.on('message', (m) => { const p = this.pending.get(m.jobId); this.pending.delete(m.jobId); p?.(m.results); });
      return w;
    });
  }
  evaluator(levelId, weights) {
    return async (genomes) => {
      const chunk = Math.ceil(genomes.length / this.size);
      const jobs = this.workers.map((w, i) => {
        const part = genomes.slice(i * chunk, (i + 1) * chunk);
        if (!part.length) return Promise.resolve([]);
        const jobId = ++this.seq;
        return new Promise((res) => { this.pending.set(jobId, res); w.postMessage({ jobId, levelId, weights, genomes: part }); });
      });
      return (await Promise.all(jobs)).flat();
    };
  }
  async close() { await Promise.all(this.workers.map((w) => w.terminate())); }
}
