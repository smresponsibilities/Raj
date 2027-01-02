export type GameAction =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'sprint'
  | 'jump'
  | 'dash'
  | 'attack1'
  | 'attack2'
  | 'special'
  | 'ultimate'
  | 'belt'
  | 'quickSwap'
  | 'traversal'
  | 'masterControl'
  | 'menu'
  | 'pause'
  | 'confirm'
  | 'lighting'
  | 'lockOn'
  | 'dodge'
  | 'guard'
  | 'ascend'
  | 'photo';

const KEY_TO_ACTION: Record<string, GameAction> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  Space: 'jump',
  KeyE: 'dash',
  KeyJ: 'attack1',
  KeyK: 'attack2',
  KeyC: 'special',
  KeyR: 'ultimate',
  KeyQ: 'belt',
  Tab: 'belt',
  KeyV: 'quickSwap',
  KeyG: 'traversal',
  KeyT: 'masterControl',
  KeyM: 'menu',
  KeyP: 'photo',
  Escape: 'pause',
  Enter: 'confirm',
  KeyL: 'lighting',
  KeyF: 'lockOn',
  ControlLeft: 'dodge',
  ControlRight: 'dodge',
  KeyX: 'guard',
  KeyU: 'ascend',
};

const PREVENT_DEFAULT_KEYS = new Set([
  'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyF', 'KeyR', 'KeyC', 'KeyU', 'KeyX',
]);

export interface InputSnapshot {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
}

/**
 * Unified keyboard / mouse / touch input. Touch controls and the belt UI push
 * virtual actions into the same sets so gameplay never branches on device.
 */
export class InputController {
  private readonly down = new Set<GameAction>();
  private readonly virtualDown = new Set<GameAction>();
  private readonly pressed = new Set<GameAction>();
  private readonly released = new Set<GameAction>();
  private beltDownAt = 0;
  private beltHoldReleased = false;
  private joyX = 0;
  private joyY = 0;
  private lookX = 0;
  private lookY = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private enabled = true;
  private readonly keyHandler: (ev: KeyboardEvent) => void;
  private readonly keyUpHandler: (ev: KeyboardEvent) => void;
  private readonly blurHandler: () => void;
  private readonly pointerDownHandler: (ev: PointerEvent) => void;
  private readonly pointerMoveHandler: (ev: PointerEvent) => void;
  private readonly pointerUpHandler: (ev: PointerEvent) => void;
  private readonly contextMenuHandler: (ev: MouseEvent) => void;
  private readonly readOnly: boolean;

