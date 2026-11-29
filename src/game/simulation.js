/**
 * Headless simulation of one run. Rendering is never involved: the renderer
 * only reads the frames this module can optionally record.
 *
 * Two controllers drive the same physics:
 *  - brainController: the evolved brain decides each tick (training).
 *  - timelineController: jumps are replayed from a stored list of ticks
 *    (archive replay). Because physics is deterministic, replaying the jump
 *    timeline reproduces the run exactly.
 */
import { createPlayer, playerCell } from './player.js';
import { stepPlayer } from './physics.js';
import { SPEED, START_X, DEATH } from './constants.js';

export function maxTicksFor(level) {
  return Math.ceil((level.finishX - START_X) / SPEED) + 600;
}

/** Controller backed by a Brain. Also reports which network fired. */
export function brainController(brain, level) {
  return (p) => {
    const { cx, cy } = playerCell(p);
    const firing = brain.firingNetwork(level, cx, cy);
    return firing;     // -1 = no jump, otherwise the network index
  };
}

/** Controller replaying a sorted list of jump ticks. */
export function timelineController(jumpTicks) {
  const set = new Set(jumpTicks);
  return (p) => (set.has(p.tick) ? 0 : -1);
}

/**
 * Run until death, completion or the tick cap.
 * @param {Level} level
 * @param {(p)=>number} controller  returns firing network index or -1
 * @param {{record?: boolean}} opts record per-frame states for replays
 */
export function simulate(level, controller, opts = {}) {
  const p = createPlayer();
  const cap = maxTicksFor(level);
  const jumpTicks = [];
  const jumpNets = [];
  // frames[t] = state at the START of tick t, plus the decision taken from
  // exactly that state (what the brain sensed) and whether a jump executed.
  const frames = opts.record ? [] : null;
  let maxX = p.x;
  let landedPrev = false;

  while (p.alive && !p.finished) {
    if (p.tick >= cap) { p.alive = false; p.death = DEATH.TIMEOUT; break; }
    const firing = controller(p);
    const tick = p.tick;
    const frame = frames ? snapshot(p, firing, landedPrev) : null;
    const ev = stepPlayer(p, firing >= 0, level);
    if (frame) { frame.jumped = ev.jumped; frames.push(frame); }
    landedPrev = ev.landed;
    if (ev.jumped) { jumpTicks.push(tick); jumpNets.push(firing); }
    if (p.x > maxX) maxX = p.x;
  }
  if (frames) { const f = snapshot(p, -1, landedPrev); f.jumped = false; frames.push(f); }

  return {
    startX: START_X,
    maxX,
    ticks: p.tick,
    jumps: p.jumps,
    completed: p.finished,
    deathCause: p.finished ? DEATH.NONE : p.death,
    deathX: p.x,
    deathY: p.y,
    jumpTicks,
    jumpNets,
    frames,
  };
}

function snapshot(p, firing, landed) {
  const { cx, cy } = playerCell(p);
  return {
    tick: p.tick, x: p.x, y: p.y, vy: p.vy, grounded: p.grounded,
    rotation: p.rotation, alive: p.alive, finished: p.finished, death: p.death,
    cx, cy, firing, jumped: false, landed,
  };
}
