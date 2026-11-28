// Flipfall Isles — assembles the pieces and runs the frame loop. Title, playing, won; who owns
// the camera, when the clock runs, and what a click does in each state.

import {
  AIR, BLOCKS, DIRT, FLIP, HOTBAR, LEAVES, PALE, PLAYER, SHARD_COUNT, SUNSTONE, WOOD,
} from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { GravityFlip } from './flip.js';
import { GameRenderer } from './render.js';
import { Input } from './input.js';
import { Hud, formatTime } from './hud.js';
import { Sound } from './audio.js';

const BEST_KEY = 'flipfall-isles-best';

const params = new URLSearchParams(location.search);
const requestedSeed = Number(params.get('seed'));
const seed = Number.isFinite(requestedSeed) && requestedSeed > 0 ? Math.floor(requestedSeed) : 7;
const shot = params.get('shot');

const canvas = document.getElementById('view');
const world = new World(seed);
const view = new GameRenderer(canvas, world);
const player = new Player(world);
const flip = new GravityFlip();
const hud = new Hud();
const sound = new Sound();

const maxHealth = 3;
let currentHealth = maxHealth;

const run = {
  mode: 'title',       // title | playing | won
  elapsed: 0,
  selected: 0,
  target: null,
  breakTimer: 0,
  placeTimer: 0,
  hadLock: false,
  paused: false,
  best: loadBest(),
  readyFrames: 0,
  stepTimer: 0,
};

const pristine = world.data.slice();
const pristineSunstones = world.sunstones.map((e) => ({ x: e.x, y: e.y, z: e.z }));

const input = new Input(canvas, {
  onLockChange: (locked) => {
    if (locked) {
      run.hadLock = true;
      run.paused = false;
      hud.showPause(false);
    } else if (run.mode === 'playing' && run.hadLock) {
      run.paused = true;
      hud.showPause(true);
    }
  },
});

// ---- best time ----------------------------------------------------------------------------

function loadBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(seconds) {
  try {
    localStorage.setItem(BEST_KEY, String(seconds));
  } catch {
    /* private mode: the run still counts, it just is not remembered */
  }
}

// ---- world / run lifecycle ----------------------------------------------------------------

function resetWorld() {
  world.data.set(pristine);
  world.sunstones = pristineSunstones.map((e) => ({ ...e, taken: false }));
  world.dirty.clear();
  view.rebuildAll();
  view.syncSunstones(world.sunstones);
}

function selectBlock(index) {
  run.selected = (index + HOTBAR.length) % HOTBAR.length;
  hud.setSelected(run.selected);
}

function startRun() {
  run.mode = 'playing';
  run.elapsed = 0;
  run.breakTimer = 0;
  run.placeTimer = 0;
  run.paused = false;
  player.respawn();
  // Face out over the island rather than into the middle of it.
  player.yaw = Math.atan2(-(player.pos.x - world.centre), -(player.pos.z - world.centre));
  player.pitch = -0.08;
  player.blocksPlaced = 0;
  flip.reset();
  sound.wake();
  hud.hideTitle();
  hud.hideEnd();
  hud.showPause(false);
  hud.setGravity('Down');
  hud.setClock(0);
  hud.setShards(0, world.sunstones.length);
  hud.setHearts(currentHealth);
  input.lock();
}

function restartRun() {
  resetWorld();
  startRun();
  hud.toast('New isles, new fall', 1400);
}

function takeSunstone(block) {
  const sunstone = world.sunstoneAt(block.x, block.y, block.z);
  if (!sunstone) return false;
  sunstone.taken = true;
  view.syncSunstones(world.sunstones);
  hud.flash();
  sound.sunstone();
  const left = world.sunstonesLeft();
  hud.setShards(world.sunstones.length - left, world.sunstones.length);
  hud.toast(left === 0 ? 'Every sunstone is yours' : `${left} sunstone${left === 1 ? '' : 's'} to go`);
  if (left === 0) finishRun();
  return true;
}

function finishRun() {
  run.mode = 'won';
  input.unlock();
  const seconds = run.elapsed;
  const best = run.best === null ? seconds : Math.min(run.best, seconds);
  if (run.best === null || seconds < run.best) {
    run.best = seconds;
    saveBest(seconds);
  }
  hud.setClock(seconds);
  hud.showEnd({ time: seconds, best, placed: player.blocksPlaced });
  sound.win();
}

// ---- actions ------------------------------------------------------------------------------

