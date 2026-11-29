/**
 * A network is an AND gate over its neurons: it is active only when every
 * one of its neurons is ON at the same frame. An active network asks for a
 * jump.
 */
import { neuronFires } from './neuron.js';

/**
 * @param {{neurons: Array<{type,dx,dy}>}} net
 * @param {(x:number,y:number)=>number} tileAt  tile lookup
 * @param {number} cx  player reference cell x
 * @param {number} cy  player reference cell y
 */
export function networkActive(net, tileAt, cx, cy) {
  const ns = net.neurons;
  if (ns.length === 0) return false;
  for (let i = 0; i < ns.length; i++) {
    const n = ns[i];
    if (!neuronFires(n.type, tileAt(cx + n.dx, cy + n.dy))) return false;
  }
  return true;
}

/** Same as networkActive but returns the per-neuron states (for visualization). */
export function networkDetail(net, tileAt, cx, cy) {
  const states = net.neurons.map((n) => neuronFires(n.type, tileAt(cx + n.dx, cy + n.dy)));
  return { active: states.length > 0 && states.every(Boolean), states };
}

export function cloneNetwork(net) {
  return { neurons: net.neurons.map((n) => ({ type: n.type, dx: n.dx, dy: n.dy })) };
}
