/**
 * Smooth follow camera (rendering only). World units are cells; the camera
 * keeps the player about a third of the way across the screen and eases
 * vertically when the player climbs.
 */
export class Camera {
  constructor() { this.x = 0; this.y = 0; this.snapNext = true; }

  /** @param viewCells visible width in cells */
  follow(px, py, viewCells, dt = 1) {
    const tx = px - viewCells * 0.32;
    const ty = Math.max(0, py - 2.5);
    if (this.snapNext) { this.x = tx; this.y = ty; this.snapNext = false; return; }
    const k = 1 - Math.pow(1 - 0.18, dt);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * (k * 0.5);
  }

  snap() { this.snapNext = true; }
}
