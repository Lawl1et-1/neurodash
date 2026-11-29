/**
 * Inspection interface: generation archive table, lineage view and brain
 * comparison. Everything is read back from the archive (not from memory),
 * so what you inspect is exactly what was stored.
 */
import { DEATH_NAMES } from '../game/constants.js';
import { countNeurons } from '../ai/brain.js';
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
    this.gen = 0;
    this.rows = [];
    this.sortKey = 'rank';
    this.sortAsc = true;
    this.page = 0;
    this.selected = null;
    this.bind();
  }

  bind() {
    document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => this.showTab(b.dataset.tab)));
    $('genSlider').addEventListener('input', (e) => this.loadGen(+e.target.value));
    $('genNumber').addEventListener('change', (e) => this.loadGen(+e.target.value));
    $('pageSize').addEventListener('change', () => { this.page = 0; this.renderTable(); });
    $('pgPrev').addEventListener('click', () => { this.page = Math.max(0, this.page - 1); this.renderTable(); });
    $('pgNext').addEventListener('click', () => { this.page++; this.renderTable(); });
    document.querySelectorAll('#indTable th').forEach((th) => th.addEventListener('click', () => {
      const k = th.dataset.k;
      if (this.sortKey === k) this.sortAsc = !this.sortAsc; else { this.sortKey = k; this.sortAsc = k === 'rank' || k === 'id'; }
      this.renderTable();
    }));
    $('indTable').querySelector('tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const rec = this.rows.find((r) => r.rec.id === +tr.dataset.id)?.rec;
      if (rec) this.select(rec, true);
    });
    $('genWatchBest').addEventListener('click', () => this.watchFromGen('best'));
    $('genWatchRandom').addEventListener('click', () => this.watchFromGen('random'));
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

  /** Called when the archive grows. */
  setMaxGen(max, follow) {
    const s = $('genSlider');
    s.max = Math.max(0, max);
    $('genNumber').max = Math.max(0, max);
    if (follow && max >= 0 && document.getElementById('tab-archive').classList.contains('on')) this.loadGen(max);
  }

  async loadGen(gen) {
    const archive = this.app.archive;
    if (!archive) return;
    gen = Math.max(0, Math.min(+$('genSlider').max, gen | 0));
    this.gen = gen;
    $('genSlider').value = gen;
    $('genNumber').value = gen;
    const recs = await archive.get(gen);
    if (!recs) { this.rows = []; this.renderTable(); return; }
    const order = recs.map((r, i) => i).sort((a, b) => recs[b].fitness - recs[a].fitness || a - b);
    const rank = new Array(recs.length);
    order.forEach((idx, k) => { rank[idx] = k + 1; });
    this.rows = recs.map((r, i) => ({
      rec: r,
      rank: rank[i], id: r.id, origin: r.origin, fitness: r.fitness, distance: r.components.distance,
      obstacles: r.components.obstacles, status: r.completed ? 1e9 : r.deathX, jumps: r.components.jumps,
      nets: r.genome.networks.length, neurons: countNeurons(r.genome), parents: r.parents.length, muts: r.mutations.length,
    }));
    const done = recs.filter((r) => r.completed).length;
    const best = recs[order[0]];
    $('genSummary').textContent = `${recs.length} individuals · best ${best.fitness.toFixed(1)} (#${best.id}) · ${done} completed`;
    this.renderTable();
  }

  renderTable() {
    const size = +$('pageSize').value;
    const k = this.sortKey, dir = this.sortAsc ? 1 : -1;
    const rows = [...this.rows].sort((a, b) => (a[k] - b[k]) * dir || a.rank - b.rank);
    const pages = Math.max(1, Math.ceil(rows.length / size));
    this.page = Math.min(this.page, pages - 1);
    const slice = rows.slice(this.page * size, (this.page + 1) * size);
    $('pgInfo').textContent = `${this.page + 1}/${pages}`;
    document.querySelectorAll('#indTable th').forEach((th) => {
      th.classList.toggle('sorted', th.dataset.k === k);
      th.classList.toggle('asc', th.dataset.k === k && this.sortAsc);
    });
    const sel = this.selected?.id;
    $('indTable').querySelector('tbody').innerHTML = slice.map((r) => {
      const rec = r.rec;
      return `<tr data-id="${rec.id}" class="${rec.id === sel ? 'sel' : ''}">` +
        `<td class="num">${r.rank}</td><td class="num">${rec.id}</td><td>${ORIGIN_NAMES[rec.origin]}</td>` +
        `<td class="num">${rec.fitness.toFixed(2)}</td><td class="num">${r.distance.toFixed(1)}</td><td class="num">${r.obstacles}</td>` +
        `<td class="${rec.completed ? 'st-done' : 'st-dead'}">${esc(statusText(rec))}</td><td class="num">${r.jumps}</td>` +
        `<td class="num">${r.nets}</td><td class="num">${r.neurons}</td><td>${rec.parents.join(', ') || '—'}</td><td class="num">${r.muts}</td><td class="watch">▶ watch</td></tr>`;
    }).join('') || '<tr><td colspan="13" class="muted">No archived generation yet. Start the evolution.</td></tr>';
  }

  /** Select a record: watch it in the dual viewer and make it the lineage root. */
  select(rec, watch = false) {
    this.selected = rec;
    this.renderTable();
    if (watch) this.app.watchRecord(rec, `generation ${rec.gen} · #${rec.id}`, null, { user: true });
    if (document.getElementById('tab-lineage').classList.contains('on')) this.renderLineage();
    $('lineageFor').textContent = `Ancestry of #${rec.id} (gen ${rec.gen})`;
  }

  /** Watch the best or a random individual of the generation shown in the table. */
  async watchFromGen(which) {
    const recs = await this.app.archive?.get(this.gen);
    if (!recs) return this.app.toast('No archived generation yet. Press Start.');
    const r = which === 'best' ? recs.reduce((a, b) => (b.fitness > a.fitness ? b : a)) : recs[Math.floor(Math.random() * recs.length)];
    this.select(r, false);
    this.app.watchRecord(r, `${which === 'best' ? 'best' : 'random individual'} of generation ${r.gen}`, recs, { user: true });
  }

  async renderLineage() {
    const el = $('lineage');
    const rec = this.selected;
    if (!rec || !this.app.archive) { el.innerHTML = '<p class="muted">Select an individual in the archive table (or watch one) to see its ancestors.</p>'; return; }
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
