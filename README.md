# NeuroDash

A Geometry Dash-inspired runner played by brains made of **spatial logical neurons**, evolved from scratch with a **genetic algorithm**. Nothing about the level is programmed into the AI: generation 0 is 1,000 random brains, and the ability to finish the level emerges from selection and mutation.

**Try it online: https://lawl1et-1.github.io/neurodash/**

Training is saved in the browser that ran it, so a fresh visit starts at generation 0. Click **Load demo run** to download a finished training instead: seed 1, 523 generations of 1,000 models, first finish at generation 522 (55 MB, stored in `demo/` as two parts). Every generation and every model can then be browsed and replayed.

No dependencies, no build step. Plain ES modules run in the browser (with Web Workers) and in Node (with worker_threads). To run it locally:

```powershell
node cli/serve.js 8080      # then open http://localhost:8080
```

```powershell
npm test                    # 24 tests
```

## How the AI works

**Neurons.** A neuron has exactly one `type` and a position `(dx, dy)` relative to the cell the player's centre is in. Polarity and object come from the type:

| type | ON when the cell… |
|---|---|
| `GREEN_SPIKE` | holds a spike |
| `GREEN_BLOCK` | holds a block |
| `GREEN_AIR` | is empty |
| `RED_SPIKE` | does **not** hold a spike (block or air) |
| `RED_BLOCK` | does **not** hold a block (spike or air) |
| `RED_AIR` | is **not** empty (spike or block) |

Each type tests only its own object. For example, `GREEN_SPIKE` stays OFF on a block. Unit tests check the full truth table.

**Networks and brains.** A network is an AND over its neurons. A brain is an OR over its networks. Whenever any network is active and the player is on the ground, the player jumps. The sensor grid covers dx −2…+8 and dy −3…+4 (`SENSOR_GRID` in `src/game/constants.js`).

**Evolution.** Each generation:

1. The whole population is evaluated headless, in parallel.
2. It is ranked by fitness.
3. The top 10 are copied unchanged (elitism, so the best is never lost).
4. Parents are picked by tournament.
5. 25% of children come from crossover: a union of networks taken from both parents.
6. Children are mutated.
7. 2% of each generation are fresh random brains, and exact duplicates are mutated again, to keep diversity.

Mutations change a neuron's position, change its type to any of the other five, add or remove neurons, and add, remove, duplicate or merge networks. Every mutation applied is logged.

**Fitness.** `distance + 5·obstacles + 100·progression + 0.002·survival_ticks + 1000·completed − 0.05·jumps`. Every component is archived separately. Distance dominates, so the only way to score higher is to get further. The small jump cost means "jump all the time" is never favoured.

**Determinism.** The physics uses a fixed 60 Hz timestep and no randomness. Evolution uses a seeded PRNG whose state is saved with the training. Seed 1 first completes the level at generation 522 both in the Node trainer and in the browser.

## Results (gauntlet, 28 obstacles, population 1000)

| seed | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| first completion (generation) | 522 | 553 | 247 | 221 | 508 |

Seed 1 trajectory (best fitness / obstacles passed): gen 0 → 66 / 3, gen 10 → 228 / 11, gen 50 → 406 / 17, gen 100 → 530 / 22, a plateau until gen ~400 → 587 / 25, then gen 522 → 1679 / 28 (completed).

`node cli/verify_level.js` proves each level can be completed by *some* brain: it searches the jump decisions a brain can express. It is a design check on the level and is never used by the AI.

## The interface

A short intro opens on the first visit. The **?** button in the top bar reopens it. Every panel has a one-line explanation, and the statistics tiles have tooltips.

### Two modes (top bar)

- **Watch the AI**: run evolution and replay any individual.
- **Play it yourself**: play the same level with the same physics and the same 60 Hz timestep as the AI.
  - **Controls:** hold <kbd>Space</kbd>, <kbd>↑</kbd> or <kbd>W</kbd>, or click/touch the game, to jump. A tap shorter than one frame still counts.
  - **Holding:** holding keeps jumping on every landing. This is the same rule the brains follow.
  - **Restart:** <kbd>R</kbd> restarts. After a crash the run restarts automatically, and the bar shows progress, best progress, obstacles passed, attempt number and jumps.

### Three view modes for the replay (Game / Mix / AI only)

- **Game**: only the rendered game, exactly what a human sees. Optionally shows the rest of the same generation as faint squares.
- **Mix**: the game and the AI view side by side. Optionally draws the brain's sensors in the game world.
- **AI only**: only what the brain senses:
  - the sensor grid around the player, with blocks, spikes and air;
  - every neuron, labelled with its six-way type (GS, GB, GA, RS, RB, RA) and filled when ON;
  - every network circle, lit when its AND holds, with a yellow ring on the frame whose network triggered the jump.

  There is no background, no particles and no camera. The drawing is a pure function of the sensed cells, the genome and the frame's decision.

