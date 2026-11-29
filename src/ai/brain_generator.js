/**
 * Random brain generation (generation 0 and random immigrants).
 * No knowledge of the level: positions and types are uniform over the
 * sensor grid and the six neuron types.
 */
import { SENSOR_GRID } from '../game/constants.js';
import { createNeuron } from './neuron.js';

export const DEFAULT_GEN_LIMITS = Object.freeze({
  minNetworks: 1, maxNetworks: 4,
  minNeurons: 1, maxNeurons: 4,
});

export function randomNeuron(rng, grid = SENSOR_GRID) {
  return createNeuron(rng.int(0, 5), rng.int(grid.minDx, grid.maxDx), rng.int(grid.minDy, grid.maxDy));
}

export function randomNetwork(rng, limits = DEFAULT_GEN_LIMITS, grid = SENSOR_GRID) {
  const n = rng.int(limits.minNeurons, limits.maxNeurons);
  const neurons = [];
  for (let i = 0; i < n; i++) neurons.push(randomNeuron(rng, grid));
  return { neurons };
}

export function randomGenome(rng, limits = DEFAULT_GEN_LIMITS, grid = SENSOR_GRID) {
  const k = rng.int(limits.minNetworks, limits.maxNetworks);
  const networks = [];
  for (let i = 0; i < k; i++) networks.push(randomNetwork(rng, limits, grid));
  return { networks };
}
