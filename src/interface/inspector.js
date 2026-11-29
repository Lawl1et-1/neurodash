/**
 * Inspection interface: generation archive table, lineage view and brain
 * comparison. Everything is read back from the archive (not from memory),
 * so what you inspect is exactly what was stored.
 */
import { DEATH_NAMES } from '../game/constants.js';
import { ORIGIN, ORIGIN_NAMES } from '../evolution/population.js';
import { describeMutation } from '../evolution/mutation.js';
import { renderBrain } from '../visualization/brain_renderer.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function statusText(r) {
  return r.completed ? 'completed' : `died: ${DEATH_NAMES[r.deathCause]} @ x=${r.deathX.toFixed(1)}`;
}

export class Inspector {
  constructor(app) {
    this.app = app;
    this.gen = null;        // generation selected in the left list
    this.recs = null;       // its records (from the archive)
    this.rank = null;       // id -> rank by fitness
    this.selected = null;   // record selected in the right list
    this.lineageRoot = null; // individual whose family tree is shown
    this.token = 0;         // guards against out-of-order archive loads
    this.bind();
  }

  bind() {
    document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => this.showTab(b.dataset.tab)));

    const genList = $('genList'), modelList = $('modelList');
    genList.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-gen]');
      if (li) this.selectGen(+li.dataset.gen);
    });
    modelList.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-id]');
      if (li) this.pickModel(+li.dataset.id);
    });
    // Arrow keys move through either list; Enter / Space picks.
    for (const list of [genList, modelList]) {
      list.addEventListener('keydown', (e) => {
        if (!['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const items = [...list.querySelectorAll('li[tabindex]')];
        if (!items.length) return;
        let i = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') i = Math.min(items.length - 1, i + 1);
        else if (e.key === 'ArrowUp') i = Math.max(0, i - 1);
        else if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = items.length - 1;
        const li = items[Math.max(0, i)];
        li.focus();
        if (list === genList) this.selectGen(+li.dataset.gen);
        else this.pickModel(+li.dataset.id, { noScroll: true });
      });
    }
    $('genJump').addEventListener('change', (e) => {
      const n = parseInt(e.target.value, 10);
      if (Number.isFinite(n)) this.selectGen(n, { scroll: true });
    });
    $('genOrder').addEventListener('change', () => this.renderGenList({ scrollToSel: true }));
    $('modelSort').addEventListener('change', () => this.renderModelList());

    $('lineageDepth').addEventListener('change', () => this.renderLineage());
    $('lineageSkipElites').addEventListener('change', () => this.renderLineage());
    $('cmpGo').addEventListener('click', () => this.compare());
    $('cmpEarlyLate').addEventListener('click', () => {
      const last = this.app.ga.history.length - 1;
      $('cmpGenA').value = 0; $('cmpIdA').value = 'best';
      $('cmpGenB').value = Math.max(0, last); $('cmpIdB').value = 'best';
      this.compare();
    });
    $('cmpSelA').addEventListener('click', () => this.fillCompare('A'));
    $('cmpSelB').addEventListener('click', () => this.fillCompare('B'));
  }

  showTab(name) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${name}`));
    if (name === 'lineage') this.renderLineage();
    if (name === 'runs') this.app.renderRuns();
  }

  /** A different training was opened: forget the selection. */
  reset() {
    this.gen = null; this.recs = null; this.rank = null; this.selected = null; this.lineageRoot = null; this.token++;
    this.renderModelList();
    this.onHistoryChanged();
  }

  /**
   * A generation was added. The generation list grows, but the current
   * selection, the model list and the scroll positions never change.
   * Only when nothing is selected yet is the newest generation opened.
   */
  onHistoryChanged() {
    this.renderGenList();
    const n = this.app.ga?.history.length ?? 0;
    if (this.gen === null && n > 0) this.selectGen(n - 1);
  }

  renderGenList({ scrollToSel = false } = {}) {
    const list = $('genList');
    const h = this.app.ga?.history ?? [];
    $('genCount').textContent = h.length ? `(${h.length})` : '';
    $('genJump').max = Math.max(0, h.length - 1);
    if (!h.length) {
      list.innerHTML = '<li class="empty">No generation yet. Press Start, or <button type="button" class="link-btn" data-demo>load the demo run</button> to browse a finished training.</li>';
      list.querySelector('[data-demo]')?.addEventListener('click', () => this.app.loadDemo());
      return;
    }
    const keep = list.scrollTop;
    const firstDone = h.find((x) => x.completions > 0)?.gen;
    const watchedGen = this.app.playback?.subject?.record?.gen;
    const nObs = this.app.level.obstacles.length;
    const order = $('genOrder').value === 'asc' ? h : [...h].reverse();
    list.innerHTML = order.map((x) => {
      const cls = [x.gen === this.gen ? 'sel' : '', x.gen === watchedGen ? 'watching' : ''].join(' ').trim();
      const done = x.completions > 0;
      return `<li data-gen="${x.gen}" tabindex="0" role="option" aria-selected="${x.gen === this.gen}" class="${cls}">` +
        `<span class="g-n">Gen ${x.gen}</span><span class="g-b">best ${x.best.toFixed(1)}</span>` +
        `<span class="g-d ${done ? 'done' : ''}">${done ? `${x.completions} finished${x.gen === firstDone ? ' (first)' : ''}` : `${x.bestObstacles}/${nObs} obstacles`}</span></li>`;
    }).join('');
    list.scrollTop = keep;
    if (scrollToSel) this.scrollIntoList(list, list.querySelector('li.sel'));
  }

  /** Select a generation in the left list and load its models on the right. */
  async selectGen(gen, { scroll = false } = {}) {
    const archive = this.app.archive;
    const n = this.app.ga?.history.length ?? 0;
    if (!archive || n === 0) return;
    gen = Math.max(0, Math.min(n - 1, gen | 0));
    const token = ++this.token;
    this.gen = gen;
    for (const li of $('genList').querySelectorAll('li[data-gen]')) {
      const on = +li.dataset.gen === gen;
      li.classList.toggle('sel', on);
      li.setAttribute('aria-selected', on);
    }
    if (scroll) this.scrollIntoList($('genList'), $('genList').querySelector('li.sel'));
    $('modelTitle').textContent = `Models of generation ${gen}`;
    $('genSummary').textContent = 'Loading…';
    const recs = await archive.get(gen);
    if (token !== this.token) return;        // a newer selection won: drop this result
    if (!recs) {
      this.recs = null;
      $('genSummary').textContent = 'This generation is not in the archive.';
      this.renderModelList();
      return;
    }
    this.recs = recs;
    const order = recs.map((r, i) => i).sort((a, b) => recs[b].fitness - recs[a].fitness || a - b);
    this.rank = new Map(order.map((idx, k) => [recs[idx].id, k + 1]));
    const done = recs.filter((r) => r.completed).length;
    const best = recs[order[0]];
    $('genSummary').textContent = `${recs.length} models · best ${best.fitness.toFixed(1)} (id ${best.id}) · ${done} finished the level`;
    this.renderModelList();
  }

  renderModelList() {
    const list = $('modelList');
    if (!this.recs) {
      list.innerHTML = `<li class="empty">${this.gen === null ? 'Pick a generation on the left.' : 'No models.'}</li>`;
      if (this.gen === null) { $('modelTitle').textContent = 'Models'; $('genSummary').textContent = ''; }
      return;
    }
    const sort = $('modelSort').value;
    const rows = [...this.recs];
    const rk = (r) => this.rank.get(r.id);
    if (sort === 'rank') rows.sort((a, b) => rk(a) - rk(b));
    else if (sort === 'worst') rows.sort((a, b) => rk(b) - rk(a));
    else if (sort === 'id') rows.sort((a, b) => a.id - b.id);
    else if (sort === 'finished') rows.sort((a, b) => (b.completed - a.completed) || rk(a) - rk(b));
    const n = this.app.level.obstacles.length;
    const head = '<li class="m-head" aria-hidden="true"><span>rank</span><span>id</span><span class="m-f">fitness</span><span>obstacles · result</span><span>origin</span></li>';
    list.innerHTML = head + rows.map((r) => `<li data-id="${r.id}" tabindex="0" role="option" aria-selected="false" title="Watch id ${r.id}">` +
      `<span class="m-r">#${rk(r)}</span><span class="m-id">id ${r.id}</span><span class="m-f">${r.fitness.toFixed(1)}</span>` +
      `<span class="m-s ${r.completed ? 'done' : ''}">${r.completed ? 'finished' : `${r.components.obstacles}/${n} · ${esc(DEATH_NAMES[r.deathCause])} at ${(r.components.progression * 100).toFixed(0)}%`}</span>` +
      `<span class="m-o">${ORIGIN_NAMES[r.origin]}</span></li>`).join('');
    list.scrollTop = 0;
    this.markModels(true);
  }

  /** Highlight the selected and the watched model without re-rendering. */
  markModels(scroll = false) {
    const watched = this.app.playback?.subject?.record?.id;
    const sel = this.selected?.id;
    let selLi = null;
    for (const li of $('modelList').querySelectorAll('li[data-id]')) {
      const id = +li.dataset.id;
      li.classList.toggle('sel', id === sel);
      li.classList.toggle('watching', id === watched && id !== sel);
      li.setAttribute('aria-selected', id === sel);
      if (id === sel) selLi = li;
    }
    const wg = this.app.playback?.subject?.record?.gen;
    for (const li of $('genList').querySelectorAll('li[data-gen]')) li.classList.toggle('watching', +li.dataset.gen === wg);
    if (scroll && selLi) this.scrollIntoList($('modelList'), selLi);
  }

  /** The user clicked a model: watch it. */
  pickModel(id, { noScroll = false } = {}) {
    const rec = this.recs?.find((r) => r.id === id);
    if (!rec) return;
    this.selected = rec;
    this.markModels();
    this.app.watchRecord(rec, `generation ${rec.gen} · rank #${this.rank.get(rec.id)} (id ${rec.id})`, this.recs, { user: true, fromPicker: true, noScroll });
  }

  /**
   * The user started watching something from elsewhere (gen ◀ ▶, champion,
   * family tree, compare): show it in the lists too.
   */
  async syncToRecord(rec) {
    this.selected = rec;
    if (this.gen !== rec.gen) await this.selectGen(rec.gen, { scroll: true });
    this.markModels(true);
  }

  /** Scroll only inside the list, never the page. */
  scrollIntoList(list, li) {
    if (!li) return;
    const top = li.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + li.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = Math.max(0, top - list.clientHeight / 2 + li.offsetHeight / 2);
    }
  }

  async renderLineage() {
    const el = $('lineage');
    const rec = this.lineageRoot;
    if (!rec || !this.app.archive) { el.innerHTML = '<p class="muted">Watch a model (pick one in &quot;Every generation&quot;) to see its ancestors.</p>'; return; }
    const depth = +$('lineageDepth').value;
    const collapse = $('lineageSkipElites').checked;
    const archive = this.app.archive;

    // Walk back, optionally skipping unchanged elite copies (they are identical brains).
    const levels = [[{ rec, child: null, skipped: 0 }]];
    for (let d = 0; d < depth; d++) {
      const next = [];
      for (const node of levels[d]) {
        for (const pid of node.rec.parents) {
          let p = await archive.individual(node.rec.gen - 1, pid);
          let skipped = 0;
          while (collapse && p && p.origin === ORIGIN.ELITE && p.mutations.length === 0 && p.parents.length === 1 && p.gen > 0) {
            const pp = await archive.individual(p.gen - 1, p.parents[0]);
            if (!pp) break;
            p = pp; skipped++;
          }
          if (p && !next.some((n) => n.rec.id === p.id)) next.push({ rec: p, child: node.rec, skipped });
        }
      }
      if (!next.length) break;
      levels.push(next);
    }

    el.innerHTML = '';
    levels.forEach((nodes, d) => {
      const col = document.createElement('div');
      col.className = 'lin-col';
      col.innerHTML = `<h4>${d === 0 ? 'Selected' : d === 1 ? 'Parents' : d === 2 ? 'Grandparents' : `${d} generations up`}</h4>`;
      for (const n of nodes) {
        const r = n.rec;
        const div = document.createElement('div');
        div.className = 'lin-node' + (d === 0 ? ' root' : '') + (this.app.playback.subject?.record?.id === r.id ? ' watching' : '');
        div.setAttribute('role', 'button');
        div.tabIndex = 0;
        div.title = 'Watch this individual';
        const delta = n.child ? n.child.fitness - r.fitness : null;
        const muts = r.mutations.length
          ? `<ul>${r.mutations.slice(0, 8).map((m) => `<li>${esc(describeMutation(m))}</li>`).join('')}${r.mutations.length > 8 ? `<li>… ${r.mutations.length - 8} more</li>` : ''}</ul>`
          : '';
        div.innerHTML =
          `<div class="ln-h"><span>#${r.id} · gen ${r.gen}</span><span>${r.fitness.toFixed(1)}</span></div>` +
          `<div class="ln-o">${ORIGIN_NAMES[r.origin]}${r.parents.length ? ` of ${r.parents.join(' × ')}` : ''} · ${r.genome.networks.length} nets · ${esc(statusText(r))}` +
          `${n.skipped ? ` · <b>${n.skipped}</b> unchanged elite cop${n.skipped > 1 ? 'ies' : 'y'} collapsed` : ''}` +
          `${delta != null ? ` · child <span class="${delta >= 0 ? 'delta-up' : 'delta-down'}">${delta >= 0 ? '+' : ''}${delta.toFixed(1)}</span>` : ''}</div>` +
          (r.mutations.length ? `<div class="ln-o">mutations from its parent:</div>${muts}` : r.origin === ORIGIN.CROSSOVER ? '<div class="ln-o">crossover only (no point mutation)</div>' : '') +
          '<div class="ln-w">▶ click to watch its run</div>';
        const go = () => {
          this.app.watchRecord(r, `generation ${r.gen} · #${r.id} (ancestor)`, null, { user: true, keepLineage: true });
          el.querySelectorAll('.lin-node').forEach((x) => x.classList.remove('watching'));
          div.classList.add('watching');
        };
        div.addEventListener('click', go);
        div.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
        col.appendChild(div);
      }
      el.appendChild(col);
    });
  }

  fillCompare(side) {
    const r = this.selected || this.app.playback.subject?.record;
    if (!r) return;
    $(`cmpGen${side}`).value = r.gen;
    $(`cmpId${side}`).value = r.id;
  }

  async resolve(side) {
    const gen = +$(`cmpGen${side}`).value;
    const idv = $(`cmpId${side}`).value.trim();
    const recs = await this.app.archive?.get(gen);
    if (!recs) return null;
    if (!idv || idv === 'best') return recs.reduce((a, b) => (b.fitness > a.fitness ? b : a));
    return recs.find((r) => r.id === +idv) || null;
  }

  async compare() {
    for (const side of ['A', 'B']) {
      const r = await this.resolve(side);
      const title = $(`cmpTitle${side}`), stats = $(`cmpStats${side}`), brain = $(`cmpBrain${side}`);
      if (!r) { title.textContent = `${side}: not found`; stats.innerHTML = ''; brain.innerHTML = ''; continue; }
      title.textContent = `${side}: #${r.id} · generation ${r.gen} (${ORIGIN_NAMES[r.origin]})`;
      stats.innerHTML = `<span>fitness <b>${r.fitness.toFixed(1)}</b></span><span>distance <b>${r.components.distance.toFixed(1)}</b></span>` +
        `<span>obstacles <b>${r.components.obstacles}</b></span><span>jumps <b>${r.components.jumps}</b></span><span>${esc(statusText(r))}</span>` +
        `<button data-w="${side}">Watch</button>`;
      stats.querySelector('button').addEventListener('click', () => this.app.watchRecord(r, `generation ${r.gen} · #${r.id}`, null, { user: true }));
      renderBrain(brain, r.genome, null, { compact: false });
    }
  }
}
