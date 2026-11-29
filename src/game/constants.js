/**
 * Physics and world constants shared by the game, the AI and the evolution.
 *
 * Units: one grid cell = 1 world unit. Time advances in fixed ticks
 * (TICK_RATE per second) so every simulation is bit-for-bit deterministic,
 * whether it runs headless in Node, in a Web Worker or on screen.
 */

export const TICK_RATE = 60;            // simulation ticks per second of game time

export const SPEED = 0.18;              // horizontal speed, cells per tick (10.8 cells/s)
export const GRAVITY = 0.03;            // cells per tick^2
export const JUMP_VELOCITY = 0.38;      // initial vertical speed of a jump, cells per tick
export const MAX_FALL_SPEED = 0.6;      // terminal velocity, cells per tick

export const PLAYER_SIZE = 1;           // the player is a 1x1 square
export const BLOCK_INSET = 0.04;        // tiny inset on the player box against blocks
export const LAND_TOLERANCE = 0.2;      // how far below a block top the feet may be and still land
export const SPIKE_PLAYER_INSET = 0.18; // the player hitbox against spikes is a bit smaller
export const SPIKE_BOX = { x0: 0.34, x1: 0.66, y0: 0.0, y1: 0.52 }; // spike hitbox inside its cell

export const KILL_Y = -3;               // falling below this height means death (fell in a gap)
export const START_X = 2;               // spawn x (cells)

/** Tile codes stored in the level grid. */
export const TILE = Object.freeze({
  AIR: 0,
  BLOCK: 1,
  SPIKE: 2,
});

export const TILE_NAMES = ['air', 'block', 'spike'];

/** Death causes recorded for every individual. */
export const DEATH = Object.freeze({
  NONE: 0,        // still alive / finished
  SPIKE: 1,       // touched a spike
  CRASH: 2,       // ran into the side of a block
  CEILING: 3,     // hit the underside of a block while rising
  FELL: 4,        // fell into a gap
  TIMEOUT: 5,     // safety cap on ticks (should never happen on a valid level)
});

export const DEATH_NAMES = ['none', 'spike', 'crash', 'ceiling', 'fell', 'timeout'];

/**
 * The sensor grid: the region around the player that neurons can observe,
 * as offsets from the player's reference cell. Used by random generation,
 * mutation clamping and the AI point-of-view renderer.
 */
export const SENSOR_GRID = Object.freeze({
  minDx: -2, maxDx: 8,
  minDy: -3, maxDy: 4,
});
