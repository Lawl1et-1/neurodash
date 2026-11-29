import test from 'node:test';
import assert from 'node:assert/strict';
import { GeneticAlgorithm } from '../src/evolution/genetic_algorithm.js';
import { localEvaluator } from '../src/evolution/trainer.js';
import { evaluateGenome } from '../src/evolution/evaluator.js';
import { mutateGenome, DEFAULT_MUTATION, MUT } from '../src/evolution/mutation.js';
import { randomGenome } from '../src/ai/brain_generator.js';
import { RNG } from '../src/evolution/rng.js';
import { SENSOR_GRID } from '../src/game/constants.js';
import { getLevel, LEVEL_IDS } from '../src/game/levels.js';
import { solveLevel } from '../cli/verify_level.js';

test('every level is completable by some brain-expressible policy', () => {
  for (const id of LEVEL_IDS) assert.ok(solveLevel(getLevel(id)).ok, id);
});

test('evaluation is deterministic', () => {
  const rng = new RNG(7);
  const level = getLevel('gauntlet');
  for (let i = 0; i < 50; i++) {
    const g = randomGenome(rng);
    const a = evaluateGenome(g, level), b = evaluateGenome(g, level);
    assert.equal(a.fitness, b.fitness);
    assert.deepEqual(a.jumpTicks, b.jumpTicks);
  }
});

test('mutations keep genomes valid and can reach all six types', () => {
  const rng = new RNG(3);
  const seenTypes = new Set();
  const seenOps = new Set();
  for (let i = 0; i < 2000; i++) {
    const g = randomGenome(rng);
    const log = mutateGenome(g, rng, { ...DEFAULT_MUTATION, rate: 0.3 });
    assert.ok(log.length >= 1);
    for (const m of log) { seenOps.add(m[0]); if (m[0] === MUT.TYPE) seenTypes.add(m[4]); }
    assert.ok(g.networks.length >= 1 && g.networks.length <= DEFAULT_MUTATION.maxNetworks);
    for (const net of g.networks) {
      assert.ok(net.neurons.length >= 1 && net.neurons.length <= DEFAULT_MUTATION.maxNeurons);
      for (const n of net.neurons) {
        assert.ok(n.type >= 0 && n.type < 6);
        assert.ok(n.dx >= SENSOR_GRID.minDx && n.dx <= SENSOR_GRID.maxDx);
        assert.ok(n.dy >= SENSOR_GRID.minDy && n.dy <= SENSOR_GRID.maxDy);
      }
    }
  }
  assert.equal(seenTypes.size, 6);
  assert.equal(seenOps.size, Object.keys(MUT).length);
});

test('elitism: best fitness never decreases, and evolution improves on random', async () => {
  const ga = new GeneticAlgorithm({ populationSize: 300, seed: 11 }).init();
  const ev = localEvaluator(ga.level, ga.config.weights);
  let prev = -Infinity;
  for (let g = 0; g < 25; g++) {
    await ga.evaluate(ev);
    const { stats } = ga.finishGeneration();
    assert.ok(stats.best >= prev, `gen ${g}: ${stats.best} < ${prev}`);
    prev = stats.best;
  }
  assert.ok(ga.history.at(-1).best > ga.history[0].best * 1.5, 'fitness should improve substantially');
});

test('saving and resuming continues the exact same evolution', async () => {
  const cfg = { populationSize: 200, seed: 5 };
  const a = new GeneticAlgorithm(cfg).init();
  const ev = localEvaluator(a.level, a.config.weights);
  for (let g = 0; g < 6; g++) { await a.evaluate(ev); a.finishGeneration(); }
  const b = GeneticAlgorithm.fromJSON(JSON.parse(JSON.stringify(a.toJSON())));
  for (let g = 0; g < 6; g++) {
    await a.evaluate(ev); const sa = a.finishGeneration().stats;
    await b.evaluate(ev); const sb = b.finishGeneration().stats;
    assert.deepEqual(sa, sb);
  }
});
