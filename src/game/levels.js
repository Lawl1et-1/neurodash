/**
 * Level catalogue. Levels are hand-authored with the LevelBuilder DSL and
 * checked for feasibility by `cli/verify_level.js` (which searches the jump
 * timings a brain could produce). The AI never sees this file: it only
 * perceives tiles through its neurons.
 *
 * Difficulty ramps up: single spikes -> doubles -> blocks -> triples ->
 * gaps -> staircases -> floating platforms over spike pits -> tunnels where
 * jumping is fatal -> combinations.
 */
import { LevelBuilder } from './level.js';

function buildGauntlet() {
  const b = new LevelBuilder('gauntlet', 440);
  b.obstacle('single spike', (b) => b.spike(16));
  b.obstacle('single spike', (b) => b.spike(25));
  b.obstacle('double spike', (b) => b.spikes(34, 2));
  b.obstacle('block', (b) => b.block(44, 0, 1, 1));
  b.obstacle('spike pair (spaced)', (b) => b.spike(51).spike(57));
  b.obstacle('wide block + spike', (b) => b.block(63, 0, 5, 1).spike(71));
  b.obstacle('triple spike', (b) => b.spikes(78, 3));
  b.obstacle('gap (2)', (b) => b.gap(87, 2));
  b.obstacle('spike-block-spike', (b) => b.spike(94).block(99, 0, 2, 1).spike(105));
  b.obstacle('staircase', (b) => b.block(111, 0, 2, 1).block(113, 0, 5, 2).spike(121));
  b.obstacle('gap (3)', (b) => b.gap(127, 3));
  b.obstacle('floating platforms over spikes', (b) => {
    b.block(135, 0, 1, 1);
    b.spikes(136, 13);
    b.block(138, 1, 3, 1);
    b.block(144, 1, 3, 1);
  });
  b.obstacle('tunnel (do not jump)', (b) => {
    b.spike(154);
    b.block(160, 1, 8, 1);
    b.spikes(161, 6, 2);
    b.spike(171);
  });
  b.obstacle('gap then spike', (b) => b.gap(178, 2).spike(184));
  b.obstacle('tower', (b) => b.block(190, 0, 2, 1).block(192, 0, 2, 2).block(194, 0, 2, 1).spikes(198, 2));
  b.obstacle('spike on platform', (b) => b.block(205, 0, 8, 1).spike(209, 1).spike(216));
  b.obstacle('gap / spike rhythm', (b) => b.gap(222, 2).spike(228).gap(233, 2).spikes(239, 2));
  b.obstacle('double tunnel', (b) => {
    b.block(248, 1, 4, 1);
    b.spike(255);
    b.block(260, 1, 4, 1);
  });
  b.obstacle('final stairs', (b) => b.block(270, 0, 2, 1).block(272, 0, 3, 2).spikes(275, 3).block(278, 0, 2, 1).spike(283));
  b.obstacle('triple spike', (b) => b.spikes(289, 3));
  b.obstacle('spiked staircase', (b) => b.block(300, 0, 3, 1).block(303, 0, 4, 2).spike(306, 2).spikes(311, 2));
  b.obstacle('floating ladder', (b) => {
    b.block(318, 0, 1, 1);
    b.spikes(319, 16);
    b.block(321, 1, 2, 1);
    b.block(325, 2, 2, 1);
    b.block(329, 1, 3, 1);
  });
  b.obstacle('wide gap (4)', (b) => b.gap(340, 4));
  b.obstacle('tunnel exit spike', (b) => b.block(349, 1, 6, 1).spikes(350, 4, 2).spike(357));
  b.obstacle('double doubles', (b) => b.spikes(363, 2).spikes(369, 2));
  b.obstacle('block then spikes', (b) => b.block(375, 0, 1, 1).spikes(376, 2));
  b.obstacle('stepping stone', (b) => b.gap(384, 3).gap(388, 3));
  b.obstacle('final rush', (b) => b.spike(397).spikes(402, 2).spike(408).spikes(413, 3).gap(421, 3).spike(429));
  return b.build();
}

/** Short, easy level useful for tests and quick demos. */
function buildTutorial() {
  const b = new LevelBuilder('tutorial', 80);
  b.obstacle('single spike', (b) => b.spike(14));
  b.obstacle('double spike', (b) => b.spikes(26, 2));
  b.obstacle('block', (b) => b.block(38, 0, 2, 1));
  b.obstacle('gap', (b) => b.gap(50, 2));
  b.obstacle('triple spike', (b) => b.spikes(62, 3));
  return b.build();
}

const BUILDERS = { gauntlet: buildGauntlet, tutorial: buildTutorial };
const cache = new Map();

export const LEVEL_IDS = Object.keys(BUILDERS);
export const DEFAULT_LEVEL = 'gauntlet';

/** Levels are immutable, so one instance per id is shared. */
export function getLevel(id = DEFAULT_LEVEL) {
  if (!BUILDERS[id]) throw new Error(`Unknown level "${id}"`);
  if (!cache.has(id)) cache.set(id, BUILDERS[id]());
  return cache.get(id);
}
