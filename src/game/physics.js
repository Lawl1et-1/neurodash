/**
 * Fixed-timestep physics. `stepPlayer` advances one tick given a single
 * boolean input ("wants to jump"). It is a pure function of (state, input,
 * level): the same inputs always produce the same trajectory.
 */
import {
  SPEED, GRAVITY, JUMP_VELOCITY, MAX_FALL_SPEED, KILL_Y, DEATH,
} from './constants.js';
import { resolveCollisions, hasSupport } from './collision.js';

/**
 * @param {object} p        player state (mutated)
 * @param {boolean} wantJump
 * @param {Level} level
 * @returns {{jumped:boolean, landed:boolean}} events of this tick
 */
export function stepPlayer(p, wantJump, level) {
  const ev = { jumped: false, landed: false };
  if (!p.alive || p.finished) return ev;

  // Jump is only possible from the ground.
  if (p.grounded && wantJump) {
    p.vy = JUMP_VELOCITY;
    p.grounded = false;
    p.jumps++;
    ev.jumped = true;
  }

  // Walking off an edge.
  if (p.grounded && !hasSupport(p, level)) p.grounded = false;

  p.x += SPEED;

  const prevY = p.y;
  if (!p.grounded) {
    p.vy -= GRAVITY;
    if (p.vy < -MAX_FALL_SPEED) p.vy = -MAX_FALL_SPEED;
    p.y += p.vy;
  }

  const wasGrounded = p.grounded;
  p.grounded = false;
  const death = resolveCollisions(p, prevY, level);
  if (!death && !p.grounded && wasGrounded && hasSupport(p, level)) p.grounded = true;
  if (death) {
    p.alive = false;
    p.death = death;
  } else if (p.y < KILL_Y) {
    p.alive = false;
    p.death = DEATH.FELL;
  }
  if (p.grounded && !wasGrounded) ev.landed = true;

  // Visual rotation: half a turn per jump, snapped to a quarter turn on the ground.
  if (p.grounded) p.rotation = Math.round(p.rotation / (Math.PI / 2)) * (Math.PI / 2);
  else p.rotation -= Math.PI / 26;

  p.tick++;
  if (p.alive && p.x >= level.finishX) p.finished = true;
  return ev;
}
