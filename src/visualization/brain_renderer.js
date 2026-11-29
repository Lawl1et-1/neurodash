/**
 * Brain inspector: one card per network with a stencil of its neurons on
 * the sensor grid (the player's cell outlined), the six-way type of every
 * neuron, and - when a frame snapshot is given - which neurons are ON and
 * whether the AND holds.
 */
import { SENSOR_GRID } from '../game/constants.js';
import { NEURON_TYPES, SHORT_NAMES, isPositive } from '../ai/neuron.js';
import { countNeurons } from '../ai/brain.js';
import { C, netColor } from './theme.js';

const CELL = 13;

function stencil(net, states, i) {
  const g = SENSOR_GRID;
  const cols = g.maxDx - g.minDx + 1, rows = g.maxDy - g.minDy + 1;
  const dpr = window.devicePixelRatio || 1;
  const cv = document.createElement('canvas');
  cv.width = cols * CELL * dpr; cv.height = rows * CELL * dpr;
  cv.style.width = `${cols * CELL}px`; cv.style.height = `${rows * CELL}px`;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#0d0e16';
  ctx.fillRect(0, 0, cols * CELL, rows * CELL);
  ctx.strokeStyle = C.grid;
  for (let x = 0; x <= cols; x++) { ctx.beginPath(); ctx.moveTo(x * CELL + 0.5, 0); ctx.lineTo(x * CELL + 0.5, rows * CELL); ctx.stroke(); }
  for (let y = 0; y <= rows; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL + 0.5); ctx.lineTo(cols * CELL, y * CELL + 0.5); ctx.stroke(); }
  const px = (0 - g.minDx) * CELL, py = (g.maxDy - 0) * CELL;
  ctx.fillStyle = 'rgba(255,59,59,0.35)';
  ctx.fillRect(px, py, CELL, CELL);
  ctx.strokeStyle = C.player; ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 0.75, py + 0.75, CELL - 1.5, CELL - 1.5);
  const count = new Map();
  net.neurons.forEach((n, k) => {
    const key = `${n.dx},${n.dy}`;
    const s = count.get(key) || 0; count.set(key, s + 1);
    const x = (n.dx - g.minDx) * CELL, y = (g.maxDy - n.dy) * CELL;
    const col = isPositive(n.type) ? C.green : C.red;
    const on = states ? states[k] : true;
    const inset = 2 + Math.min(s, 2);
    ctx.fillStyle = on ? col : 'transparent';
    ctx.fillRect(x + inset, y + inset, CELL - inset * 2, CELL - inset * 2);
    ctx.strokeStyle = col; ctx.lineWidth = 1.2;
    ctx.strokeRect(x + inset, y + inset, CELL - inset * 2, CELL - inset * 2);
  });
  void i;
  return cv;
}

/**
 * @param {HTMLElement} el
 * @param {object} genome
 * @param {object|null} detail  brain.detail(...) for the current frame
 * @param {object} opts {firing, compact}
 */
export function renderBrain(el, genome, detail = null, opts = {}) {
  el.innerHTML = '';
  if (!genome) { el.innerHTML = '<p class="muted">No brain selected.</p>'; return; }
  const head = document.createElement('div');
  head.className = 'brain-summary';
  const types = new Array(6).fill(0);
  for (const net of genome.networks) for (const n of net.neurons) types[n.type]++;
  head.innerHTML = `<span><b>${genome.networks.length}</b> networks</span><span><b>${countNeurons(genome)}</b> neurons</span>` +
    types.map((c, t) => `<span class="tchip ${t < 3 ? 'g' : 'r'}" title="${NEURON_TYPES[t]}">${SHORT_NAMES[t]} ${c}</span>`).join('');
  el.appendChild(head);
  const wrap = document.createElement('div');
  wrap.className = 'net-cards';
  genome.networks.forEach((net, i) => {
    const d = detail?.networks[i];
    const card = document.createElement('div');
    const ex = opts.explain?.[i];
    if (opts.hideUnused && ex && ex.jumps === 0) return;
    card.className = 'net-card' + (d?.active ? ' active' : '') + (opts.firing === i ? ' fired' : '') + (ex && !ex.fires ? ' unused' : '');
    card.style.setProperty('--net', netColor(i, 1));
    const title = document.createElement('div');
    title.className = 'net-title';
    title.innerHTML = `<span class="net-dot"></span>Network ${i}<span class="muted"> · AND of ${net.neurons.length}</span>` +
      (d ? `<span class="net-state">${d.active ? 'ACTIVE' : `${d.states.filter(Boolean).length}/${d.states.length}`}</span>` : '');
    card.appendChild(title);
    if (ex) {
      const p = document.createElement('p');
      p.className = 'net-purpose';
      p.innerHTML = `<b>${ex.tag}</b>${ex.jumps ? ` · ${ex.jumps} jumps` : ''}`;
      p.title = ex.summary;
      card.appendChild(p);
    }
    card.appendChild(stencil(net, d?.states, i));
    if (!opts.compact) {
      const list = document.createElement('ul');
      list.className = 'neuron-list';
      net.neurons.forEach((n, k) => {
        const li = document.createElement('li');
        const on = d ? d.states[k] : null;
        li.className = (isPositive(n.type) ? 'g' : 'r') + (on === true ? ' on' : on === false ? ' off' : '');
        li.textContent = `${NEURON_TYPES[n.type]} @ (${n.dx >= 0 ? '+' : ''}${n.dx}, ${n.dy >= 0 ? '+' : ''}${n.dy})`;
        list.appendChild(li);
      });
      card.appendChild(list);
    }
    wrap.appendChild(card);
  });
  el.appendChild(wrap);
}