function mine() {
  const t = run.target;
  if (!t) return;
  const id = world.get(t.x, t.y, t.z);
  if (id === AIR) return;
  const hex = BLOCKS[id]?.faces.top ?? 0xffffff;
  world.set(t.x, t.y, t.z, AIR);
  view.burst(t.x, t.y, t.z, hex, 12);
  sound.dig();
  takeSunstone(t);
}

function place() {
  const t = run.target;
  if (!t) return;
  const x = t.x + t.nx;
  const y = t.y + t.ny;
  const z = t.z + t.nz;
  if (!world.inside(x, y, z) || world.solid(x, y, z)) return;
  if (overlapsPlayer(x, y, z)) return;
  world.set(x, y, z, HOTBAR[run.selected]);
  player.blocksPlaced += 1;
  sound.place();
}

function overlapsPlayer(x, y, z) {
  const hw = player.halfWidth + 0.02;
  const hh = player.halfHeight + 0.02;
  const p = player.pos;
  return x < p.x + hw && x + 1 > p.x - hw
    && y < p.y + hh && y + 1 > p.y - hh
    && z < p.z + hw && z + 1 > p.z - hw;
}

/** Nearest solids along the view ray, or null. */
function pickTarget() {
  const eye = player.eye();
  const cp = Math.cos(player.pitch);
  const dx = -Math.sin(player.yaw) * cp;
  const dy = Math.sin(player.pitch);
  const dz = -Math.cos(player.yaw) * cp;
  return world.raycast(eye.x, eye.y, eye.z, dx, dy, dz, PLAYER.reach);
}

// ---- frame --------------------------------------------------------------------------------

function titleCamera() {
  const t = view.elapsed;
  const c = world.centre;
  const angle = 0.62 + t * 0.05;
  const radius = 63;
  // The eye drifts through the gap between the two islands, so both hang in frame.
  const eyeY = 31.5 + Math.sin(t * 0.17) * 1.5;
  view.camera.position.set(c + Math.cos(angle) * radius, eyeY, c + Math.sin(angle) * radius);
  view.camera.lookAt(c, 31.5, c);
}

function playingCamera() {
  const eye = player.eye();
  view.aim(eye, player.yaw, player.pitch, flip.roll);
}

function updatePlaying(dt) {
  if (run.paused) {
    playingCamera();
    return;
  }

  const look = input.takeLook();
  player.yaw -= look.dx * flip.dir;
  player.pitch -= look.dy * flip.dir;
  player.pitch = Math.max(-1.54, Math.min(1.54, player.pitch));

  if (input.tappedKey('KeyG') && flip.flip()) {
    player.vel.y = -FLIP.launch * flip.dir;
    player.onGround = false;
    sound.flip();
    hud.setGravity(flip.label);
    hud.toast(flip.flipped ? 'Falling up' : 'Falling down', 1100);
  }
  if (input.tappedKey('KeyR')) {
    restartRun();
    return;
  }
  for (let i = 0; i < HOTBAR.length; i++) {
    if (input.tappedKey(`Digit${i + 1}`)) selectBlock(i);
  }
  const wheel = input.takeWheel();
  if (wheel !== 0) selectBlock(run.selected + wheel);

  flip.update(dt);
  const wasGround = player.onGround;
  // A staged screenshot holds its pose; every other frame runs the physics for real.
  const frozen = Boolean(shot) && shot !== 'start';
  if (shot === 'flip') flip.roll = 2.15;
  if (!frozen) player.update(dt, flip.dir, input.move());

  if (!wasGround && player.onGround) sound.step();
  if (player.onGround) {
    run.stepTimer += dt;
    const speed = Math.hypot(player.vel.x, player.vel.z);
    if (speed > 2 && run.stepTimer > 0.36) {
      run.stepTimer = 0;
      sound.step();
    }
  }

  if (player.inVoid()) {
    currentHealth -= 1;
    if (currentHealth <= 0) {
      sound.thud();
      hud.showGameOver(run.elapsed, world.sunstones.length - world.sunstonesLeft(), world.sunstones.length);
      run.mode = 'gameover';
      input.unlock();
      hud.toast('Crumbled to dust', 2200);
      return;
    }
    player.respawn();
    flip.reset();
    hud.setGravity('Down');
    sound.thud();
    hud.toast('The void hands you back', 1400);
    hud.setHearts(currentHealth);
  }

  run.elapsed += dt;
  hud.setClock(run.elapsed);

  playingCamera();
  run.target = pickTarget();
  view.showHighlight(run.target, flip.dir);

  run.breakTimer = Math.max(0, run.breakTimer - dt);
  run.placeTimer = Math.max(0, run.placeTimer - dt);
  if (!run.paused) {
    if (input.buttons.has(0) && run.breakTimer === 0) {
      mine();
      run.breakTimer = PLAYER.breakCooldown;
    }
    if (input.buttons.has(2) && run.placeTimer === 0) {
      place();
      run.placeTimer = PLAYER.placeCooldown;
    }
  }
  hud.setShards(world.sunstones.length - world.sunstonesLeft(), world.sunstones.length);
  hud.setHearts(currentHealth);
}

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  view.update(dt);

  if (run.mode === 'title') {
    run.readyFrames += 1;
    titleCamera();
  } else if (run.mode === 'playing') {
    run.readyFrames += 1;
    updatePlaying(dt);
  } else {
    run.readyFrames += 1;
    playingCamera();
    view.showHighlight(null);
  }

  view.render();
  input.endFrame();

  if (shot && !window.__shotReady && run.readyFrames > 10 && view.pending.length === 0) {
    window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

// ---- boot ---------------------------------------------------------------------------------

addEventListener('resize', () => view.resolveSize());

document.getElementById('playBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  startRun();
});
canvas.addEventListener('click', () => {
  if (run.mode === 'title') startRun();
  else if (run.mode === 'playing' && !input.locked) input.lock();
});
document.getElementById('pause').addEventListener('click', () => {
  if (run.mode === 'playing') input.lock();
});
addEventListener('keydown', (e) => {
  if (e.code !== 'Enter') return;
  if (run.mode === 'title') startRun();
  else if (run.mode === 'won' || run.mode === 'gameover') restartRun();
});

