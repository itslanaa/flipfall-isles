// Everything three.js: the chunk meshes with baked ambient occlusion, the sky dome, block
// picking highlight, ember halos and the little debris burst when a block breaks.

import * as THREE from '../vendor/three.module.min.js';
import { AIR, BLOCKS, CHUNK_SIZE, MIRROR_PLANE, SKY, WORLD_SIZE } from './config.js';
import { hash3 } from './random.js';

const CHUNKS_PER_AXIS = WORLD_SIZE / CHUNK_SIZE;

/**
 * Each face: its normal, its two in-plane axes, which palette face it shows and how much
 * skylight it catches. Corners are generated from the tangents so winding can be checked.
 */
const FACE_DEFS = [
  { normal: [1, 0, 0], ta: [0, 0, 1], tb: [0, 1, 0], palette: 'side', shade: 0.84 },
  { normal: [-1, 0, 0], ta: [0, 0, 1], tb: [0, 1, 0], palette: 'side', shade: 0.84 },
  { normal: [0, 1, 0], ta: [1, 0, 0], tb: [0, 0, 1], palette: 'top', shade: 1.0 },
  { normal: [0, -1, 0], ta: [1, 0, 0], tb: [0, 0, 1], palette: 'bottom', shade: 0.7 },
  { normal: [0, 0, 1], ta: [1, 0, 0], tb: [0, 1, 0], palette: 'side', shade: 0.94 },
  { normal: [0, 0, -1], ta: [1, 0, 0], tb: [0, 1, 0], palette: 'side', shade: 0.94 },
];

const QUAD_UV = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

// Work out, once, the corner offsets and the triangle order that faces outward.
for (const def of FACE_DEFS) {
  const [nx, ny, nz] = def.normal;
  const [ax, ay, az] = def.ta;
  const [bx, by, bz] = def.tb;
  def.corners = QUAD_UV.map(([u, v]) => [
    nx * 0.5 + ax * u * 0.5 + bx * v * 0.5 + 0.5,
    ny * 0.5 + ay * u * 0.5 + by * v * 0.5 + 0.5,
    nz * 0.5 + az * u * 0.5 + bz * v * 0.5 + 0.5,
  ]);
  def.uvs = QUAD_UV;
  const p0 = def.corners[0];
  const p1 = def.corners[1];
  const p2 = def.corners[2];
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  const cx = e1[1] * e2[2] - e1[2] * e2[1];
  const cy = e1[2] * e2[0] - e1[0] * e2[2];
  const cz = e1[0] * e2[1] - e1[1] * e2[0];
  const outward = cx * nx + cy * ny + cz * nz > 0;
  def.order = outward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
}

const aoCurve = (side1, side2, corner) => {
  if (side1 && side2) return 0.56;
  return 1 - (side1 ? 0.17 : 0) - (side2 ? 0.17 : 0) - (corner ? 0.08 : 0);
};

const PALETTE_LINEAR = new Map();
function faceColour(id, face, jitter) {
  const key = `${id}:${face}`;
  let base = PALETTE_LINEAR.get(key);
  if (!base) {
    base = new THREE.Color(BLOCKS[id].faces[face]);
    PALETTE_LINEAR.set(key, base);
  }
  return base.clone().multiplyScalar(jitter);
}

export class GameRenderer {
  constructor(canvas, world) {
    this.world = world;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x0b0d1c, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(SKY.haze, 0.0052);
    this.camera = new THREE.PerspectiveCamera(85, 1, 0.06, 520);

    this.chunkMeshes = new Map();
    this.pending = [];
    this.elapsed = 0;
    this.wave = 1;

    this.buildLights();
    this.buildSky();
    this.buildHighlight();
    this.buildParticles();
    this.buildStorm();
    this.buildForge();
    this.sunstoneSprites = new Map();
    this.emberSprites = new Map();
    this.wispSprites = new Map();
    this.resolveSize();
  }

  // ---- scene furniture --------------------------------------------------------------------

