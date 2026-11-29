import type { SpellId } from '../core/spells';
import type { InputFrame } from '../core/world';

export type InputMode = 'touch' | 'desktop';

const KEY_TURN_SPEED = 2.6; // rad/s
const MOUSE_SENSITIVITY = 0.0028; // rad/px
const TOUCH_LOOK_SENSITIVITY = 0.007; // rad/px
const JOYSTICK_RADIUS = 56; // px CSS

const POTION_KEYS: Record<string, 'health' | 'mana'> = { KeyR: 'health', Digit4: 'health', KeyT: 'mana', Digit5: 'mana' };

const SPELL_KEYS: Record<string, SpellId> = {
  Digit1: 'fireball',
  Digit2: 'frostNova',
  Digit3: 'chainLightning',
  Space: 'frostNova',
  KeyF: 'frostNova',
};

/**
 * Unifica teclado/ratón y táctil en un único InputFrame por paso de simulación.
 * El estado táctil (joystick y arrastre de cámara) lo alimentan los elementos del HUD.
 */
export class Controls {
  mode: InputMode;
  onModeChange: ((mode: InputMode) => void) | null = null;

  private keys = new Set<string>();
  private mouseTurn = 0;
  private touchTurn = 0;
  private queued: SpellId[] = [];
  private potion: 'health' | 'mana' | null = null;
  /** Multiplicador de sensibilidad de giro (ajustes). */
  sensitivity = 1;
  private held = new Set<SpellId>();
  private joystick = { x: 0, y: 0 };
  private enabled = true;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.mode = matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop';
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.reset);
    document.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // Dispositivos híbridos: cualquier toque activa la interfaz táctil.
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.setMode('touch');
    }, { capture: true });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.reset();
  }

  reset = (): void => {
    this.keys.clear();
    this.held.clear();
    this.queued = [];
    this.potion = null;
    this.mouseTurn = 0;
    this.touchTurn = 0;
    this.joystick = { x: 0, y: 0 };
  };

  private setMode(mode: InputMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.onModeChange?.(mode);
  }

  // ------------------------------------------------------------ teclado y ratón

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    this.setMode('desktop');
    const potion = POTION_KEYS[e.code];
    if (potion && !e.repeat) this.potion = potion;
    const spell = SPELL_KEYS[e.code];
    if (spell && !e.repeat) {
      this.queued.push(spell);
      this.held.add(spell);
    }
    this.keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    const spell = SPELL_KEYS[e.code];
    if (spell) this.held.delete(spell);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.enabled || document.pointerLockElement !== this.canvas) return;
    this.mouseTurn += e.movementX * MOUSE_SENSITIVITY * this.sensitivity;
  };

  private mouseSpell(button: number): SpellId | null {
    if (button === 0) return 'fireball';
    if (button === 2) return 'chainLightning';
    if (button === 1) return 'frostNova';
    return null;
  }

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.enabled) return;
    if (this.mode === 'touch' && (e as PointerEvent).pointerType === 'touch') return;
    this.setMode('desktop');
    if (document.pointerLockElement !== this.canvas) {
      // El primer clic solo captura el ratón; no lanza hechizos.
      this.canvas.requestPointerLock?.();
      return;
    }
    const spell = this.mouseSpell(e.button);
    if (spell) {
      this.queued.push(spell);
      this.held.add(spell);
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    const spell = this.mouseSpell(e.button);
    if (spell) this.held.delete(spell);
  };

  // ------------------------------------------------------------ táctil (llamado desde el HUD)

  setJoystick(dx: number, dy: number): void {
    this.setMode('touch');
    const len = Math.hypot(dx, dy);
    const k = len > JOYSTICK_RADIUS ? JOYSTICK_RADIUS / len : 1;
    this.joystick = { x: (dx * k) / JOYSTICK_RADIUS, y: (dy * k) / JOYSTICK_RADIUS };
  }

  addTouchLook(dxPixels: number): void {
    this.setMode('touch');
    if (this.enabled) this.touchTurn += dxPixels * TOUCH_LOOK_SENSITIVITY * this.sensitivity;
  }

  pressSpell(spell: SpellId): void {
    if (!this.enabled) return;
    this.setMode('touch');
    this.queued.push(spell);
    this.held.add(spell);
  }

  pressPotion(kind: 'health' | 'mana'): void {
    if (this.enabled) this.potion = kind;
  }

  releaseSpell(spell: SpellId): void {
    this.held.delete(spell);
  }

  // ------------------------------------------------------------ muestreo

  /** Devuelve la entrada de un paso de simulación de duración dt. */
  sample(dt: number): InputFrame {
    if (!this.enabled) return { forward: 0, strafe: 0, turn: 0, cast: null, potion: null };
    const k = this.keys;
    let forward = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let strafe = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    let turn = ((k.has('ArrowRight') || k.has('KeyE') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0)) * KEY_TURN_SPEED * dt;

    // Joystick: arriba = adelante. Zona muerta pequeña para evitar deriva.
    const j = this.joystick;
    if (Math.hypot(j.x, j.y) > 0.12) {
      forward += -j.y;
      strafe += j.x;
    }
    turn += this.mouseTurn + this.touchTurn;
    this.mouseTurn = 0;
    this.touchTurn = 0;

    // Los toques rápidos se encolan; mantener pulsado repite cuando lo permite el enfriamiento.
    const cast = this.queued.shift() ?? this.held.values().next().value ?? null;
    const potion = this.potion;
    this.potion = null;
    return { forward, strafe, turn, cast, potion };
  }

  /** Semiángulo de autoapuntado según el modo de control. */
  aimCone(): number {
    return this.mode === 'touch' ? 0.38 : 0.12;
  }
}
