/**
 * Cosmetic particles (jump puffs, landing dust, death bursts). They live in
 * world units and are never read by the simulation.
 */
export class Particles {
  constructor() { this.list = []; }

  clear() { this.list.length = 0; }

  emit(x, y, n, { color = '#fff', speed = 0.08, up = 0, life = 30, size = 0.18, spread = Math.PI * 2, dir = 0 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = dir + (Math.random() - 0.5) * spread;
      const s = speed * (0.3 + Math.random());
      this.list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + up, life, max: life, size: size * (0.5 + Math.random()), color });
    }
  }

  jump(x, y) { this.emit(x + 0.5, y, 8, { color: '#ffd9d0', speed: 0.05, dir: Math.PI, spread: 1.6, life: 18, size: 0.14 }); }
  land(x, y) { this.emit(x + 0.5, y, 6, { color: '#cfe3ff', speed: 0.04, dir: Math.PI / 2, spread: 2.6, life: 14, size: 0.12 }); }
  death(x, y) {
    this.emit(x + 0.5, y + 0.5, 34, { color: '#ff4d5e', speed: 0.16, life: 50, size: 0.26 });
    this.emit(x + 0.5, y + 0.5, 16, { color: '#ffffff', speed: 0.1, life: 34, size: 0.14 });
  }
  finish(x, y) { this.emit(x + 0.5, y + 0.5, 40, { color: '#7dffb0', speed: 0.14, up: 0.05, life: 60, size: 0.2 }); }

  update(dt = 1) {
    for (const p of this.list) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 0.004 * dt; p.vx *= 0.97; p.life -= dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }

  draw(ctx, toScreen, cell) {
    for (const p of this.list) {
      const [sx, sy] = toScreen(p.x, p.y);
      const s = p.size * cell;
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
}
