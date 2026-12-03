// Apex Street GP 2 — keyboard input. Mouse clicks are DOM buttons, handled
// by main.js; this class only tracks the driving keys.
export class Input {
  constructor() {
    this.keys = new Set();
    this.onKey = null; // (code) for one-shot keys: camera, restart, pause, mute
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        this.keys.add(e.code);
        if (this.onKey) this.onKey(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  get up() {
    return this.keys.has('KeyW') || this.keys.has('ArrowUp');
  }

  get down() {
    return this.keys.has('KeyS') || this.keys.has('ArrowDown');
  }

  get left() {
    return this.keys.has('KeyA') || this.keys.has('ArrowLeft');
  }

  get right() {
    return this.keys.has('KeyD') || this.keys.has('ArrowRight');
  }

  get handbrake() {
    return this.keys.has('Space');
  }

  get boost() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
}
