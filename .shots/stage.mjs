import { World } from './pkg/world.js';
const world = new World(7);
const centre = world.centre;
function standingTop(x, z) { for (let y = 31; y >= 0; y--) if (world.solid(x, y, z)) return y; return -1; }
function clearAngle() {
  let best = 0.22, bestScore = -Infinity;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const px = centre + Math.cos(a) * 10, pz = centre + Math.sin(a) * 10;
    const vx = centre - px, vz = centre - pz, vlen = Math.hypot(vx, vz);
    let score = 0;
    for (const r of world.rocks) {
      const dx = r.cx - px, dz = r.cz - pz, horiz = Math.hypot(dx, dz) || 1;
      const facing = (dx * vx + dz * vz) / (horiz * vlen);
      const elev = Math.atan2(r.cy - 18, horiz);
      if (facing > 0.35 && elev > -0.5 && elev < 0.85) score -= 1 + r.radius * 0.1;
    }
    if (score > bestScore) { bestScore = score; best = a; }
  }
  return best / (Math.PI * 2);
}
const a = clearAngle();
console.log('angle(turns)', a.toFixed(3), 'rocks', world.rocks.length);
for (const radius of [9, 11, 13, 7]) {
  const x = centre + Math.cos(a * Math.PI * 2) * radius;
  const z = centre + Math.sin(a * Math.PI * 2) * radius;
  const gx = Math.round(x), gz = Math.round(z);
  const top = standingTop(gx, gz);
  const cy = top + 1.9 + 0.02;
  const col = [];
  for (let y = 0; y < 34; y++) if (world.solid(gx, y, gz)) col.push(y);
  console.log(`r=${radius} cell ${gx},${gz} top=${top} centreY=${cy.toFixed(2)} solids:`, col.join(','), 'blocked:', world.boxBlocked(x+0.5-0.31, cy-0.9, z+0.5-0.31, x+0.5+0.31, cy+0.9, z+0.5+0.31));
}
