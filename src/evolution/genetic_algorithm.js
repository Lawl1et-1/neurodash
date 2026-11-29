/**
 * The genetic algorithm.
 *
 *   EVALUATION -> FITNESS RANKING -> SELECTION -> REPRODUCTION -> MUTATION
 *   -> NEW GENERATION -> EVALUATION ...
 *
 * The class is environment-agnostic: evaluation is delegated to an async
 * function (a worker pool in the browser, worker_threads in Node, or a plain
 * loop in tests). Its whole state is plain JSON, so training can be saved
 * and resumed exactly (including the RNG state).
 */
import { RNG } from './rng.js';
import { randomGenome, DEFAULT_GEN_LIMITS } from '../ai/brain_generator.js';
import { cloneGenome, genomeKey } from '../ai/brain.js';
import { mutateGenome } from './mutation.js';
import { crossover } from './crossover.js';
import { rank, tournament } from './selection.js';
import { makeIndividual, attachResult, generationStats, ORIGIN } from './population.js';
import { DEFAULT_WEIGHTS } from './fitness.js';
import { getLevel, DEFAULT_LEVEL } from '../game/levels.js';

export const DEFAULT_CONFIG = Object.freeze({
  levelId: DEFAULT_LEVEL,
  seed: 1,
  populationSize: 1000,
  eliteCount: 10,         // copied unchanged: the best is never lost
  tournamentSize: 5,
  crossoverRate: 0.25,
  immigrantRate: 0.02,    // fresh random brains each generation (diversity)
  mutationRate: 0.08,
  mutationStrength: 2,
  maxNetworks: 24,
  maxNeurons: 8,
  initial: DEFAULT_GEN_LIMITS,
  weights: DEFAULT_WEIGHTS,
});

export class GeneticAlgorithm {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.level = getLevel(this.config.levelId);
    this.rng = new RNG(this.config.seed);
    this.generation = 0;
    this.nextId = 1;
    this.population = [];
    this.history = [];
    this.champion = null;    // best individual ever (archive record)
    this.evaluated = false;
  }

  /** Generation 0: completely random brains. */
  init() {
    this.population = [];
    for (let i = 0; i < this.config.populationSize; i++) {
      this.population.push(makeIndividual(this.nextId++, 0, randomGenome(this.rng, this.config.initial), ORIGIN.RANDOM));
    }
    this.evaluated = false;
    return this;
  }

  /** Evaluate the current population. `evalFn(genomes) -> Promise<results[]>`. */
  async evaluate(evalFn) {
    const results = await evalFn(this.population.map((i) => i.genome));
    this.population.forEach((ind, k) => attachResult(ind, results[k]));
    this.evaluated = true;
  }

  /**
   * Rank the evaluated generation, record stats, then breed the next one.
   * @returns {{stats, individuals}} the finished generation (for the archive)
   */
  finishGeneration() {
    if (!this.evaluated) throw new Error('evaluate() first');
    const finished = this.population;
    const stats = generationStats(finished, this.level, this.generation);
    this.history.push(stats);
    const best = finished.find((i) => i.id === stats.bestId);
    if (!this.champion || best.fitness > this.champion.fitness) this.champion = toRecord(best);
    this.population = this.breed(finished);
    this.generation++;
    this.evaluated = false;
    return { stats, individuals: finished };
  }

  breed(pop) {
    const c = this.config, rng = this.rng, gen = this.generation + 1;
    const order = rank(pop);
    const next = [];
    const seen = new Set();
    const mcfg = { rate: c.mutationRate, strength: c.mutationStrength, maxNetworks: c.maxNetworks, maxNeurons: c.maxNeurons };
    const size = c.populationSize;

    // Elitism: the top individuals survive unchanged.
    for (let k = 0; k < Math.min(c.eliteCount, order.length, size); k++) {
      const p = pop[order[k]];
      next.push(makeIndividual(this.nextId++, gen, cloneGenome(p.genome), ORIGIN.ELITE, [p.id]));
      seen.add(genomeKey(p.genome));
    }

    const immigrants = Math.round(size * c.immigrantRate);
    while (next.length < size - immigrants) {
      let genome, parents, origin;
      if (rng.chance(c.crossoverRate)) {
        const a = tournament(pop, rng, c.tournamentSize);
        let b = tournament(pop, rng, c.tournamentSize);
        for (let t = 0; t < 3 && b === a; t++) b = tournament(pop, rng, c.tournamentSize);
        genome = crossover(a.genome, b.genome, rng, c.maxNetworks);
        parents = [a.id, b.id];
        origin = ORIGIN.CROSSOVER;
      } else {
        const a = tournament(pop, rng, c.tournamentSize);
        genome = cloneGenome(a.genome);
        parents = [a.id];
        origin = ORIGIN.MUTANT;
      }
      // Mutate; re-mutate exact duplicates a few times to preserve diversity.
      let mutations = mutateGenome(genome, rng, mcfg);
      for (let t = 0; t < 3 && seen.has(genomeKey(genome)); t++) mutations = mutations.concat(mutateGenome(genome, rng, mcfg));
      seen.add(genomeKey(genome));
      next.push(makeIndividual(this.nextId++, gen, genome, origin, parents, mutations));
    }
    while (next.length < size) {
      next.push(makeIndividual(this.nextId++, gen, randomGenome(rng, c.initial), ORIGIN.IMMIGRANT));
    }
    return next;
  }

  /** Change runtime parameters (applied from the next breeding). */
  setParams(p) {
    for (const k of ['populationSize', 'mutationRate', 'mutationStrength', 'crossoverRate', 'immigrantRate', 'eliteCount', 'tournamentSize']) {
      if (p[k] !== undefined) this.config[k] = p[k];
    }
  }

  // ---- persistence -------------------------------------------------------

  toJSON() {
    return {
      format: 'neurodash-training',
      version: 1,
      config: this.config,
      levelId: this.level.id,
      levelChecksum: this.level.checksum(),
      generation: this.generation,
      nextId: this.nextId,
      rngState: this.rng.state,
      evaluated: false,
      // The population still to be evaluated (generation `generation`).
      population: this.population.map((i) => ({ id: i.id, gen: i.gen, origin: i.origin, parents: i.parents, mutations: i.mutations, genome: i.genome })),
      history: this.history,
      champion: this.champion,
    };
  }

  static fromJSON(s) {
    if (s.format !== 'neurodash-training') throw new Error('Not a NeuroDash training file');
    const ga = new GeneticAlgorithm(s.config);
    if (ga.level.checksum() !== s.levelChecksum) throw new Error(`Level "${s.levelId}" changed since this training was saved`);
    ga.generation = s.generation;
    ga.nextId = s.nextId;
    ga.rng.state = s.rngState >>> 0;
    ga.population = s.population.map((p) => makeIndividual(p.id, p.gen, p.genome, p.origin, p.parents, p.mutations));
    ga.history = s.history;
    ga.champion = s.champion;
    return ga;
  }
}

/** Flatten an evaluated individual into its archive record. */
export function toRecord(ind) {
  return {
    id: ind.id, gen: ind.gen, origin: ind.origin, parents: ind.parents, mutations: ind.mutations,
    genome: ind.genome, fitness: ind.fitness, ...ind.result,
  };
}
