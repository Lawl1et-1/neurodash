/** Wires buttons, inputs, pointer and keyboard to the dashboard. */
import { C } from '../visualization/theme.js';

const $ = (id) => document.getElementById(id);
const JUMP_KEYS = new Set([' ', 'ArrowUp', 'w', 'W']);

export function bindControls(app) {
  const pb = app.playback;
  const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);

  // Modes and views.
  on('modeWatch', 'click', () => app.setMode('watch'));
  on('modePlay', 'click', () => app.setMode('play'));
  document.querySelectorAll('.view-switch button').forEach((b) => b.addEventListener('click', () => app.setView(b.dataset.view)));
  on('btnHelp', 'click', () => app.maybeShowIntro(true));
  on('btnDemo', 'click', () => app.loadDemo());
  on('optList', 'change', (e) => app.setListVisible(e.target.checked));
  on('optAllNets', 'change', () => { app.lastDrawnKey = ''; app.renderNetKey(); });
  on('optLegend', 'change', (e) => app.setPref('legend', e.target.checked));
  on('optHelpText', 'change', (e) => app.setPref('help', e.target.checked));
  // Close the File / Options menus when clicking elsewhere.
  document.addEventListener('click', (e) => {
    for (const d of document.querySelectorAll('details.menu[open]')) if (!d.contains(e.target)) d.open = false;
  });

  // Evolution.
  on('btnStart', 'click', () => app.start());
  on('btnStep', 'click', () => app.stepGeneration());
  on('btnRestart', 'click', () => app.newRun());
  for (const id of ['pPop', 'pRate', 'pStrength', 'pCross']) on(id, 'change', () => app.ga.setParams(app.paramsFromUI()));

  // Viewer subject.
  on('btnWatchBest', 'click', () => { $('optFollow').checked = true; app.watchBest(); });
  on('btnWatchRandom', 'click', () => app.watchRandom());
  on('btnWatchChampion', 'click', () => app.watchChampion());
  on('btnPrevGen', 'click', () => app.watchGenOffset(-1));
  on('btnNextGen', 'click', () => app.watchGenOffset(1));
  on('optFollow', 'change', (e) => { if (e.target.checked) app.watchBest(); });

  // Timeline.
  on('tlPlay', 'click', () => { if (pb.atEnd) app.restartPlayback(true); else pb.playing = !pb.playing; });
  on('tlStart', 'click', () => app.restartPlayback(false));
  on('tlBack', 'click', () => { pb.playing = false; app.seekTo(pb.index - 1); });
  on('tlFwd', 'click', () => { pb.playing = false; app.seekTo(pb.index + 1); });
  on('tlPrevJump', 'click', () => app.seekJump(-1));
  on('tlNextJump', 'click', () => app.seekJump(1));
  on('tlSlower', 'click', () => pb.slower());
  on('tlFaster', 'click', () => pb.faster());
  on('tlScrub', 'input', (e) => { pb.playing = false; app.seekTo(+e.target.value); });

  // Play mode input: hold to jump (same rule the AI follows).
  const setHeld = (v) => { if (app.mode === 'play' && app.play) { if (v) app.play.press(); else app.play.release(); } };
  for (const id of ['humanCanvas', 'aiCanvas']) {
    const cv = $(id);
    cv.addEventListener('pointerdown', (e) => { if (app.mode === 'play') { e.preventDefault(); cv.setPointerCapture?.(e.pointerId); setHeld(true); } });
    cv.addEventListener('pointerup', () => setHeld(false));
    cv.addEventListener('pointercancel', () => setHeld(false));
  }
  on('plRestart', 'click', () => app.restartPlay());
  window.addEventListener('blur', () => setHeld(false));
  window.addEventListener('keyup', (e) => { if (JUMP_KEYS.has(e.key)) setHeld(false); });

  // Graph.
  const legend = () => {
    const items = app.graph.mode === 'distance'
      ? [['Best distance', C.best], ['Average distance', C.avg]]
      : [['Best', C.best], ['Average', C.avg], ['Worst', C.worst]];
    $('graphLegend').innerHTML = items.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('');
  };
  const setMode = (m) => {
    app.graph.mode = m;
    $('gFit').classList.toggle('on', m === 'fitness');
    $('gDist').classList.toggle('on', m === 'distance');
    legend();
    app.graph.draw();
  };
  on('gFit', 'click', () => setMode('fitness'));
  on('gDist', 'click', () => setMode('distance'));
  legend();

  // Files.
  on('btnSave', 'click', () => app.saveNow());
  on('btnExportRun', 'click', () => app.exportRun().catch((e) => app.toast(e.message)));
  on('fileImportRun', 'change', (e) => { const f = e.target.files[0]; if (f) app.importRun(f).catch((err) => app.toast(`Import failed: ${err.message}`)); e.target.value = ''; });
  on('btnExportBrain', 'click', () => app.exportBrain());
  on('fileLoadBrain', 'change', (e) => { const f = e.target.files[0]; if (f) app.loadBrain(f); e.target.value = ''; });

  // Keyboard.
  window.addEventListener('keydown', (e) => {
    if ((e.target instanceof Element && e.target.matches('input, select, textarea')) || $('intro').open) return;
    const k = e.key;
    if (app.mode === 'play') {
      if (JUMP_KEYS.has(k)) { e.preventDefault(); if (!e.repeat) setHeld(true); }
      else if (k === 'r' || k === 'R') app.restartPlay();
      return;
    }
    if (k === ' ') { e.preventDefault(); $('tlPlay').click(); }
    else if (k === 'ArrowLeft') { pb.playing = false; app.seekTo(pb.index - 1); }
    else if (k === 'ArrowRight') { pb.playing = false; app.seekTo(pb.index + 1); }
    else if (k === '[') app.seekJump(-1);
    else if (k === ']') app.seekJump(1);
    else if (k === '+' || k === '=') pb.faster();
    else if (k === '-') pb.slower();
    else if (k === 'Home') app.restartPlayback(false);
  });
}