hud.setShards(0, SHARD_COUNT);
hud.showTitle(run.best);
view.queueAllChunks();
view.syncSunstones(world.sunstones);

// ---- screenshot scenes --------------------------------------------------------------------

/** The island's highest point near the middle, looking out over the slope and the void. */
function standHigh() {
  let bestX = Math.round(world.centre);
  let bestZ = Math.round(world.centre);
  let bestTop = -1;
  for (let z = Math.round(world.centre) - 12; z <= Math.round(world.centre) + 12; z++) {
    for (let x = Math.round(world.centre) - 12; x <= Math.round(world.centre) + 12; x++) {
      const top = standingTop(x, z);
      // Island crust only: the drifting rocks sit well above this band.
      if (top < 8 || top > 20) continue;
      if (top > bestTop) {
        bestTop = top;
        bestX = x;
        bestZ = z;
      }
    }
  }
  if (bestTop < 3) return false;
  const px = bestX + 0.5;
  const pz = bestZ + 0.5;
  const cy = bestTop + 1 + 0.9 + 0.02;
  if (world.boxBlocked(px - 0.31, cy - 0.9, pz - 0.31, px + 0.31, cy + 0.9, pz + 0.31)) return false;
  player.placeAt(px, cy, pz);
  player.yaw = Math.atan2(-(px - world.centre), -(pz - world.centre));
  return true;
}

/** Stand on one of the drifting rocks between the islands; the whole gap in one frame. */
function standOnRock() {
  const ranked = [...world.rocks]
    .filter((r) => r.cy >= 27 && r.cy <= 38)
    .sort((a, b) => Math.abs(a.cy - 33) - Math.abs(b.cy - 33));
  for (const r of ranked) {
    for (let y = r.cy + 5; y >= r.cy - 5; y--) {
      if (!world.solid(r.cx, y, r.cz)) continue;
      const cx = r.cx + 0.5;
      const cz = r.cz + 0.5;
      const cy = y + 1 + 0.9 + 0.02;
      if (world.boxBlocked(cx - 0.31, cy - 0.9, cz - 0.31, cx + 0.31, cy + 0.9, cz + 0.31)) break;
      player.placeAt(cx, cy, cz);
      player.yaw = Math.atan2(world.centre - cx, world.centre - cz);
      return true;
    }
  }
  return false;
}

