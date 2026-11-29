/**
 * AI POV: a schematic of exactly what the brain senses at one frame.
 *
 * The drawing is a pure function of (level tiles inside the sensor grid
 * around the reference cell, the genome, and the frame's decision fields).
 * Nothing else - no camera, no particles, no interpolation - so what is shown
 * is precisely what the AI "saw" when it decided.
 */
import { SENSOR_GRID, TILE } from '../game/constants.js';
import { SHORT_NAMES, isPositive } from '../ai/neuron.js';
import { C, netColor } from './theme.js';

export class AIPovRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = SENSOR_GRID;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
  }

  /**
   * @param {Level} level
   * @param {object} frame  {cx, cy, firing, jumped, grounded, alive}
   * @param {Brain|null} brain
   */
  draw(level, frame, brain, opts = {}) {
    const { ctx, canvas, grid } = this;
    const dpr = this.dpr || 1;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = C.surface;
    ctx.fillRect(0, 0, W, H);
    if (!level || !frame) return;

    const cols = grid.maxDx - grid.minDx + 1;
    const rows = grid.maxDy - grid.minDy + 1;
    const allNets = brain ? brain.genome.networks : [];
    // Networks to draw (a display choice: the decision itself always uses every network).
    const order = allNets.map((_, i) => i).filter((i) => !opts.shownNets || opts.shownNets.has(i));
    const slotOf = new Map(order.map((i, j) => [i, j]));
    const nets = order;
    const colW = nets.length ? Math.min(W * 0.2, 90 * dpr) : 0;
    const pad = 10 * dpr;
    const header = 26 * dpr;
    const cell = Math.floor(Math.min((W - colW - pad * 2) / cols, (H - pad * 2 - header) / rows));
    const gx = pad, gy = header + Math.floor((H - header - rows * cell) / 2);
    const cellXY = (dx, dy) => [gx + (dx - grid.minDx) * cell, gy + (grid.maxDy - dy) * cell];
    const detail = brain ? brain.detail(level, frame.cx, frame.cy) : null;

    // Sensed cells.
    for (let dx = grid.minDx; dx <= grid.maxDx; dx++) {
      for (let dy = grid.minDy; dy <= grid.maxDy; dy++) {
        const [x, y] = cellXY(dx, dy);
        const t = level.get(frame.cx + dx, frame.cy + dy);
        ctx.fillStyle = '#171927';
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        if (t === TILE.BLOCK) {
          ctx.fillStyle = 'rgba(91,140,255,0.55)';
          ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
          ctx.strokeStyle = 'rgba(160,190,255,0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let k = -cell; k < cell; k += cell / 4) { ctx.moveTo(x + 2 + Math.max(0, k), y + 2 + Math.max(0, -k)); ctx.lineTo(x + 2 + Math.min(cell - 4, k + cell - 4), y + 2 + Math.min(cell - 4, cell - 4 - k)); }
          ctx.stroke();
        } else if (t === TILE.SPIKE) {
          ctx.beginPath();
          ctx.moveTo(x + cell * 0.15, y + cell * 0.88);
          ctx.lineTo(x + cell * 0.5, y + cell * 0.14);
          ctx.lineTo(x + cell * 0.85, y + cell * 0.88);
          ctx.closePath();
          ctx.fillStyle = 'rgba(255,179,71,0.75)';
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(x + cell / 2 - dpr, y + cell / 2 - dpr, 2 * dpr, 2 * dpr);
        }
      }
    }

    // Reference cell (where the player is).
    {
      const [x, y] = cellXY(0, 0);
      ctx.strokeStyle = C.player;
      ctx.lineWidth = 2.5 * dpr;
      ctx.strokeRect(x + 2, y + 2, cell - 4, cell - 4);
      ctx.fillStyle = 'rgba(255,59,59,0.25)';
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
    }

    // Axis labels.
    ctx.fillStyle = C.inkMuted;
    ctx.font = `${10 * dpr}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    for (let dx = grid.minDx; dx <= grid.maxDx; dx++) {
      const [x] = cellXY(dx, grid.minDy);
      ctx.fillText(dx > 0 ? `+${dx}` : String(dx), x + cell / 2, gy + rows * cell + 12 * dpr > H ? H - 2 : gy + rows * cell + 12 * dpr);
    }
    ctx.textAlign = 'left';

    // Header: decision of this frame.
    ctx.font = `600 ${12 * dpr}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = C.ink;
    ctx.fillText(`cell (${frame.cx}, ${frame.cy})  ·  tick ${frame.tick}`, pad, 17 * dpr);
    const want = detail?.jump;
    const label = frame.jumped ? `JUMP  ← network ${frame.firing}` : want ? (frame.grounded ? 'network active' : 'active (airborne)') : 'no network active';
    ctx.textAlign = 'right';
    ctx.fillStyle = frame.jumped ? C.fire : want ? C.ink : C.inkMuted;
    ctx.fillText(label, W - pad, 17 * dpr);
    ctx.textAlign = 'left';

    if (!brain) return;

    // Neurons + links + network circles.
    const nodeX = W - colW / 2 - pad / 2;
    const nodeGap = Math.min((H - header - pad) / Math.max(1, nets.length), 46 * dpr);
    const nodeR = Math.max(6 * dpr, Math.min(nodeGap * 0.36, 15 * dpr));
    const top = header + (H - header - nodeGap * nets.length) / 2 + nodeGap / 2;
    const slots = new Map();
    const placed = [];
    order.forEach((i) => {
      allNets[i].neurons.forEach((n, k) => {
        const key = `${n.dx},${n.dy}`;
        const s = slots.get(key) || 0;
        slots.set(key, s + 1);
        placed.push({ i, k, n, s });
      });
    });
    const sub = (key) => Math.min(3, Math.ceil(Math.sqrt(slots.get(key))));

    // Links first (under everything).
    for (const p of placed) {
      const d = detail.networks[p.i];
      if (!d.active && !opts.allLinks) continue;   // decluttered: links only for active networks
      const [x, y] = this.neuronRect(cellXY, p.n, p.s, sub(`${p.n.dx},${p.n.dy}`), cell);
      ctx.strokeStyle = netColor(p.i, d.active ? 0.95 : 0.22);
      ctx.lineWidth = (d.active ? 2 : 1) * dpr;
      ctx.beginPath();
      ctx.moveTo(x.cx, x.cy);
      ctx.lineTo(nodeX, top + slotOf.get(p.i) * nodeGap);
      ctx.stroke();
      void y;
    }
    for (const p of placed) {
      const d = detail.networks[p.i];
      const on = d.states[p.k];
      const pos = isPositive(p.n.type);
      const [r] = this.neuronRect(cellXY, p.n, p.s, sub(`${p.n.dx},${p.n.dy}`), cell);
      const col = pos ? C.green : C.red;
      ctx.fillStyle = on ? col : '#0d0e16';
      ctx.fillRect(r.x, r.y, r.s, r.s);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeRect(r.x, r.y, r.s, r.s);
      ctx.strokeStyle = netColor(p.i, 1);
      ctx.lineWidth = 1 * dpr;
      ctx.strokeRect(r.x - 2 * dpr, r.y - 2 * dpr, r.s + 4 * dpr, r.s + 4 * dpr);
      if (r.s >= 14 * dpr) {
        ctx.fillStyle = on ? '#07080d' : col;
        ctx.font = `700 ${Math.round(r.s * 0.34)}px ui-monospace, monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(SHORT_NAMES[p.n.type].replace('·', ''), r.x + r.s / 2, r.y + r.s / 2 + 1);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
    }
    order.forEach((i, j) => {
      const d = detail.networks[i];
      const y = top + j * nodeGap;
      const fired = frame.jumped && frame.firing === i;
      if (fired) {
        ctx.beginPath(); ctx.arc(nodeX, y, nodeR * 1.55, 0, Math.PI * 2);
        ctx.strokeStyle = C.fire; ctx.lineWidth = 3 * dpr; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(nodeX, y, nodeR, 0, Math.PI * 2);
      ctx.fillStyle = d.active ? netColor(i, 1) : '#0d0e16';
      ctx.fill();
      ctx.strokeStyle = netColor(i, 1);
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
      ctx.fillStyle = d.active ? '#07080d' : C.ink;
      ctx.font = `700 ${Math.round(nodeR * 0.85)}px ui-monospace, monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i), nodeX, y + 1);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      const onCount = d.states.filter(Boolean).length;
      ctx.fillStyle = C.inkMuted;
      ctx.font = `${9 * dpr}px ui-monospace, monospace`;
      ctx.fillText(`${onCount}/${d.states.length}`, nodeX + nodeR + 4 * dpr, y + 3 * dpr);
    });
  }

  /** Square of a neuron inside its cell; several neurons on one cell share a sub-grid. */
  neuronRect(cellXY, n, slot, subN, cell) {
    const [x, y] = cellXY(n.dx, n.dy);
    const inner = cell - 6;
    const s = inner / subN;
    const sx = x + 3 + (slot % subN) * s + s * 0.12;
    const sy = y + 3 + (Math.floor(slot / subN) % subN) * s + s * 0.12;
    const size = s * 0.76;
    return [{ x: sx, y: sy, s: size, cx: sx + size / 2, cy: sy + size / 2 }, null];
  }
}
