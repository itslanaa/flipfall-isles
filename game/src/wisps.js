// Wisps: patrols under the top isle. They start at three and grow (+1 per 4 sunstones, max 6);
// each sunstone makes them ~10% faster. They hug the crust, circle at different radii and
// pulse their glow so a flip never lands you on one unseen. Data only.

import { WAVE, WISP } from './config.js';

const TAU = Math.PI * 2;

export class WispSwarm {
  /** @param {import('./world.js').World} world */
  constructor(world) {
    this.world = world;
    this.items = [];
    this.time = 0;
    this.collected = 0;
    this.wave = 1;
    this.reset();
  }

  reset() {
    this.time = 0;
    this.collected = 0;
    this.wave = 1;
    this.items = [];
    for (let i = 0; i < WAVE.startCount; i++) this.addWisp(i);
    this.setWave(1);
    this.update(0);
  }

  /** Rebuild the swarm for a new wave: +1 wisp (capped) and +10% speed. */
  setWave(n) {
    this.wave = n;
    const target = Math.min(WAVE.maxCount, WAVE.startCount + (n - 1));
    while (this.items.length < target) this.addWisp(this.items.length);
    const mult = 1 + WAVE.speedPerWave * (n - 1);
    for (const w of this.items) {
      const base = WISP.speed * (w.index % 2 === 0 ? 1 : -1);
      w.speed = base * mult;
    }
  }

  addWisp(i) {
    const n = i;
    this.items.push({
      index: n,
      angle: 0.6 + n * (TAU / 6),
      radius: 5.5 + (n % 4) * 3.4,
      speed: WISP.speed * (n % 2 === 0 ? 1 : -1),
      phase: n * 1.9,
      x: this.world.centre,
      y: 44,
      z: this.world.centre,
      pulse: 0,
    });
  }

  update(dt, playerPos = null) {
    this.time += dt;
    const c = this.world.centre;
    for (const w of this.items) {
      w.angle += w.speed * dt;
      const x = c + Math.cos(w.angle) * w.radius;
      const z = c + Math.sin(w.angle) * w.radius;
      w.x = x;
      w.z = z;
      const crust = this.world.upperUnderside(Math.round(x), Math.round(z));
      if (crust > 0) w.y = crust - WISP.hang + Math.sin(this.time * 1.3 + w.phase) * 0.22;
      // A slow breathing glow, quickening as the player comes close.
      const near = this.tension(w, playerPos);
      w.pulse = 0.5 + 0.5 * Math.sin(this.time * (2.2 + near * 4.5) + w.phase);
    }
  }

  /** 0 far away, 1 within a couple of blocks — drives the telegraph and the audio sting. */
  tension(wisp, pos) {
    if (!pos) return 0;
    const d = Math.hypot(wisp.x - pos.x, wisp.y - pos.y, wisp.z - pos.z);
    return Math.max(0, Math.min(1, 1 - (d - WISP.hitRadius) / 6));
  }

  /** The wisp touching this body, if any. */
  touching(pos) {
    for (const w of this.items) {
      const d = Math.hypot(w.x - pos.x, w.y - pos.y, w.z - pos.z);
      if (d < WISP.hitRadius) return w;
    }
    return null;
  }
}