/** A rim angle whose view inward has no drifting rock in the way (staging only). */
function clearAngle() {
  let best = 0.22;
  let bestScore = -Infinity;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const px = world.centre + Math.cos(a) * 10;
    const pz = world.centre + Math.sin(a) * 10;
    const vx = world.centre - px;
    const vz = world.centre - pz;
    const vlen = Math.hypot(vx, vz);
    let score = 0;
    for (const r of world.rocks) {
      const dx = r.cx - px;
      const dz = r.cz - pz;
      const horiz = Math.hypot(dx, dz) || 1;
      const facing = (dx * vx + dz * vz) / (horiz * vlen);
      const elevation = Math.atan2(r.cy - 18, horiz);
      if (facing > 0.35 && elevation > -0.5 && elevation < 0.85) score -= 1 + r.radius * 0.1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best / (Math.PI * 2);
}

/** Highest solid block of the lower island in a column, spires included. */
function standingTop(x, z) {
  for (let y = 31; y >= 0; y--) if (world.solid(x, y, z)) return y;
  return -1;
}

/** Stand the player on the island, looking back across it, at a spot with room to stand. */
function hugRim(angle, radii = [13.5, 11, 9, 15]) {
  for (const radius of radii) {
    const x = world.centre + Math.cos(angle * Math.PI * 2) * radius;
    const z = world.centre + Math.sin(angle * Math.PI * 2) * radius;
    const gx = Math.round(x);
    const gz = Math.round(z);
    const top = standingTop(gx, gz);
    if (top < 3) continue;
    const centreY = top + 1 + 0.9 + 0.02;
    const px = x + 0.5;
    const pz = z + 0.5;
    if (world.boxBlocked(px - 0.31, centreY - 0.9, pz - 0.31, px + 0.31, centreY + 0.9, pz + 0.31)) continue;
    if (world.solid(Math.floor(px), Math.floor(centreY + 0.72), Math.floor(pz))) continue;
    // The first couple of blocks ahead of the eye must be open, or the shot is a wall.
    const yaw = Math.atan2(world.centre - px, world.centre - pz);
    if (world.raycast(px, centreY + 0.72, pz, -Math.sin(yaw) * 0.87, 0.48, -Math.cos(yaw) * 0.87, 2.4)) continue;
    player.placeAt(px, centreY, pz);
    player.yaw = yaw;
    return;
  }
  player.respawn();
}

/** True when a column carries a tree trunk or canopy, so a vantage can be scored on trees. */
function hasTreeNear(x, z, radius) {
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let y = 6; y < 26; y++) {
        const id = world.get(x + dx, y, z + dz);
        if (id === WOOD || id === LEAVES) return true;
      }
    }
  }
  return false;
}

/**
 * How much of the frame a pose fills with isle, for staging only: a grid of rays from the eye,
 * counting the ones that meet terrain. 1 means a wall, 0 means open sky.
 */
function coverage(eye, yaw, pitch) {
  const halfV = (85 / 2) * (Math.PI / 180);
  const halfH = Math.atan(Math.tan(halfV) * (1280 / 800));
  const cp = Math.cos(pitch);
  const fx = -Math.sin(yaw) * cp;
  const fy = Math.sin(pitch);
  const fz = -Math.cos(yaw) * cp;
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  // up = right x forward
  const ux = -rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy;
  let hits = 0;
  let total = 0;
  let near = 0;
  let centre = 0;
  let wood = 0;
  let sun = 0;
  for (let v = -1; v <= 1.001; v += 0.2) {
    for (let u = -1; u <= 1.001; u += 0.2) {
      const th = Math.tan(halfH) * u;
      const tv = Math.tan(halfV) * v;
      const dx = fx + rx * th + ux * tv;
      const dy = fy + uy * tv;
      const dz = fz + rz * th + uz * tv;
      const len = Math.hypot(dx, dy, dz) || 1;
      const hit = world.raycast(eye.x, eye.y, eye.z, dx / len, dy / len, dz / len, 70);
      total += 1;
      if (hit) {
        hits += 1;
        if (hit.distance < 4.5) near += 1;
        const id = world.get(hit.x, hit.y, hit.z);
        if (id === WOOD || id === LEAVES) wood += 1;
        if (id === SUNSTONE) sun += 1;
        if (Math.abs(u) < 0.11 && Math.abs(v) < 0.11) centre = hit.distance;
      }
    }
  }
  return {
    fill: total ? hits / total : 0,
    near: total ? near / total : 0,
    wood: wood / 121,
    sun: sun / 121,
    centre,
  };
}

/**
 * Pick a place in the gap between the isles where the mirrored island's underside fills the
 * frame: hanging trees, glowshrooms and sunstones, with sky around the rim.
 */
