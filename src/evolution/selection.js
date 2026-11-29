/**
 * Selection: ranking, elitism and tournament selection.
 * Fitter individuals win more tournaments, so they have a higher chance of
 * contributing offspring, while weaker ones still occasionally reproduce
 * (keeps diversity).
 */

/** Indices of `individuals` sorted by fitness, best first (stable on ties). */
export function rank(individuals) {
  return individuals
    .map((ind, i) => i)
    .sort((i, j) => individuals[j].fitness - individuals[i].fitness || i - j);
}

/** Tournament selection: best of `k` uniformly drawn individuals. */
export function tournament(individuals, rng, k) {
  let best = null;
  for (let i = 0; i < k; i++) {
    const c = individuals[rng.int(0, individuals.length - 1)];
    if (!best || c.fitness > best.fitness) best = c;
  }
  return best;
}
