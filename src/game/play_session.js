/**
 * Human play: the same physics, level and fixed 60 Hz timestep as the AI.
 * The only difference is the input source - a held key / pointer instead of
 * a brain. Frames have the same shape as recorded AI frames, so the same
 * renderers draw both.
 */
import { createPlayer, playerCell } from './player.js';
import { stepPlayer } from './physics.js';
import { START_X, DEATH } from './constants.js';
import { maxTicksFor } from './simulation.js';

export class PlaySession {
  constructor(level) {
    this.level = level;
    this.attempts = 0;
    this.best = 0;          // best progress (0..1) over all attempts
    this.reset();
  }

  reset() {
    this.p = createPlayer();
    this.held = false;
    this.pressed = false;   // a tap shorter than one tick still counts once
    this.jumpTicks = [];
    this.events = { jumped: false, landed: false };
    this.deadFor = 0;
    this.attempts++;
    this.frame = this.snapshot(false, false);
  }

  get alive() { return this.p.alive && !this.p.finished; }
  get progress() { return Math.min(1, Math.max(0, (this.p.x - START_X) / (this.level.finishX - START_X))); }
  get obstacles() { return this.level.obstaclesPassed(this.p.x); }

  /** Input: key/pointer down and up. */
  press() { this.held = true; this.pressed = true; }
  release() { this.held = false; }

  /** Advance one tick with the current input. */
  tick() {
    if (!this.alive) { this.deadFor++; return this.events = { jumped: false, landed: false }; }
    if (this.p.tick >= maxTicksFor(this.level)) { this.p.alive = false; this.p.death = DEATH.TIMEOUT; }
    const t = this.p.tick;
    const want = this.held || this.pressed;
    this.pressed = false;
    const ev = stepPlayer(this.p, want, this.level);
    if (ev.jumped) this.jumpTicks.push(t);
    this.best = Math.max(this.best, this.progress);
    this.frame = this.snapshot(ev.jumped, ev.landed);
    this.events = ev;
    return ev;
  }

  snapshot(jumped, landed) {
    const p = this.p;
    const { cx, cy } = playerCell(p);
    return {
      tick: p.tick, x: p.x, y: p.y, vy: p.vy, grounded: p.grounded, rotation: p.rotation,
      alive: p.alive, finished: p.finished, death: p.death, cx, cy, firing: -1, jumped, landed,
    };
  }
}