function stageUndersideView(want) {
  let best = null;
  for (let gy = 22; gy <= 38; gy += 4) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      for (const radius of [3, 7, 11, 15]) {
        const gx = Math.round(world.centre + Math.cos(a) * radius);
        const gz = Math.round(world.centre + Math.sin(a) * radius);
        if (world.solid(gx, gy, gz) || world.solid(gx, gy + 1, gz) || world.solid(gx, gy - 1, gz)) continue;
        const eye = { x: gx + 0.5, y: gy, z: gz + 0.5 };
        for (const pitch of [0.72, 0.88, 1.04]) {
          for (let j = 0; j < 12; j++) {
            const yaw = (j / 12) * Math.PI * 2;
            const c = coverage(eye, yaw, pitch);
            const score = -Math.abs(c.fill - want) * 3 - c.near * 2.4 - Math.abs(gy - 30) * 0.01;
            if (!best || score > best.score) best = { score, eye, yaw, pitch, fill: c.fill };
          }
        }
      }
    }
  }
  if (!best) return null;
  player.placeAt(best.eye.x, best.eye.y - 0.72, best.eye.z);
  player.yaw = best.yaw;
  player.pitch = best.pitch;
  return best;
}

/**
 * Pick a vantage on the lower island whose frame the isle mostly fills: near a tree, looking
 * across the terrain rather than up into bare sky.
 */
function stagePlayView(want) {
  let best = null;
  for (let ring = 0; ring < 3; ring++) {
    const radius = [7, 11, 14.5][ring];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + 0.13;
      const gx = Math.round(world.centre + Math.cos(a) * radius);
      const gz = Math.round(world.centre + Math.sin(a) * radius);
      const top = standingTop(gx, gz);
      if (top < 5) continue;
      const px = gx + 0.5;
      const pz = gz + 0.5;
      const cy = top + 1 + 0.9 + 0.02;
      if (world.boxBlocked(px - 0.31, cy - 0.9, pz - 0.31, px + 0.31, cy + 0.9, pz + 0.31)) continue;
      const eye = { x: px, y: top + 1 + 0.72, z: pz };
      const trees = hasTreeNear(gx, gz, 7);
      for (const pitch of [-0.62, -0.46, -0.3, -0.14]) {
        for (const off of [0, 0.35, -0.35, 0.7, -0.7]) {
          const yaw = Math.atan2(world.centre - px, world.centre - pz) + off;
          const c = coverage(eye, yaw, pitch);
          // Want the isle in most of the frame, but neither a wall nor bare sky.
          const score = -Math.abs(c.fill - want) * 3 - c.near * 1.6 - Math.abs(c.centre - 11) * 0.04
            + (trees ? 0.06 : 0) + Math.min(0.3, c.wood * 9) + Math.min(0.25, c.sun * 12);
          if (!best || score > best.score) best = { score, eye, yaw, pitch, fill: c.fill, trees };
        }
      }
    }
  }
  if (!best) return null;
  player.placeAt(best.eye.x, best.eye.y - 0.72, best.eye.z);
  player.yaw = best.yaw;
  player.pitch = best.pitch;
  return best;
}

