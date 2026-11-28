import { World } from './pkg/world.js';
const w = new World(7);
const eye = { x: 35.8, y: 11.9, z: 42.3 };
const yaw = -2.77;
const out = [];
for (const elev of [-40,-20,0,20,40,60]) {
  for (const yawOff of [-40,-20,0,20,40]) {
    const p = (yaw + yawOff * Math.PI/180);
    const e = elev * Math.PI/180;
    const dx = -Math.sin(p)*Math.cos(e), dy = Math.sin(e), dz = -Math.cos(p)*Math.cos(e);
    const hit = w.raycast(eye.x, eye.y, eye.z, dx, dy, dz, 120);
    out.push(`e${elev} y${yawOff}: ${hit ? `${hit.distance.toFixed(1)}@${hit.x},${hit.y},${hit.z} id${w.get(hit.x,hit.y,hit.z)}` : 'sky'}`);
  }
  out.push('');
}
console.log(out.join('\n'));
console.log('solids above eye in column', [...Array(40)].map((_,i)=>i+12).filter(y=>w.solid(35,y,42)).join(','));
