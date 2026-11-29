/**
 * Fitness-per-generation line chart (best / average / worst) with a
 * crosshair tooltip. One y-axis; a toggle swaps the measure (fitness or
 * distance) rather than plotting two scales at once.
 */
import { C } from './theme.js';

export class EvolutionGraph {
  constructor(canvas, tooltip) {
    this.canvas = canvas;
    this.tip = tooltip;
    this.ctx = canvas.getContext('2d');
    this.history = [];
    this.mode = 'fitness';
    this.hover = -1;
    canvas.addEventListener('mousemove', (e) => this.onMove(e));
    canvas.addEventListener('mouseleave', () => { this.hover = -1; this.tip.hidden = true; this.draw(); });
  }

  series() {
    const h = this.history;
    if (this.mode === 'distance') {
      return [
        { name: 'Best distance', color: C.best, v: h.map((s) => s.maxDistance) },
        { name: 'Average distance', color: C.avg, v: h.map((s) => s.avgDistance ?? 0) },
      ];
    }
    return [
      { name: 'Best', color: C.best, v: h.map((s) => s.best) },
      { name: 'Average', color: C.avg, v: h.map((s) => s.avg) },
      { name: 'Worst', color: C.worst, v: h.map((s) => s.worst) },
    ];
  }

  set(history) { this.history = history; this.draw(); }

  layout() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    if (this.canvas.width !== Math.round(r.width * dpr) || this.canvas.height !== Math.round(r.height * dpr)) {
      this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    }
    const W = this.canvas.width, H = this.canvas.height;
    return { dpr, W, H, l: 46 * dpr, r: 12 * dpr, t: 10 * dpr, b: 22 * dpr };
  }

  draw() {
    const { ctx } = this;
    const L = this.layout();
    const { dpr, W, H } = L;
    ctx.clearRect(0, 0, W, H);
    const h = this.history;
    const pw = W - L.l - L.r, ph = H - L.t - L.b;
    ctx.font = `${10 * dpr}px ui-monospace, monospace`;
    if (h.length === 0) {
      ctx.fillStyle = C.inkMuted;
      ctx.fillText('No generation evaluated yet.', L.l, L.t + ph / 2);
      return;
    }
    const ser = this.series();
    let max = -Infinity, min = Infinity;
    for (const s of ser) for (const v of s.v) { if (v > max) max = v; if (v < min) min = v; }
    min = Math.min(0, min);
    if (max <= min) max = min + 1;
    const nice = niceStep((max - min) / 4);
    max = Math.ceil(max / nice) * nice;
    const n = h.length;
    const X = (i) => L.l + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
    const Y = (v) => L.t + ph - ((v - min) / (max - min)) * ph;

    // Grid + y labels (recessive).
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.fillStyle = C.inkMuted;
    ctx.textAlign = 'right';
    for (let v = min; v <= max + 1e-9; v += nice) {
      const y = Math.round(Y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(L.l, y); ctx.lineTo(W - L.r, y); ctx.stroke();
      ctx.fillText(fmt(v), L.l - 6 * dpr, y + 3 * dpr);
    }
    ctx.textAlign = 'center';
    const xs = Math.max(1, Math.ceil(n / 6));
    for (let i = 0; i < n; i += xs) ctx.fillText(String(h[i].gen), X(i), H - 6 * dpr);
    ctx.textAlign = 'left';

    // First completion marker.
    const fc = h.findIndex((s) => s.completions > 0);
    if (fc >= 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.beginPath(); ctx.moveTo(X(fc) + 0.5, L.t); ctx.lineTo(X(fc) + 0.5, L.t + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.ink;
      ctx.fillText(`first completion · gen ${h[fc].gen}`, Math.min(X(fc) + 4 * dpr, W - 150 * dpr), L.t + 10 * dpr);
    }

    // Lines (2px), worst drawn first so best sits on top.
    for (const s of [...ser].reverse()) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2 * dpr;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      s.v.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.stroke();
    }
    // Direct label at the end of the best line.
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'right';
    ctx.fillText(fmt(ser[0].v[n - 1]), W - L.r, Math.max(L.t + 10 * dpr, Y(ser[0].v[n - 1]) - 6 * dpr));
    ctx.textAlign = 'left';

    // Crosshair.
    if (this.hover >= 0 && this.hover < n) {
      const x = X(this.hover);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath(); ctx.moveTo(x + 0.5, L.t); ctx.lineTo(x + 0.5, L.t + ph); ctx.stroke();
      for (const s of ser) {
        ctx.beginPath(); ctx.arc(x, Y(s.v[this.hover]), 4 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = s.color; ctx.fill();
        ctx.strokeStyle = C.surface; ctx.lineWidth = 2 * dpr; ctx.stroke();
      }
    }
    this._geom = { X, n, L };
  }

  onMove(e) {
    if (!this._geom || !this.history.length) return;
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    const mx = (e.clientX - r.left) * dpr;
    const { n, L } = this._geom;
    const pw = this.canvas.width - L.l - L.r;
    const i = n === 1 ? 0 : Math.round(((mx - L.l) / pw) * (n - 1));
    this.hover = Math.max(0, Math.min(n - 1, i));
    this.draw();
    const s = this.history[this.hover];
    const rows = this.series().map((sr) => `<div><i style="background:${sr.color}"></i>${sr.name}<b>${fmt(sr.v[this.hover])}</b></div>`).join('');
    this.tip.innerHTML = `<div class="tt-h">Generation ${s.gen}</div>${rows}<div class="tt-m">${s.completions} completed · max dist ${s.maxDistance.toFixed(1)}</div>`;
    this.tip.hidden = false;
    const tx = e.clientX - r.left + 14;
    this.tip.style.left = `${Math.min(tx, r.width - 190)}px`;
    this.tip.style.top = `${Math.max(0, e.clientY - r.top - 20)}px`;
  }
}

function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
function fmt(v) { return Math.abs(v) >= 1000 ? v.toFixed(0) : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1); }
