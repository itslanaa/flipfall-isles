// The voxel grid and the two islands in it: generation, block edits, and the ray the camera
// uses to pick a block. Purely data — no three.js, no DOM.

import {
  AIR, BLOCKS, CRYSTAL, DIRT, GLOWSHROOM, GRASS, IRON, LEAVES, MIRROR_PLANE, PALE,
  SAND, SHARD_COUNT, STONE, SUNSTONE, WOOD, WORLD_SIZE,
} from './config.js';
import { fbm2, hash3, seededRandom } from './random.js';

const TAU = Math.PI * 2;

export class World {
  /** @param {number} seed */
  constructor(seed) {
    this.seed = seed | 0;
    this.size = WORLD_SIZE;
    this.data = new Uint8Array(WORLD_SIZE * WORLD_SIZE * WORLD_SIZE);
    /** Column heights of the lower island, -1 where there is no ground. */
    this.heights = new Int16Array(WORLD_SIZE * WORLD_SIZE).fill(-1);
    /** @type {{x:number,y:number,z:number,taken:boolean}[]} */
    this.sunstones = [];
    /** The Sunforge pedestal on the top isle: {x,y,z}, y being the crust block it hangs from. */
    this.sunforge = null;
    /** Landmarks in the void between the islands: {cx, cy, cz}. */
    this.rocks = [];
    /** Chunk keys whose mesh is stale; render drains this. */
    this.dirty = new Set();
    this.centre = this.size / 2 - 0.5;
    this.spawn = { x: this.centre, y: 30, z: this.centre };
    this.generate();
  }

  // ---- storage ----------------------------------------------------------------------------

  idx(x, y, z) {
    return (y * this.size + z) * this.size + x;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.size && y < this.size && z < this.size;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[this.idx(x, y, z)];
  }

