import { SPELLS, SPELL_ORDER, type School, type SpellId } from '../core/spells';
import type { GameEvent, World } from '../core/world';
import type { Controls } from '../input/controls';

const SCHOOL_COLORS: Record<School, string> = { fire: '#ff7a2a', frost: '#8fd0ff', lightning: '#e8e0ff' };

/** Captura el puntero si existe (los eventos sintéticos de tests no tienen puntero real). */
function capture(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* sin puntero activo */
  }
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta #${id} en index.html`);
  return el;
}

/** HUD en DOM: orbes, hechizos, mensajes y controles táctiles. Solo escribe en el DOM si algo cambia. */
export class Hud {
  private root = $('hud');
  private hpFill = document.querySelector<HTMLElement>('.orb.hp .fill')!;
  private hpValue = document.querySelector<HTMLElement>('.orb.hp .value')!;
  private manaFill = document.querySelector<HTMLElement>('.orb.mana .fill')!;
  private manaValue = document.querySelector<HTMLElement>('.orb.mana .value')!;
  private floorLabel = $('floor-label');
  private message = $('message');
  private hurt = $('hurt');
  private staff = $('staff') as HTMLCanvasElement;
  private buttons = new Map<SpellId, HTMLElement>();
  private cache = new Map<string, string>();
  private messageTimer = 0;
  private staffTimer = 0;
  private orbColor = '#6a3cff';

  constructor(private readonly controls: Controls) {
    for (const id of SPELL_ORDER) {
      const btn = document.querySelector<HTMLElement>(`.spell[data-spell="${id}"]`);
      if (btn) this.buttons.set(id, btn);
    }
    this.bindSpellButtons();
    this.bindTouchZones();
    this.drawStaff();
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
  }

  private setText(key: string, el: HTMLElement, text: string): void {
    if (this.cache.get(key) === text) return;
    this.cache.set(key, text);
    el.textContent = text;
  }

  private setStyle(key: string, el: HTMLElement, prop: string, value: string): void {
    const k = `${key}:${prop}`;
    if (this.cache.get(k) === value) return;
    this.cache.set(k, value);
    el.style.setProperty(prop, value);
  }

  update(world: World, dt: number): void {
    const p = world.player;
    this.setStyle('hp', this.hpFill, 'transform', `scaleY(${(p.hp / p.maxHp).toFixed(3)})`);
    this.setStyle('mana', this.manaFill, 'transform', `scaleY(${(p.mana / p.maxMana).toFixed(3)})`);
    this.setText('hpv', this.hpValue, String(Math.ceil(p.hp)));
    this.setText('manav', this.manaValue, String(Math.floor(p.mana)));
    this.setText('floor', this.floorLabel, `Planta ${world.depth}`);

    for (const [id, btn] of this.buttons) {
      const def = SPELLS[id];
      const cd = (p.cooldowns[id] ?? 0) / def.cooldown;
      const cdEl = btn.querySelector<HTMLElement>('.cd')!;
      this.setStyle(`cd-${id}`, cdEl, '--cd', cd.toFixed(2));
      const noMana = p.mana < def.manaCost;
      if (btn.classList.contains('no-mana') !== noMana) btn.classList.toggle('no-mana', noMana);
    }

    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.message.classList.remove('on');
    }
    if (this.staffTimer > 0) {
      this.staffTimer -= dt;
      if (this.staffTimer <= 0) {
        this.staff.classList.remove('cast');
        this.orbColor = '#6a3cff';
        this.drawStaff();
      }
    }
  }

  handle(ev: GameEvent): void {
    switch (ev.type) {
      case 'cast':
        this.orbColor = SCHOOL_COLORS[SPELLS[ev.spell].school];
        this.drawStaff();
        this.staff.classList.add('cast');
        this.staffTimer = 0.12;
        break;
      case 'playerHit':
        this.hurt.classList.add('on');
        requestAnimationFrame(() => this.hurt.classList.remove('on'));
        break;
      case 'noMana':
        this.flash('Sin maná', 0.8);
        break;
      case 'noTarget':
        this.flash('Sin objetivo', 0.8);
        break;
      case 'descend':
        this.flash(`Planta ${ev.depth}`, 2);
        break;
    }
  }

  flash(text: string, seconds: number): void {
    this.message.textContent = text;
    this.message.classList.add('on');
    this.messageTimer = seconds;
  }

  /** Báculo en primer plano, dibujado en pixel art; el orbe toma el color de la escuela lanzada. */
  private drawStaff(): void {
    const ctx = this.staff.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 24, 48);
    ctx.fillStyle = '#3a2416';
    ctx.fillRect(10, 14, 4, 34);
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(11, 14, 1, 34);
    ctx.fillStyle = '#8a7a60';
    ctx.fillRect(7, 10, 10, 3);
    ctx.fillRect(7, 4, 2, 7);
    ctx.fillRect(15, 4, 2, 7);
    ctx.fillStyle = this.orbColor;
    ctx.fillRect(9, 3, 6, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(10, 4, 2, 2);
  }

  // ------------------------------------------------------------ táctil

  private bindSpellButtons(): void {
    for (const [id, btn] of this.buttons) {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        capture(btn, e.pointerId);
        btn.classList.add('pressed');
        this.controls.pressSpell(id);
      });
      const release = (): void => {
        btn.classList.remove('pressed');
        this.controls.releaseSpell(id);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    }
  }

  private bindTouchZones(): void {
    const move = $('touch-move');
    const look = $('touch-look');
    const base = move.querySelector<HTMLElement>('.stick-base')!;
    const knob = move.querySelector<HTMLElement>('.stick-knob')!;
    let movePointer: number | null = null;
    let origin = { x: 0, y: 0 };

    move.addEventListener('pointerdown', (e) => {
      if (movePointer !== null) return;
      e.preventDefault();
      movePointer = e.pointerId;
      capture(move, e.pointerId);
      origin = { x: e.clientX, y: e.clientY };
      base.style.left = `${e.clientX}px`;
      base.style.top = `${e.clientY}px`;
      knob.style.transform = '';
      base.classList.add('on');
      this.controls.setJoystick(0, 0);
    });
    move.addEventListener('pointermove', (e) => {
      if (e.pointerId !== movePointer) return;
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      const len = Math.hypot(dx, dy);
      const k = len > 56 ? 56 / len : 1;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      this.controls.setJoystick(dx, dy);
    });
    const endMove = (e: PointerEvent): void => {
      if (e.pointerId !== movePointer) return;
      movePointer = null;
      base.classList.remove('on');
      this.controls.setJoystick(0, 0);
    };
    move.addEventListener('pointerup', endMove);
    move.addEventListener('pointercancel', endMove);

    const lookPointers = new Map<number, number>();
    look.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(look, e.pointerId);
      lookPointers.set(e.pointerId, e.clientX);
    });
    look.addEventListener('pointermove', (e) => {
      const last = lookPointers.get(e.pointerId);
      if (last === undefined) return;
      this.controls.addTouchLook(e.clientX - last);
      lookPointers.set(e.pointerId, e.clientX);
    });
    const endLook = (e: PointerEvent): void => void lookPointers.delete(e.pointerId);
    look.addEventListener('pointerup', endLook);
    look.addEventListener('pointercancel', endLook);
  }
}
