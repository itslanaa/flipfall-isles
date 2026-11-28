// Keyboard, mouse and pointer lock in one place. The game asks "what is held right now" and
// "what was tapped since the last frame"; it never listens to a browser event itself.

const MOVE_KEYS = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
};

export class Input {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onLockChange?: (locked: boolean) => void, onWheel?: (dir: number) => void }} hooks
   */
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.keys = new Set();
    this.tapped = new Set();
    this.buttons = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.wheel = 0;
    this.locked = false;
    this.sensitivity = 0.0022;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.tapped.add(e.code);
      if (['Space', 'KeyG', 'KeyR', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.buttons.clear();
    });

    canvas.addEventListener('mousedown', (e) => {
      this.buttons.add(e.button);
      if (!this.locked) this.lock();
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      this.buttons.delete(e.button);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lookX += e.movementX || 0;
      this.lookY += e.movementY || 0;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) {
        this.buttons.clear();
        this.keys.clear();
      }
      this.hooks.onLockChange?.(this.locked);
    });
  }

  lock() {
    if (this.locked) return;
    const request = this.canvas.requestPointerLock?.();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Pressed since the previous call. */
  tappedKey(code) {
    return this.tapped.has(code);
  }

  takeLook() {
    const dx = this.lookX * this.sensitivity;
    const dy = this.lookY * this.sensitivity;
    this.lookX = 0;
    this.lookY = 0;
    return { dx, dy };
  }

  takeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  move() {
    let forward = 0;
    let right = 0;
    for (const code of this.keys) {
      const dir = MOVE_KEYS[code];
      if (dir === 'forward') forward += 1;
      else if (dir === 'back') forward -= 1;
      else if (dir === 'right') right += 1;
      else if (dir === 'left') right -= 1;
    }
    return {
      forward,
      right,
      jump: this.keys.has('Space'),
    };
  }

  endFrame() {
    this.tapped.clear();
  }
}
