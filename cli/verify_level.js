#!/usr/bin/env node
/**
 * Level feasibility checker (a design tool, NOT part of the AI).
 *
 * A brain's output can only change when the player's reference cell (cx, cy)
 * changes, because every neuron reads a cell relative to it. So the set of
 * behaviours any brain can produce is: "choose jump/no-jump each time the
 * reference cell changes; jump whenever grounded and the choice is jump".
 * This script searches that space depth-first (with state memoisation) to
 * prove each level can be completed by SOME brain, and reports the furthest
 * point reached if it cannot.
 *
 * Usage: node cli/verify_level.js [levelId]
 */
import { getLevel, LEVEL_IDS } from '../src/game/levels.js';
import { createPlayer, playerCell } from '../src/game/player.js';
import { stepPlayer } from '../src/game/physics.js';
import { DEATH_NAMES } from '../src/game/constants.js';

export function solveLevel(level, maxNodes = 5e6) {
  const visited = new Set();
  let best = { x: 0, death: '' };
  let nodes = 0;

  // Iterative DFS over (player state, current choice).
  const start = createPlayer();
  const stack = [{ p: start, flag: false, jumps: [] }, { p: { ...start }, flag: true, jumps: [] }];
  while (stack.length) {
    if (++nodes > maxNodes) return { ok: false, best, nodes, reason: 'node budget' };
    let { p, flag, jumps } = stack.pop();
    p = { ...p };
    jumps = jumps.slice();
    let cell = playerCell(p);
    for (;;) {
      const ev = stepPlayer(p, flag, level);
      if (ev.jumped) jumps.push(p.tick - 1);
      if (!p.alive) {
        if (p.x > best.x) best = { x: p.x, death: DEATH_NAMES[p.death], jumps };
        break;
      }
      if (p.finished) return { ok: true, nodes, jumps };
      const c = playerCell(p);
      if (c.cx !== cell.cx || c.cy !== cell.cy) {
        cell = c;
        const key = `${p.tick}|${p.y.toFixed(5)}|${p.vy.toFixed(5)}|${p.grounded}`;
        if (visited.has(key)) break;
        visited.add(key);
        // Branch: try "no jump" first (pushed last so popped first), then "jump".
        stack.push({ p: { ...p }, flag: true, jumps });
        stack.push({ p: { ...p }, flag: false, jumps });
        break;
      }
    }
  }
  return { ok: false, best, nodes };
}

if (process.argv[1] && process.argv[1].endsWith('verify_level.js')) {
  const ids = process.argv[2] ? [process.argv[2]] : LEVEL_IDS;
  let allOk = true;
  for (const id of ids) {
    const level = getLevel(id);
    const t = Date.now();
    const r = solveLevel(level);
    if (r.ok) {
      console.log(`[OK]   ${id}: completable (${r.jumps.length} jumps, ${r.nodes} nodes, ${Date.now() - t} ms)`);
    } else {
      allOk = false;
      const obs = level.obstacles.find((o) => o.x1 > r.best.x);
      console.log(`[FAIL] ${id}: best x=${r.best.x.toFixed(2)} (${r.best.death}) near "${obs?.label}" [${obs?.x0}-${obs?.x1}]`);
    }
  }
  process.exit(allOk ? 0 : 1);
}