  buildLights() {
    // three.js lights are physical: the intensities are large so faces reach full colour.
    const hemi = new THREE.HemisphereLight(0xb9c8ff, 0x8a6a86, 3.1);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffd9b8, 3.2);
    sun.position.set(0.7, 1, 0.45).multiplyScalar(90);
    this.scene.add(sun);
    // Under-light: the ceiling island is lit from below by the haze in the gap.
    const under = new THREE.DirectionalLight(0xc9bfe8, 2.6);
    under.position.set(-0.4, -1, -0.6).multiplyScalar(80);
    this.scene.add(under);
    this.sun = sun;
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(340, 24, 16);
    const pos = geo.attributes.position;
    const colours = new Float32Array(pos.count * 3);
    const top = new THREE.Color(SKY.top);
    const horizon = new THREE.Color(SKY.horizon);
    const haze = new THREE.Color(SKY.haze);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) / 340 + 1) / 2; // 0 bottom, 1 top
      if (t > 0.5) c.copy(horizon).lerp(top, Math.min(1, (t - 0.5) * 2.4));
      else c.copy(haze).lerp(horizon, Math.min(1, t * 2.6));
      colours[i * 3] = c.r;
      colours[i * 3 + 1] = c.g;
      colours[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // A soft sun pinned to the dome, in the direction the key light comes from.
    const dir = new THREE.Vector3(0.7, 0.3, 0.45).normalize().multiplyScalar(322);
    const sunMat = new THREE.SpriteMaterial({
      map: this.sunstoneTexture(), color: 0xffe0bd, transparent: true, opacity: 0.75,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.sunSprite = new THREE.Sprite(sunMat);
    this.sunSprite.position.copy(dir);
    this.sunSprite.scale.setScalar(120);
    this.sky.add(this.sunSprite);

    // Procedural clouds pinned to the dome so the sky never reads as empty.
    const cloudTex = this.cloudTexture();
    const rng = (n) => {
      let s = (n * 9301 + 49297) % 233280;
      return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    };
    const r = rng(this.world.seed + 1);
    this.clouds = [];
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.SpriteMaterial({
        map: cloudTex, color: 0xffffff, transparent: true, opacity: 0.35 + r() * 0.3,
        depthWrite: false, fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      const theta = r() * Math.PI * 2;
      const phi = -0.02 + r() * 0.5; // cluster along the horizon and up into mid-sky
      const radius = 330;
      sprite.position.set(
        Math.cos(theta) * Math.cos(phi) * radius,
        Math.sin(phi) * radius,
        Math.sin(theta) * Math.cos(phi) * radius,
      );
      const s = 40 + r() * 90;
      sprite.scale.set(s * 1.6, s * 0.55, 1);
      this.sky.add(sprite);
      this.clouds.push(sprite);
    }

    // Distant floating islets in the background, so play views have depth.
    this.distantIslets = new THREE.Group();
    const rockMat = new THREE.MeshBasicMaterial({ color: 0x7b6a92, fog: false });
    const crustMat = new THREE.MeshBasicMaterial({ color: 0x9fd6ad, fog: false });
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const wide = 16 + r() * 14;
      const deep = 11 + r() * 9;
      const base = new THREE.Mesh(new THREE.BoxGeometry(wide, 5 + r() * 3, deep), rockMat);
      g.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(wide * 0.86, 1.4, deep * 0.86), crustMat);
      top.position.y = 3.1;
      g.add(top);
      const theta = (i / 6) * Math.PI * 2 + r() * 0.6;
      const phi = 0.06 + r() * 0.26;
      const radius = 240 + r() * 50;
      g.position.set(
        Math.cos(theta) * Math.cos(phi) * radius,
        Math.sin(phi) * radius,
        Math.sin(theta) * Math.cos(phi) * radius,
      );
      g.rotation.y = r() * Math.PI * 2;
      this.distantIslets.add(g);
    }
    this.sky.add(this.distantIslets);
  }

  cloudTexture() {
    if (this._cloudTex) return this._cloudTex;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 6; i++) {
      const cx = 60 + Math.random() * 136;
      const cy = 80 + Math.random() * 96;
      const rx = 40 + Math.random() * 60;
      const ry = 22 + Math.random() * 34;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
      g.addColorStop(0, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, Math.random() * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    this._cloudTex = new THREE.CanvasTexture(canvas);
    return this._cloudTex;
  }

  buildHighlight() {
    const box = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    const edges = new THREE.EdgesGeometry(box);
    const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthTest: true });
    this.highlightMesh = new THREE.LineSegments(edges, mat);
    this.highlightMesh.visible = false;
    this.scene.add(this.highlightMesh);
  }

  /** The Sunforge: a dark plinth hanging under the crust with a lit ember at its heart. */
  buildForge() {
    const spot = this.world.sunforge;
    if (!spot) return;
    const group = new THREE.Group();
    const stone = new THREE.MeshLambertMaterial({ color: 0x372f52 });
    const trim = new THREE.MeshLambertMaterial({ color: 0x8b7fb8 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.55, 0.92), stone);
    plinth.position.y = -0.3;
    group.add(plinth);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.1, 1.04), trim);
    rim.position.y = -0.02;
    group.add(rim);
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46),
      new THREE.MeshBasicMaterial({ color: 0xffd2a4 }),
    );
    gem.position.y = -0.62;
    group.add(gem);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.sunstoneTexture(), color: 0xffa060, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9, fog: false,
    }));
    halo.scale.setScalar(3.2);
    halo.position.y = -0.62;
    group.add(halo);

    const light = new THREE.PointLight(0xff9a5c, 20, 12, 1.7);
    light.position.y = -0.7;
    group.add(light);

    group.position.set(spot.x + 0.5, spot.y - 0.02, spot.z + 0.5);
    this.scene.add(group);
    this.forge = group;
    this.forgeHalo = halo;
    this.forgeLight = light;
    this.forgeGem = gem;
  }

  /** A small four-pointed spark for a shard lying on the ground. */
  emberTexture() {
    if (this._emberTex2) return this._emberTex2;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 246, 220, 1)');
    g.addColorStop(0.25, 'rgba(255, 170, 90, 0.95)');
    g.addColorStop(0.6, 'rgba(255, 110, 70, 0.35)');
    g.addColorStop(1, 'rgba(255, 90, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255, 230, 190, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, 6);
    ctx.lineTo(size / 2, size - 6);
    ctx.moveTo(6, size / 2);
    ctx.lineTo(size - 6, size / 2);
    ctx.stroke();
    this._emberTex2 = new THREE.CanvasTexture(canvas);
    return this._emberTex2;
  }

  /** A wisp: cold white core inside a slow violet halo. */
  wispTexture() {
    if (this._wispTex) return this._wispTex;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(245, 252, 255, 1)');
    g.addColorStop(0.16, 'rgba(190, 240, 255, 0.95)');
    g.addColorStop(0.42, 'rgba(140, 190, 255, 0.45)');
    g.addColorStop(0.75, 'rgba(170, 130, 255, 0.16)');
    g.addColorStop(1, 'rgba(150, 120, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.fill();
    this._wispTex = new THREE.CanvasTexture(canvas);
    return this._wispTex;
  }

  buildParticles() {
    const count = 220;
    this.particleCount = count;
    this.particlePositions = new Float32Array(count * 3);
    this.particleColours = new Float32Array(count * 3);
    this.particles = Array.from({ length: count }, () => ({
      life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, x: 0, y: 0, z: 0,
    }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.particleColours, 3));
    const mat = new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false });
    this.particleMesh = new THREE.Points(geo, mat);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.particleCursor = 0;
  }

  /** Storm rain for higher waves: a veil of falling streaks around the camera. */
  buildStorm() {
    const count = 140;
    this.stormCount = count;
    this.stormPositions = new Float32Array(count * 3);
    this.stormParticles = Array.from({ length: count }, () => ({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1,
    }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.stormPositions, 3));
    const mat = new THREE.PointsMaterial({ size: 0.09, color: 0xb8c6e6, transparent: true, opacity: 0.7, depthWrite: false });
    this.stormMesh = new THREE.Points(geo, mat);
    this.stormMesh.frustumCulled = false;
    this.scene.add(this.stormMesh);
    this.stormReady = false;
  }

  // ---- chunk meshing ----------------------------------------------------------------------

  queueAllChunks() {
    this.pending = [];
    for (let cy = 0; cy < CHUNKS_PER_AXIS; cy++) {
      for (let cz = 0; cz < CHUNKS_PER_AXIS; cz++) {
        for (let cx = 0; cx < CHUNKS_PER_AXIS; cx++) {
          this.pending.push(`${cx},${cy},${cz}`);
        }
      }
    }
    // Nearest first would be nicer; a simple sort by height reads well as it fills in.
    this.pending.sort((a, b) => a.localeCompare(b));
  }

  buildChunk(key) {
    const [cx, cy, cz] = key.split(',').map(Number);
    const world = this.world;
    const x0 = cx * CHUNK_SIZE;
    const y0 = cy * CHUNK_SIZE;
    const z0 = cz * CHUNK_SIZE;

    const positions = [];
    const normals = [];
    const colours = [];

    for (let y = y0; y < y0 + CHUNK_SIZE; y++) {
      for (let z = z0; z < z0 + CHUNK_SIZE; z++) {
        for (let x = x0; x < x0 + CHUNK_SIZE; x++) {
          const id = world.get(x, y, z);
          if (id === AIR) continue;
          const block = BLOCKS[id];
          if (!block) continue;
          const jitter = 0.93 + hash3(x, y, z, 977) * 0.14;
          // The ceiling island is the lower one turned over: what faces the void is its crust,
          // so its top and bottom palette entries swap. That is why it does not read as a slab.
          const overhead = y > MIRROR_PLANE / 2;

          for (let f = 0; f < 6; f++) {
            const def = FACE_DEFS[f];
            const [nx, ny, nz] = def.normal;
            if (world.get(x + nx, y + ny, z + nz) !== AIR) continue;

            let palette = def.palette;
            if (overhead && (palette === 'top' || palette === 'bottom')) {
              palette = palette === 'top' ? 'bottom' : 'top';
            }
            const colour = faceColour(id, palette, jitter);
            const [ax, ay, az] = def.ta;
            const [bx, by, bz] = def.tb;

            const shades = def.corners.map((_, i) => {
              const u = def.uvs[i][0];
              const v = def.uvs[i][1];
              const s1 = world.get(x + nx + ax * u, y + ny + ay * u, z + nz + az * u) !== AIR ? 1 : 0;
              const s2 = world.get(x + nx + bx * v, y + ny + by * v, z + nz + bz * v) !== AIR ? 1 : 0;
              const cr = world.get(x + nx + ax * u + bx * v, y + ny + ay * u + by * v, z + nz + az * u + bz * v) !== AIR ? 1 : 0;
              return def.shade * aoCurve(s1, s2, cr);
            });

            for (const idx of def.order) {
              const c = def.corners[idx];
              positions.push(x + c[0], y + c[1], z + c[2]);
              normals.push(nx, ny, nz);
              const s = shades[idx];
              colours.push(colour.r * s, colour.g * s, colour.b * s);
            }
          }
        }
      }
    }

    const existing = this.chunkMeshes.get(key);
    if (existing) {
      this.scene.remove(existing);
      existing.geometry.dispose();
    }
    if (positions.length === 0) {
      this.chunkMeshes.delete(key);
      return;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geo.computeBoundingSphere();

    if (!this.blockMaterial) {
      this.blockMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    }
    const mesh = new THREE.Mesh(geo, this.blockMaterial);
    mesh.frustumCulled = true;
    this.scene.add(mesh);
    this.chunkMeshes.set(key, mesh);
  }

  rebuildAll() {
    for (const mesh of this.chunkMeshes.values()) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunkMeshes.clear();
    this.queueAllChunks();
    this.flushPending(9999);
  }

  flushPending(limit) {
    let n = 0;
    while (this.pending.length > 0 && n < limit) {
      this.buildChunk(this.pending.shift());
      n += 1;
    }
  }

  // ---- ember halos ------------------------------------------------------------------------

  sunstoneTexture() {
    if (this._emberTex) return this._emberTex;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 214, 160, 0.95)');
    g.addColorStop(0.35, 'rgba(255, 156, 108, 0.45)');
    g.addColorStop(1, 'rgba(255, 120, 160, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    this._emberTex = new THREE.CanvasTexture(canvas);
    return this._emberTex;
  }

  syncSunstones(embers) {
    const tex = this.sunstoneTexture();
    for (const e of embers) {
      const key = `${e.x},${e.y},${e.z}`;
      const existing = this.sunstoneSprites.get(key);
      if (e.taken) {
        if (existing) {
          this.scene.remove(existing);
          existing.material.dispose();
          this.sunstoneSprites.delete(key);
        }
        continue;
      }
      if (existing) continue;
      const mat = new THREE.SpriteMaterial({
        map: tex, color: 0xffffff, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.85, fog: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.setScalar(1.9);
      sprite.position.set(e.x + 0.5, e.y + 0.5, e.z + 0.5);
      this.scene.add(sprite);
      this.sunstoneSprites.set(key, sprite);
    }
  }

  // ---- embers, wisps, forge ---------------------------------------------------------------

  /** Draw every live shard; the sprites are keyed by the shard object itself. */
  syncEmbers(items) {
    const tex = this.emberTexture();
    for (const item of items) {
      const existing = this.emberSprites.get(item);
      if (!item.alive) {
        if (existing) {
          this.scene.remove(existing);
          existing.material.dispose();
          this.emberSprites.delete(item);
        }
        continue;
      }
      if (!existing) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, color: 0xffffff, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, opacity: 0.95, fog: false,
        }));
        sprite.scale.setScalar(0.62);
        this.scene.add(sprite);
        this.emberSprites.set(item, sprite);
      }
    }
  }

  /** Draw a glowing orb per wisp; its pulse is the warning the flip stays fair on. */
  syncWisps(items) {
    const tex = this.wispTexture();
    for (const w of items) {
      let sprite = this.wispSprites.get(w);
      if (!sprite) {
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, color: 0xffffff, transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, opacity: 0.9, fog: false,
        }));
        sprite.scale.setScalar(2.2);
        this.scene.add(sprite);
        this.wispSprites.set(w, sprite);
      }
    }
  }

  // ---- feedback ---------------------------------------------------------------------------

  burst(x, y, z, colour, count = 14) {
    const c = new THREE.Color(colour);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particleCount;
      p.x = x + 0.2 + Math.random() * 0.6;
      p.y = y + 0.2 + Math.random() * 0.6;
      p.z = z + 0.2 + Math.random() * 0.6;
      p.vx = (Math.random() - 0.5) * 4;
      p.vy = (Math.random() - 0.2) * 4;
      p.vz = (Math.random() - 0.5) * 4;
      p.maxLife = 0.5 + Math.random() * 0.5;
      p.life = p.maxLife;
      const k = this.particleCursor * 3;
      this.particleColours[k] = c.r;
      this.particleColours[k + 1] = c.g;
      this.particleColours[k + 2] = c.b;
    }
  }

  showHighlight(block, gravityDir = 1) {
    if (!block) {
      this.highlightMesh.visible = false;
      return;
    }
    this.highlightMesh.visible = true;
    this.highlightMesh.position.set(block.x + 0.5, block.y + 0.5, block.z + 0.5);
    this.highlightMesh.scale.setScalar(1.006);
    void gravityDir;
  }

  // ---- frame ------------------------------------------------------------------------------

  setWave(n) {
    this.wave = Math.max(1, n | 0);
  }

  aim(eye, yaw, pitch, roll) {
    this.camera.position.set(eye.x, eye.y, eye.z);
    this.camera.rotation.set(pitch, yaw, roll, 'YXZ');
  }

  lookAt(target) {
    this.camera.lookAt(target.x, target.y, target.z);
  }

  resolveSize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.elapsed += dt;
    for (const key of this.world.dirty) {
      if (!this.pending.includes(key)) this.pending.push(key);
    }
    this.world.dirty.clear();
    this.flushPending(6);

    const positions = this.particleMesh.geometry.attributes.position;
    const colours = this.particleMesh.geometry.attributes.color;
    let live = 0;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (p.life <= 0) {
        positions.setXYZ(i, 0, -999, 0);
        continue;
      }
      p.life -= dt;
      p.vy -= 16 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      positions.setXYZ(i, p.x, p.y, p.z);
      const fade = Math.max(0, p.life / p.maxLife);
      colours.setXYZ(i, fade, fade, fade);
      live += 1;
    }
    if (live > 0 || this.elapsed < 1) {
      positions.needsUpdate = true;
      colours.needsUpdate = true;
    }

    for (const sprite of this.sunstoneSprites.values()) {
      sprite.material.opacity = 0.7 + Math.sin(this.elapsed * 2.6 + sprite.position.x) * 0.2;
      sprite.scale.setScalar(2.3 + Math.sin(this.elapsed * 2.2 + sprite.position.z) * 0.16);
    }
    for (const [item, sprite] of this.emberSprites) {
      const bob = Math.sin(this.elapsed * 2.4 + item.phase) * 0.11;
      sprite.position.set(item.x, item.y + bob, item.z);
      sprite.material.opacity = 0.7 + Math.sin(this.elapsed * 3.4 + item.phase) * 0.25;
      sprite.scale.setScalar(0.58 + Math.sin(this.elapsed * 2.8 + item.phase) * 0.07);
    }
    for (const [wisp, sprite] of this.wispSprites) {
      sprite.position.set(wisp.x, wisp.y, wisp.z);
      const glow = 1 + wisp.pulse * 0.45;
      sprite.scale.setScalar(2.1 * glow);
      sprite.material.opacity = 0.62 + wisp.pulse * 0.35;
    }
    if (this.forgeHalo) {
      const beat = 0.5 + 0.5 * Math.sin(this.elapsed * 2.1);
      this.forgeHalo.scale.setScalar(2.9 + beat * 0.7);
      this.forgeHalo.material.opacity = 0.72 + beat * 0.26;
      this.forgeLight.intensity = 15 + beat * 8;
      this.forgeGem.rotation.y = this.elapsed * 0.9;
    }
    // Sky darkens and storm rain builds as the waves rise.
    const waveT = Math.max(0, Math.min(1, (this.wave - 1) / (6 - 1)));
    const skyColor = 1 - waveT * 0.42;
    this.sky.material.color.setRGB(skyColor, skyColor * 0.92, skyColor * 0.98);
    if (this.scene.fog) {
      this.scene.fog.density = 0.0052 + waveT * 0.009;
      const fogR = 0.4 + waveT * 0.05;
      const fogG = 0.35 + waveT * 0.05;
      const fogB = 0.45 + waveT * 0.1;
      this.scene.fog.color.setRGB(fogR, fogG, fogB);
    }

    // Storm particles: only past wave 1, fall as rain around the camera.
    const stormActive = this.wave >= 2;
    this.stormMesh.visible = stormActive;
    if (stormActive) {
      const cx = this.camera.position.x;
      const cy = this.camera.position.y;
      const cz = this.camera.position.z;
      for (let i = 0; i < this.stormCount; i++) {
        const p = this.stormParticles[i];
        if (p.life <= 0) {
          p.x = cx + (Math.random() - 0.5) * 46;
          p.y = cy + 12 + Math.random() * 22;
          p.z = cz + (Math.random() - 0.5) * 46;
          p.vx = (Math.random() - 0.5) * 1.6;
          p.vy = -9 - Math.random() * 7;
          p.vz = (Math.random() - 0.5) * 1.6;
          p.life = 1.1 + Math.random() * 0.6;
          p.maxLife = p.life;
        }
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.life <= 0 || p.y < cy - 34) p.life = 0;
        const k = i * 3;
        if (p.life > 0) {
          this.stormPositions[k] = p.x;
          this.stormPositions[k + 1] = p.y;
          this.stormPositions[k + 2] = p.z;
        } else {
          this.stormPositions[k] = 0;
          this.stormPositions[k + 1] = -999;
          this.stormPositions[k + 2] = 0;
        }
      }
      this.stormMesh.geometry.attributes.position.needsUpdate = true;
      this.stormMesh.material.opacity = 0.25 + waveT * 0.55;
    }

    this.sky.position.copy(this.camera.position);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
