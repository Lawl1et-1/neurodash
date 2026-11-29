/**
 * Evaluation worker (browser Web Worker, module type). Receives a chunk of
 * genomes and returns their results. Pure computation: no rendering.
 */
import { getLevel } from '../game/levels.js';
import { evaluateGenome } from './evaluator.js';

self.onmessage = (e) => {
  const { jobId, levelId, weights, genomes } = e.data;
  const level = getLevel(levelId);
  const results = genomes.map((g) => {
    const r = evaluateGenome(g, level, weights);
    r.frames = null;
    return r;
  });
  self.postMessage({ jobId, results });
};
