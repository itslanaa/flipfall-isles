// Flipfall Isles — assembles the pieces and runs the frame loop. Title, playing, won; who owns
// the camera, when the clock runs, and what a click does in each state.

import {
  AIR, BLOCKS, DIRT, EMBER, FLIP, HOTBAR, LEAVES, PALE, PLAYER, SCORE, SHARD_COUNT, SUNFORGE,
  SUNSTONE, WAVE, WISP, WOOD,
} from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { GravityFlip } from './flip.js';
import { GameRenderer } from './render.js';
import { Input } from './input.js';
import { Hud, formatTime } from './hud.js';
import { Sound } from './audio.js';
import { EmberField } from './shards.js';
import { WispSwarm } from './wisps.js';

const BEST_KEY = 'flipfall-isles-best';
const BEST_SCORE_KEY = 'flipfall-isles-best-score';

const TAU = Math.PI * 2;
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
let embers = 0;
let shield = false;
let airJump = false;
let score = 0;
let bestScore = loadBestScore();
let lastSunstoneAt = -Infinity;
let combo = 1;

const emberField = new EmberField();
const wisps = new WispSwarm(world);

const run = {
  mode: 'title',       // title | playing | won | gameover
  elapsed: 0,
  selected: 0,
  target: null,
  breakTimer: 0,
  placeTimer: 0,
  hadLock: false,
  paused: false,
  shopOpen: false,
  forgeNear: false,
  wispGrace: 0,
  wave: 1,
  nextWaveAt: WAVE.interval,
  waveWarningShown: false,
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
      if (run.shopOpen) {
        run.shopOpen = false;
        hud.hideShop();
      }
    } else if (run.mode === 'playing' && run.hadLock && !run.shopOpen) {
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

function loadBestScore() {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(value) {
  try {
    localStorage.setItem(BEST_SCORE_KEY, String(value));
  } catch {
    /* private mode: the run still counts, it just is not remembered */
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
  run.shopOpen = false;
  run.wispGrace = 1.2;
  score = 0;
  lastSunstoneAt = -Infinity;
  combo = 1;
  // A new run starts whole: no leftover hearts, boons or embers from the last fall.
  currentHealth = maxHealth;
  embers = 0;
  shield = false;
  airJump = false;
  player.respawn();
  player.extraJumps = 0;
  player.jumpsUsed = 0;
  player.gravityDir = 1;
  // Face out over the island rather than into the middle of it.
  player.yaw = Math.atan2(-(player.pos.x - world.centre), -(player.pos.z - world.centre));
  player.pitch = -0.08;
  player.blocksPlaced = 0;
  flip.reset();
  emberField.reset();
  wisps.reset();
  run.wave = 1;
  run.nextWaveAt = WAVE.interval;
  run.waveWarningShown = false;
  sound.wake();
  hud.hideTitle();
  hud.hideEnd();
  hud.hideGameOver();
  hud.hideShop();
  hud.showPause(false);
  hud.setPrompt(false);
  hud.setGravity('Down');
  hud.setClock(0);
  hud.setShards(0, world.sunstones.length);
  hud.setEmbers(0);
  hud.setWave(1);
  hud.setWaveCountdown(WAVE.interval, WAVE.interval);
  hud.hideWaveWarning();
  hud.setHearts(currentHealth);
  hud.setBoons({ shield, airJump });
  hud.setScore(0);
  hud.setCombo(1);
  input.lock();
}

function restartRun() {
  resetWorld();
  startRun();
  hud.toast('New isles, new fall', 1400);
}

function timeBonus() {
  return Math.max(0, SCORE.timeBonusBase - Math.floor(run.elapsed) * SCORE.timeBonusDecay);
}

function currentScore() {
  return score + timeBonus();
}

function takeSunstone(block) {
  const sunstone = world.sunstoneAt(block.x, block.y, block.z);
  if (!sunstone) return false;
  sunstone.taken = true;
  view.syncSunstones(world.sunstones);
  hud.flash();
  sound.sunstone();
  // Combo: sunstones banked within the window of the last one ramp x2 then x3.
  const within = (run.elapsed - lastSunstoneAt) <= SCORE.comboWindow;
  combo = within ? Math.min(3, combo + 1) : 1;
  lastSunstoneAt = run.elapsed;
  score += SCORE.sunstone * combo;
  hud.setScore(currentScore());
  hud.setCombo(combo);
  const left = world.sunstonesLeft();
  hud.setShards(world.sunstones.length - left, world.sunstones.length);
  hud.toast(left === 0 ? 'Every sunstone is yours' : combo > 1
    ? `Combo x${combo}! ${left} sunstone${left === 1 ? '' : 's'} to go`
    : `${left} sunstone${left === 1 ? '' : 's'} to go`);
  if (left === 0) finishRun();
  return true;
}

function finishRun() {
  run.mode = 'won';
  input.unlock();
  const seconds = run.elapsed;
  const finalScore = currentScore();
  if (run.best === null || seconds < run.best) {
    run.best = seconds;
    saveBest(seconds);
  }
  if (finalScore > bestScore) {
    bestScore = finalScore;
    saveBestScore(bestScore);
  }
  hud.setClock(seconds);
  hud.setPrompt(false);
  hud.setScore(finalScore);
  hud.showEnd({ score: finalScore, bestScore, time: seconds, placed: player.blocksPlaced });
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
  // A sunstone is the prize; every other block sometimes sheds an ember shard.
  if (!takeSunstone(t)) {
    if (emberField.roll(t.x, t.y, t.z)) sound.shard();
  }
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

// ---- sunforge, embers and wisps -----------------------------------------------------------

function shopState() {
  return { shards: embers, hearts: currentHealth, shield, airJump };
}

function playerNearForge() {
  const spot = world.sunforge;
  if (!spot) return false;
  const dx = player.pos.x - (spot.x + 0.5);
  const dy = player.pos.y - (spot.y - 0.9);
  const dz = player.pos.z - (spot.z + 0.5);
  return Math.hypot(dx, dy, dz) < SUNFORGE.reach;
}

function openShop() {
  if (run.mode !== 'playing' || run.shopOpen) return;
  run.shopOpen = true;
  run.paused = false;
  hud.showPause(false);
  hud.setPrompt(false);
  hud.showShop(shopState());
  sound.forge();
  if (input.locked) input.unlock();
}

function closeShop() {
  if (!run.shopOpen) return;
  run.shopOpen = false;
  hud.hideShop();
  if (run.mode === 'playing') input.lock();
}

function buy(item) {
  if (!run.shopOpen) return;
  if (item === 'heart' && currentHealth >= maxHealth) {
    hud.toast('Hearts are already full', 1300);
    sound.deny();
    return;
  }
  if (item === 'shield' && shield) {
    hud.toast('A shield is already lit', 1300);
    sound.deny();
    return;
  }
  if (item === 'jump' && airJump) {
    hud.toast('Air jump is already yours', 1300);
    sound.deny();
    return;
  }
  const price = item === 'heart' ? EMBER.heartCost : item === 'shield' ? EMBER.shieldCost : EMBER.jumpCost;
  if (embers < price) {
    hud.toast(`Need ${price} embers`, 1300);
    sound.deny();
    return;
  }
  embers -= price;
  if (item === 'heart') {
    currentHealth = Math.min(maxHealth, currentHealth + 1);
    hud.setHearts(currentHealth);
    hud.toast('A heart rekindled', 1300);
  } else if (item === 'shield') {
    shield = true;
    hud.toast('Shield lit: one fall or wisp blocked', 1600);
  } else {
    airJump = true;
    player.extraJumps = 1;
    hud.toast('Air jump unlocked', 1400);
  }
  hud.setEmbers(embers);
  hud.setBoons({ shield, airJump });
  hud.refreshShop(shopState());
  hud.flash();
  sound.buy();
}

/** The reachable end state: a visible lose screen that R restarts from. */
function endRun() {
  run.mode = 'gameover';
  run.shopOpen = false;
  hud.hideShop();
  hud.setPrompt(false);
  const finalScore = currentScore();
  if (finalScore > bestScore) {
    bestScore = finalScore;
    saveBestScore(bestScore);
  }
  hud.setScore(finalScore);
  hud.showGameOver(run.elapsed, world.sunstones.length - world.sunstonesLeft(), world.sunstones.length, finalScore, bestScore);
  input.unlock();
  sound.thud();
  hud.toast('Crumbled to dust', 2200);
}

/** Take one heart; a shield is spent by the caller instead. */
function loseHeart(message) {
  currentHealth -= 1;
  hud.setHearts(currentHealth);
  hud.damage();
  sound.thud();
  hud.toast(message, 1600);
  if (currentHealth <= 0) {
    endRun();
    return true;
  }
  return false;
}

function hurtFromWisp(wisp) {
  if (run.wispGrace > 0) return;
  const dx = player.pos.x - wisp.x;
  const dz = player.pos.z - wisp.z;
  const len = Math.hypot(dx, dz) || 1;
  let dead;
  if (shield) {
    shield = false;
    hud.setBoons({ shield, airJump });
    hud.toast('The shield takes the burn', 1500);
    sound.thud();
    hud.damage();
    dead = false;
  } else {
    dead = loseHeart('A wisp burns a heart');
  }
  if (dead) return;
  player.vel.x += (dx / len) * 7.5;
  player.vel.z += (dz / len) * 7.5;
  player.vel.y = 3.2 * flip.dir;
  player.onGround = false;
  run.wispGrace = WISP.recover;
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
  // The Sunforge pauses the isles: no clock, no physics, just purchases.
  if (run.shopOpen) {
    playingCamera();
    hud.setPrompt(false);
    view.showHighlight(null);
    if (input.tappedKey('KeyE') || input.tappedKey('Escape')) {
      closeShop();
    } else {
      if (input.tappedKey('Digit1')) buy('heart');
      if (input.tappedKey('Digit2')) buy('shield');
      if (input.tappedKey('Digit3')) buy('jump');
    }
    return;
  }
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

  // The Sunforge hangs under the top isle; E opens it only within reach.
  run.forgeNear = playerNearForge();
  hud.setPrompt(run.forgeNear);
  if (run.forgeNear && input.tappedKey('KeyE')) {
    openShop();
    playingCamera();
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
  if (!frozen) {
    const move = input.move();
    move.jumpTap = input.tappedKey('Space');
    player.update(dt, flip.dir, move);
    wisps.update(dt, player.pos);
    const picked = emberField.update(dt, player);
    if (picked > 0) {
      embers += picked;
      score += SCORE.ember * picked;
      hud.setEmbers(embers);
      hud.setScore(currentScore());
      sound.shard();
    }
    run.wispGrace = Math.max(0, run.wispGrace - dt);
  }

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
    if (shield) {
      shield = false;
      hud.setBoons({ shield, airJump });
      hud.damage();
      hud.toast('The shield catches you', 1500);
    } else if (loseHeart('The void hands you back')) {
      return;
    }
    player.respawn();
    flip.reset();
    hud.setGravity('Down');
    run.wispGrace = 1.2;
    sound.thud();
  }

  // A wisp is a slow patrol, not an ambush: it pulses first, and the grace period is real.
  const wisp = run.wispGrace <= 0 ? wisps.touching(player.pos) : null;
  if (wisp) {
    hurtFromWisp(wisp);
    if (run.mode !== 'playing') return;
  }

  run.elapsed += dt;

  // --- Wisp Waves: visible escalation driven by the clock, not by sunstones ---
  if (!shot) {
    const incomingWave = run.wave + 1;
    const timeToNext = run.nextWaveAt - run.elapsed;
    if (timeToNext <= WAVE.calm && !run.waveWarningShown) {
      run.waveWarningShown = true;
      hud.showWaveWarning(`WAVE ${incomingWave} INCOMING`);
      hud.toast(`Wave ${incomingWave} incoming`, 3200);
    }
    if (run.elapsed >= run.nextWaveAt) {
      run.wave = incomingWave;
      run.waveWarningShown = false;
      wisps.setWave(run.wave);
      hud.setWave(run.wave);
      hud.hideWaveWarning();
      hud.toast(`WAVE ${run.wave}`, 1800);
      run.nextWaveAt += WAVE.interval;
    }
    view.setWave(run.wave);
  }
  const toNext = Math.max(0, run.nextWaveAt - run.elapsed);
  hud.setWaveCountdown(toNext, WAVE.interval);

  hud.setClock(run.elapsed);
  hud.setScore(currentScore());
  if (combo > 1 && run.elapsed - lastSunstoneAt > SCORE.comboWindow) {
    combo = 1;
    hud.setCombo(1);
  }

  playingCamera();
  run.target = pickTarget();
  view.showHighlight(run.target, flip.dir);

  run.breakTimer = Math.max(0, run.breakTimer - dt);
  run.placeTimer = Math.max(0, run.placeTimer - dt);
  if (input.buttons.has(0) && run.breakTimer === 0) {
    mine();
    run.breakTimer = PLAYER.breakCooldown;
  }
  if (input.buttons.has(2) && run.placeTimer === 0) {
    place();
    run.placeTimer = PLAYER.placeCooldown;
  }
  hud.setShards(world.sunstones.length - world.sunstonesLeft(), world.sunstones.length);
  hud.setHearts(currentHealth);
  hud.setBoons({ shield, airJump });
}

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  view.syncEmbers(emberField.items);
  view.syncWisps(wisps.items);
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
  // Both end screens advertise R, so R must work on both of them (Enter too).
  if (e.code === 'KeyR' && (run.mode === 'won' || run.mode === 'gameover')) {
    restartRun();
    return;
  }
  if (e.code !== 'Enter') return;
  if (run.mode === 'title') startRun();
  else if (run.mode === 'won' || run.mode === 'gameover') restartRun();
});

hud.onRestart = restartRun;
hud.onBuy = buy;
hud.setShards(0, SHARD_COUNT);
hud.showTitle(run.best, bestScore);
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
  let low = 0;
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
        if (hit.y < 25) low += 1;
        if (Math.abs(u) < 0.11 && Math.abs(v) < 0.11) centre = hit.distance;
      }
    }
  }
  return {
    fill: total ? hits / total : 0,
    near: total ? near / total : 0,
    wood: wood / 121,
    sun: sun / 121,
    low: total ? low / total : 0,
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

// ---- depth-loop screenshot scenes --------------------------------------------------------

function bankSunstones(n) {
  let banked = 0;
  for (const e of world.sunstones) {
    if (banked >= n) break;
    if (e.taken) continue;
    world.set(e.x, e.y, e.z, DIRT);
    e.taken = true;
    banked += 1;
  }
  return banked;
}

/**
 * A real hang, not a free camera: the body stands on the top isle's underside with its eye
 * 1.6 blocks below the crust, looking down and inward so the lower island reads overhead once
 * the view rolls with gravity.
 */
function stageHangView() {
  let best = null;
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * TAU + 0.17;
    for (const radius of [12.5, 14.5, 10.5, 16.5, 8.5]) {
      const gx = Math.round(world.centre + Math.cos(a) * radius);
      const gz = Math.round(world.centre + Math.sin(a) * radius);
      const crust = world.upperUnderside(gx, gz);
      if (crust < 38) continue;
      if (world.solid(gx, crust - 1, gz) || world.solid(gx, crust - 2, gz)) continue;
      const bx = gx + 0.5;
      const bz = gz + 0.5;
      const eye = { x: bx, y: crust - 1.62, z: bz };
      if (world.solid(Math.floor(bx), Math.floor(eye.y), Math.floor(bz))) continue;
      // Forward is (-sin yaw, -cos yaw): to face the middle, yaw = atan2(bx - c, bz - c).
      const toward = Math.atan2(bx - world.centre, bz - world.centre);
      for (const pitch of [-0.4, -0.55, -0.7, -0.85]) {
        for (const off of [-0.5, -0.25, 0, 0.25, 0.5]) {
          const yaw = toward + off;
          const c = coverage(eye, yaw, pitch);
          const score = c.low * 2.6 - Math.abs(c.fill - 0.56) * 2.2 - c.near * 2.6
            + Math.min(0.4, c.wood * 6) - Math.abs(off) * 0.3;
          if (!best || score > best.score) {
            best = { score, eye, yaw, pitch, crust, bx, bz, fill: c.fill, low: c.low };
          }
        }
      }
    }
  }
  if (!best) return null;
  player.placeAt(best.bx, best.crust - 0.9, best.bz);
  player.onGround = true;
  player.gravityDir = -1;
  player.yaw = best.yaw;
  player.pitch = best.pitch;
  return best;
}

