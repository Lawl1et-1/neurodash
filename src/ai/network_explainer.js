/**
 * Plain-language key for a brain: what each network reacts to and what it
 * was used for in one particular run.
 *
 * Evolution leaves "filler" neurons in networks: conditions that are true on
 * almost every frame (e.g. "the cell below the ground is empty"). They do not
 * change when the network fires, so the key separates the neurons that decide
 * (ON only some of the time) from the filler (ON on >= 97% of frames).
 *
 * This is a reading aid computed after the fact from the recorded run; the
 * brain itself never uses it.
 */
import { NEURON_TYPES } from './neuron.js';

const WHAT = ['a spike', 'a block', 'empty', 'no spike', 'no block', 'not empty'];
const FILLER_SHARE = 0.97;

/** Obstacle family of an authored obstacle label. */
export function obstacleFamily(label) {
  if (/tunnel/.test(label)) return 'tunnels';
  if (/gap|stepping/.test(label)) return 'gaps';
  if (/block|stair|tower|platform|ladder/.test(label)) return 'blocks & platforms';
  if (/spike|doubles/.test(label)) return 'spikes';
  if (/rush/.test(label)) return 'mixed (final rush)';
  return label;
}

/** "4 ahead, 1 down" for a relative cell. */
export function placeWords(dx, dy) {
  const parts = [];
  if (dx > 0) parts.push(`${dx} ahead`);
  else if (dx < 0) parts.push(`${-dx} behind`);
  if (dy > 0) parts.push(`${dy} up`);
  else if (dy === -1) parts.push('1 down (ground level)');
  else if (dy < 0) parts.push(`${-dy} down`);
  return parts.length ? parts.join(', ') : 'on the player';
}

/** "a spike 2 ahead" for a neuron. */
export function neuronWords(n) {
  return `${WHAT[n.type]} ${placeWords(n.dx, n.dy)}`;
}

/**
 * @param {object} genome
 * @param {Level} level
 * @param {Array} frames   recorded frames of the run (frames[t].cx/cy/x/jumped/firing)
 * @returns {Array<{index, fires, jumps, usedFor, deciding, filler, summary, tag, used}>}
 */
export function explainNetworks(genome, level, frames) {
  const nets = genome.networks;
  const live = frames.filter((f) => f.alive && !f.finished);
  const total = Math.max(1, live.length);

  // Per neuron: on how many frames it was ON. Cache tile reads per cell.
  const onCounts = nets.map((net) => new Array(net.neurons.length).fill(0));
  const fires = new Array(nets.length).fill(0);
  const cache = new Map();
  for (const f of live) {
    const key = `${f.cx},${f.cy}`;
    let states = cache.get(key);
    if (!states) {
      states = nets.map((net) => net.neurons.map((n) => {
        const tile = level.get(f.cx + n.dx, f.cy + n.dy);
        const match = tile === [2, 1, 0, 2, 1, 0][n.type];
        return n.type < 3 ? match : !match;
      }));
      cache.set(key, states);
    }
    states.forEach((s, i) => {
      let all = s.length > 0;
      s.forEach((on, k) => { if (on) onCounts[i][k]++; else all = false; });
      if (all) fires[i]++;
    });
  }

  // Which obstacle each jump was for: the first one not yet passed.
  const jumpsBy = nets.map(() => []);
  for (const f of frames) {
    if (!f.jumped || f.firing < 0) continue;
    const o = level.obstacles.find((ob) => ob.x1 > f.x + 0.5);
    jumpsBy[f.firing].push(o ? o.label : 'finish');
  }

  return nets.map((net, i) => {
    const deciding = [], filler = [];
    net.neurons.forEach((n, k) => {
      const share = onCounts[i][k] / total;
      const item = { neuron: n, type: NEURON_TYPES[n.type], words: neuronWords(n), share };
      (share >= FILLER_SHARE ? filler : deciding).push(item);
    });
    const labels = jumpsBy[i];
    const counts = new Map();
    for (const l of labels) counts.set(l, (counts.get(l) || 0) + 1);
    const usedFor = [...counts].map(([label, c]) => (c > 1 ? `${label} ×${c}` : label));
    const condition = deciding.length
      ? deciding.map((d) => d.words).join(' AND ')
      : 'almost always (all its conditions are nearly always true)';

    let summary, tag, families = [];
    if (labels.length) {
      summary = `Jumps when ${condition}.`;
      const fam = new Map();
      for (const l of labels) { const f = obstacleFamily(l); fam.set(f, (fam.get(f) || 0) + 1); }
      const ranked = [...fam].sort((a, b) => b[1] - a[1]);
      tag = ranked.filter(([, c], k) => k === 0 || c >= labels.length * 0.3).slice(0, 2).map(([f]) => f).join(' + ');
      families = ranked.map(([f, c]) => `${f} ${c}`);
    } else if (fires[i] > 0) {
      summary = `Matches when ${condition}, but never caused a jump in this run (the player was in the air, or another network fired first).`;
      tag = 'backup';
    } else {
      summary = 'Never fires in this run: its conditions never all hold. Left over from evolution.';
      tag = 'unused';
    }
    return {
      index: i, fires: fires[i], jumps: labels.length, usedFor, families, deciding, filler, summary, tag,
      used: labels.length > 0,
    };
  });
}
