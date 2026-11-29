#!/usr/bin/env node
/**
 * Headless trainer. Runs the genuine evolutionary loop without rendering,
 * archives every individual of every generation and checkpoints after each
 * generation, so it can be stopped and resumed at any time.
 *
 *   node cli/train.js --run demo --gens 300 --pop 1000 --seed 1
 *   node cli/train.js --run demo --resume --gens 100      # continue
 *   node cli/train.js --run demo --export demo.ndtb       # bundle for the browser
 *
 * Options: --level gauntlet|tutorial  --workers N  --until-complete
 *          --mutation-rate R  --mutation-strength S  --out runs/
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { GeneticAlgorithm } from '../src/evolution/genetic_algorithm.js';
import { Trainer } from '../src/evolution/trainer.js';
import { FsStore } from '../src/storage/stores.js';
import { loadTraining } from '../src/storage/load_system.js';
import { exportBundle } from '../src/storage/save_system.js';
import { NodePool } from './node_pool.js';

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    a[k] = v;
  }
  return a;
}

const args = parseArgs(process.argv.slice(2));
const root = path.resolve(args.out || 'runs');
const runId = String(args.run || 'default');
const store = new FsStore(root);

if (args.export) {
  const bytes = await exportBundle(store, runId);
  fs.writeFileSync(args.export, bytes);
  console.log(`Exported ${runId} -> ${args.export} (${(bytes.length / 1e6).toFixed(2)} MB)`);
  process.exit(0);
}

let ga;
if (args.resume) {
  const loaded = await loadTraining(store, runId);
  if (!loaded) { console.error(`No saved run "${runId}" in ${root}`); process.exit(1); }
  ga = loaded.ga;
  console.log(`Resuming "${runId}" at generation ${ga.generation}`);
} else {
  if ((await store.loadState(runId)) && !args.force) {
    console.error(`Run "${runId}" already exists. Use --resume to continue or --force to overwrite.`);
    process.exit(1);
  }
  await store.deleteRun(runId);
  ga = new GeneticAlgorithm({
    levelId: args.level || 'gauntlet',
    seed: +(args.seed ?? 1),
    populationSize: +(args.pop ?? 1000),
    ...(args['mutation-rate'] ? { mutationRate: +args['mutation-rate'] } : {}),
    ...(args['mutation-strength'] ? { mutationStrength: +args['mutation-strength'] } : {}),
  }).init();
}

const workers = +(args.workers ?? Math.max(1, Math.min(8, os.cpus().length - 1)));
const pool = workers > 1 ? new NodePool(workers) : null;
const trainer = new Trainer({
  ga, store, runId, name: runId,
  evalFn: pool ? pool.evaluator(ga.level.id, ga.config.weights) : undefined,
});

const gens = +(args.gens ?? 200);
let firstCompletion = ga.history.find((h) => h.completions > 0)?.gen ?? null;
let stop = false;
process.on('SIGINT', () => { stop = true; console.log('\nStopping after this generation...'); });

console.log(`level=${ga.level.id} pop=${ga.config.populationSize} workers=${workers} seed=${ga.config.seed}`);
console.log('gen   best      avg     worst   maxDist  obs  done  divers  nets  ms');
for (let i = 0; i < gens && !stop; i++) {
  const { stats: s, totalMs } = await trainer.step();
  if (s.completions > 0 && firstCompletion === null) firstCompletion = s.gen;
  console.log(
    `${String(s.gen).padStart(4)} ${s.best.toFixed(1).padStart(8)} ${s.avg.toFixed(1).padStart(8)} ${s.worst.toFixed(1).padStart(8)}` +
    ` ${s.maxDistance.toFixed(1).padStart(7)} ${String(s.bestObstacles).padStart(4)} ${String(s.completions).padStart(5)}` +
    ` ${s.diversity.toFixed(2).padStart(7)} ${s.avgNetworks.toFixed(1).padStart(5)} ${Math.round(totalMs).toString().padStart(4)}`,
  );
  if (args['until-complete'] && s.completions > 0) break;
}
await trainer.save();
await pool?.close();
console.log(firstCompletion !== null ? `First completion at generation ${firstCompletion}.` : 'Level not completed yet.');
console.log(`Saved to ${path.join(root, runId)} (generation ${ga.generation} ready to evaluate).`);
