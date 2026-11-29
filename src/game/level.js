/**
 * Level: a tile grid plus a list of named obstacles (used for the
 * "obstacles passed" fitness component and for the UI).
 *
 * Row -1 is the ground (blocks). A gap is a column whose ground block is
 * removed. Everything outside the stored range is air, except the ground
 * row before the start and after the finish, which stays solid.
 */
import { TILE } from './constants.js';

export const ROW_MIN = -2;   // lowest stored row
export const ROW_MAX = 12;   // highest stored row
const ROWS = ROW_MAX - ROW_MIN + 1;

export class Level {
  /**
   * @param {string} id
   * @param {number} width      number of columns (the finish line is at x = width)
   */
  constructor(id, width) {
    this.id = id;
    this.width = width;
    this.finishX = width;
    this.tiles = new Uint8Array(width * ROWS);
    this.obstacles = [];      // {label, x0, x1} sorted by x1
    for (let x = 0; x < width; x++) this.set(x, -1, TILE.BLOCK);
  }

  index(x, y) { return x * ROWS + (y - ROW_MIN); }

  set(x, y, tile) {
    if (x < 0 || x >= this.width || y < ROW_MIN || y > ROW_MAX) return;
    this.tiles[this.index(x, y)] = tile;
  }

  /** Tile at integer cell (x, y). Out of range: ground row is solid, rest is air. */
  get(x, y) {
    if (y < ROW_MIN || y > ROW_MAX) return TILE.AIR;
    if (x < 0 || x >= this.width) return y === -1 ? TILE.BLOCK : TILE.AIR;
    return this.tiles[x * ROWS + (y - ROW_MIN)];
  }

  /** A stable checksum of the tile grid, stored in archives to detect level changes. */
  checksum() {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < this.tiles.length; i++) {
      h ^= this.tiles[i];
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= this.width; h = Math.imul(h, 16777619) >>> 0;
    return h >>> 0;
  }

  /** Number of obstacles fully behind position x. */
  obstaclesPassed(x) {
    let n = 0;
    for (const o of this.obstacles) { if (o.x1 <= x) n++; else break; }
    return n;
  }
}

/**
 * Small DSL used to author levels. Each `obstacle(label, fn)` call records the
 * horizontal extent of the tiles it touched as one named obstacle.
 */
export class LevelBuilder {
  constructor(id, width) {
    this.level = new Level(id, width);
    this._touch = null;
  }

  _mark(x0, x1) {
    if (!this._touch) return;
    this._touch.x0 = Math.min(this._touch.x0, x0);
    this._touch.x1 = Math.max(this._touch.x1, x1);
  }

  spike(x, y = 0) { this.level.set(x, y, TILE.SPIKE); this._mark(x, x + 1); return this; }
  spikes(x, n, y = 0) { for (let i = 0; i < n; i++) this.spike(x + i, y); return this; }

  block(x, y = 0, w = 1, h = 1) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) this.level.set(x + i, y + j, TILE.BLOCK);
    this._mark(x, x + w);
    return this;
  }

  gap(x, w) {
    for (let i = 0; i < w; i++) this.level.set(x + i, -1, TILE.AIR);
    this._mark(x, x + w);
    return this;
  }

  obstacle(label, fn) {
    this._touch = { x0: Infinity, x1: -Infinity };
    fn(this);
    const { x0, x1 } = this._touch;
    this._touch = null;
    if (x1 > x0) this.level.obstacles.push({ label, x0, x1 });
    return this;
  }

  build() {
    this.level.obstacles.sort((a, b) => a.x1 - b.x1);
    return this.level;
  }
}