/** Park a wisp in shot on purpose (staging only; live wisps patrol on their own). */
function placeShowWisp(dist, side, drop = 0.9, index = 0) {
  const w = wisps.items[index];
  if (!w) return;
  const eye = player.eye();
  const cp = Math.cos(player.pitch);
  const fx = -Math.sin(player.yaw) * cp;
  const fy = Math.sin(player.pitch);
  const fz = -Math.cos(player.yaw) * cp;
  const rx = Math.cos(player.yaw);
  const rz = -Math.sin(player.yaw);
  w.x = eye.x + fx * dist + rx * side;
  w.z = eye.z + fz * dist + rz * side;
  w.y = eye.y + fy * dist - drop;
  w.pulse = 0.9;
}

/** A few loose shards in frame so the currency reads in the world, not only in the HUD. */
function stageShardsNearView(n = 3) {
  const eye = player.eye();
  const cp = Math.cos(player.pitch);
  const fx = -Math.sin(player.yaw) * cp;
  const fy = Math.sin(player.pitch);
  const fz = -Math.cos(player.yaw) * cp;
  const rx = Math.cos(player.yaw);
  const rz = -Math.sin(player.yaw);
  emberField.reset();
  for (let i = 0; i < n; i++) {
    emberField.items.push({
      x: eye.x + fx * (3.4 + i * 0.9) + rx * (i - 1) * 1.2,
      y: eye.y + fy * (3.4 + i * 0.9) - 0.3 + i * 0.2,
      z: eye.z + fz * (3.4 + i * 0.9) + rz * (i - 1) * 1.2,
      phase: i * 1.7,
      age: 0,
      alive: true,
    });
  }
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
      score = world.sunstones.length * SCORE.sunstone + Math.max(0, SCORE.timeBonusBase - 104 * SCORE.timeBonusDecay);
      hud.setScore(score);
      hud.showEnd({ score, bestScore: Math.max(bestScore, score), time: 104, placed: 37 });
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
    // The cover: a real player hang under the crust, the lower isle overhead in the rolled view.
    run.mode = 'playing';
    hud.hideTitle();
    hud.setGravity('Up');
    flip.dir = -1;
    flip.from = 0;
    flip.to = Math.PI;
    flip.progress = 1;
    flip.roll = Number(params.get('roll') ?? Math.PI);
    run.elapsed = 68;
    airJump = true;
    player.extraJumps = 1;
    if (!stageHangView()) {
      player.respawn();
      player.pos.y += 22;
      player.pitch = -0.6;
    }
    // Peak-action cover: a darker sky + storm, several wisps closing in.
    run.wave = 3;
    wisps.setWave(3);
    view.setWave(3);
    const banked = bankSunstones(3);
    // Plant a glowing sunstone in reach so it reads in the frame.
    const spare = world.sunstones.find((e) => !e.taken);
    if (spare) {
      const eye = player.eye();
      const cp = Math.cos(player.pitch);
      const fx = -Math.sin(player.yaw) * cp;
      const fy = Math.sin(player.pitch);
      const fz = -Math.cos(player.yaw) * cp;
      spare.x = Math.round(eye.x + fx * 4);
      spare.y = Math.round(eye.y + fy * 4);
      spare.z = Math.round(eye.z + fz * 4);
      world.set(spare.x, spare.y, spare.z, SUNSTONE);
    }
    view.rebuildAll();
    view.syncSunstones(world.sunstones);
    hud.setShards(world.sunstones.length - world.sunstonesLeft(), world.sunstones.length);
    hud.setEmbers(5);
    score = 5 * SCORE.ember;
    hud.setScore(currentScore());
    hud.setHearts(3);
    hud.setBoons({ shield: false, airJump: true });
    hud.setClock(run.elapsed);
    hud.setWave(3);
    hud.setWaveCountdown(WAVE.interval, WAVE.interval);
    placeShowWisp(3.4, -2.2, 0.5, 0);
    placeShowWisp(5.0, 2.4, 0.8, 1);
    placeShowWisp(6.6, -1.0, 1.1, 2);
    stageShardsNearView(3);
  } else if (shot === 'shop') {
    // The proof shot: open Sunforge, a wisp in view, the ember counter in the HUD.
    run.mode = 'playing';
    hud.hideTitle();
    hud.setGravity('Up');
    flip.dir = -1;
    flip.from = 0;
    flip.to = Math.PI;
    flip.progress = 1;
    flip.roll = Math.PI;
    player.extraJumps = 0;
    embers = 9;
    score = 9 * SCORE.ember;
    currentHealth = 2;
    shield = true;
    airJump = false;
    // Hang in the open gap: the overlay hides the middle, so the wisps sit either side of it.
    if (!stageHangView()) player.respawn();
    const banked = bankSunstones(4);
    view.rebuildAll();
    view.syncSunstones(world.sunstones);
    run.elapsed = 72;
    hud.setShards(banked, world.sunstones.length);
    hud.setEmbers(embers);
    hud.setScore(currentScore());
    hud.setHearts(currentHealth);
    hud.setBoons({ shield, airJump });
    hud.setClock(run.elapsed);
    placeShowWisp(6.5, 5.6, 0.6, 0);
    placeShowWisp(6.5, -5.6, 0.9, 1);
    placeShowWisp(9.5, 0, 4.6, 2);
    run.shopOpen = true;
    hud.showShop(shopState());
  } else if (shot === 'lose') {
    run.mode = 'gameover';
    hud.hideTitle();
    hud.setGravity('Up');
    flip.dir = -1;
    flip.from = 0;
    flip.to = Math.PI;
    flip.progress = 1;
    flip.roll = Math.PI;
    player.extraJumps = 0;
    if (!stageHangView()) player.respawn();
    const banked = bankSunstones(4);
    view.rebuildAll();
    view.syncSunstones(world.sunstones);
    placeShowWisp(6, -2.5, 0.8);
    run.elapsed = 126;
    hud.setShards(banked, world.sunstones.length);
    hud.setEmbers(7);
    score = banked * SCORE.sunstone + 7 * SCORE.ember + Math.max(0, SCORE.timeBonusBase - 126 * SCORE.timeBonusDecay);
    hud.setScore(score);
    hud.setHearts(0);
    hud.showGameOver(run.elapsed, banked, world.sunstones.length, score, Math.max(bestScore, score));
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
if (params.get('dbg')) {
  const dbg = { player, world, flip, view, run, hud, wisps, emberField, mine, buy, openShop, closeShop };
  Object.defineProperties(dbg, {
    embers: { get: () => embers },
    shield: { get: () => shield },
    airJump: { get: () => airJump },
    health: { get: () => currentHealth },
  });
  window.__dbg = dbg;
}
requestAnimationFrame(frame);
