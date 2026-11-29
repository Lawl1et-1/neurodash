/** Statistics panel: real-time numbers of the evolution, each with a plain-language tooltip. */
const f1 = (v) => (v == null || !isFinite(v) ? '—' : v.toFixed(1));
const esc = (s) => String(s).replace(/"/g, '&quot;');

export function renderStats(el, { ga, watched, evaluating }) {
  const h = ga.history;
  const last = h[h.length - 1];
  const champ = ga.champion;
  const totalDone = h.reduce((s, x) => s + x.completions, 0);
  const totalInd = h.reduce((s, x) => s + x.population, 0);
  const firstDone = h.find((x) => x.completions > 0);
  const tiles = [
    ['Generation', `${ga.generation}${evaluating ? ' · running' : ''}`, 'Number of generations evaluated so far. Each generation is a new population bred from the best of the previous one.', 'hero'],
    ['Population', ga.config.populationSize, 'Brains per generation.'],
    ['Watching', watched ? `#${watched.id ?? 'custom'}` : '—', 'The individual shown in the viewer.'],
    ['Best fitness', f1(last?.best), 'Highest score in the last generation.'],
    ['Average fitness', f1(last?.avg), 'Mean score of the last generation. A rising average means good traits are spreading.'],
    ['Worst fitness', f1(last?.worst), 'Lowest score in the last generation (usually a brain that died at the first spike).'],
    ['Max distance', last ? `${f1(last.maxDistance)} / ${ga.level.finishX - 2}` : '—', 'Furthest any brain got, in cells, out of the level length.'],
    ['Finished (last gen)', last ? last.completions : '—', 'Brains of the last generation that reached the finish line.'],
    ['Completion rate', last ? `${(last.completionRate * 100).toFixed(1)}%` : '—', 'Share of the last generation that finished.'],
    ['Overall completion', totalInd ? `${((totalDone / totalInd) * 100).toFixed(2)}%` : '—', 'Share of all brains ever evaluated that finished.'],
    ['Obstacles (best)', last ? `${last.bestObstacles} / ${ga.level.obstacles.length}` : '—', 'Obstacles passed by the best brain of the last generation.'],
    ['First finish', firstDone ? `gen ${firstDone.gen}` : 'not yet', 'Generation in which a brain first completed the level.'],
    ['Diversity', last ? `${(last.diversity * 100).toFixed(0)}% unique` : '—', 'Share of structurally different brains: low diversity means the population is converging.'],
    ['Avg brain size', last ? `${last.avgNetworks.toFixed(1)} nets · ${last.avgNeurons.toFixed(1)} neurons` : '—', 'Average number of networks and neurons per brain.'],
    ['All-time best', champ ? `${f1(champ.fitness)} (gen ${champ.gen})` : '—', 'Best brain ever found. Elitism guarantees it is never lost.', 'hero'],
  ];
  el.innerHTML = tiles.map(([k, v, tip, cls]) => `<div class="stat ${cls || ''}" title="${esc(tip)}"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');
}
