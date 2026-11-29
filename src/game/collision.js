/**
 * Collision detection against the tile grid.
 *
 * Only the handful of cells overlapping the player box are inspected, so a
 * collision check costs O(1) regardless of level size.
 */
import { TILE, DEATH, BLOCK_INSET, LAND_TOLERANCE, SPIKE_PLAYER_INSET } from './constants.js';
import { spikeHitbox } from './obstacles.js';

function overlaps(a, b) {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/**
 * Resolve the player against the level after it moved.
 * Mutates `p` (y, vy, grounded) when landing on a block.
 *
 * @param {object} p      player state {x, y, vy, grounded}
 * @param {number} prevY  player bottom before this tick's vertical move
 * @param {Level} level
 * @returns {number} DEATH code (DEATH.NONE if alive)
 */
export function resolveCollisions(p, prevY, level) {
  const x0 = p.x + BLOCK_INSET, x1 = p.x + 1 - BLOCK_INSET;
  const cxa = Math.floor(x0), cxb = Math.floor(x1 - 1e-9);
  const cya = Math.floor(p.y), cyb = Math.floor(p.y + 1 - 1e-9);

  // 1) Blocks: landing from above is the only safe contact.
  let landed = false;
  let landTop = -Infinity;
  let death = DEATH.NONE;
  for (let cx = cxa; cx <= cxb; cx++) {
    for (let cy = cya; cy <= cyb; cy++) {
      if (level.get(cx, cy) !== TILE.BLOCK) continue;
      const top = cy + 1;
      if (!(p.y < top && p.y + 1 > cy)) continue;   // no vertical overlap
      if (p.vy <= 0 && prevY >= top - LAND_TOLERANCE) {
        landed = true;
        if (top > landTop) landTop = top;
      } else if (p.vy > 0 && prevY + 1 <= cy + 0.25) {
        death = DEATH.CEILING;
      } else {
        death = death || DEATH.CRASH;
      }
    }
  }
  if (death) return death;
  if (landed) {
    p.y = landTop;
    p.vy = 0;
    p.grounded = true;
  }

  // 2) Spikes: any overlap with the (smaller) spike hitbox kills.
  const box = {
    x0: p.x + SPIKE_PLAYER_INSET, x1: p.x + 1 - SPIKE_PLAYER_INSET,
    y0: p.y + SPIKE_PLAYER_INSET * 0.5, y1: p.y + 1 - SPIKE_PLAYER_INSET,
  };
  const sxa = Math.floor(box.x0), sxb = Math.floor(box.x1);
  const sya = Math.floor(box.y0), syb = Math.floor(box.y1);
  for (let cx = sxa; cx <= sxb; cx++) {
    for (let cy = sya; cy <= syb; cy++) {
      if (level.get(cx, cy) === TILE.SPIKE && overlaps(box, spikeHitbox(cx, cy))) return DEATH.SPIKE;
    }
  }
  return DEATH.NONE;
}

/** True if there is a block directly under the player's feet. */
export function hasSupport(p, level) {
  if (Math.abs(p.y - Math.round(p.y)) > 1e-9) return false;
  const below = Math.round(p.y) - 1;
  const x0 = p.x + BLOCK_INSET, x1 = p.x + 1 - BLOCK_INSET;
  for (let cx = Math.floor(x0); cx <= Math.floor(x1 - 1e-9); cx++) {
    if (level.get(cx, below) === TILE.BLOCK) return true;
  }
  return false;
}
