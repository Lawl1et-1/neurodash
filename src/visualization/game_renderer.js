/**
 * HUMAN POV: the normal game view. Gradient background with parallax,
 * ground tiles, spikes, blocks, the red square with rotation and trail,
 * particles, optional ghosts of the whole population, and an optional
 * overlay of the brain's sensors placed in the world around the player.
 */
import { TILE } from '../game/constants.js';
import { isPositive } from '../ai/neuron.js';
import { C, netColor } from './theme.js';

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rowsVisible = 10;
    this.trail = [];
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
  }

  get cell() { return this.canvas.height / this.rowsVisible; }
  get viewCells() { return this.canvas.width / this.cell; }

  resetTrail() { this.trail.length = 0; }

  /**
   * @param {object} s {level, frame, camera, particles, brain, detail, ghosts, showSensors, label}
   */
  draw(s) {
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height, cell = this.cell;
    const cam = s.camera;
    const baseY = H * 0.78;
    const toScreen = (x, y) => [(x - cam.x) * cell, baseY - (y - cam.y) * cell];
    const level = s.level;
    const f = s.frame;

    // Background: hue drifts as the level progresses.
    const prog = level ? Math.min(1, cam.x / level.finishX) : 0;
    const h1 = 228 + prog * 110, h2 = h1 + 40;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${h1}, 70%, 22%)`);
    g.addColorStop(1, `hsl(${h2}, 75%, 9%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Parallax squares.
    ctx.save();
    for (let layer = 0; layer < 2; layer++) {
      const k = layer ? 0.45 : 0.2;
      const size = cell * (layer ? 2.4 : 4);
      ctx.strokeStyle = `rgba(255,255,255,${layer ? 0.06 : 0.04})`;
      ctx.lineWidth = Math.max(1, cell * 0.04);
      const off = (cam.x * cell * k) % (size * 3);
      for (let i = -1; i < W / (size * 3) + 2; i++) {
        const x = i * size * 3 - off;
        const y = H * (layer ? 0.25 : 0.12) + ((i * 7919) % 5) * size * 0.25;
        ctx.strokeRect(x, y, size, size);
      }
    }
    ctx.restore();

    if (!level) return;

    // Tiles in view.
    const x0 = Math.floor(cam.x) - 1, x1 = Math.ceil(cam.x + W / cell) + 1;
    const yTop = Math.ceil(cam.y + baseY / cell) + 1;
    // Ground body: one gradient, one rect per contiguous run of ground columns.
    {
      const [, gy] = toScreen(0, 0);
      const gg = ctx.createLinearGradient(0, gy, 0, H);
      gg.addColorStop(0, `hsl(${h1 + 10}, 55%, 30%)`);
      gg.addColorStop(1, `hsl(${h1 + 10}, 60%, 10%)`);
      ctx.fillStyle = gg;
      let runStart = null;
      for (let x = x0; x <= x1 + 1; x++) {
        const solid = x <= x1 && level.get(x, -1) === TILE.BLOCK;
        if (solid && runStart === null) runStart = x;
        if (!solid && runStart !== null) {
          const [sx] = toScreen(runStart, 0);
          ctx.fillRect(sx, gy, (x - runStart) * cell, H - gy);
          runStart = null;
        }
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = x0; x <= x1; x++) {
        if (level.get(x, -1) !== TILE.BLOCK) continue;
        const [sx] = toScreen(x, 0);
        ctx.rect(sx + 0.5, gy + 0.5, cell - 1, cell - 1);
      }
      ctx.stroke();
    }
    // Ground line.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) {
      if (level.get(x, -1) !== TILE.BLOCK) continue;
      const [sx, sy] = toScreen(x, 0);
      ctx.moveTo(sx, sy); ctx.lineTo(sx + cell, sy);
    }
    ctx.stroke();

    for (let x = x0; x <= x1; x++) {
      for (let y = 0; y <= yTop; y++) {
        const t = level.get(x, y);
        if (t === TILE.AIR) continue;
        const [sx, sy] = toScreen(x, y + 1);
        if (t === TILE.BLOCK) this.drawBlock(sx, sy, cell, h1);
        else this.drawSpike(sx, sy, cell);
      }
    }

    // Finish line.
    {
      const [fx] = toScreen(level.finishX, 0);
      if (fx > -cell && fx < W + cell) {
        for (let i = 0; i < Math.ceil(H / (cell * 0.5)); i++) {
          for (let j = 0; j < 2; j++) {
            ctx.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.5)';
            ctx.fillRect(fx + j * cell * 0.25, i * cell * 0.5, cell * 0.25, cell * 0.5);
          }
        }
      }
    }

    // Population ghosts.
    if (s.ghosts) {
      ctx.fillStyle = 'rgba(255,120,120,0.16)';
      ctx.strokeStyle = 'rgba(255,170,170,0.22)';
      for (const p of s.ghosts) {
        if (!p.alive && !p.finished) continue;
        const [sx, sy] = toScreen(p.x, p.y + 1);
        if (sx < -cell || sx > W) continue;
        ctx.fillRect(sx, sy, cell, cell);
      }
    }

    if (f) {
      // Trail.
      this.trail.push({ x: f.x, y: f.y });
      if (this.trail.length > 14) this.trail.shift();
      this.trail.forEach((t, i) => {
        const [sx, sy] = toScreen(t.x, t.y + 1);
        const a = (i / this.trail.length) * 0.25;
        ctx.fillStyle = `rgba(255,80,80,${a})`;
        const sz = cell * (0.35 + 0.5 * i / this.trail.length);
        ctx.fillRect(sx + (cell - sz) / 2, sy + (cell - sz) / 2, sz, sz);
      });

      // Sensors overlay (brain drawn in the world).
      if (s.showSensors && s.brain && s.detail) this.drawSensors(s, toScreen, cell);

      // Player.
      if (f.alive || f.finished) this.drawPlayer(...toScreen(f.x, f.y + 1), cell, f.rotation);
    }

    s.particles?.draw(ctx, toScreen, cell);

    // Progress bar.
    if (f) {
      const p = Math.min(1, Math.max(0, (f.x - 2) / (level.finishX - 2)));
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(W * 0.3, 10 * this.dpr, W * 0.4, 6 * this.dpr);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W * 0.3, 10 * this.dpr, W * 0.4 * p, 6 * this.dpr);
      ctx.font = `${12 * this.dpr}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`${(p * 100).toFixed(1)}%`, W * 0.5, 32 * this.dpr);
      ctx.textAlign = 'left';
    }

    // Play-mode banner (death / win / first hint).
    if (s.banner) {
      const d = this.dpr;
      ctx.fillStyle = 'rgba(8,9,14,0.62)';
      const bw = Math.min(W * 0.8, 520 * d), bh = 84 * d;
      const bx = (W - bw) / 2, by = H * 0.3 - bh / 2;
      ctx.fillRect(bx, by, bw, bh);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(26 * d)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(s.banner.title, W / 2, by + 38 * d);
      ctx.fillStyle = '#d2d1c9';
      ctx.font = `${Math.round(15 * d)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.fillText(s.banner.sub, W / 2, by + 64 * d);
      ctx.textAlign = 'left';
    }
  }

  drawBlock(sx, sy, cell, hue) {
    const ctx = this.ctx;
    ctx.fillStyle = `hsl(${(hue + 200) | 0}, 30%, 11%)`;
    ctx.fillRect(sx, sy, cell, cell);
    ctx.fillStyle = `hsl(${(hue + 200) | 0}, 30%, 17%)`;
    ctx.fillRect(sx, sy, cell, cell * 0.45);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.strokeRect(sx + ctx.lineWidth / 2, sy + ctx.lineWidth / 2, cell - ctx.lineWidth, cell - ctx.lineWidth);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.strokeRect(sx + cell * 0.25, sy + cell * 0.25, cell * 0.5, cell * 0.5);
  }

  drawSpike(sx, sy, cell) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(sx + cell * 0.08, sy + cell);
    ctx.lineTo(sx + cell * 0.5, sy + cell * 0.06);
    ctx.lineTo(sx + cell * 0.92, sy + cell);
    ctx.closePath();
    ctx.fillStyle = '#16161d';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.stroke();
  }

  drawPlayer(sx, sy, cell, rot) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(sx + cell / 2, sy + cell / 2);
    ctx.rotate(-rot);
    ctx.fillStyle = 'rgba(255,60,60,0.18)';
    ctx.fillRect(-cell * 0.75, -cell * 0.75, cell * 1.5, cell * 1.5);
    ctx.fillStyle = C.player;
    ctx.fillRect(-cell / 2, -cell / 2, cell, cell);
    ctx.strokeStyle = '#2b0005';
    ctx.lineWidth = Math.max(1, cell * 0.07);
    ctx.strokeRect(-cell / 2 + ctx.lineWidth / 2, -cell / 2 + ctx.lineWidth / 2, cell - ctx.lineWidth, cell - ctx.lineWidth);
    ctx.fillStyle = C.playerDark;
    ctx.fillRect(-cell * 0.2, -cell * 0.2, cell * 0.4, cell * 0.4);
    ctx.fillStyle = '#ffd0d0';
    ctx.fillRect(-cell * 0.08, -cell * 0.08, cell * 0.16, cell * 0.16);
    ctx.restore();
  }

  /** Neurons at their world cells, linked to network nodes in a HUD row. */
  drawSensors(s, toScreen, cell) {
    const ctx = this.ctx;
    const { brain, detail, frame } = s;
    const all = brain.genome.networks;
    const order = all.map((_, i) => i).filter((i) => !s.shownNets || s.shownNets.has(i));
    const nets = order;
    const W = this.canvas.width;
    const nodeR = Math.min(cell * 0.32, 14 * this.dpr);
    const gap = nodeR * 2.8;
    const startX = Math.max(nodeR * 2, Math.min(W - gap * nets.length, toScreen(frame.cx, 0)[0] - (gap * (nets.length - 1)) / 2));
    const nodeY = 58 * this.dpr;
    const slots = new Map();

    order.forEach((i, j) => {
      const net = all[i];
      const d = detail.networks[i];
      const nx = startX + j * gap;
      const color = netColor(i, d.active ? 0.9 : 0.25);
      net.neurons.forEach((n, k) => {
        const key = `${n.dx},${n.dy}`;
        const slot = slots.get(key) || 0;
        slots.set(key, slot + 1);
        const [sx, sy] = toScreen(frame.cx + n.dx, frame.cy + n.dy + 1);
        const sz = cell * 0.34;
        const ox = sx + cell * 0.08 + (slot % 2) * cell * 0.46;
        const oy = sy + cell * 0.08 + (Math.floor(slot / 2) % 2) * cell * 0.46;
        const on = d.states[k];
        const pos = isPositive(n.type);
        if (d.active || s.allLinks) {   // decluttered mode: links only for active networks
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1, this.dpr * (d.active ? 1.6 : 0.8));
          ctx.beginPath(); ctx.moveTo(ox + sz / 2, oy + sz / 2); ctx.lineTo(nx, nodeY); ctx.stroke();
        }
        ctx.fillStyle = on ? (pos ? C.green : C.red) : (pos ? C.greenDim : C.redDim);
        ctx.fillRect(ox, oy, sz, sz);
        ctx.strokeStyle = pos ? C.green : C.red;
        ctx.lineWidth = Math.max(1, this.dpr);
        ctx.strokeRect(ox, oy, sz, sz);
      });
      ctx.beginPath();
      ctx.arc(nx, nodeY, nodeR, 0, Math.PI * 2);
      ctx.fillStyle = d.active ? netColor(i, 1) : 'rgba(10,10,20,0.85)';
      ctx.fill();
      ctx.strokeStyle = netColor(i, 1);
      ctx.lineWidth = 2 * this.dpr;
      ctx.stroke();
      if (frame.jumped && frame.firing === i) {
        ctx.beginPath(); ctx.arc(nx, nodeY, nodeR * 1.6, 0, Math.PI * 2);
        ctx.strokeStyle = C.fire; ctx.lineWidth = 3 * this.dpr; ctx.stroke();
      }
      ctx.fillStyle = d.active ? '#0b0b12' : C.ink;
      ctx.font = `bold ${Math.round(nodeR * 0.9)}px ui-monospace, monospace`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i), nx, nodeY + 1);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    });
  }
}
