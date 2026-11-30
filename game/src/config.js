// Every number that shapes Flipfall Isles lives here, plus the block palette the
// world, the renderer and the HUD all read. Nothing here touches the DOM or three.js.

export const WORLD_SIZE = 64;
export const MIRROR_PLANE = 63;
export const CHUNK_SIZE = 16;
export const VOID_FLOOR = -24;

/** Block ids. 0 is air, everything else is a solid the player can mine. */
export const AIR = 0;
export const STONE = 1;        // deep underground rock (was DEEPROCK)
export const DIRT = 2;         // subsoil (was CLAY)
export const GRASS = 3;        // surface (was MOSS)
export const SUNSTONE = 4;     // collectible sunstone (was EMBER)
export const PALE = 5;         // decorative stone veins
export const WOOD = 6;         // tree trunks
export const LEAVES = 7;       // tree canopy
export const SAND = 8;         // beaches
export const IRON = 9;         // iron ore
export const CRYSTAL = 10;     // crystal caves
export const GLOWSHROOM = 11;  // glowshrooms on underside

/** Block definitions with face colours, read by the mesher to paint each face + swatch. */
export const BLOCKS = {
  [STONE]:     { name: 'Stone',      faces: { top: 0x4b4266, side: 0x3d3559, bottom: 0x312b4b } },
  [DIRT]:      { name: 'Dirt',       faces: { top: 0xf0c294, side: 0xdda771, bottom: 0xb88254 } },
  [GRASS]:     { name: 'Grass',      faces: { top: 0x7becbd, side: 0x4a9d80, bottom: 0x36765f } },
  [SUNSTONE]:  { name: 'Sunstone',   faces: { top: 0xffe6a1, side: 0xff9f5f, bottom: 0xff5f86 }, sunstone: true },
  [PALE]:      { name: 'Pale',       faces: { top: 0xe8edf9, side: 0xccd5e6, bottom: 0xaab4cb } },
  [WOOD]:      { name: 'Wood',       faces: { top: 0x8b6f47, side: 0x6b4f2f, bottom: 0x5a3f25 } },
  [LEAVES]:    { name: 'Leaves',     faces: { top: 0x5a9e4b, side: 0x3d7a35, bottom: 0x2d5e28 } },
  [SAND]:      { name: 'Sand',       faces: { top: 0xe8d5a8, side: 0xd4be8a, bottom: 0xc0a870 } },
  [IRON]:      { name: 'Iron',       faces: { top: 0x8a8a8a, side: 0x6a6a6a, bottom: 0x5a5a5a } },
  [CRYSTAL]:   { name: 'Crystal',    faces: { top: 0x88ddff, side: 0x66bbdd, bottom: 0x4499bb } },
  [GLOWSHROOM]: { name: 'Glowshroom', faces: { top: 0xff88cc, side: 0xff66aa, bottom: 0xff4488 } },
};

/** Blocks the player can put down, in hotbar order (1-6). */
export const HOTBAR = [GRASS, DIRT, STONE, WOOD, LEAVES, SAND];

/** The block a fresh island's crust is made of. */
export const CRUST_BLOCKS = [GRASS, DIRT];

export const PLAYER = {
  width: 0.62,
  height: 1.8,
  eyeAboveCentre: 0.72,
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
  duration: 0.42,
  launch: 3.4,
  cooldown: 0.35,
};

export const SHARD_COUNT = 12;
export const SKY = { top: 0x171a3a, horizon: 0x6a4a7a, haze: 0xc7798f };

/** Ember shards: the currency broken blocks shed, and what the Sunforge sells. */
export const EMBER = {
  dropChance: 0.34,   // about one block in three
  lifetime: 60,       // seconds a shard waits to be picked up
  pickupRadius: 1.4,
  heartCost: 4,
  shieldCost: 3,
  jumpCost: 6,
};

/** Wave pacing: a new wave every ~40s, with a 5s calm warning before it. */
export const WAVE = {
  interval: 40,       // seconds between waves
  calm: 5,            // seconds of calm warning before a wave lands
  startCount: 3,      // wisps in wave 1
  maxCount: 6,        // wisps cap
  speedPerWave: 0.1,  // +10% wisp speed per wave
};

/** Wisps: slow patrols under the top isle that cost a heart to touch. */
export const WISP = {
  count: 3,           // starting count
  maxCount: 6,        // +1 per 4 sunstones collected, capped here
  perSunstones: 4,    // sunstones needed for each extra wisp
  speed: 0.34,        // radians per second around the isle
  speedPerSunstone: 0.1, // ~10% faster per sunstone collected
  hitRadius: 1.5,
  recover: 1.7,       // seconds of grace after a hit
  hang: 1.75,         // blocks below the crust
};

/** The Sunforge pedestal on the top isle. */
export const SUNFORGE = {
  reach: 3.4,
};

/** Scoring: points per sunstone, per ember shard, plus a time bonus at the end. */
export const SCORE = {
  sunstone: 100,
  ember: 10,
  comboWindow: 10,     // seconds between sunstones for the x2 combo
  comboMultiplier: 2,
  timeBonusBase: 2000, // points at time 0, decaying per second
  timeBonusDecay: 4,   // points lost per second
};
