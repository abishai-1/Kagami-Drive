// Keyboard and gamepad controls.
const KEYS = {
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  drift: ['Space'], boost: ['KeyX', 'KeyE'],
};

export class Input {
  constructor(onPress) {
    this.down = new Set();
    addEventListener('keydown', (e) => {
      if ((e.code.startsWith('Arrow') && !(e.target instanceof HTMLElement && e.target.closest('input, select'))) || e.code === 'Tab' && document.body.dataset.drive || (e.code === 'Space' && !(e.target instanceof HTMLElement && e.target.closest('button, input, select')))) e.preventDefault();
      if (!e.repeat) onPress(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }

  read() {
    const on = (k) => KEYS[k].some((c) => this.down.has(c));
    const out = {
      throttle: on('up') ? 1 : 0, brake: on('down') ? 1 : 0,
      steer: (on('right') ? 1 : 0) - (on('left') ? 1 : 0),
      drift: on('drift'), boost: on('boost'),
    };
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (pad) {
      const b = pad.buttons, x = pad.axes[0];
      if (Math.abs(x) > 0.12) out.steer = x;
      out.throttle = Math.max(out.throttle, b[7].value);
      out.brake = Math.max(out.brake, b[6].value);
      out.drift ||= b[0].pressed || b[5].pressed;
      out.boost ||= b[2].pressed || b[1].pressed;
    }
    return out;
  }
}
