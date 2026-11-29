/**
 * Brain: a set of independent AND-networks. The brain asks for a jump when
 * ANY of its networks is active (an OR over networks).
 *
 * Genome shape (plain JSON, the unit of inheritance):
 *   { networks: [ { neurons: [ { type: 0..5, dx, dy } ] } ] }
 *
 * The brain's decision depends only on the tiles at its neurons' cells, which
 * are fixed while the player's reference cell (cx, cy) does not change, so the
 * decision is cached per cell. This makes headless evaluation very cheap.
 */
import { networkActive, networkDetail, cloneNetwork } from './neural_network.js';
import { describeNeuron } from './neuron.js';

export const ACTIVATION = Object.freeze({ network: 'AND', brain: 'OR', action: 'JUMP' });

export class Brain {
  constructor(genome) {
    this.genome = genome;
    this._ck = NaN; this._cy = NaN; this._cached = false; this._firing = -1;
  }

  /**
   * Decide whether to jump. Returns the index of the first active network,
   * or -1 if none is active.
   */
  firingNetwork(level, cx, cy) {
    if (cx === this._ck && cy === this._cy) return this._firing;
    const tileAt = (x, y) => level.get(x, y);
    let firing = -1;
    const nets = this.genome.networks;
    for (let i = 0; i < nets.length; i++) {
      if (networkActive(nets[i], tileAt, cx, cy)) { firing = i; break; }
    }
    this._ck = cx; this._cy = cy; this._firing = firing;
    return firing;
  }

  wantsJump(level, cx, cy) { return this.firingNetwork(level, cx, cy) >= 0; }

  /**
   * Full activation snapshot for one frame: per network, the neuron states and
   * whether the AND holds. Pure function of (genome, level, cx, cy).
   */
  detail(level, cx, cy) {
    const tileAt = (x, y) => level.get(x, y);
    const networks = this.genome.networks.map((net) => networkDetail(net, tileAt, cx, cy));
    return { cx, cy, networks, jump: networks.some((n) => n.active) };
  }
}

export function cloneGenome(g) {
  return { networks: g.networks.map(cloneNetwork) };
}

export function countNeurons(g) {
  let n = 0;
  for (const net of g.networks) n += net.neurons.length;
  return n;
}

/** Human-readable export of a brain (types as names, derived polarity/object). */
export function describeGenome(g) {
  return {
    activation: ACTIVATION,
    networks: g.networks.map((net, i) => ({ id: i, neurons: net.neurons.map(describeNeuron) })),
  };
}

/** Stable structural hash (used to measure diversity). */
export function genomeKey(g) {
  return g.networks
    .map((net) => net.neurons.map((n) => `${n.type}:${n.dx}:${n.dy}`).sort().join(','))
    .sort()
    .join('|');
}
