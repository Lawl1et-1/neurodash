import test from 'node:test';
import assert from 'node:assert/strict';
import { explainNetworks, neuronWords, placeWords } from '../src/ai/network_explainer.js';
import { evaluateGenome } from '../src/evolution/evaluator.js';
import { getLevel } from '../src/game/levels.js';
import { NT } from '../src/ai/neuron.js';

test('positions and neurons read as plain words', () => {
  assert.equal(placeWords(2, 0), '2 ahead');
  assert.equal(placeWords(-1, 2), '1 behind, 2 up');
  assert.equal(placeWords(3, -1), '3 ahead, 1 down (ground level)');
  assert.equal(placeWords(0, 0), 'on the player');
  assert.equal(neuronWords({ type: NT.GREEN_SPIKE, dx: 1, dy: 0 }), 'a spike 1 ahead');
  assert.equal(neuronWords({ type: NT.RED_BLOCK, dx: 4, dy: -1 }), 'no block 4 ahead, 1 down (ground level)');
});

test('the key accounts for every jump, separates filler, and flags unused networks', () => {
  const level = getLevel('gauntlet');
  const genome = {
    networks: [
      // Spike right ahead, plus a filler condition (the sky 4 up is always empty).
      { neurons: [{ type: NT.GREEN_SPIKE, dx: 2, dy: 0 }, { type: NT.GREEN_AIR, dx: 0, dy: 4 }] },
      // Never true: a spike 3 cells below the ground.
      { neurons: [{ type: NT.GREEN_SPIKE, dx: 0, dy: -3 }] },
    ],
  };
  const run = evaluateGenome(genome, level, undefined, { record: true });
  const ex = explainNetworks(genome, level, run.frames);
  assert.equal(ex[0].jumps + ex[1].jumps, run.jumpTicks.length);
  assert.ok(ex[0].jumps > 0);
  assert.deepEqual(ex[0].deciding.map((d) => d.words), ['a spike 2 ahead']);
  assert.deepEqual(ex[0].filler.map((d) => d.words), ['empty 4 up']);
  assert.match(ex[0].summary, /^Jumps when a spike 2 ahead\./);
  assert.equal(ex[0].tag, 'spikes');
  assert.equal(ex[1].fires, 0);
  assert.equal(ex[1].tag, 'unused');
});
