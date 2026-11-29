/**
 * Playback model shared by the Human POV and the AI POV: one timeline of
 * recorded frames, play / pause / frame step / speed / seek.
 *
 * A replay is re-simulated from the archive: the stored brain is run with
 * frame recording on, and the result is checked against the stored jump
 * timeline (timeline-only re-simulation) and the stored fitness/death.
 */
import { Brain } from '../ai/brain.js';
import { evaluateGenome, replayTimeline } from '../evolution/evaluator.js';
import { createPlayer } from '../game/player.js';
import { stepPlayer } from '../game/physics.js';
import { explainNetworks } from '../ai/network_explainer.js';

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16, 32];

export class Playback {
  constructor() {
    this.frames = [];
    this.pos = 0;          // fractional frame index
    this.playing = false;
    this.speedIdx = 3;
    this.subject = null;   // {record?, genome, label}
    this.brain = null;
    this.run = null;
    this.verify = null;
    this.endHold = 0;
    this.onEnd = null;
  }

  get speed() { return SPEEDS[this.speedIdx]; }
  get index() { return Math.min(this.frames.length - 1, Math.floor(this.pos)); }
  get frame() { return this.frames[this.index] || null; }
  get atEnd() { return this.frames.length > 0 && this.index >= this.frames.length - 1; }

  /**
   * @param {{record?:object, genome:object, label?:string}} subject
   */
  load(subject, level, weights) {
    this.subject = subject;
    this.level = level;
    this.brain = new Brain(subject.genome);
    this.run = evaluateGenome(subject.genome, level, weights, { record: true });
    this.frames = this.run.frames;
    this.explain = explainNetworks(subject.genome, level, this.frames);
    this.pos = 0;
    this.endHold = 0;
    this.verify = null;
    const rec = subject.record;
    if (rec && rec.jumpTicks) {
      const tl = replayTimeline(rec.jumpTicks, level, weights);
      const sameTimeline = tl.fitness === rec.fitness && tl.deathX === rec.deathX && tl.deathY === rec.deathY && tl.deathCause === rec.deathCause;
      const sameBrain = this.run.fitness === rec.fitness && this.run.jumpTicks.length === rec.jumpTicks.length &&
        this.run.jumpTicks.every((t, i) => t === rec.jumpTicks[i]);
      this.verify = { ok: sameTimeline && sameBrain, sameTimeline, sameBrain };
    }
    return this.run;
  }

  seek(i) { this.pos = Math.max(0, Math.min(this.frames.length - 1, i)); this.endHold = 0; }
  step(d) { this.playing = false; this.seek(this.index + d); }
  faster() { this.speedIdx = Math.min(SPEEDS.length - 1, this.speedIdx + 1); }
  slower() { this.speedIdx = Math.max(0, this.speedIdx - 1); }

  /** Advance by `dt` display frames (1 = 1/60 s). Returns indices crossed. */
  advance(dt) {
    if (!this.playing || !this.frames.length) return null;
    const from = this.index;
    if (this.atEnd) {
      this.endHold += dt;
      if (this.endHold > 50) { const cb = this.onEnd; if (cb) cb(); else this.seek(0); }
      return null;
    }
    this.pos = Math.min(this.frames.length - 1, this.pos + dt * this.speed);
    return { from, to: this.index };
  }

  jumpFrames() { return this.frames.filter((f) => f.jumped).map((f) => f.tick); }
}

/**
 * Ghosts: the whole generation running at the same tick as the watched
 * individual, re-simulated from each archived jump timeline.
 */
export class GhostLayer {
  constructor() { this.records = []; this.players = []; this.tick = 0; this.level = null; }

  set(records, level) {
    this.records = records || [];
    this.level = level;
    this.sets = this.records.map((r) => new Set(r.jumpTicks));
    this.reset();
  }

  reset() { this.players = this.records.map(() => createPlayer()); this.tick = 0; }

  at(tick) {
    if (!this.level || !this.records.length) return null;
    if (tick < this.tick) this.reset();
    while (this.tick < tick) {
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        if (p.alive && !p.finished) stepPlayer(p, this.sets[i].has(p.tick), this.level);
      }
      this.tick++;
    }
    return this.players;
  }
}
