import test from 'node:test';
import assert from 'node:assert/strict';
import { NT, NEURON_TYPES, neuronFires, isPositive, typeObjectName } from '../src/ai/neuron.js';
import { TILE } from '../src/game/constants.js';
import { Brain } from '../src/ai/brain.js';
import { Level } from '../src/game/level.js';

// Expected truth table: rows = neuron type, columns = [air, block, spike].
const TABLE = {
  GREEN_SPIKE: [false, false, true],
  GREEN_BLOCK: [false, true, false],
  GREEN_AIR:   [true, false, false],
  RED_SPIKE:   [true, true, false],
  RED_BLOCK:   [true, false, true],
  RED_AIR:     [false, true, true],
};
const TILES = [TILE.AIR, TILE.BLOCK, TILE.SPIKE];

test('there are exactly six distinct neuron types', () => {
  assert.equal(NEURON_TYPES.length, 6);
  assert.equal(new Set(NEURON_TYPES).size, 6);
  const behaviours = NEURON_TYPES.map((_, t) => TILES.map((tile) => neuronFires(t, tile)).join());
  assert.equal(new Set(behaviours).size, 6, 'each type must have a distinct truth table');
});

for (const name of NEURON_TYPES) {
  test(`${name} fires exactly on its own condition`, () => {
    TILES.forEach((tile, i) => {
      assert.equal(neuronFires(NT[name], tile), TABLE[name][i], `${name} on ${['air', 'block', 'spike'][i]}`);
    });
  });
}

test('green spike neuron is OFF on a block and on air (never "any object")', () => {
  assert.equal(neuronFires(NT.GREEN_SPIKE, TILE.BLOCK), false);
  assert.equal(neuronFires(NT.GREEN_SPIKE, TILE.AIR), false);
  assert.equal(neuronFires(NT.GREEN_BLOCK, TILE.SPIKE), false);
  assert.equal(neuronFires(NT.RED_SPIKE, TILE.BLOCK), true);
  assert.equal(neuronFires(NT.RED_BLOCK, TILE.SPIKE), true);
});

test('polarity and object are derived from the single type attribute', () => {
  assert.deepEqual(NEURON_TYPES.map((_, t) => isPositive(t)), [true, true, true, false, false, false]);
  assert.deepEqual(NEURON_TYPES.map((_, t) => typeObjectName(t)), ['spike', 'block', 'air', 'spike', 'block', 'air']);
});

test('neurons read cells relative to the player, networks are AND, brain is OR', () => {
  const L = new Level('t', 20);
  L.set(5, 0, TILE.SPIKE);   // spike at (5,0)
  L.set(7, 0, TILE.BLOCK);   // block at (7,0)
  const net = { neurons: [{ type: NT.GREEN_SPIKE, dx: 2, dy: 0 }, { type: NT.GREEN_BLOCK, dx: 4, dy: 0 }] };
  const b = new Brain({ networks: [net] });
  assert.equal(b.wantsJump(L, 3, 0), true);    // both conditions hold from cell 3
  assert.equal(b.wantsJump(L, 4, 0), false);   // shifted: neither holds
  const half = new Brain({ networks: [{ neurons: [net.neurons[0], { type: NT.RED_BLOCK, dx: 4, dy: 0 }] }] });
  assert.equal(half.wantsJump(L, 3, 0), false); // AND fails on the red neuron
  const or = new Brain({ networks: [{ neurons: [{ type: NT.GREEN_AIR, dx: 0, dy: 5 }] }, net] });
  assert.equal(or.firingNetwork(L, 4, 0), 0);  // first network active (air above)
  assert.equal(new Brain({ networks: [] }).wantsJump(L, 3, 0), false);
});
