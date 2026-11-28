// Wisps: three slow patrols that drift under the top isle. They hug the crust, circle at
// different radii and pulse their glow so a flip never lands you on one unseen. Data only.

import { WISP } from './config.js';

const TAU = Math.PI * 2;

export class WispSwarm {
  /** @param {import('./world.js').World} world */
  constructor(world) {
    this.world = world;
    this.items = [];
    this.time = 0;
    this.reset();
  }

  reset() {
    this.time = 0;
    this.items = [];
    for (let i = 0; i < WISP.count; i++) {
      this.items.push({
        angle: 0.6 + i * (TAU / WISP.count),
        radius: 5.5 + i * 3.4,
        speed: WISP.speed * (i % 2 === 0 ? 1 : -1),
        phase: i * 1.9,
        x: this.world.centre,
        y: 44,
        z: this.world.centre,
        pulse: 0,
      });
    }
    this.update(0);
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