  solid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  /** Write a block and mark its chunk for a rebuild. */
  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z);
    if (this.data[i] === id) return;
    this.data[i] = id;
    this.touch(x, y, z);
  }

  touch(x, y, z) {
    const cs = 16;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = (x + dx) >> 4;
          const cy = (y + dy) >> 4;
          const cz = (z + dz) >> 4;
          if (cx < 0 || cy < 0 || cz < 0) continue;
          if (cx * cs >= this.size || cy * cs >= this.size || cz * cs >= this.size) continue;
          this.dirty.add(`${cx},${cy},${cz}`);
        }
      }
    }
  }

  // ---- generation -------------------------------------------------------------------------

  generate() {
    this.data.fill(AIR);
    this.heights.fill(-1);
    this.sunstones.length = 0;
    this.rocks.length = 0;
    this.dirty.clear();

    const rng = seededRandom(this.seed * 2654435761 + 97);
    this.buildLowerIsland(rng);
    this.treesAndOres(rng);
    this.mirrorIsland();
    this.wearTunnels(rng);
    this.scatterRocks(rng);
    this.placeSunstones(rng);
    this.crystalsAndGlowshrooms(rng);
    this.placeSunforge();
    this.findSpawn();
    this.dirty.clear();
  }

  /** Radius of the island at an angle, so the rim is lumpy rather than a circle. */
  rimRadius(angle, salt) {
    const k = 1.9;
    const wobble = fbm2(Math.cos(angle) * k + 9.2, Math.sin(angle) * k + 4.4, (this.seed * 31 + salt) % 4093);
    return 17.5 + (wobble - 0.5) * 13;
  }

  /** Surface height of the lower island at a column, or -1 for sky. */
  columnHeight(x, z) {
    const dx = x - this.centre;
    const dz = z - this.centre;
    const d = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const edge = this.rimRadius(angle, 3);
    if (d > edge) return -1;
    const base = 12 + (fbm2(x * 0.072, z * 0.072, (this.seed % 811) + 17) - 0.5) * 9;
    const mound = Math.max(0, 1 - d / 13) ** 2 * 3.2;
    const notches = Math.max(0, fbm2(x * 0.2 + 5, z * 0.2 - 3, (this.seed % 617) + 41) - 0.62) * -9;
    return Math.round(base + mound + notches);
  }

  buildLowerIsland(rng) {
    const s = this.size;
    for (let z = 0; z < s; z++) {
      for (let x = 0; x < s; x++) {
        const h = this.columnHeight(x, z);
        if (h < 2) continue;
        this.heights[z * s + x] = h;
        const d = Math.hypot(x - this.centre, z - this.centre);
        const edge = this.rimRadius(Math.atan2(z - this.centre, x - this.centre), 3);
        const inward = Math.min(1, Math.max(0, (edge - d) / 3.2));
        const depth = Math.max(1, Math.round(1.5 + 9 * inward));
        for (let y = h - depth + 1; y <= h; y++) {
          if (y < 0) continue;
          let id = STONE;
          if (y === h) {
            const crust = fbm2(x * 0.15 + 3.1, z * 0.15 - 7.4, (this.seed % 523) + 63);
            id = crust > 0.47 ? GRASS : DIRT;
          } else if (y > h - 3) {
            id = DIRT;
          }
          this.data[this.idx(x, y, z)] = id;
        }
      }
    }
    // A rare pepper of pale stone just under the crust, so digging shows some structure.
    for (let z = 1; z < s - 1; z++) {
      for (let x = 1; x < s - 1; x++) {
        const h = this.heights[z * s + x];
        if (h < 4) continue;
        for (let y = h - 3; y > h - 7; y--) {
          if (y < 1) break;
          if (hash3(x, y, z, this.seed) > 0.965) this.data[this.idx(x, y, z)] = PALE;
        }
      }
    }

    // A few stone spires on the crust. Mirrored later, they hang as stalactites from the
    // ceiling island, which is what gives the two halves different silhouettes.
    for (let i = 0; i < 3; i++) {
      const angle = rng() * TAU;
      const radius = 3 + rng() * 9;
      const x = Math.round(this.centre + Math.cos(angle) * radius);
      const z = Math.round(this.centre + Math.sin(angle) * radius);
      const h = this.heights[z * s + x];
      if (h < 3) continue;
      const tall = 2 + Math.floor(rng() * 4);
      for (let k = 1; k <= tall; k++) {
        const spread = k >= tall - 2 ? 0 : 1;
        for (let ox = -spread; ox <= spread; ox++) {
          for (let oz = -spread; oz <= spread; oz++) {
            if (spread === 1 && ox !== 0 && oz !== 0) continue;
            const id = k === tall ? GRASS : k >= tall - 1 ? DIRT : STONE;
            this.data[this.idx(x + ox, h + k, z + oz)] = id;
          }
        }
      }
    }
  }

  /** Copy the lower island across the mirror plane; that copy is the ceiling island. */
  mirrorIsland() {
    const s = this.size;
    for (let y = 0; y <= MIRROR_PLANE; y++) {
      const my = MIRROR_PLANE - y;
      if (my === y) continue;
      for (let z = 0; z < s; z++) {
        for (let x = 0; x < s; x++) {
          const id = this.data[this.idx(x, y, z)];
          if (id !== AIR) this.data[this.idx(x, my, z)] = id;
        }
      }
    }
  }

  /** Two tunnels bored through each island, at different places, so the halves differ. */
  wearTunnels(rng) {
    for (let i = 0; i < 4; i++) {
      const upper = i >= 2;
      const angle = rng() * TAU;
      const reach = 14 + rng() * 10;
      const startX = this.centre + Math.cos(angle) * 4;
      const startZ = this.centre + Math.sin(angle) * 4;
      const dx = Math.cos(angle + (rng() - 0.5) * 0.7) * reach;
      const dz = Math.sin(angle + (rng() - 0.5) * 0.7) * reach;
      const yBase = this.columnHeight(Math.round(startX), Math.round(startZ));
      if (yBase < 3) continue;
      const startY = upper ? MIRROR_PLANE - yBase : yBase - 2;
      for (let t = 0; t <= 1; t += 0.012) {
        const cx = startX + dx * t + Math.sin(t * 7 + i) * 2.2;
        const cz = startZ + dz * t + Math.cos(t * 6 + i) * 2.2;
        for (let oy = -1; oy <= 1; oy++) {
          for (let oz = -1; oz <= 1; oz++) {
            for (let ox = -1; ox <= 1; ox++) {
              if (ox * ox + oy * oy + oz * oz > 2) continue;
              const y = Math.round(startY + oy);
              this.set(Math.round(cx + ox), y, Math.round(cz + oz), AIR);
            }
          }
        }
      }
    }
  }

  /** Small pale rocks drifting in the void between the islands. */
  scatterRocks(rng) {
    for (let i = 0; i < 7; i++) {
      const angle = rng() * TAU;
      const radius = 11 + rng() * 12;
      const cx = Math.round(this.centre + Math.cos(angle) * radius);
      const cz = Math.round(this.centre + Math.sin(angle) * radius);
      const cy = Math.round(24 + rng() * 16);
      const rx = 1.2 + rng() * 1.8;
      const ry = 0.8 + rng() * 1.1;
      const rz = 1.2 + rng() * 1.8;
      this.rocks.push({ cx, cy, cz, angle, radius });
      for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
        for (let z = Math.floor(cz - rz - 1); z <= Math.ceil(cz + rz + 1); z++) {
          for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
            const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2;
            if (q > 1) continue;
            const id = q > 0.55 && hash3(x, y, z, this.seed + 7) > 0.45 ? GRASS : PALE;
            this.set(x, y, z, id);
          }
        }
      }
    }
  }

  lowerSurface(x, z) {
    return this.heights[z * this.size + x];
  }

  /** Topmost solid block of the ceiling island above yStart, or -1. */
  upperUnderside(x, z, from = 20) {
    for (let y = from; y < this.size; y++) if (this.solid(x, y, z)) return y;
    return -1;
  }

    placeSunstones(rng) {
      const half = SHARD_COUNT / 2;
      const taken = new Set();
      for (let i = 0; i < half * 2; i++) {
        const upper = i >= half;
        let placed = false;
        for (let tries = 0; tries < 60 && !placed; tries++) {
          const a = rng() * TAU;
          const r = 5 + rng() * 9;
          const x = Math.round(this.centre + Math.cos(a) * r);
          const z = Math.round(this.centre + Math.sin(a) * r);
          if (x < 1 || z < 1 || x >= this.size - 1 || z >= this.size - 1) continue;
          if (taken.has(`${x},${z}`) || !this.solid(x, upper ? 52 : 9, z)) continue;
          const y = upper ? this.upperUnderside(x, z) : this.lowerSurface(x, z);
          if (y < 2) continue;
          // Keep at least a 2x2 patch of crust around the shard, so it reads as embedded.
          this.set(x, y, z, SUNSTONE);
          taken.add(`${x},${z}`);
          this.sunstones.push({ x, y, z, taken: false });
          placed = true;
        }
      }
    }

    /** Saplings for trees on the lower island surface. */
    treesAndOres(rng) {
      for (let i = 0; i < 14; i++) {
        const angle = rng() * TAU;
        const radius = 3 + rng() * 10;
        const x = Math.round(this.centre + Math.cos(angle) * radius);
        const z = Math.round(this.centre + Math.sin(angle) * radius);
        const h = this.lowerSurface(x, z);
        if (h < 4 || h > 16) continue;
        if (this.get(x, h + 1, z) !== AIR) continue;
        const tall = 3 + Math.floor(rng() * 3);
        for (let k = 0; k < tall; k++) {
          this.set(x, h + 1 + k, z, WOOD);
        }
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0 && dz === 0) continue;
              const lx = x + dx, ly = h + tall + dy, lz = z + dz;
              if (ly < h + 1 || ly > h + tall + 1) continue;
              if (Math.abs(dx) + Math.abs(dz) > 1 && dy === -1) continue;
              if (this.get(lx, ly, lz) === AIR) this.set(lx, ly, lz, LEAVES);
            }
          }
        }
      }
      // Iron ore veins underground, near the core.
      for (let i = 0; i < 22; i++) {
        const x = Math.floor(rng() * WORLD_SIZE);
        const z = Math.floor(rng() * WORLD_SIZE);
        const h = this.lowerSurface(x, z);
        if (h < 3) continue;
        const oy = Math.floor(h - 4 - rng() * 8);
        if (oy < 1) continue;
        for (let k = 0; k < 4; k++) {
          const ox = Math.floor(rng() * 3) - 1;
          const oz = Math.floor(rng() * 3) - 1;
          const yy = oy + Math.floor(rng() * 3) - 1;
          if (yy < 1) continue;
          if (this.get(x + ox, yy, z + oz) === AIR) this.set(x + ox, yy, z + oz, AIR);
          else if (this.get(x + ox, yy, z + oz) === STONE) this.set(x + ox, yy, z + oz, IRON);
        }
      }
    }

    /** Crystal caves in air pockets on the ceiling island, and glowshrooms on its underside. */
    crystalsAndGlowshrooms(rng) {
      for (let i = 0; i < 10; i++) {
        const angle = rng() * TAU;
        const radius = 4 + rng() * 11;
        const x = Math.round(this.centre + Math.cos(angle) * radius);
        const z = Math.round(this.centre + Math.sin(angle) * radius);
        let top = this.upperUnderside(x, z, 20);
        if (top < 30) continue;
        const cy = top - 1 - Math.floor(rng() * 4);
        if (cy < 20) continue;
        for (let k = 0; k < 5; k++) {
          const ox = Math.floor(rng() * 5) - 2;
          const oz = Math.floor(rng() * 5) - 2;
          const yy = cy - Math.floor(rng() * 3);
          if (yy < 18) continue;
          const id = this.get(x + ox, yy, z + oz);
          if (id === AIR || id === STONE) this.set(x + ox, yy, z + oz, CRYSTAL);
        }
      }
      for (let i = 0; i < 16; i++) {
        const angle = rng() * TAU;
        const radius = 5 + rng() * 10;
        const x = Math.round(this.centre + Math.cos(angle) * radius);
        const z = Math.round(this.centre + Math.sin(angle) * radius);
        const top = this.upperUnderside(x, z, 20);
        if (top < 28) continue;
        if (this.get(x, top - 1, z) !== AIR) continue;
        this.set(x, top - 1, z, GLOWSHROOM);
      }
    }

  /**
   * Hang the Sunforge under the top isle near its middle, on a column with three blocks of
   * headroom below the crust, so it is reachable on foot straight after a flip.
   */
  placeSunforge() {
    const c = Math.round(this.centre);
    for (let ring = 0; ring < 10; ring++) {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU + ring * 0.37;
        const r = 1.5 + ring * 1.3;
        const x = Math.round(this.centre + Math.cos(a) * r);
        const z = Math.round(this.centre + Math.sin(a) * r);
        const crust = this.upperUnderside(x, z);
        if (crust < 30) continue;
        if (this.solid(x, crust - 1, z) || this.solid(x, crust - 2, z) || this.solid(x, crust - 3, z)) continue;
        if (this.sunstones.some((e) => e.x === x && e.z === z)) continue;
        if (Math.abs(x - c) < 1 && Math.abs(z - c) < 1) continue;
        this.sunforge = { x, y: crust, z };
        return;
      }
    }
    this.sunforge = { x: c, y: this.upperUnderside(c, c), z: c };
  }

  /**
   * Spawn on the island's highest open column near the middle, so the first frame looks out
   * over the terrain instead of into a wall of stone.
   */
  findSpawn() {
    const c = Math.round(this.centre);
    let best = null;
    for (let z = c - 8; z <= c + 8; z++) {
      for (let x = c - 8; x <= c + 8; x++) {
        let top = -1;
        for (let y = 20; y >= 8; y--) if (this.solid(x, y, z)) { top = y; break; }
        if (top < 4) continue;
        if (this.solid(x, top + 1, z) || this.solid(x, top + 2, z) || this.solid(x, top + 3, z)) continue;
        const score = top * 100 - Math.hypot(x - this.centre, z - this.centre);
        if (!best || score > best.score) best = { x, z, top, score };
      }
    }
    if (best) {
      this.spawn = { x: best.x + 0.5, y: best.top + 1 + 0.9 + 0.02, z: best.z + 0.5 };
      return;
    }
    this.spawn = { x: this.centre + 0.5, y: 20, z: this.centre + 0.5 };
  }

  // ---- queries ----------------------------------------------------------------------------

  sunstonesLeft() {
    let n = 0;
    for (const e of this.sunstones) if (!e.taken) n += 1;
    return n;
  }

  sunstoneAt(x, y, z) {
    return this.sunstones.find((e) => !e.taken && e.x === x && e.y === y && e.z === z) ?? null;
  }

  /** Stand-in for the player: true when any block in this box is solid. */
  boxBlocked(minX, minY, minZ, maxX, maxY, maxZ) {
    const x0 = Math.floor(minX + 1e-4);
    const x1 = Math.floor(maxX - 1e-4);
    const y0 = Math.floor(minY + 1e-4);
    const y1 = Math.floor(maxY - 1e-4);
    const z0 = Math.floor(minZ + 1e-4);
    const z1 = Math.floor(maxZ - 1e-4);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (this.solid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Amanatides–Woo voxel walk. Returns the first solid block along the ray with the normal of
   * the face it was entered through, or null.
   */
  raycast(ox, oy, oz, dx, dy, dz, maxDistance) {
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    if (!this.inside(x, y, z)) return null;
    if (this.data[this.idx(x, y, z)] !== AIR) return null;

    const stepX = dx > 0 ? 1 : -1;
    const stepY = dy > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tDeltaX : Infinity;
    let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - oy : oy - y) * tDeltaY : Infinity;
    let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tDeltaZ : Infinity;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;

    for (let guard = 0; guard < 512; guard++) {
      if (this.get(x, y, z) !== AIR) return { x, y, z, nx, ny, nz, distance: t };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
        nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0; ny = 0; nz = -stepZ;
      }
      if (t > maxDistance) return null;
      if (!this.inside(x, y, z)) return null;
    }
    return null;
  }
}

/** A block's raw face colour, shared by the mesher and the HUD swatches. */
export function blockColour(id, face) {
  const b = BLOCKS[id];
  if (!b) return 0xffffff;
  return b.faces[face] ?? b.faces.side;
}