function stageShot() {
  if (!shot) return;
  view.flushPending(9999);

  if (shot === 'flip') {
    run.mode = 'playing';
    hud.hideTitle();
    hud.setGravity('Up');
    hud.toast('Falling up', 60000);
    player.respawn();
    player.yaw = Math.atan2(world.centre - player.pos.x, world.centre - player.pos.z);
    player.pitch = 0.1;
    player.pos.y += 7;
    flip.dir = -1;
    flip.to = Math.PI;
    flip.roll = 2.15;
    flip.progress = 1;
    run.elapsed = 64;
    hud.setClock(run.elapsed);
    let banked = 0;
    for (const e of world.sunstones) {
      if (banked >= 3) break;
      world.set(e.x, e.y, e.z, DIRT);
      e.taken = true;
      banked += 1;
    }
    view.rebuildAll();
    view.syncSunstones(world.sunstones);
    hud.setShards(banked, world.sunstones.length);
  } else if (shot === 'play' || shot === 'end' || shot === 'break') {
    run.mode = shot === 'end' ? 'won' : 'playing';
    hud.hideTitle();
    hud.setGravity('Down');
    if (!stagePlayView(shot === 'play' ? 0.62 : 0.7)) {
      if (!standHigh()) hugRim(clearAngle(), [9, 11, 13, 7]);
    }
    const sx = Math.round(player.pos.x);
    const sz = Math.round(player.pos.z);
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);

    // A short stair the player built, off to the left of the view.
    const rx = Math.cos(player.yaw);
    const rz = -Math.sin(player.yaw);
    for (let i = 0; i < 4; i++) {
      const gx = sx + Math.round(rx * -(3 + i * 0.6) + fx * (5 + i));
      const gz = sz + Math.round(rz * -(3 + i * 0.6) + fz * (5 + i));
      const g = standingTop(gx, gz);
      if (g < 1) continue;
      for (let k = 1; k <= Math.min(i, 1) + 1; k++) {
        world.set(gx, g + k, gz, k > 1 ? PALE : DIRT);
      }
    }

    // Sunstones already banked, and one planted ahead so its glow reads in the shot.
    let taken = 0;
    const want = shot === 'end' ? world.sunstones.length : 3;
    for (const e of world.sunstones) {
      if (taken >= want) break;
      world.set(e.x, e.y, e.z, DIRT);
      e.taken = true;
      taken += 1;
    }
    if (shot !== 'end') {
      const spare = world.sunstones.find((e) => !e.taken);
      let planted = null;
      for (const reach of [7, 8, 6, 9, 5]) {
        for (const side of [1.5, -1.5, 3, 0]) {
          const ex = sx + Math.round(fx * reach + rx * side);
          const ez = sz + Math.round(fz * reach + rz * side);
          const eg = standingTop(ex, ez);
          if (eg < 1) continue;
          if (world.get(ex, eg + 1, ez) !== AIR || world.get(ex, eg + 2, ez) !== AIR) continue;
          planted = { x: ex, y: eg + 1, z: ez };
          break;
        }
        if (planted) break;
      }
      if (spare && planted) {
        spare.x = planted.x;
        spare.y = planted.y;
        spare.z = planted.z;
        world.set(planted.x, planted.y, planted.z, SUNSTONE);
      }
    }

    view.rebuildAll();
    view.syncSunstones(world.sunstones);
    hud.setShards(taken, world.sunstones.length);

    if (shot === 'end') {
      run.elapsed = 104;
      player.blocksPlaced = 37;
      hud.showEnd({ time: 104, best: 104, placed: 37 });
    } else {
      run.elapsed = 68;
      hud.setClock(run.elapsed);
      run.target = pickTarget();
      view.showHighlight(run.target, 1);
      // A block mid-break: the one under the crosshair is cracked open, its chips in the air.
      if (shot === 'break' && run.target) {
        const t = run.target;
        view.burst(t.x, t.y, t.z, BLOCKS[world.get(t.x, t.y, t.z)]?.faces.top ?? 0xffffff, 26);
      }
    }
  } else if (shot === 'underside') {
    run.mode = 'playing';
    hud.hideTitle();
    hud.setGravity('Up');
    hud.toast('Falling up', 60000);
    run.elapsed = 41;
    hud.setClock(run.elapsed);
    flip.dir = -1;
    flip.from = 0;
    flip.to = Math.PI;
    flip.progress = 1;
    flip.roll = Number(params.get('roll') ?? Math.PI);
    // Hanging in the gap below the mirrored island, looking up at its crust.
    if (!stageUndersideView(Number(params.get('fill') ?? 0.56))) {
      player.respawn();
      player.pos.y += 22;
      player.pitch = 1.0;
    }
    let banked = 0;
    for (const e of world.sunstones) {
      if (banked >= 3) break;
      world.set(e.x, e.y, e.z, DIRT);
      e.taken = true;
      banked += 1;
    }
    view.rebuildAll();
    view.syncSunstones(world.sunstones);
    hud.setShards(banked, world.sunstones.length);
  }
  if (params.get('dbg')) {
    const e = player.eye();
    const cp = Math.cos(player.pitch);
    const hit = world.raycast(e.x, e.y, e.z, -Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp, 90);
    const c = coverage(e, player.yaw, player.pitch);
    document.title = JSON.stringify({
      eye: [e.x.toFixed(1), e.y.toFixed(1), e.z.toFixed(1)],
      yaw: player.yaw.toFixed(2), pitch: player.pitch.toFixed(2), roll: flip.roll.toFixed(2),
      fill: c.fill.toFixed(2), hit: hit ? [hit.x, hit.y, hit.z, hit.distance.toFixed(1), world.get(hit.x, hit.y, hit.z)] : null,
    });
  }
  // 'start' is the title screen exactly as it loads.
  last = performance.now();
}

stageShot();
// A handle for staging and browser tests, only when the URL asks for it.
if (params.get('dbg')) window.__dbg = { player, world, flip, view, run, hud };
requestAnimationFrame(frame);
