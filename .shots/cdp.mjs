// Temporary browser test: drives the real game in Chrome over DevTools Protocol.
import { writeFileSync } from 'node:fs';

const PORT = 9333;
const URL = 'http://localhost:8080/?seed=7';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes('localhost:8080'));
      if (page) return page;
    } catch { /* not up yet */ }
    await wait(250);
  }
  throw new Error('no page target');
}

const page = await targets();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let nextId = 1;
const pending = new Map();
const errors = [];
const logs = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    logs.push(`${msg.params.type}: ${text}`);
    if (msg.params.type === 'error') errors.push(text);
  }
};

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'eval failed');
  return r.result.value;
}

async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`.shots/${name}.png`, Buffer.from(r.data, 'base64'));
}

async function key(code, keyChar, vk) {
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key: keyChar, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyChar, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}

await send('Runtime.enable');
await send('Page.enable');
await send('Log.enable');
await wait(1500);

const checks = [];
const check = (name, value, expected = true) => {
  const ok = expected === true ? Boolean(value) : value === expected;
  checks.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${expected === true ? '' : ` (got ${JSON.stringify(value)})`}`);
  return ok;
};

const titleShown = await evaluate(`!document.getElementById('title').classList.contains('hidden')`);
check('title screen visible on load', titleShown);
check('best score rendered', await evaluate(`document.getElementById('bestScore').textContent.length > 0`));
check('game name on title', await evaluate(`document.querySelector('h1').textContent.replace(/\\s+/g,' ')`), 'Flipfall Isles');
check('controls list present', await evaluate(`document.querySelectorAll('.keys dt').length >= 6`));
check('shot-ready flag not set outside shot mode', await evaluate(`window.__shotReady === undefined`));

// Start the run the way the button does.
await evaluate(`document.getElementById('playBtn').click()`);
await wait(900);
check('title hidden after play', await evaluate(`document.getElementById('title').classList.contains('hidden')`));
check('hud shown after play', await evaluate(`document.getElementById('hud').classList.contains('on')`));
const clock1 = await evaluate(`document.getElementById('clock').textContent`);
await wait(1600);
const clock2 = await evaluate(`document.getElementById('clock').textContent`);
check('clock advances', clock1 !== clock2, true);
await shot('live-play');

// Flip gravity.
await key('KeyG', 'g', 71);
await wait(500);
check('gravity reads Up after G', await evaluate(`document.getElementById('gravityText').textContent`), 'Up');
await shot('live-flip');
await wait(2200);
check('still Up after settling', await evaluate(`document.getElementById('gravityText').textContent`), 'Up');
await shot('live-ceiling');

await key('KeyG', 'g', 71);
await wait(400);
check('gravity reads Down after second G', await evaluate(`document.getElementById('gravityText').textContent`), 'Down');

// Hotbar selection.
await key('Digit3', '3', 51);
await wait(200);
check('third slot selected with 3', await evaluate(`document.querySelectorAll('.slot')[2].classList.contains('sel')`));

// Restart.
await wait(1200);
await key('KeyR', 'r', 82);
await wait(400);
check('restart resets clock', await evaluate(`document.getElementById('clock').textContent`), '0:00');
check('restart keeps hud up', await evaluate(`document.getElementById('hud').classList.contains('on')`));

check('no console errors', errors.length === 0);
console.log(checks.join('\n'));
if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
if (logs.length) console.log('LOGS:\n' + logs.slice(0, 20).join('\n'));
ws.close();
