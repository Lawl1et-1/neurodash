/**
 * Individuals and per-generation statistics.
 *
 * An individual carries its identity and lineage (id, generation, parent
 * ids, origin, mutation log) plus its genome; after evaluation it also
 * carries the full result (fitness, components, death, jump timeline).
 */
import { countNeurons, genomeKey } from '../ai/brain.js';

export const ORIGIN = Object.freeze({ RANDOM: 0, ELITE: 1, MUTANT: 2, CROSSOVER: 3, IMMIGRANT: 4 });
export const ORIGIN_NAMES = ['random', 'elite', 'mutant', 'crossover', 'immigrant'];

export function makeIndividual(id, gen, genome, origin, parents = [], mutations = []) {
  return { id, gen, genome, origin, parents, mutations, result: null, fitness: -Infinity };
}

/** Attach an evaluation result (from evaluateGenome) to an individual. */
export function attachResult(ind, r) {
  ind.result = {
    fitness: r.fitness,
    components: r.components,
    completed: r.completed,
    deathCause: r.deathCause,
    deathX: r.deathX,
    deathY: r.deathY,
    ticks: r.ticks,
    jumpTicks: r.jumpTicks,
    jumpNets: r.jumpNets,
  };
  ind.fitness = r.fitness;
}

/** Summary statistics of an evaluated generation. */
export function generationStats(pop, level, gen) {
  const n = pop.length;
  let best = pop[0], worst = pop[0], sum = 0, sumDist = 0, maxDist = 0, completions = 0, neurons = 0, nets = 0;
  const keys = new Set();
  const deathByObstacle = new Array(level.obstacles.length + 1).fill(0);
  for (const ind of pop) {
    const f = ind.fitness;
    if (f > best.fitness) best = ind;
    if (f < worst.fitness) worst = ind;
    sum += f;
    const d = ind.result.components.distance;
    sumDist += d;
    if (d > maxDist) maxDist = d;
    if (ind.result.completed) completions++;
    else deathByObstacle[ind.result.components.obstacles]++;
    nets += ind.genome.networks.length;
    neurons += countNeurons(ind.genome);
    keys.add(genomeKey(ind.genome));
  }
  const sorted = pop.map((i) => i.fitness).sort((a, b) => a - b);
  return {
    gen,
    population: n,
    best: best.fitness,
    avg: sum / n,
    median: sorted[Math.floor(n / 2)],
    worst: worst.fitness,
    maxDistance: maxDist,
    avgDistance: sumDist / n,
    bestProgress: best.result.components.progression,
    completions,
    completionRate: completions / n,
    diversity: keys.size / n,
    avgNetworks: nets / n,
    avgNeurons: neurons / n,
    bestId: best.id,
    bestObstacles: best.result.components.obstacles,
    deathByObstacle,
  };
}
