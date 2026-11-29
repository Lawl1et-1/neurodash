/**
 * Crossover. Networks are independent detectors combined by OR, so their
 * order carries no meaning; the child receives each network of each parent
 * with probability 1/2 (at least one network overall, capped in size).
 * This lets two parents that solved different parts of the level combine
 * their detectors.
 */
import { cloneNetwork } from '../ai/neural_network.js';

export function crossover(a, b, rng, maxNetworks = 24) {
  const nets = [];
  for (const net of a.networks) if (rng.chance(0.5)) nets.push(cloneNetwork(net));
  for (const net of b.networks) if (rng.chance(0.5)) nets.push(cloneNetwork(net));
  if (nets.length === 0) {
    const src = rng.chance(0.5) && b.networks.length ? b : a;
    if (src.networks.length) nets.push(cloneNetwork(rng.pick(src.networks)));
  }
  while (nets.length > maxNetworks) nets.splice(rng.int(0, nets.length - 1), 1);
  return { networks: nets };
}
