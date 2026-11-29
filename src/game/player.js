/**
 * Player state. Plain data so it can be cloned and recorded cheaply.
 * (x, y) is the bottom-left corner of the 1x1 square.
 */
import { START_X } from './constants.js';

export function createPlayer() {
  return {
    x: START_X,
    y: 0,
    vy: 0,
    grounded: true,
    alive: true,
    finished: false,
    death: 0,        // DEATH code
    tick: 0,
    jumps: 0,
    rotation: 0,     // visual only (radians); never affects physics
  };
}

/** Reference cell used by the sensors: the cell the player's centre is in. */
export function playerCell(p) {
  return { cx: Math.floor(p.x + 0.5), cy: Math.floor(p.y + 0.5) };
}
