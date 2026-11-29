/**
 * Obstacle geometry: what each tile type means for collisions.
 *
 * - AIR:   nothing.
 * - BLOCK: a solid unit square. Landing on top is safe, any other contact kills.
 * - SPIKE: a triangle; its lethal hitbox is a smaller box near the base
 *          (SPIKE_BOX), which gives the same forgiving feel as the genre.
 */
import { TILE, SPIKE_BOX } from './constants.js';

/** Axis-aligned lethal box of a spike tile at integer cell (cx, cy). */
export function spikeHitbox(cx, cy) {
  return {
    x0: cx + SPIKE_BOX.x0, x1: cx + SPIKE_BOX.x1,
    y0: cy + SPIKE_BOX.y0, y1: cy + SPIKE_BOX.y1,
  };
}

/** Solid box of a block tile at integer cell (cx, cy). */
export function blockBox(cx, cy) {
  return { x0: cx, x1: cx + 1, y0: cy, y1: cy + 1 };
}

export function isSolid(tile) { return tile === TILE.BLOCK; }
export function isLethal(tile) { return tile === TILE.SPIKE; }
