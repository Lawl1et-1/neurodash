import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { GeneticAlgorithm } from '../src/evolution/genetic_algorithm.js';
import { Trainer } from '../src/evolution/trainer.js';
import { replayTimeline, evaluateGenome } from '../src/evolution/evaluator.js';
import { encodeGeneration, decodeGeneration } from '../src/storage/codec.js';
import { toRecord } from '../src/evolution/genetic_algorithm.js';
import { MemoryStore, FsStore } from '../src/storage/stores.js';
import { GenerationArchive } from '../src/storage/history.js';
import { loadTraining, importBundle } from '../src/storage/load_system.js';
import { exportBundle } from '../src/storage/save_system.js';
import { Brain } from '../src/ai/brain.js';

async function trainSome(store, runId, gens = 8, pop = 150) {
  const ga = new GeneticAlgorithm({ populationSize: pop, seed: 21 }).init();
  const tr = new Trainer({ ga, store, runId, name: runId });
  for (let i = 0; i < gens; i++) await tr.step();
  return { ga, tr };
}

test('binary codec round-trips records exactly', async () => {
  const ga = new GeneticAlgorithm({ populationSize: 120, seed: 2 }).init();
  const { localEvaluator } = await import('../src/evolution/trainer.js');
  await ga.evaluate(localEvaluator(ga.level, ga.config.weights));
  ga.finishGeneration();
  await ga.evaluate(localEvaluator(ga.level, ga.config.weights));  // gen 1 has parents + mutations
  const { individuals } = ga.finishGeneration();
  const recs = individuals.map(toRecord);
  const { records } = decodeGeneration(encodeGeneration(1, recs, ga.level.checksum()));
  assert.equal(records.length, recs.length);
  for (let i = 0; i < recs.length; i++) {
    const a = recs[i], b = records[i];
    for (const k of ['id', 'gen', 'origin', 'fitness', 'deathCause', 'deathX', 'deathY', 'ticks', 'completed']) assert.equal(b[k], a[k], k);
    assert.deepEqual(b.parents, a.parents);
    assert.deepEqual(b.mutations, a.mutations);
    assert.deepEqual(b.genome, a.genome);
    assert.deepEqual(b.components, a.components);
    assert.deepEqual(b.jumpTicks, a.jumpTicks);
    assert.deepEqual(b.jumpNets, a.jumpNets);
  }
});

test('replaying ANY archived individual from its jump timeline reproduces fitness and death exactly', async () => {
  const store = new MemoryStore();
  const { ga, tr } = await trainSome(store, 'r');
  const archive = new GenerationArchive(store, 'r', ga.level.checksum());
  let n = 0;
  for (const gen of await archive.generations()) {
    archive.cache.clear(); // force decoding from stored bytes
    for (const rec of await archive.get(gen)) {
      const re = replayTimeline(rec.jumpTicks, ga.level, ga.config.weights);
      assert.equal(re.fitness, rec.fitness);
      assert.equal(re.deathX, rec.deathX);
      assert.equal(re.deathY, rec.deathY);
      assert.equal(re.deathCause, rec.deathCause);
      assert.deepEqual(re.components, rec.components);
      // The stored brain, re-simulated, makes the very same decisions.
      const rb = evaluateGenome(rec.genome, ga.level, ga.config.weights);
      assert.deepEqual(rb.jumpTicks, rec.jumpTicks);
      assert.deepEqual(rb.jumpNets, rec.jumpNets);
      n++;
    }
  }
  assert.equal(n, 8 * 150);
  void tr;
});

test('AI POV snapshot highlights exactly the network the simulation used for each jump', async () => {
  const store = new MemoryStore();
  const { ga } = await trainSome(store, 'pov', 10, 150);
  const archive = new GenerationArchive(store, 'pov', ga.level.checksum());
  const recs = await archive.get(9);
  const best = recs.reduce((a, b) => (b.fitness > a.fitness ? b : a));
  const run = evaluateGenome(best.genome, ga.level, ga.config.weights, { record: true });
  const brain = new Brain(best.genome);
  let jumps = 0;
  for (const f of run.frames) {
    const d = brain.detail(ga.level, f.cx, f.cy);       // pure function of the sensed cell
    const firstActive = d.networks.findIndex((n) => n.active);
    if (f.alive && !f.finished && f.tick < run.ticks) assert.equal(firstActive, f.firing);
    if (f.jumped) {
      jumps++;
      assert.ok(d.networks[f.firing].active);
      assert.ok(d.networks[f.firing].states.every(Boolean));
      assert.equal(best.jumpNets[jumps - 1], f.firing);
      assert.equal(best.jumpTicks[jumps - 1], f.tick);
    }
  }
  assert.equal(jumps, best.jumpTicks.length);
});

test('every individual of every generation is retrievable after a restart (filesystem)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neurodash-'));
  try {
    const { ga } = await trainSome(new FsStore(dir), 'disk', 5, 100);
    // "Restart": brand new store + archive objects reading from disk.
    const store2 = new FsStore(dir);
    const { ga: ga2 } = await loadTraining(store2, 'disk');
    assert.equal(ga2.generation, ga.generation);
    assert.deepEqual(ga2.history, ga.history);
    const archive = new GenerationArchive(store2, 'disk', ga2.level.checksum());
    assert.deepEqual(await archive.generations(), [0, 1, 2, 3, 4]);
    const ids = new Set();
    for (const g of await archive.generations()) for (const r of await archive.get(g)) ids.add(r.id);
    assert.equal(ids.size, 500);
    // Lineage: parents of a gen-4 individual are found in gen 3, and so on.
    const r4 = (await archive.get(4)).find((r) => r.parents.length === 2) || (await archive.get(4))[50];
    const tree = await archive.lineage(r4, 4);
    assert.equal(tree.parents.length, r4.parents.length);
    assert.equal(tree.parents[0].record.gen, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bundle export/import carries the training and the whole archive', async () => {
  const store = new MemoryStore();
  const { ga } = await trainSome(store, 'b', 4, 80);
  const bytes = await exportBundle(store, 'b');
  const other = new MemoryStore();
  const id = await importBundle(other, bytes, 'copy');
  const { ga: g2 } = await loadTraining(other, id);
  assert.equal(g2.generation, ga.generation);
  assert.deepEqual(await other.listGenerations('copy'), [0, 1, 2, 3]);
  const a1 = new GenerationArchive(store, 'b', ga.level.checksum());
  const a2 = new GenerationArchive(other, 'copy', ga.level.checksum());
  assert.deepEqual(await a2.get(3), await a1.get(3));
});