  constructor(canvas: HTMLCanvasElement, options: { readOnly?: boolean } = {}) {
    this.readOnly = options.readOnly ?? false;
    this.canvas = canvas;
    this.keyHandler = (ev) => this.onKeyDown(ev);
    this.keyUpHandler = (ev) => this.onKeyUp(ev);
    this.blurHandler = () => this.clearHeld();
    this.pointerDownHandler = (ev) => this.onPointerDown(ev);
    this.pointerMoveHandler = (ev) => this.onPointerMove(ev);
    this.pointerUpHandler = (ev) => this.onPointerUp(ev);
    this.contextMenuHandler = (ev) => ev.preventDefault();
    window.addEventListener('keydown', this.keyHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    window.addEventListener('blur', this.blurHandler);
    canvas.addEventListener('pointerdown', this.pointerDownHandler);
    canvas.addEventListener('pointermove', this.pointerMoveHandler);
    canvas.addEventListener('pointerup', this.pointerUpHandler);
    canvas.addEventListener('pointercancel', this.pointerUpHandler);
    canvas.addEventListener('contextmenu', this.contextMenuHandler);
  }

  private readonly canvas: HTMLCanvasElement;

  private onKeyDown(ev: KeyboardEvent): void {
    if (!this.enabled) return;
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    const action = KEY_TO_ACTION[ev.code];
    if (!action) return;
    if (PREVENT_DEFAULT_KEYS.has(ev.code)) ev.preventDefault();
    if (ev.repeat) return;
    if (!this.down.has(action)) {
      if (action === 'belt') {
        this.beltDownAt = ev.timeStamp;
        this.beltHoldReleased = false;
      }
      this.down.add(action);
      this.pressed.add(action);
    }
  }

  private onKeyUp(ev: KeyboardEvent): void {
    const action = KEY_TO_ACTION[ev.code];
    if (!action) return;
    if (this.down.delete(action)) {
      this.released.add(action);
      if (action === 'belt') this.beltHoldReleased = ev.timeStamp - this.beltDownAt >= 230;
    }
  }

  takeBeltHoldRelease(): boolean {
    const held = this.beltHoldReleased;
    this.beltHoldReleased = false;
    return held;
  }

  private onPointerDown(ev: PointerEvent): void {
    if (!this.enabled) return;
    if (ev.pointerType === 'touch') {
      this.dragging = true;
      this.lastX = ev.clientX;
      this.lastY = ev.clientY;
      return;
    }
    if (ev.button === 0) this.setVirtual('attack1', true);
    else if (ev.button === 2) this.setVirtual('attack2', true);
    this.dragging = true;
    this.lastX = ev.clientX;
    this.lastY = ev.clientY;
  }

  private onPointerMove(ev: PointerEvent): void {
    if (!this.enabled || !this.dragging) return;
    const dx = ev.clientX - this.lastX;
    const dy = ev.clientY - this.lastY;
    this.lastX = ev.clientX;
    this.lastY = ev.clientY;
    this.lookX += dx;
    this.lookY += dy;
  }

  private onPointerUp(ev: PointerEvent): void {
    if (ev.pointerType !== 'touch') {
      if (ev.button === 0) this.setVirtual('attack1', false);
      else if (ev.button === 2) this.setVirtual('attack2', false);
    }
    this.dragging = false;
  }

  private clearHeld(): void {
    this.down.clear();
    this.virtualDown.clear();
    this.dragging = false;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clearHeld();
  }

  /** Clears queued one-shot presses when resuming from menus or changing modes. */
  flushPresses(): void {
    this.pressed.clear();
    this.released.clear();
    this.beltHoldReleased = false;
    this.lookX = 0;
    this.lookY = 0;
  }

  isDown(action: GameAction): boolean {
    if (!this.enabled) return false;
    return this.down.has(action) || this.virtualDown.has(action);
  }

  takePressed(action: GameAction): boolean {
    if (!this.enabled) return false;
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  takeReleased(action: GameAction): boolean {
    if (!this.released.has(action)) return false;
    this.released.delete(action);
    return true;
  }

  setVirtual(action: GameAction, isDown: boolean): void {
    if (!this.enabled) return;
    if (isDown) {
      if (!this.virtualDown.has(action)) {
        this.virtualDown.add(action);
        this.pressed.add(action);
      }
    } else if (this.virtualDown.delete(action)) {
      this.released.add(action);
    }
  }

  setMoveAxis(x: number, y: number): void {
    this.joyX = Math.max(-1, Math.min(1, x));
    this.joyY = Math.max(-1, Math.min(1, y));
  }

  addLook(dx: number, dy: number): void {
    this.lookX += dx;
    this.lookY += dy;
  }

  getMoveAxisInto(out: { x: number; y: number }): void {
    if (Math.abs(this.joyX) > 0.01 || Math.abs(this.joyY) > 0.01) {
      out.x = this.joyX;
      out.y = this.joyY;
      return;
    }
    let x = 0;
    let y = 0;
    if (this.isDown('forward')) y += 1;
    if (this.isDown('back')) y -= 1;
    if (this.isDown('right')) x += 1;
    if (this.isDown('left')) x -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    out.x = x;
    out.y = y;
  }

  getMoveAxis(): { x: number; y: number } {
    const out = { x: 0, y: 0 };
    this.getMoveAxisInto(out);
    return out;
  }

  consumeLook(): { x: number; y: number } {
    const result = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return result;
  }

  snapshot(): InputSnapshot {
    const move = this.getMoveAxis();
    return { moveX: move.x, moveY: move.y, lookX: this.lookX, lookY: this.lookY };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    window.removeEventListener('blur', this.blurHandler);
    this.canvas.removeEventListener('pointerdown', this.pointerDownHandler);
    this.canvas.removeEventListener('pointermove', this.pointerMoveHandler);
    this.canvas.removeEventListener('pointerup', this.pointerUpHandler);
    this.canvas.removeEventListener('pointercancel', this.pointerUpHandler);
    this.canvas.removeEventListener('contextmenu', this.contextMenuHandler);
  }
}
