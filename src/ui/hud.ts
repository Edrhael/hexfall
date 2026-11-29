import { Tile } from '../core/dungeon';
import { biomeForDepth } from '../core/lore';
import { xpToNext } from '../core/progression';
import { SPELLS, SPELL_ORDER, type School, type SpellId } from '../core/spells';
import { type GameEvent, type World, spellStats } from '../core/world';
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
  private xpFill = document.querySelector<HTMLElement>('#xp-bar .fill')!;
  private bossBar = $('boss-bar');
  private bossName = this.bossBar.querySelector<HTMLElement>('.name')!;
  private bossFill = this.bossBar.querySelector<HTMLElement>('.fill')!;
  private minimap = $('minimap') as HTMLCanvasElement;
  private minimapTimer = 0;
  private potionButtons = new Map<'health' | 'mana', HTMLElement>();
  /** Se llama al recibir daño (vibración, según ajustes). */
  onPlayerHit: (() => void) | null = null;
  showMinimap = true;

  constructor(private readonly controls: Controls) {
    for (const id of SPELL_ORDER) {
      const btn = document.querySelector<HTMLElement>(`.spell[data-spell="${id}"]`);
      if (btn) this.buttons.set(id, btn);
    }
    for (const kind of ['health', 'mana'] as const) {
      const btn = document.querySelector<HTMLElement>(`.potion[data-potion="${kind}"]`);
      if (!btn) continue;
      this.potionButtons.set(kind, btn);
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.controls.pressPotion(kind);
      });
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
    const pr = world.progress;
    this.setText('floor', this.floorLabel, `Planta ${world.depth} · Nivel ${pr.level}`);
    this.setStyle('xp', this.xpFill, 'transform', `scaleX(${Math.min(1, pr.xp / xpToNext(pr.level)).toFixed(3)})`);

    for (const [kind, btn] of this.potionButtons) {
      const n = pr.potions[kind];
      this.setText(`pot-${kind}`, btn.querySelector<HTMLElement>('.count')!, String(n));
      if (btn.classList.contains('empty') !== (n === 0)) btn.classList.toggle('empty', n === 0);
    }

    const boss = world.boss;
    const showBoss = !!boss && boss.aggro;
    if (this.bossBar.hidden === showBoss) this.bossBar.hidden = !showBoss;
    if (boss && showBoss) {
      this.setText('boss-name', this.bossName, boss.def.name);
      this.setStyle('boss', this.bossFill, 'transform', `scaleX(${(boss.hp / boss.def.maxHp).toFixed(3)})`);
    }

    this.minimapTimer -= dt;
    if (this.minimap.hidden === this.showMinimap) this.minimap.hidden = !this.showMinimap;
    if (this.showMinimap && this.minimapTimer <= 0) {
      this.minimapTimer = 0.2;
      this.drawMinimap(world);
    }

    for (const [id, btn] of this.buttons) {
      const stats = spellStats(id, world.mods);
      const cd = (p.cooldowns[id] ?? 0) / stats.cooldown;
      const cdEl = btn.querySelector<HTMLElement>('.cd')!;
      this.setStyle(`cd-${id}`, cdEl, '--cd', cd.toFixed(2));
      const noMana = p.mana < stats.cost;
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
        this.onPlayerHit?.();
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
        this.flash(`${biomeForDepth(ev.depth).name} · Planta ${ev.depth}`, 2.5);
        break;
      case 'stairsSealed':
        this.flash('Un poder impío sella la escalera', 2);
        break;
      case 'bossAwake':
        this.flash('Aurel, el Obispo Ceniza, despierta', 2.5);
        break;
      case 'bossPhase':
        this.flash('La ceniza arde con más fuerza', 2);
        break;
      case 'bossDefeated':
        this.flash('El Obispo Ceniza se deshace en polvo', 3);
        break;
      case 'potion':
        this.flash(ev.kind === 'health' ? 'Vida restaurada' : 'Maná restaurado', 0.8);
        break;
      case 'potionEmpty':
        this.flash(ev.kind === 'health' ? 'No quedan pociones de vida' : 'No quedan pociones de maná', 0.9);
        break;
      case 'pickup':
        if (ev.kind === 'potionHealth') this.flash('Poción de vida', 0.8);
        else if (ev.kind === 'potionMana') this.flash('Poción de maná', 0.8);
        break;
      case 'chargeWindup':
        this.flash('¡Embestida!', 0.6);
        break;
    }
  }

  flash(text: string, seconds: number): void {
    this.message.textContent = text;
    this.message.classList.add('on');
    this.messageTimer = seconds;
  }

  /** Minimapa de casillas exploradas, centrado en el jugador. */
  private drawMinimap(world: World): void {
    const ctx = this.minimap.getContext('2d');
    if (!ctx) return;
    const size = this.minimap.width;
    const d = world.dungeon;
    const p = world.player;
    const half = size / 2;
    const scale = 2; // píxeles por casilla
    ctx.clearRect(0, 0, size, size);
    const span = Math.ceil(half / scale);
    const px = Math.floor(p.pos.x);
    const py = Math.floor(p.pos.y);
    for (let ty = py - span; ty <= py + span; ty++) {
      for (let tx = px - span; tx <= px + span; tx++) {
        if (tx < 0 || ty < 0 || tx >= d.width || ty >= d.height) continue;
        const i = ty * d.width + tx;
        if (!world.explored[i]) continue;
        const t = d.tiles[i];
        if (t === Tile.Wall) continue;
        ctx.fillStyle = t === Tile.Stairs ? (world.stairsOpen ? '#ff4020' : '#802010') : 'rgba(200,180,150,0.55)';
        ctx.fillRect(half + (tx - p.pos.x) * scale, half + (ty - p.pos.y) * scale, scale, scale);
      }
    }
    for (const it of world.pickups) {
      const i = Math.floor(it.pos.y) * d.width + Math.floor(it.pos.x);
      if (!world.explored[i]) continue;
      ctx.fillStyle = it.kind === 'lore' ? '#f0e0a0' : it.kind === 'potionHealth' ? '#ff4040' : '#4080ff';
      ctx.fillRect(half + (it.pos.x - p.pos.x) * scale - 1, half + (it.pos.y - p.pos.y) * scale - 1, 2, 2);
    }
    // Jugador: punto y dirección
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(half - 1, half - 1, 3, 3);
    ctx.fillRect(half + Math.cos(p.yaw) * 4, half + Math.sin(p.yaw) * 4, 1, 1);
    ctx.fillRect(half + Math.cos(p.yaw) * 5, half + Math.sin(p.yaw) * 5, 1, 1);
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
