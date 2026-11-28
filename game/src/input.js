// Keyboard, mouse and pointer lock. Input owns no game state: it tracks held
// keys (player reads `move`), accumulates nothing and forwards discrete actions
// through callbacks. Mouse look is raw pointer-lock motion handed to the player,
// which turns it into yaw/pitch relative to its current up.

const MOVE_KEYS = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'jump',
};

const HOTBAR_KEYS = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
  Digit5: 4,
  Digit6: 5,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
  Numpad4: 3,
  Numpad5: 4,
  Numpad6: 5,
};

export class Input {
  constructor(element, handlers = {}) {
    this.element = element;
    this.handlers = handlers;
    this.locked = false;
    this.keys = new Set();
    this.move = { forward: false, back: false, left: false, right: false, jump: false };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onContextMenu = (event) => event.preventDefault();
    this._onPointerLockChange = this._handlePointerLockChange.bind(this);
    this._onBlur = () => this.clearKeys();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    element.addEventListener('mousedown', this._onMouseDown);
    element.addEventListener('mousemove', this._onMouseMove);
    element.addEventListener('contextmenu', this._onContextMenu);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    this.element.removeEventListener('mousedown', this._onMouseDown);
    this.element.removeEventListener('mousemove', this._onMouseMove);
    this.element.removeEventListener('contextmenu', this._onContextMenu);
    this.clearKeys();
  }

  requestLock() {
    try {
      const result = this.element.requestPointerLock();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      /* pointer lock can be refused (iframe, gesture rules); the HUD stays paused */
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  clearKeys() {
    this.keys.clear();
    for (const key of Object.keys(this.move)) this.move[key] = false;
  }

  _handlePointerLockChange() {
    const locked = document.pointerLockElement === this.element;
    if (locked === this.locked) return;
    this.locked = locked;
    if (!locked) this.clearKeys();
    if (this.handlers.onLockChange) this.handlers.onLockChange(locked);
  }

  _handleKeyDown(event) {
    if (event.code === 'Space') event.preventDefault();
    if (event.repeat) {
      if (MOVE_KEYS[event.code]) event.preventDefault();
      return;
    }

    const moveKey = MOVE_KEYS[event.code];
    if (moveKey) {
      event.preventDefault();
      this.keys.add(event.code);
      this.move[moveKey] = true;
      return;
    }

    if (event.code in HOTBAR_KEYS) {
      if (this.handlers.onSelect) this.handlers.onSelect(HOTBAR_KEYS[event.code]);
      return;
    }

    if (event.code === 'KeyG') {
      if (this.handlers.onFlip) this.handlers.onFlip();
      return;
    }

    if (event.code === 'KeyR') {
      if (this.handlers.onRestart) this.handlers.onRestart();
    }
  }

  _handleKeyUp(event) {
    const moveKey = MOVE_KEYS[event.code];
    if (!moveKey) return;
    this.keys.delete(event.code);
    this.move[moveKey] = [...this.keys].some((code) => MOVE_KEYS[code] === moveKey);
  }

  _handleMouseDown(event) {
    if (!this.locked) {
      this.requestLock();
      if (this.handlers.onLockRequest) this.handlers.onLockRequest();
      return;
    }
    if (event.button === 0 && this.handlers.onMine) this.handlers.onMine();
    else if (event.button === 2 && this.handlers.onPlace) this.handlers.onPlace();
  }

  _handleMouseMove(event) {
    if (!this.locked) return;
    if (this.handlers.onLook) this.handlers.onLook(event.movementX || 0, event.movementY || 0);
  }
}
