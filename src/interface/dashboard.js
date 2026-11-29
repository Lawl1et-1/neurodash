/**
 * Dashboard: owns the training loop, the replay viewer (Game / Mix / AI only
 * views), human play mode, the statistics, the graph and the inspector.
 * Training runs headless in Web Workers; only what is watched is rendered.
 */
import { GeneticAlgorithm, toRecord } from '../evolution/genetic_algorithm.js';
import { Trainer, localEvaluator } from '../evolution/trainer.js';
import { WorkerPool } from '../evolution/worker_pool.js';
import { IndexedDBStore } from '../storage/stores.js';
import { loadTraining, importBundle, parseBrain } from '../storage/load_system.js';
import { exportBundle, exportBrain, saveTraining } from '../storage/save_system.js';
import { Camera } from '../game/camera.js';
import { DEATH_NAMES } from '../game/constants.js';
import { PlaySession } from '../game/play_session.js';
import { NEURON_TYPES } from '../ai/neuron.js';
import { GameRenderer } from '../visualization/game_renderer.js';
import { AIPovRenderer } from '../visualization/ai_pov_renderer.js';
import { renderBrain } from '../visualization/brain_renderer.js';
import { EvolutionGraph } from '../visualization/evolution_graphs.js';
import { Particles } from '../visualization/particles.js';
import { netColor } from '../visualization/theme.js';
import { ORIGIN_NAMES } from '../evolution/population.js';
import { Playback, GhostLayer } from './playback.js';
import { renderStats } from './statistics.js';
import { Inspector } from './inspector.js';
import { bindControls } from './controls.js';

const $ = (id) => document.getElementById(id);
const LAST_RUN_KEY = 'neurodash:lastRun';
const INTRO_KEY = 'neurodash:introSeen';
const TICK_MS = 1000 / 60;

const VIEW_HELP = {
  watch: {
    game: 'Game: the level exactly as a human sees it.',
    mix: 'Mix: the game on the left, and on the right only what the brain senses at this frame.',
    ai: 'AI only: the sensor grid around the player, its neurons and its networks. This is all the AI ever "sees".',
  },
  play: {
    game: 'You are playing. Same physics and level as the AI.',
    mix: 'You are playing. The right side shows the sensor grid the AI would get at your position.',
    ai: 'Play blind, like the AI: you only get the sensor grid around you.',
  },
};

export class Dashboard {
  constructor() {
    this.store = new IndexedDBStore();
    this.human = new GameRenderer($('humanCanvas'));
    this.ai = new AIPovRenderer($('aiCanvas'));
    this.graph = new EvolutionGraph($('graph'), $('graphTip'));
    this.camera = new Camera();
    this.particles = new Particles();
    this.playback = new Playback();
    this.ghosts = new GhostLayer();
    this.inspector = new Inspector(this);
    this.running = false;
    this.busy = false;
    this.pool = null;
    this.replayWaiters = [];
    this.lastDrawnKey = '';
    this.mode = 'watch';
    this.view = 'mix';
    this.play = null;
    this.playAcc = 0;
    this.playback.onEnd = () => this.onReplayEnd();
  }

  async init() {
    try { this.pool = new WorkerPool(); } catch (e) { console.warn('Workers unavailable, evaluating on the main thread', e); }
    bindControls(this);
    const ro = new ResizeObserver(() => this.resize());
    for (const id of ['humanCanvas', 'aiCanvas', 'graph']) ro.observe($(id));
    this.setView(this.view);
    let showList = false;
    try { showList = localStorage.getItem('neurodash:sideList') === '1'; } catch { /* storage blocked */ }
    this.setListVisible(showList);
    for (const k of ['legend', 'help']) {
      let v = false;
      try { v = localStorage.getItem(`neurodash:${k}`) === '1'; } catch { /* storage blocked */ }
      this.setPref(k, v);
    }
    let loaded = false;
    try {
      const last = localStorage.getItem(LAST_RUN_KEY);
      const runs = await this.store.listRuns();
      const pick = runs.find((r) => r.runId === last) || runs[0];
      if (pick) loaded = await this.openRun(pick.runId);
    } catch (e) { console.warn('Could not restore previous training', e); }
    if (!loaded) this.newRun(true);
    this.maybeShowIntro();
    requestAnimationFrame((t) => this.loop(t));
  }