In play mode, Mix and AI only show the sensor grid around *your* position. You can even try to play blind, like the AI.

### Network key and decluttering

Under the viewer, the **Network key** says in plain words what each network of the watched brain does in that run. For example: *Network 3 · gaps · 11 jumps: Jumps when empty 5 ahead AND no block 1 ahead, 1 down (ground level)…, used on: gaps 8 · spikes 2*.

- **Filler conditions:** neurons that are ON on at least 97% of frames ("the sky above is empty") are left out of the description, because they never decide anything.
- **What the key is based on:** obstacles are grouped into families (spikes, gaps, blocks & platforms, tunnels). The key is computed from the recorded run as a reading aid; the brain never uses it.

To keep the views readable:

- networks that never fire in the run are hidden from the Game and AI views (tick *unused networks* to show them);
- connection lines are drawn only for the network that is active at that frame;
- the sensor overlay in the game view is off by default.

The brain cards show the same description, and unused networks are greyed out.

### Other panels

- **Replay controls**: play, pause, frame step, jump-to-jump, speed 0.1×–32×, scrubber. Keys: Space, ←/→, [ ], +/−, Home.
- **Watch any individual of any generation**:
  - **In the Game view and AI view headers:** a *Generation* dropdown and a *Model* dropdown. Pick both and the run plays right there.
  - **Beside the viewer:** the same generation list and model list sit to the right of the game and AI views, so you can pick a generation, pick a model and watch it without scrolling. Hide them with the *generation list* checkbox.
  - **Every generation** tab: two lists. Pick a generation on the left (best fitness and how many finished are shown for each), then pick a model on the right (ranked by fitness, with obstacles passed, how it died and its origin). Arrow keys move through either list. Neither list moves on its own while training runs.
  - **Family tree** tab: click any ancestor card to watch its run.
  - **◀ gen / gen ▶**: next to the viewer, step through the best of each generation. **Best of gen N** jumps to the best model of the generation you are watching.

  Picking an individual turns off *follow latest*, so the choice stays on screen.
- **Evolution controls**: start, pause, resume, step one generation, restart. Population, mutation rate and strength, crossover, seed and level. *Slow mode* makes training wait for each replay, so playback speed sets the pace.
- **Statistics and graph**: generation, best/avg/worst fitness, max distance, completions, completion rate, diversity, brain size. Best/average/worst fitness per generation, or distance, with hover readout.
- **Brain and "why it jumped"**: every network as a stencil with live neuron states. Every jump listed with the network that fired and its neurons; click one to jump to that frame.
- **Family tree**: ancestors up to 12 generations back, with the exact mutations between each step.
- **Compare brains**: any two individuals from any generations side by side (preset: best of gen 0 vs latest best).

The layout is responsive. On narrow screens the views and panels stack, and nothing scrolls sideways except the wide tables.

## Archive and persistence

Every individual of every generation is stored with:

- id, generation, origin, parent ids and its mutation log
- the full genome
- the fitness and each of its components
- death cause and position
- the jump timeline (the ticks of each jump, plus the network that fired)

Each generation is one append-only binary blob (`src/storage/codec.js`), gzip-compressed. That is about 100 KB per 1,000 individuals, so 523 generations take ~54 MB.

Replays are re-simulated from the stored data and checked two ways: (a) from the jump timeline alone, and (b) by re-running the stored brain. Fitness, death position and decisions must match bit for bit. The viewer shows *replay verified ✓*, and the tests check this for every archived individual.

- **Browser:** IndexedDB. The GA state is checkpointed after every generation, and the last run reopens on reload. You can export or import a whole training as one `.ndtb` bundle (state + full archive), export a brain as JSON, or load a brain JSON to watch it play.
- **Node:** `runs/<run>/state.json.gz` + `runs/<run>/archive/gen_000123.ndga.gz`.

```powershell
node cli/train.js --run demo --gens 600 --seed 1 --until-complete
```

```powershell
node cli/train.js --run demo --resume --gens 100
```

```powershell
node cli/train.js --run demo --export demo.ndtb
```

Import `demo.ndtb` from the browser with **Import training**.

## Layout

```
src/game/           constants, physics, player, collision, level, levels, obstacles, simulation, play_session, camera
src/ai/             neuron (six types), neural_network (AND), brain (OR + per-cell cache), brain_generator
src/evolution/      genetic_algorithm, fitness, selection, mutation, crossover, population, evaluator,
                    trainer, rng, worker_pool + eval_worker (browser)
src/visualization/  game_renderer (Human POV), ai_pov_renderer (AI POV), brain_renderer, evolution_graphs, particles
src/interface/      dashboard, controls, statistics, inspector (archive, lineage, compare), playback
src/storage/        codec (binary archive + bundle), compression, stores (IndexedDB / fs / memory),
                    history (archive + lineage), save_system, load_system
cli/                train.js, node_pool.js, verify_level.js, serve.js
tests/              neurons, evolution, archive, play
```
