/**
 * Evaluate one genome on a level: run the brain headless, score it.
 * Pure and deterministic, so it can run in any worker in any order.
 */
import { Brain } from '../ai/brain.js';
import { simulate, brainController, timelineController } from '../game/simulation.js';
import { fitnessComponents, totalFitness, DEFAULT_WEIGHTS } from './fitness.js';

export function evaluateGenome(genome, level, weights = DEFAULT_WEIGHTS, opts = {}) {
  const brain = new Brain(genome);
  const run = simulate(level, brainController(brain, level), opts);
  return scoreRun(run, level, weights);
}

/** Re-simulate from a stored jump timeline (no brain involved). */
export function replayTimeline(jumpTicks, level, weights = DEFAULT_WEIGHTS, opts = {}) {
  const run = simulate(level, timelineController(jumpTicks), opts);
  return scoreRun(run, level, weights);
}

function scoreRun(run, level, weights) {
  const components = fitnessComponents(run, level);
  return {
    fitness: totalFitness(components, weights),
    components,
    completed: run.completed,
    deathCause: run.deathCause,
    deathX: run.deathX,
    deathY: run.deathY,
    maxX: run.maxX,
    ticks: run.ticks,
    jumpTicks: run.jumpTicks,
    jumpNets: run.jumpNets,
    frames: run.frames,
  };
}