  maybeShowIntro(force = false) {
    let seen = false;
    try { seen = localStorage.getItem(INTRO_KEY) === '1'; } catch { /* storage blocked */ }
    if (seen && !force) return;
    const dlg = $('intro');
    if (dlg.open) return;
    dlg.showModal();
    dlg.addEventListener('close', () => {
      try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* ignore */ }
      if (dlg.returnValue === 'play') this.setMode('play');
      if (dlg.returnValue === 'demo') this.loadDemo();
    }, { once: true });
  }

  // ---------------------------------------------------------------- runs

  paramsFromUI() {
    return {
      populationSize: Math.max(20, +$('pPop').value | 0),
      mutationRate: +$('pRate').value,
      mutationStrength: Math.max(1, +$('pStrength').value | 0),
      crossoverRate: +$('pCross').value,
    };
  }

  newRun(quiet = false) {
    this.stop();
    const ga = new GeneticAlgorithm({ ...this.paramsFromUI(), seed: Math.max(1, +$('pSeed').value | 0), levelId: $('pLevel').value }).init();
    const runId = `run-${Date.now().toString(36)}`;
    this.attach(ga, runId, `seed ${ga.config.seed} · ${ga.level.id}`);
    $('saveStatus').textContent = 'new · not saved yet';
    this.watchRandomUnevaluated();
    if (!quiet) this.toast(`New training at generation 0: ${ga.config.populationSize} random brains. Press Start.`);
  }

  attach(ga, runId, name) {
    this.ga = ga;
    this.level = ga.level;
    this.runId = runId;
    this.runName = name;
    const evalFn = this.pool ? this.pool.evaluator(ga.level.id, ga.config.weights) : localEvaluator(ga.level, ga.config.weights);
    this.trainer = new Trainer({ ga, store: this.store, runId, name, evalFn });
    this.archive = this.trainer.archive;
    this.lastGen = null;
    $('runName').textContent = name;
    $('pPop').value = ga.config.populationSize;
    $('pRate').value = ga.config.mutationRate;
    $('pStrength').value = ga.config.mutationStrength;
    $('pCross').value = ga.config.crossoverRate;
    $('pSeed').value = ga.config.seed;
    $('pLevel').value = ga.level.id;
    try { localStorage.setItem(LAST_RUN_KEY, runId); } catch { /* storage may be blocked */ }
    this.graph.set(ga.history);
    this.inspector.reset();
    this.ghostGen = null;
    if (this.mode === 'play') this.play = new PlaySession(this.level);
    this.updateStats();
    this.updateTrainState();
  }

  async openRun(runId) {
    const loaded = await loadTraining(this.store, runId);
    if (!loaded) return false;
    this.stop();
    this.attach(loaded.ga, runId, loaded.meta.name);
    $('saveStatus').textContent = `restored · generation ${loaded.ga.generation}`;
    await this.watchBest();
    return true;
  }

  async renderRuns() {
    const runs = await this.store.listRuns();
    const tb = $('runsTable').querySelector('tbody');
    tb.innerHTML = runs.map((r) => `<tr><td>${r.name}${r.runId === this.runId ? ' <span class="badge ok">open</span>' : ''}</td><td>${r.levelId}</td>` +
      `<td class="num">${r.generation}</td><td class="num">${r.populationSize}</td><td class="num">${r.best?.toFixed?.(1) ?? '—'}</td>` +
      `<td>${r.completed ? 'yes' : 'no'}</td><td>${new Date(r.updated).toLocaleString()}</td>` +
      `<td><button data-open="${r.runId}">Load</button> <button data-del="${r.runId}" class="danger">Delete</button></td></tr>`).join('') ||
      '<tr><td colspan="8" class="muted">No saved training yet.</td></tr>';
    tb.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', async () => { await this.openRun(b.dataset.open); this.renderRuns(); }));
    tb.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Delete this training and its whole archive from this browser? This cannot be undone.')) return;
      await this.store.deleteRun(b.dataset.del);
      if (b.dataset.del === this.runId) this.newRun();
      this.renderRuns();
    }));
  }

  // ------------------------------------------------------------ training

  async start() {
    if (this.running) { this.stop(); return; }
    this.ga.setParams(this.paramsFromUI());
    this.running = true;
    this.updateTrainState();
    while (this.running) {
      if ($('optSync').checked && this.mode === 'watch') await this.waitReplay();
      if (!this.running) break;
      await this.stepGeneration();
      await new Promise((r) => setTimeout(r, 0));
    }
    this.updateTrainState();
  }

  stop() {
    this.running = false;
    this.updateTrainState();
    for (const w of this.replayWaiters) w();
    this.replayWaiters = [];
  }

  async stepGeneration() {
    if (this.busy) return;
    this.busy = true;
    this.updateTrainState();
    try {
      this.ga.setParams(this.paramsFromUI());
      const { stats, individuals } = await this.trainer.step();
      $('saveStatus').textContent = `auto-saved · gen ${stats.gen} archived (${(this.trainer.lastArchiveBytes / 1024).toFixed(0)} KB)`;
      $('statTiming').textContent = `${stats.evalMs} ms / generation`;
      this.lastGen = { gen: stats.gen, records: individuals.map(toRecord) };
      this.graph.set(this.ga.history);
      this.inspector.onHistoryChanged();
      const subj = this.playback.subject;
      if (this.mode === 'watch' && $('optFollow').checked && !subj?.custom && (!this.playback.playing || $('optSync').checked || !subj?.record)) this.watchBest();
    } catch (e) {
      console.error(e);
      this.toast(`Training error: ${e.message}`);
      this.running = false;
    } finally {
      this.busy = false;
      this.updateStats();
      this.updateTrainState();
    }
  }

  waitReplay() {
    if (!this.playback.subject || !this.playback.playing) return Promise.resolve();
    return new Promise((r) => this.replayWaiters.push(r));
  }

  onReplayEnd() {
    const waiters = this.replayWaiters; this.replayWaiters = [];
    waiters.forEach((w) => w());
    const latest = this.ga.history.length - 1;
    const subj = this.playback.subject;
    const rec = subj?.record;
    const behind = !rec || rec.gen < latest;
    if ($('optFollow').checked && latest >= 0 && !$('optSync').checked && behind && !subj?.custom) this.watchBest();
    else this.restartPlayback(true);
  }

  updateTrainState() {
    const el = $('trainState');
    const st = this.running ? 'running' : this.busy ? 'evaluating' : this.ga?.history.length ? 'paused' : 'idle';
    el.textContent = st;
    el.className = `pill ${this.running ? 'running' : st === 'paused' ? 'paused' : ''}`;
    $('btnStart').textContent = this.running ? 'Pause' : this.ga?.history.length ? 'Resume' : 'Start';
    $('btnStep').disabled = this.running || this.busy;
  }

  updateStats() {
    if (!this.ga) return;
    renderStats($('stats'), { ga: this.ga, watched: this.playback.subject, evaluating: this.busy });
  }

  // ------------------------------------------------------- modes / views

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    $('modeWatch').classList.toggle('on', mode === 'watch');
    $('modePlay').classList.toggle('on', mode === 'play');
    $('timeline').hidden = mode === 'play';
    $('subjectBar').hidden = mode === 'play';
    $('playbar').hidden = mode !== 'play';
    $('netKeyBox').hidden = mode === 'play' || !this.playback.explain;
    $('lblAllNets').hidden = mode === 'play';
    document.body.classList.toggle('playing', mode === 'play');
    $('stagePicker').hidden = mode === 'play';
    $('lblList').hidden = mode === 'play';
    if (mode === 'play') {
      this.playback.playing = false;
      this.play = new PlaySession(this.level);
      this.playAcc = 0;
      if (this.view === 'mix' && !this._viewChosenForPlay) this.setView('game');
      this.particles.clear(); this.human.resetTrail(); this.camera.snap();
      $('humanCanvas').focus?.();
      this.toast('Your turn: press Space, ↑, W or click the game to jump.');
    } else {
      this.play = null;
      this.restartPlayback(true);
    }
    this.setView(this.view);
    this.lastDrawnKey = '';
  }

  /** Optional page furniture: AI view legend, per-panel explanations. */
  setPref(k, on) {
    document.body.classList.toggle(`show-${k}`, on);
    const box = k === 'legend' ? $('optLegend') : $('optHelpText');
    if (box) box.checked = on;
    try { localStorage.setItem(`neurodash:${k}`, on ? '1' : '0'); } catch { /* storage blocked */ }
  }

  /** Show or hide the generation / model lists next to the viewer. */
  setListVisible(on) {
    $('optList').checked = on;
    $('stageMain').classList.toggle('no-list', !on);
    try { localStorage.setItem('neurodash:sideList', on ? '1' : '0'); } catch { /* storage blocked */ }
    if (on) this.inspector.markModels(true);
  }

  setView(view) {
    this.view = view;
    if (this.mode === 'play') this._viewChosenForPlay = true;
    $('views').className = `views ${view}`;
    document.querySelectorAll('.view-switch button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
    $('viewHelp').textContent = VIEW_HELP[this.mode][view];
    $('lblSensors').hidden = !(view === 'mix' && this.mode === 'watch');
    $('lblGhosts').hidden = view === 'ai' || this.mode === 'play';
    this.camera.snap();
    this.lastDrawnKey = '';
  }

  // ------------------------------------------------------------- viewing

  async latestRecords() {
    const g = this.ga.history.length - 1;
    if (g < 0) return null;
    if (this.lastGen?.gen === g) return this.lastGen.records;
    return this.archive.get(g);
  }

  async watchBest() {
    const recs = await this.latestRecords();
    if (!recs) return this.watchRandomUnevaluated();
    const best = recs.reduce((a, b) => (b.fitness > a.fitness ? b : a));
    this.watchRecord(best, `best of generation ${best.gen}`, recs);
  }

  async watchRandom() {
    const recs = await this.latestRecords();
    if (!recs) return this.watchRandomUnevaluated();
    const r = recs[Math.floor(Math.random() * recs.length)];
    this.watchRecord(r, `random individual of generation ${r.gen}`, recs, { user: true });
  }

  watchChampion() {
    const c = this.ga.champion;
    if (!c) return this.toast('No generation evaluated yet. Press Start.');
    this.watchRecord(c, `all-time champion (generation ${c.gen})`, null, { user: true });
  }

  /** The generation currently on screen (watched model, else the picked one, else the latest). */
  currentGen() {
    return this.playback.subject?.record?.gen ?? this.inspector.gen ?? this.ga.history.length - 1;
  }

  /** Watch the best model of the generation being watched. */
  async watchBestOfCurrent() {
    const g = this.currentGen();
    if (g < 0) return this.toast('No generation evaluated yet. Press Start.');
    const recs = this.lastGen?.gen === g ? this.lastGen.records : await this.archive.get(g);
    if (!recs) return this.toast('This generation is not in the archive.');
    const best = recs.reduce((a, b) => (b.fitness > a.fitness ? b : a));
    this.watchRecord(best, `best of generation ${g}`, recs, { user: true, noScroll: true });
  }

  /** Step to the best individual of the previous / next generation. */
  async watchGenOffset(d) {
    const cur = this.playback.subject?.record?.gen ?? this.ga.history.length - 1;
    const g = Math.max(0, Math.min(this.ga.history.length - 1, cur + d));
    const recs = await this.archive.get(g);
    if (!recs) return this.toast('No archived generation yet. Press Start.');
    const best = recs.reduce((a, b) => (b.fitness > a.fitness ? b : a));
    this.watchRecord(best, `best of generation ${g}`, recs, { user: true });
  }

  /** Before any evaluation: show a random generation-0 brain (evaluated on the fly). */
  watchRandomUnevaluated() {
    const pop = this.ga.population;
    const ind = pop[Math.floor(Math.random() * pop.length)];
    this.watch({ genome: ind.genome, label: `random gen ${ind.gen} brain (not evaluated yet)`, id: ind.id });
  }

  /**
   * Watch an archived individual. `opts.user` = the user picked it: stop
   * following the latest generation so the choice sticks, and bring the
   * viewer into view.
   */
  async watchRecord(rec, label, genRecords = null, opts = {}) {
    if (opts.user) {
      $('optFollow').checked = false;
      if (this.mode === 'play') this.setMode('watch');
      const stage = document.querySelector('.stage');
      if (!opts.noScroll && stage.getBoundingClientRect().top < -40) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    this.watch({ record: rec, genome: rec.genome, label, id: rec.id });
    const recs = genRecords || (this.lastGen?.gen === rec.gen ? this.lastGen.records : await this.archive.get(rec.gen));
    if (recs && this.ghostGen !== rec.gen) { this.ghosts.set(recs, this.level); this.ghostGen = rec.gen; }
    // Only choices the user made move the generation/model lists.
    if (opts.user && !opts.fromPicker) await this.inspector.syncToRecord(rec);
    else this.inspector.markModels();
    if (!opts.keepLineage && this.inspector.lineageRoot?.id !== rec.id) {
      this.inspector.lineageRoot = rec;
      $('lineageFor').textContent = `Ancestry of id ${rec.id} (generation ${rec.gen})`;
      if ($('tab-lineage').classList.contains('on')) this.inspector.renderLineage();
    }
  }

  watch(subject) {
    this.playback.load(subject, this.level, this.ga.config.weights);
    if (!subject.record) { this.ghosts.set([], this.level); this.ghostGen = null; }
    this.restartPlayback(this.mode === 'watch');
    this.renderSubject();
    this.renderJumpLog();
    this.renderNetKey();
    this.updateStats();
  }

  /** Networks to draw: by default only those that fire at least once in this run. */
  shownNets() {
    const ex = this.playback.explain;
    if (!ex || $('optAllNets').checked) return null;
    return new Set(ex.filter((e) => e.fires > 0).map((e) => e.index));
  }

  renderNetKey() {
    const ul = $('netKey');
    const ex = this.playback.explain;
    $('netKeyBox').hidden = !ex || this.mode === 'play';
    if (!ex) { ul.innerHTML = ''; return; }
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const jumpers = ex.filter((e) => e.jumps > 0).sort((a, b) => b.jumps - a.jumps || a.index - b.index);
    const quiet = ex.filter((e) => e.jumps === 0);
    const cond = (e) => e.deciding.length ? e.deciding.map((x) => x.words).join(' + ') : 'almost always';
    ul.innerHTML = jumpers.map((e) =>
      `<li data-net="${e.index}" style="--net:${netColor(e.index)}" title="${esc(e.summary)}${e.usedFor.length ? `&#10;Used on: ${esc(e.usedFor.join(', '))}` : ''}">` +
      `<span class="nk-dot"></span><b class="nk-name">Net ${e.index}</b><span class="nk-tag">${esc(e.tag)}</span>` +
      `<span class="nk-cond">jumps when ${esc(cond(e))}</span><span class="nk-n">${e.jumps}×</span></li>`).join('') +
      (quiet.length ? `<li class="nk-unused">${quiet.length} other network${quiet.length > 1 ? 's' : ''} (${quiet.map((e) => e.index).join(', ')}) never make it jump in this run${$('optAllNets').checked ? '' : ' and are hidden'}.</li>` : '') +
      (!jumpers.length ? '<li class="nk-unused">No network ever makes this brain jump.</li>' : '');
  }

  restartPlayback(play) {
    this.playback.seek(0);
    this.playback.playing = play;
    this.particles.clear();
    this.human.resetTrail();
    this.camera.snap();
    this.lastDrawnKey = '';
    $('tlScrub').max = Math.max(0, this.playback.frames.length - 1);
  }

  renderSubject() {
    const s = this.playback.subject;
    const run = this.playback.run;
    if (!s) { $('subjectInfo').textContent = 'No individual selected.'; return; }
    const r = s.record;
    const g = this.currentGen();
    $('btnWatchBest').textContent = g >= 0 ? `Best of gen ${g}` : 'Best of this gen';
    const v = this.playback.verify;
    const badge = v ? (v.ok ? '<span class="badge ok" title="Re-simulated from the stored jump timeline and from the stored brain: identical fitness, death position and decisions">replay verified ✓</span>'
      : '<span class="badge bad">replay mismatch</span>') : '';
    const status = run.completed ? '<span class="badge done">finished the level</span>' : `<span class="badge">died (${DEATH_NAMES[run.deathCause]}) at ${(run.components.progression * 100).toFixed(0)}%</span>`;
    $('subjectInfo').innerHTML = `Watching <b>${s.label}</b> · ${r ? `${ORIGIN_NAMES[r.origin]}${r.parents.length ? ` of ${r.parents.join(' × ')}` : ''} · ` : ''}` +
      `fitness <b>${run.fitness.toFixed(1)}</b> · obstacles <b>${run.components.obstacles}/${this.level.obstacles.length}</b> · ${run.jumpTicks.length} jumps ${status}${badge}`;
  }

  renderJumpLog() {
    const pb = this.playback;
    const ol = $('jumpLog');
    if (!pb.subject) { ol.innerHTML = ''; return; }
    const nets = pb.subject.genome.networks;
    const items = pb.frames.filter((f) => f.jumped).map((f) => {
      const net = nets[f.firing];
      const ns = net.neurons.map((n) => `${NEURON_TYPES[n.type]}(${n.dx},${n.dy})`).join(' ∧ ');
      return `<li data-tick="${f.tick}"><div class="jl-h"><span>t=${f.tick}</span><span>x=${f.x.toFixed(1)}</span>` +
        `<span class="jl-net" style="color:${netColor(f.firing)}">network ${f.firing}</span></div><div class="jl-n">${ns}</div></li>`;
    });
    ol.innerHTML = items.join('') || '<li class="muted">This brain never jumped.</li>';
    ol.querySelectorAll('li[data-tick]').forEach((li) => li.addEventListener('click', () => {
      this.playback.playing = false;
      this.seekTo(+li.dataset.tick);
    }));
  }

  seekTo(i) {
    const prev = this.playback.index;
    this.playback.seek(i);
    if (Math.abs(this.playback.index - prev) > 1) { this.particles.clear(); this.human.resetTrail(); this.camera.snap(); }
  }

  seekJump(dir) {
    const ticks = this.playback.jumpFrames();
    const cur = this.playback.index;
    const t = dir > 0 ? ticks.find((x) => x > cur) : [...ticks].reverse().find((x) => x < cur);
    if (t !== undefined) { this.playback.playing = false; this.seekTo(t); }
  }

  resize() {
    this.human.resize(); this.ai.resize(); this.graph.draw();
    this.lastDrawnKey = '';
  }

  // ---------------------------------------------------------- main loop

  loop(t) {
    const elapsed = this.lastT ? Math.min(100, t - this.lastT) : TICK_MS;
    this.lastT = t;
    const dt = elapsed / TICK_MS;
    if (this.mode === 'play') this.updatePlay(elapsed);
    else this.updateReplay(dt);
    this.particles.update(dt);
    this.draw(dt);
    requestAnimationFrame((tt) => this.loop(tt));
  }

  updateReplay(dt) {
    const pb = this.playback;
    const crossed = pb.advance(dt);
    if (!crossed) return;
    for (let i = crossed.from + 1; i <= crossed.to; i++) {
      const f = pb.frames[i];
      if (f.jumped) this.particles.jump(f.x, f.y);
      if (f.landed) this.particles.land(f.x, f.y);
      if (i === pb.frames.length - 1) {
        if (f.finished) this.particles.finish(f.x, f.y); else this.particles.death(f.x, f.y);
      }
    }
  }

  /** Human play: fixed 60 Hz ticks driven by real time. */
  updatePlay(ms) {
    const s = this.play;
    if (!s) return;
    this.playAcc += ms;
    while (this.playAcc >= TICK_MS) {
      this.playAcc -= TICK_MS;
      const wasAlive = s.alive;
      const ev = s.tick();
      const f = s.frame;
      if (ev.jumped) this.particles.jump(f.x, f.y);
      if (ev.landed) this.particles.land(f.x, f.y);
      if (wasAlive && !s.alive) {
        if (s.p.finished) this.particles.finish(f.x, f.y); else this.particles.death(f.x, f.y);
      }
      // Auto-restart: quickly after a death, after a pause on a win.
      if (!s.alive && s.deadFor >= (s.p.finished ? 240 : 55)) this.restartPlay();
    }
    $('plProgress').textContent = `${(s.progress * 100).toFixed(1)}%`;
    $('plBest').textContent = `${(s.best * 100).toFixed(1)}%`;
    $('plObstacles').textContent = `${s.obstacles} / ${this.level.obstacles.length}`;
    $('plAttempt').textContent = s.attempts;
    $('plJumps').textContent = s.jumpTicks.length;
  }

  restartPlay() {
    if (!this.play) return;
    const held = this.play.held;
    this.play.reset();
    this.play.held = held;
    this.particles.clear(); this.human.resetTrail(); this.camera.snap();
  }

  playBanner() {
    const s = this.play;
    if (!s) return null;
    if (s.p.finished) return { title: 'Level complete!', sub: `in ${s.jumpTicks.length} jumps · attempt ${s.attempts} · R to play again` };
    if (!s.alive) return { title: `${DEATH_NAMES[s.p.death] === 'fell' ? 'Fell' : 'Crashed'} at ${(s.progress * 100).toFixed(1)}%`, sub: 'restarting…' };
    if (s.p.tick < 90 && s.attempts === 1) return { title: 'Press Space or click to jump', sub: 'hold to keep jumping' };
    return null;
  }

  draw(dt) {
    const playing = this.mode === 'play' && this.play;
    const pb = this.playback;
    const f = playing ? this.play.frame : pb.frame;
    const humanVisible = this.view !== 'ai';
    // Mix keeps the original look: every network, every connection line, sensors in the game view.
    const classic = this.view === 'mix' && !playing;
    const aiVisible = this.view !== 'game';
    if (f) this.camera.follow(f.x, f.y, this.human.viewCells, Math.min(4, playing ? dt : pb.playing ? pb.speed * dt : 1));
    const brain = playing ? null : pb.brain;
    const detail = f && brain ? brain.detail(this.level, f.cx, f.cy) : null;

    if (humanVisible) {
      const ghosts = !playing && $('optGhosts').checked && pb.subject?.record ? this.ghosts.at(f ? f.tick : 0) : null;
      this.human.draw({
        level: this.level, frame: f, camera: this.camera, particles: this.particles,
        brain, detail, ghosts, showSensors: !playing && this.view === 'mix' && $('optSensors').checked,
        shownNets: classic ? null : this.shownNets(), allLinks: classic,
        banner: playing ? this.playBanner() : null,
      });
    }
    if (aiVisible) this.ai.draw(this.level, f, brain, { shownNets: playing || classic ? null : this.shownNets(), allLinks: classic });

    if (playing) return;

    // Timeline widgets.
    $('tlScrub').value = pb.index;
    $('tlTick').textContent = `frame ${f ? f.tick : 0} / ${Math.max(0, pb.frames.length - 1)}`;
    $('tlPlay').textContent = pb.playing ? 'Pause' : 'Play';
    $('tlSpeed').textContent = `${pb.speed}×`;

    // Brain panel: re-render only when the sensed cell or the decision changes.
    const key = f ? `${pb.subject?.id}|${f.cx}|${f.cy}|${f.jumped ? f.firing : -1}` : '';
    if (key !== this.lastDrawnKey) {
      this.lastDrawnKey = key;
      renderBrain($('brainPanel'), pb.subject?.genome, detail, { firing: f?.jumped ? f.firing : -1, compact: true, explain: pb.explain, hideUnused: !$('optAllNets').checked });
      for (const li of $('netKey').querySelectorAll('li[data-net]')) {
        const i = +li.dataset.net;
        li.classList.toggle('active', !!detail?.networks[i]?.active);
        li.classList.toggle('fired', !!(f?.jumped && f.firing === i));
      }
      $('jumpLog').querySelectorAll('li[data-tick]').forEach((li) => li.classList.toggle('cur', f && +li.dataset.tick === f.tick));
      if (f) $('brainNote').textContent = `frame ${f.tick} · cell (${f.cx}, ${f.cy})${f.jumped ? ` · jump fired by network ${f.firing}` : ''}`;
    }
  }

  // ------------------------------------------------------------ files

  async saveNow() {
    const meta = await saveTraining(this.store, this.runId, this.ga, this.runName);
    $('saveStatus').textContent = `saved · ${new Date(meta.updated).toLocaleTimeString()}`;
    this.toast('Training saved in this browser.');
  }

  async exportRun() {
    await this.saveNow();
    const bytes = await exportBundle(this.store, this.runId);
    download(new Blob([bytes], { type: 'application/octet-stream' }), `${this.runName.replace(/[^\w-]+/g, '_')}-gen${this.ga.generation}.ndtb`);
  }

  async importRun(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const id = await importBundle(this.store, bytes, `import-${Date.now().toString(36)}`);
    await this.openRun(id);
    this.toast(`Imported "${this.runName}" at generation ${this.ga.generation}.`);
  }

  exportBrain() {
    const s = this.playback.subject;
    if (!s) return this.toast('Watch an individual first.');
    const rec = s.record || { genome: s.genome };
    const json = JSON.stringify(exportBrain(rec), null, 2);
    download(new Blob([json], { type: 'application/json' }), `brain-${rec.gen ?? 'x'}-${rec.id ?? 'custom'}.json`);
  }

  async loadBrain(file) {
    try {
      const { genome, meta } = parseBrain(await file.text());
      if (this.mode === 'play') this.setMode('watch');
      $('optFollow').checked = false;
      this.watch({ genome, label: `loaded brain${meta.id ? ` #${meta.id}` : ''} (live re-simulation)`, id: meta.id ?? 'custom', custom: true });
      this.toast('Brain loaded: it is playing the level now.');
    } catch (e) { this.toast(`Could not load brain: ${e.message}`); }
  }

  toast(msg, { sticky = false } = {}) {
    const el = $('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(this._toastT);
    if (!sticky) this._toastT = setTimeout(() => { el.hidden = true; }, 3400);
  }

  /**
   * Download the pre-trained demo run that ships with the site (every
   * individual of all its generations), store it in this browser and open it.
   * Already imported? Just open it.
   */
  async loadDemo() {
    if (this._demoBusy) return;
    this._demoBusy = true;
    const btn = $('btnDemo');
    btn.disabled = true;
    try {
      const manifest = await (await fetch('demo/manifest.json', { cache: 'no-cache' })).json();
      const existing = (await this.store.listRuns()).find((r) => r.runId === manifest.runId);
      if (!existing || existing.generation < manifest.generations) {
        const total = manifest.bytes;
        const bytes = new Uint8Array(total);
        let got = 0;
        const mb = (n) => (n / 1e6).toFixed(0);
        for (const part of manifest.parts) {
          const res = await fetch(`demo/${part}`);
          if (!res.ok) throw new Error(`could not download ${part} (${res.status})`);
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes.set(value, got);
            got += value.length;
            this.toast(`Downloading the demo run… ${mb(got)} / ${mb(total)} MB`, { sticky: true });
          }
        }
        if (got !== total) throw new Error('download incomplete');
        this.stop();
        await importBundle(this.store, bytes, manifest.runId, {
          meta: { name: manifest.name },
          onProgress: (i, n) => { if (i % 25 === 0 || i === n) this.toast(`Saving generation ${i} / ${n} in this browser…`, { sticky: true }); },
        });
      }
      await this.openRun(manifest.runId);
      this.inspector.selectGen(manifest.firstFinish ?? this.ga.history.length - 1, { scroll: true });
      this.toast(`Demo run loaded: ${manifest.generations} generations of ${manifest.population} models. The first model finished the level in generation ${manifest.firstFinish}.`);
    } catch (e) {
      console.error(e);
      this.toast(`Could not load the demo run: ${e.message}`);
    } finally {
      this._demoBusy = false;
      btn.disabled = false;
    }
  }
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
