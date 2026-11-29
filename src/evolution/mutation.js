/**
 * Mutation operators. Every applied mutation is logged as a compact tuple
 * [op, ...args] so the archive and the lineage view can show exactly what
 * separated a child from its parent.
 *
 * Neuron level:   position shift, type change (any of the six types)
 * Network level:  add neuron, remove neuron
 * Brain level:    add network, remove network, duplicate network,
 *                 move a neuron from one network to another
 *
 * `rate` scales all probabilities, `strength` sets how far positions jump
 * and how large new networks are.
 */
import { SENSOR_GRID } from '../game/constants.js';
import { randomNeuron, randomNetwork } from '../ai/brain_generator.js';
import { NEURON_TYPES } from '../ai/neuron.js';

export const MUT = Object.freeze({
  POS: 0,          // [op, net, neuron, oldDx, oldDy, newDx, newDy]
  TYPE: 1,         // [op, net, neuron, oldType, newType]
  ADD_NEURON: 2,   // [op, net, neuron, type, dx, dy]
  DEL_NEURON: 3,   // [op, net, neuron, type, dx, dy]
  ADD_NET: 4,      // [op, net, size]
  DEL_NET: 5,      // [op, net, size]
  DUP_NET: 6,      // [op, srcNet, newNet]
  MOVE_NEURON: 7,  // [op, fromNet, neuron, toNet]
});

export const MUT_NAMES = ['position', 'type', 'add neuron', 'remove neuron', 'add network', 'remove network', 'duplicate network', 'move neuron'];

export const DEFAULT_MUTATION = Object.freeze({
  rate: 0.08,          // base probability per gene / per operator
  strength: 2,         // max cell shift of a position mutation; max size of a new network
  maxNetworks: 24,
  maxNeurons: 8,
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Mutate a genome in place. Always applies at least one mutation.
 * @returns {Array<number[]>} log of applied mutations
 */
export function mutateGenome(g, rng, cfg = DEFAULT_MUTATION, grid = SENSOR_GRID) {
  const log = [];
  for (let attempt = 0; attempt < 10 && log.length === 0; attempt++) mutateOnce(g, rng, cfg, grid, log);
  return log;
}

function mutateOnce(g, rng, cfg, grid, log) {
  const r = cfg.rate;
  const s = Math.max(1, Math.round(cfg.strength));
  const nets = g.networks;

  // Neuron-level mutations.
  for (let ni = 0; ni < nets.length; ni++) {
    const ns = nets[ni].neurons;
    for (let k = 0; k < ns.length; k++) {
      const n = ns[k];
      if (rng.chance(r)) {
        const odx = n.dx, ody = n.dy;
        // Shift one or both axes by 1..strength cells.
        const axis = rng.int(0, 2);
        if (axis !== 1) n.dx = clamp(n.dx + rng.int(1, s) * (rng.chance(0.5) ? 1 : -1), grid.minDx, grid.maxDx);
        if (axis !== 0) n.dy = clamp(n.dy + rng.int(1, s) * (rng.chance(0.5) ? 1 : -1), grid.minDy, grid.maxDy);
        if (n.dx !== odx || n.dy !== ody) log.push([MUT.POS, ni, k, odx, ody, n.dx, n.dy]);
      }
      if (rng.chance(r)) {
        const ot = n.type;
        n.type = (ot + rng.int(1, NEURON_TYPES.length - 1)) % NEURON_TYPES.length; // any OTHER of the six
        log.push([MUT.TYPE, ni, k, ot, n.type]);
      }
    }
  }

  // Network-level mutations.
  for (let ni = 0; ni < nets.length; ni++) {
    const ns = nets[ni].neurons;
    if (ns.length < cfg.maxNeurons && rng.chance(r)) {
      const n = randomNeuron(rng, grid);
      ns.push(n);
      log.push([MUT.ADD_NEURON, ni, ns.length - 1, n.type, n.dx, n.dy]);
    }
    if (ns.length > 1 && rng.chance(r)) {
      const k = rng.int(0, ns.length - 1);
      const [n] = ns.splice(k, 1);
      log.push([MUT.DEL_NEURON, ni, k, n.type, n.dx, n.dy]);
    }
  }

  // Brain-level mutations.
  if (nets.length < cfg.maxNetworks && rng.chance(r * 1.5)) {
    const net = randomNetwork(rng, { minNeurons: 1, maxNeurons: Math.max(1, s + 1) }, grid);
    nets.push(net);
    log.push([MUT.ADD_NET, nets.length - 1, net.neurons.length]);
  }
  if (nets.length > 1 && rng.chance(r)) {
    const ni = rng.int(0, nets.length - 1);
    const [net] = nets.splice(ni, 1);
    log.push([MUT.DEL_NET, ni, net.neurons.length]);
  }
  if (nets.length > 0 && nets.length < cfg.maxNetworks && rng.chance(r * 0.5)) {
    // Duplicate a network and perturb the copy: lets a working detector be
    // specialised without losing the original.
    const src = rng.int(0, nets.length - 1);
    const copy = { neurons: nets[src].neurons.map((n) => ({ ...n })) };
    nets.push(copy);
    log.push([MUT.DUP_NET, src, nets.length - 1]);
    const n = copy.neurons[rng.int(0, copy.neurons.length - 1)];
    const k = copy.neurons.indexOf(n);
    const odx = n.dx, ody = n.dy;
    n.dx = clamp(n.dx + (rng.chance(0.5) ? 1 : -1), grid.minDx, grid.maxDx);
    if (n.dx !== odx) log.push([MUT.POS, nets.length - 1, k, odx, ody, n.dx, n.dy]);
  }
  if (nets.length > 1 && rng.chance(r * 0.5)) {
    const from = rng.int(0, nets.length - 1);
    let to = rng.int(0, nets.length - 2);
    if (to >= from) to++;
    const fromN = nets[from].neurons;
    if (fromN.length > 1 && nets[to].neurons.length < cfg.maxNeurons) {
      const k = rng.int(0, fromN.length - 1);
      const [n] = fromN.splice(k, 1);
      nets[to].neurons.push(n);
      log.push([MUT.MOVE_NEURON, from, k, to]);
    }
  }
}

/** Human-readable description of a mutation tuple. */
export function describeMutation(m) {
  const T = (t) => NEURON_TYPES[t];
  switch (m[0]) {
    case MUT.POS: return `net ${m[1]} neuron ${m[2]}: moved (${m[3]},${m[4]}) → (${m[5]},${m[6]})`;
    case MUT.TYPE: return `net ${m[1]} neuron ${m[2]}: ${T(m[3])} → ${T(m[4])}`;
    case MUT.ADD_NEURON: return `net ${m[1]}: + ${T(m[3])} at (${m[4]},${m[5]})`;
    case MUT.DEL_NEURON: return `net ${m[1]}: − ${T(m[3])} at (${m[4]},${m[5]})`;
    case MUT.ADD_NET: return `+ network ${m[1]} (${m[2]} neurons)`;
    case MUT.DEL_NET: return `− network ${m[1]} (${m[2]} neurons)`;
    case MUT.DUP_NET: return `network ${m[1]} duplicated as ${m[2]}`;
    case MUT.MOVE_NEURON: return `neuron ${m[2]} moved from net ${m[1]} to net ${m[3]}`;
    default: return `unknown mutation ${m[0]}`;
  }
}
