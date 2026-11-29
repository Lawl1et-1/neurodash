/**
 * Spatial logical neurons.
 *
 * A neuron has exactly ONE `type` among six, plus a position (dx, dy)
 * relative to the player's reference cell. Polarity and the watched object
 * are implied by the type:
 *
 *   GREEN_SPIKE  ON iff the cell holds a spike           (presence)
 *   GREEN_BLOCK  ON iff the cell holds a block           (presence)
 *   GREEN_AIR    ON iff the cell is empty                (presence of air)
 *   RED_SPIKE    ON iff the cell does NOT hold a spike   (absence)
 *   RED_BLOCK    ON iff the cell does NOT hold a block   (absence)
 *   RED_AIR      ON iff the cell is NOT empty            (absence of air)
 *
 * Each type tests only its own object: a GREEN_SPIKE neuron is OFF on a
 * block, a RED_BLOCK neuron is ON on a spike, and so on.
 */
import { TILE } from '../game/constants.js';

export const NEURON_TYPES = Object.freeze([
  'GREEN_SPIKE', 'GREEN_BLOCK', 'GREEN_AIR',
  'RED_SPIKE', 'RED_BLOCK', 'RED_AIR',
]);

export const NT = Object.freeze({
  GREEN_SPIKE: 0, GREEN_BLOCK: 1, GREEN_AIR: 2,
  RED_SPIKE: 3, RED_BLOCK: 4, RED_AIR: 5,
});

/** Object (tile) watched by each type. */
const TYPE_OBJECT = [TILE.SPIKE, TILE.BLOCK, TILE.AIR, TILE.SPIKE, TILE.BLOCK, TILE.AIR];
const OBJECT_NAMES = { [TILE.SPIKE]: 'spike', [TILE.BLOCK]: 'block', [TILE.AIR]: 'air' };

export const SHORT_NAMES = ['G·S', 'G·B', 'G·A', 'R·S', 'R·B', 'R·A'];

export function typeObject(type) { return TYPE_OBJECT[type]; }
export function typeObjectName(type) { return OBJECT_NAMES[TYPE_OBJECT[type]]; }
export function isPositive(type) { return type < 3; }
export function polarityName(type) { return type < 3 ? 'positive' : 'negative'; }

/** Build the type code from (object, positive) — used by mutation. */
export function makeType(objectTile, positive) {
  const base = objectTile === TILE.SPIKE ? 0 : objectTile === TILE.BLOCK ? 1 : 2;
  return positive ? base : base + 3;
}

/**
 * Evaluate a neuron of `type` against the tile it observes.
 * Presence types fire on an exact match of their own object; absence types
 * fire on anything else.
 */
export function neuronFires(type, tile) {
  const match = tile === TYPE_OBJECT[type];
  return type < 3 ? match : !match;
}

/** Create a neuron gene. */
export function createNeuron(type, dx, dy) {
  return { type, dx, dy };
}

/** Human-readable serialization (polarity/object derived, for export only). */
export function describeNeuron(n) {
  return {
    type: NEURON_TYPES[n.type],
    dx: n.dx, dy: n.dy,
    object: typeObjectName(n.type),
    polarity: polarityName(n.type),
  };
}
