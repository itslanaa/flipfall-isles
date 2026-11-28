// Every number that shapes Flipfall Isles lives here, plus the block palette the world, the
// renderer and the HUD all read. Nothing here touches the DOM or three.js.

export const WORLD_SIZE = 64;          // one cubic voxel grid, 64 blocks a side
export const MIRROR_PLANE = 63;        // y of the second island = MIRROR_PLANE - y of the first
export const CHUNK_SIZE = 16;          // mesh grain
export const VOID_FLOOR = -24;         // fall below this and the isles pull you back

/** Block ids. 0 is air, everything else is a solid the player can mine. */
export const AIR = 0;
export const DEEPROCK = 1;
export const MOSS = 2;
export const CLAY = 3;
export const EMBER = 4;
export const PALE = 5;

/**
 * faces.top / faces.side / faces.bottom are the block's own colours, tinted per block by a
 * coordinate hash so a wall never reads as one flat rectangle. `ember` blocks are the goal.
 */
export const BLOCKS = {
  [DEEPROCK]: { name: 'Deeprock', faces: { top: 0x4b4266, side: 0x3d3559, bottom: 0x312b4b } },
  [MOSS]:     { name: 'Moss',     faces: { top: 0x7becbd, side: 0x4a9d80, bottom: 0x36765f } },
  [CLAY]:     { name: 'Clay',     faces: { top: 0xf0c294, side: 0xdda771, bottom: 0xb88254 } },
  [EMBER]:    { name: 'Ember',    faces: { top: 0xffe6a1, side: 0xff9f5f, bottom: 0xff5f86 }, ember: true },
  [PALE]:     { name: 'Pale',     faces: { top: 0xe8edf9, side: 0xccd5e6, bottom: 0xaab4cb } },
};

/** Blocks the player can put down, in hotbar order. */
export const HOTBAR = [MOSS, CLAY, PALE];

/** The block a fresh island's crust is made of, and its core. */
export const CRUST_BLOCKS = [MOSS, CLAY];

export const PLAYER = {
  width: 0.62,
  height: 1.8,
  eyeAboveCentre: 0.72,   // 1.62 above the feet; the same offset works on a ceiling
  speed: 5.4,
  airControl: 0.55,
  jump: 8.7,
  gravity: 27,
  terminal: 44,
  reach: 6.2,
  breakCooldown: 0.13,
  placeCooldown: 0.16,
};

export const FLIP = {
  duration: 0.42,         // how long the horizon takes to roll over
  launch: 3.4,            // upward kick when gravity changes, so a flip always feels like a jump
  cooldown: 0.35,
};

export const SHARD_COUNT = 8;
export const SKY = { top: 0x171a3a, horizon: 0x6a4a7a, haze: 0xc7798f };
