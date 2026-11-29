import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaySession } from '../src/game/play_session.js';
import { getLevel } from '../src/game/levels.js';
import { replayTimeline } from '../src/evolution/evaluator.js';
import { solveLevel } from '../cli/verify_level.js';

test('human play uses exactly the same physics as the AI simulation', () => {
  const level = getLevel('gauntlet');
  const { jumps } = solveLevel(level);           // a winning input sequence
  const set = new Set(jumps);
  const s = new PlaySession(level);
  while (s.alive) { s.held = set.has(s.p.tick); s.tick(); }
  assert.equal(s.p.finished, true);
  assert.deepEqual(s.jumpTicks, jumps);
  const ai = replayTimeline(jumps, level);
  assert.equal(ai.completed, true);
  assert.equal(s.p.tick, ai.ticks);
});

test('a player who never jumps dies at the first spike, then can restart', () => {
  const s = new PlaySession(getLevel('gauntlet'));
  while (s.alive) s.tick();
  assert.equal(s.p.alive, false);
  assert.ok(s.progress > 0 && s.progress < 0.1);
  s.reset();
  assert.equal(s.attempts, 2);
  assert.equal(s.alive, true);
});
