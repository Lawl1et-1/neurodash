/**
 * Fitness function. Every component is stored separately in the archive so
 * the score can be audited; the total is a fixed weighted sum.
 *
 *   distance      cells travelled before death (or to the finish)
 *   obstacles     number of authored obstacles fully passed
 *   progression   distance / level length, in [0, 1]
 *   survival      ticks survived
 *   completion    1 if the finish line was crossed
 *   jumps         jumps made (a small cost: two brains that reach the same
 *                 point are separated by the one that jumps less, so pure
 *                 "jump all the time" behaviour is never favoured)
 *
 * Distance dominates, so fitness can only grow by actually getting further.
 */
export const DEFAULT_WEIGHTS = Object.freeze({
  distance: 1,
  obstacles: 5,
  progression: 100,
  survival: 0.002,
  completion: 1000,
  jumps: -0.05,
});

export function fitnessComponents(run, level) {
  const length = level.finishX - run.startX;
  const distance = Math.max(0, Math.min(run.maxX, level.finishX) - run.startX);
  return {
    distance,
    obstacles: level.obstaclesPassed(run.maxX),
    progression: distance / length,
    survival: run.ticks,
    completion: run.completed ? 1 : 0,
    jumps: run.jumps,
  };
}

export function totalFitness(c, w = DEFAULT_WEIGHTS) {
  return (
    c.distance * w.distance +
    c.obstacles * w.obstacles +
    c.progression * w.progression +
    c.survival * w.survival +
    c.completion * w.completion +
    c.jumps * w.jumps
  );
}
