import { type AiContext, type AiEvent, updateEnemy } from './ai';
import { lineOfSight, moveWithCollision } from './collision';
import { type Dungeon, Tile, floodDistances, generateDungeon, isWalkableTile, tileAt } from './dungeon';
import {
  ENEMIES,
  type Effect,
  type EffectKind,
  type Enemy,
  type EnemyKind,
  type Pickup,
  type PickupKind,
  type Player,
  type Projectile,
  type ProjectileKind,
  type ProjectileSpec,
} from './entities';
import { loreForDepth } from './lore';
import { type Vec2, angleTo, dist, dist2, wrapAngle } from './math';
import { MAX_POTIONS, type Mods, type Progress, type TalentId, TALENTS, addXp, computeMods, newProgress } from './progression';
import { Rng } from './rng';
import { SPELLS, type School, type SpellId } from './spells';

/** Entrada ya normalizada por el módulo de input (independiente de teclado o táctil). */
export interface InputFrame {
  /** -1..1, positivo = adelante. */
  forward: number;
  /** -1..1, positivo = derecha. */
  strafe: number;
  /** Radianes a girar en este paso (positivo = derecha). */
  turn: number;
  /** Hechizo solicitado en este paso, si lo hay. */
  cast: SpellId | null;
  potion?: 'health' | 'mana' | null;
}

export const NO_INPUT: InputFrame = { forward: 0, strafe: 0, turn: 0, cast: null };

export type GameEvent =
  | AiEvent
  | { type: 'cast'; spell: SpellId }
  | { type: 'noMana'; spell: SpellId }
  | { type: 'noTarget'; spell: SpellId }
  | { type: 'explosion'; pos: Vec2 }
  | { type: 'enemyHit'; id: number; resisted: boolean }
  | { type: 'enemyDied'; id: number; xp: number; kind: EnemyKind }
  | { type: 'playerHit'; damage: number }
  | { type: 'playerDied' }
  | { type: 'descend'; depth: number }
  | { type: 'levelUp'; level: number }
  | { type: 'pickup'; kind: PickupKind; loreId?: string }
  | { type: 'potion'; kind: 'health' | 'mana' }
  | { type: 'potionEmpty'; kind: 'health' | 'mana' }
  | { type: 'stairsSealed' }
  | { type: 'bossDefeated'; id: number };

export interface WorldOptions {
  /** Semilla de la partida; cada planta deriva la suya. */
  seed: number;
  depth?: number;
  /** Semiángulo del cono de autoapuntado en radianes. Más amplio en táctil. */
  aimCone?: number;
  progress?: Progress;
  /** Páginas de diario ya leídas en cualquier partida: no se vuelven a generar. */
  knownLore?: ReadonlySet<string>;
}

export type WorldState = 'playing' | 'dead';

const BASE_SPEED = 3.2;
const PICKUP_RADIUS = 0.6;
const EXPLORE_RADIUS = 4;
const DROPS = { health: 0.12, mana: 0.1 };

/** Semilla de una planta a partir de la semilla de partida (hash entero simple). */
export function floorSeed(runSeed: number, depth: number): number {
  let h = (runSeed ^ Math.imul(depth, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function createPlayer(pos: Vec2, mods: Mods = computeMods({})): Player {
  return {
    pos: { ...pos },
    yaw: 0,
    hp: mods.maxHp,
    maxHp: mods.maxHp,
    mana: mods.maxMana,
    maxMana: mods.maxMana,
    manaRegen: mods.manaRegen,
    speed: BASE_SPEED * mods.speedMult,
    radius: 0.25,
    cooldowns: {},
    hurtFlash: 0,
  };
}

/** Coste, enfriamiento y daño reales de un hechizo con los talentos aplicados. */
export function spellStats(id: SpellId, mods: Mods): { cost: number; cooldown: number; damage: number } {
  const def = SPELLS[id];
  return {
    cost: Math.round(def.manaCost * mods.costMult),
    cooldown: def.cooldown * mods.cooldownMult,
    damage: def.damage * mods.damageMult[def.school],
  };
}

/**
 * Estado y reglas del juego. No depende de Three.js ni del DOM:
 * todo lo que hay aquí se prueba con tests unitarios.
 */
export class World implements AiContext {
  readonly runSeed: number;
  depth: number;
  aimCone: number;
  dungeon!: Dungeon;
  player!: Player;
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  effects: Effect[] = [];
  pickups: Pickup[] = [];
  /** Casillas descubiertas de la planta (minimapa). */
  explored!: Uint8Array;
  state: WorldState = 'playing';
  time = 0;
  kills = 0;
  progress: Progress;
  mods: Mods;
  rng!: Rng;
  knownLore: Set<string>;

  private events: GameEvent[] = [];
  private nextId = 1;
  private flowField: Int32Array | null = null;
  private flowTimer = 0;
  private flowOrigin = -1;
  private onStairs = false;

  constructor(opts: WorldOptions) {
    this.runSeed = opts.seed >>> 0;
    this.depth = Math.max(1, opts.depth ?? 1);
    this.aimCone = opts.aimCone ?? 0.3;
    this.progress = opts.progress ?? newProgress();
    this.mods = computeMods(this.progress.talents);
    this.knownLore = new Set(opts.knownLore ?? []);
    this.loadFloor(this.depth, null);
  }

  /** Devuelve y vacía los eventos pendientes (audio, HUD, efectos). */
  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  get boss(): Enemy | null {
    return this.enemies.find((e) => e.def.behavior === 'boss' && e.hp > 0) ?? null;
  }

  get stairsOpen(): boolean {
    return !this.dungeon.isBossFloor || this.boss === null;
  }

  /** Carga una planta. Si se pasa el jugador anterior, conserva vida y maná. */
  loadFloor(depth: number, keep: Player | null): void {
    this.depth = depth;
    const seed = floorSeed(this.runSeed, depth);
    this.dungeon = generateDungeon(seed, { depth });
    this.rng = new Rng(seed ^ 0x5bd1e995);
    const player = createPlayer(this.dungeon.start, this.mods);
    if (keep) {
      player.hp = Math.min(keep.hp, player.maxHp);
      player.mana = Math.min(keep.mana, player.maxMana);
    }
    player.yaw = this.initialYaw();
    this.player = player;
    this.projectiles = [];
    this.effects = [];
    this.flowField = null;
    this.flowOrigin = -1;
    this.onStairs = false;
    this.state = 'playing';
    this.explored = new Uint8Array(this.dungeon.width * this.dungeon.height);
    this.enemies = this.dungeon.spawns.map((s) => this.createEnemy(s.kind, { x: s.x + 0.5, y: s.y + 0.5 }, false));
    this.pickups = [];
    const lore = loreForDepth(depth);
    const spot = this.dungeon.loreSpot;
    if (lore && !this.knownLore.has(lore.id) && isWalkableTile(this.dungeon, spot.x, spot.y)) {
      this.pickups.push({ id: this.nextId++, kind: 'lore', pos: { x: spot.x + 0.5, y: spot.y + 0.5 }, loreId: lore.id });
    }
    this.markExplored();
  }

  private createEnemy(kind: EnemyKind, pos: Vec2, summoned: boolean): Enemy {
    const base = ENEMIES[kind];
    const d = this.depth;
    const hpScale = base.behavior === 'boss' ? 1 + (d / 5 - 1) * 0.5 : 1 + (d - 1) * 0.15;
    const dmgScale = 1 + (d - 1) * 0.1;
    const def = { ...base, maxHp: Math.round(base.maxHp * hpScale), damage: Math.round(base.damage * dmgScale) };
    return {
      id: this.nextId++,
      def,
      pos: { ...pos },
      hp: def.maxHp,
      aggro: summoned,
      attackTimer: 0.5,
      slowTimer: 0,
      slowFactor: 1,
      hitFlash: 0,
      attackAnim: 0,
      abilityTimer: base.behavior === 'boss' ? 3 : 2,
      charge: { state: 'none', time: 0, dir: 0, hit: false },
      phase: 1,
      summoned,
    };
  }

  /** Reinicia la planta actual con vida y maná completos (tras morir). */
  restartFloor(): void {
    this.loadFloor(this.depth, null);
  }

  /** Mira hacia la dirección con más espacio libre al empezar. */
  private initialYaw(): number {
    const { x, y } = this.dungeon.start;
    let bestYaw = 0;
    let bestLen = -1;
    for (let i = 0; i < 4; i++) {
      const yaw = (i * Math.PI) / 2;
      let len = 0;
      while (len < 20 && isWalkableTile(this.dungeon, Math.floor(x + Math.cos(yaw) * len), Math.floor(y + Math.sin(yaw) * len))) len += 0.5;
      if (len > bestLen) {
        bestLen = len;
        bestYaw = yaw;
      }
    }
    return bestYaw;
  }

  update(dt: number, input: InputFrame): void {
    this.time += dt;
    this.updateEffects(dt);
    if (this.state !== 'playing') return;

    this.updatePlayer(dt, input);
    this.updateFlowField(dt);
    for (const e of this.enemies) if (e.hp > 0) updateEnemy(this, e, dt);
    this.updateProjectiles(dt);
    this.updatePickups();
    this.markExplored();

    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.state = 'dead';
      this.emit({ type: 'playerDied' });
      return;
    }

    const p = this.player.pos;
    const standing = tileAt(this.dungeon, Math.floor(p.x), Math.floor(p.y)) === Tile.Stairs;
    if (standing && !this.onStairs) {
      if (this.stairsOpen) {
        this.loadFloor(this.depth + 1, this.player);
        this.emit({ type: 'descend', depth: this.depth });
        return;
      }
      this.emit({ type: 'stairsSealed' });
    }
    this.onStairs = standing;
  }

  // ---------------------------------------------------------------- progresión

  /** Aplica un talento elegido tras subir de nivel. */
  chooseTalent(id: TalentId): boolean {
    const pr = this.progress;
    const rank = pr.talents[id] ?? 0;
    if (pr.pendingChoices <= 0 || rank >= TALENTS[id].maxRank) return false;
    pr.talents[id] = rank + 1;
    pr.pendingChoices--;
    this.refreshMods();
    return true;
  }

  private refreshMods(): void {
    const old = this.mods;
    this.mods = computeMods(this.progress.talents);
    const p = this.player;
    // Lo que sube el máximo se suma también al valor actual.
    p.maxHp = this.mods.maxHp;
    p.hp = Math.min(p.maxHp, p.hp + Math.max(0, this.mods.maxHp - old.maxHp));
    p.maxMana = this.mods.maxMana;
    p.mana = Math.min(p.maxMana, p.mana + Math.max(0, this.mods.maxMana - old.maxMana));
    p.manaRegen = this.mods.manaRegen;
    p.speed = BASE_SPEED * this.mods.speedMult;
  }

  private gainXp(amount: number): void {
    const before = this.progress.level;
    if (addXp(this.progress, amount) > 0) {
      for (let l = before + 1; l <= this.progress.level; l++) this.emit({ type: 'levelUp', level: l });
      // Subir de nivel restaura vida y maná, como recompensa inmediata.
      this.player.hp = this.player.maxHp;
      this.player.mana = this.player.maxMana;
    }
  }

  usePotion(kind: 'health' | 'mana'): boolean {
    const pots = this.progress.potions;
    const p = this.player;
    if (pots[kind] <= 0) {
      this.emit({ type: 'potionEmpty', kind });
      return false;
    }
    if (kind === 'health' && p.hp >= p.maxHp) return false;
    if (kind === 'mana' && p.mana >= p.maxMana) return false;
    pots[kind]--;
    const power = this.mods.potionMult;
    if (kind === 'health') p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.45 * power);
    else p.mana = Math.min(p.maxMana, p.mana + p.maxMana * 0.6 * power);
    this.addEffect('heal', p.pos, 0.5, 0.5);
    this.emit({ type: 'potion', kind });
    return true;
  }

  // ---------------------------------------------------------------- jugador

  private updatePlayer(dt: number, input: InputFrame): void {
    const p = this.player;
    p.yaw = wrapAngle(p.yaw + input.turn);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    p.mana = Math.min(p.maxMana, p.mana + p.manaRegen * dt);
    for (const k of Object.keys(p.cooldowns)) p.cooldowns[k] = Math.max(0, (p.cooldowns[k] ?? 0) - dt);

    let f = input.forward;
    let s = input.strafe;
    const mag = Math.hypot(f, s);
    if (mag > 1) {
      f /= mag;
      s /= mag;
    }
    const cos = Math.cos(p.yaw);
    const sin = Math.sin(p.yaw);
    // Derecha respecto a la mirada: (-sin, cos) con y hacia "abajo" en el mapa.
    const dx = (cos * f - sin * s) * p.speed * dt;
    const dy = (sin * f + cos * s) * p.speed * dt;
    if (dx !== 0 || dy !== 0) moveWithCollision(this.dungeon, p.pos, dx, dy, p.radius);

    if (input.potion) this.usePotion(input.potion);
    if (input.cast) this.tryCast(input.cast);
  }

  /** Enemigo vivo, visible y dentro del cono de apuntado más cercano al centro de la mirada. */
  findAutoAimTarget(range: number): Enemy | null {
    const p = this.player;
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      const d = dist(p.pos, e.pos);
      if (d > range) continue;
      const diff = Math.abs(wrapAngle(angleTo(p.pos, e.pos) - p.yaw));
      // Los enemigos muy cercanos ocupan más ángulo en pantalla: se amplía el cono.
      const cone = this.aimCone + Math.atan2(e.def.radius, Math.max(d, 0.01));
      if (diff > cone) continue;
      if (!lineOfSight(this.dungeon, p.pos, e.pos)) continue;
      const score = diff + d * 0.02;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  tryCast(id: SpellId): boolean {
    const p = this.player;
    const stats = spellStats(id, this.mods);
    if ((p.cooldowns[id] ?? 0) > 0) return false;
    if (p.mana < stats.cost) {
      this.emit({ type: 'noMana', spell: id });
      return false;
    }

    switch (id) {
      case 'fireball': {
        const spell = SPELLS.fireball;
        const target = this.findAutoAimTarget(14);
        const yaw = target ? angleTo(p.pos, target.pos) : p.yaw;
        const start = { x: p.pos.x + Math.cos(yaw) * 0.3, y: p.pos.y + Math.sin(yaw) * 0.3 };
        this.spawnProjectile('fireball', 'player', start, yaw, spell.speed, 0.15, stats.damage);
        break;
      }
      case 'frostNova': {
        const spell = SPELLS.frostNova;
        const radius = spell.radius + this.mods.novaRadius;
        for (const e of this.enemies) {
          if (e.hp <= 0 || dist(p.pos, e.pos) > radius + e.def.radius) continue;
          if (!lineOfSight(this.dungeon, p.pos, e.pos)) continue;
          if (!e.def.slowImmune) {
            e.slowTimer = spell.slowDuration + this.mods.slowDuration;
            e.slowFactor = spell.slowFactor;
          }
          // La nova interrumpe la carga de la abominación.
          if (e.charge.state === 'windup') e.charge.time += 0.4;
          this.damageEnemy(e, stats.damage, 'frost');
        }
        this.addEffect('nova', p.pos, radius, 0.45);
        break;
      }
      case 'chainLightning': {
        const spell = SPELLS.chainLightning;
        const first = this.findAutoAimTarget(spell.range);
        if (!first) {
          this.emit({ type: 'noTarget', spell: id });
          return false;
        }
        const hit = new Set<Enemy>();
        const points: Vec2[] = [{ ...p.pos }];
        let current: Enemy | null = first;
        let damage = stats.damage;
        const jumps = spell.jumps + this.mods.chainJumps;
        for (let jump = 0; current && jump <= jumps; jump++) {
          hit.add(current);
          points.push({ ...current.pos });
          this.damageEnemy(current, damage, 'lightning');
          damage *= spell.falloff;
          const from: Enemy = current;
          current = null;
          let bestD = spell.jumpRange * spell.jumpRange;
          for (const e of this.enemies) {
            if (e.hp <= 0 || hit.has(e)) continue;
            const d2 = dist2(from.pos, e.pos);
            if (d2 > bestD || !lineOfSight(this.dungeon, from.pos, e.pos)) continue;
            bestD = d2;
            current = e;
          }
        }
        const fx = this.addEffect('lightning', p.pos, 0, 0.25);
        fx.points = points;
        break;
      }
    }

    p.mana -= stats.cost;
    p.cooldowns[id] = stats.cooldown;
    this.emit({ type: 'cast', spell: id });
    return true;
  }

  // ---------------------------------------------------------------- contexto de IA

  /** Campo de distancias hacia el jugador; los enemigos sin visión directa lo siguen. */
  private updateFlowField(dt: number): void {
    this.flowTimer -= dt;
    const p = this.player.pos;
    const origin = Math.floor(p.y) * this.dungeon.width + Math.floor(p.x);
    if (this.flowField && (this.flowTimer > 0 || origin === this.flowOrigin)) return;
    this.flowField = floodDistances(this.dungeon, Math.floor(p.x), Math.floor(p.y));
    this.flowOrigin = origin;
    this.flowTimer = 0.25;
  }

  stepTowardsPlayer(e: Enemy): Vec2 | null {
    const field = this.flowField;
    if (!field) return null;
    const tx = Math.floor(e.pos.x);
    const ty = Math.floor(e.pos.y);
    const w = this.dungeon.width;
    let best = field[ty * w + tx] ?? -1;
    if (best < 0) return null;
    let target: Vec2 | null = null;
    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [ox, oy] of dirs) {
      const v = field[(ty + oy) * w + (tx + ox)] ?? -1;
      if (v >= 0 && v < best) {
        best = v;
        target = { x: tx + ox + 0.5, y: ty + oy + 0.5 };
      }
    }
    return target;
  }

  fireAtPlayer(e: Enemy, spec: ProjectileSpec, damage: number): void {
    const base = angleTo(e.pos, this.player.pos);
    const n = spec.count;
    for (let i = 0; i < n; i++) {
      const ang = base + (i - (n - 1) / 2) * spec.spread;
      this.spawnProjectile(spec.kind, 'enemy', { ...e.pos }, ang, spec.speed, 0.15, damage);
    }
  }

  summon(kind: EnemyKind, pos: Vec2): void {
    const e = this.createEnemy(kind, pos, true);
    this.enemies.push(e);
    this.addEffect('blink', pos, 0.6, 0.4);
  }

  emitAi(ev: AiEvent): void {
    if (ev.type === 'blink') {
      this.addEffect('blink', ev.from, 0.6, 0.35);
      this.addEffect('blink', ev.to, 0.6, 0.35);
    }
    this.emit(ev);
  }

  // ---------------------------------------------------------------- proyectiles y daño

  private spawnProjectile(kind: ProjectileKind, owner: 'player' | 'enemy', pos: Vec2, yaw: number, speed: number, radius: number, damage: number): Projectile {
    const pr: Projectile = {
      id: this.nextId++,
      kind,
      owner,
      pos,
      vel: { x: Math.cos(yaw) * speed, y: Math.sin(yaw) * speed },
      radius,
      damage,
      ttl: 3,
    };
    this.projectiles.push(pr);
    return pr;
  }

  private updateProjectiles(dt: number): void {
    const survivors: Projectile[] = [];
    for (const pr of this.projectiles) {
      pr.ttl -= dt;
      const steps = 3;
      let hit = false;
      for (let i = 0; i < steps && !hit; i++) {
        pr.pos.x += (pr.vel.x * dt) / steps;
        pr.pos.y += (pr.vel.y * dt) / steps;
        if (!isWalkableTile(this.dungeon, Math.floor(pr.pos.x), Math.floor(pr.pos.y))) {
          // Retroceder un poco para que la explosión quede fuera del muro.
          pr.pos.x -= (pr.vel.x * dt) / steps;
          pr.pos.y -= (pr.vel.y * dt) / steps;
          hit = true;
          break;
        }
        if (pr.owner === 'player') {
          hit = this.enemies.some((e) => e.hp > 0 && dist(e.pos, pr.pos) < e.def.radius + pr.radius);
        } else {
          hit = dist(this.player.pos, pr.pos) < this.player.radius + pr.radius;
        }
      }
      if (hit || pr.ttl <= 0) this.resolveProjectile(pr);
      else survivors.push(pr);
    }
    this.projectiles = survivors;
  }

  private resolveProjectile(pr: Projectile): void {
    if (pr.kind === 'fireball') {
      const radius = SPELLS.fireball.radius + this.mods.fireballRadius;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(e.pos, pr.pos);
        if (d > radius + e.def.radius) continue;
        if (!lineOfSight(this.dungeon, pr.pos, e.pos)) continue;
        // Daño completo en el centro, mitad en el borde.
        const falloff = 1 - 0.5 * Math.min(1, d / radius);
        this.damageEnemy(e, pr.damage * falloff, 'fire');
      }
      this.addEffect('explosion', pr.pos, radius, 0.4);
      this.emit({ type: 'explosion', pos: { ...pr.pos } });
    } else if (pr.owner === 'enemy') {
      if (dist(this.player.pos, pr.pos) < this.player.radius + pr.radius + 0.05) this.damagePlayer(pr.damage);
      this.addEffect('spark', pr.pos, 0.3, 0.2);
    }
  }

  damageEnemy(e: Enemy, amount: number, school?: School): void {
    if (e.hp <= 0) return;
    const mult = school ? (e.def.resist[school] ?? 1) : 1;
    e.hp -= Math.max(1, Math.round(amount * mult));
    e.hitFlash = 0.15;
    if (!e.aggro) {
      e.aggro = true;
      if (e.def.behavior === 'boss') this.emit({ type: 'bossAwake', id: e.id });
    }
    this.emit({ type: 'enemyHit', id: e.id, resisted: mult < 1 });
    if (e.hp <= 0) this.killEnemy(e);
  }

  private killEnemy(e: Enemy): void {
    e.hp = 0;
    e.charge.state = 'none';
    this.kills++;
    const xp = e.summoned ? Math.round(e.def.xp * 0.25) : e.def.xp;
    this.emit({ type: 'enemyDied', id: e.id, xp, kind: e.def.kind });
    if (this.mods.killHeal > 0) this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.mods.killHeal);
    if (e.def.behavior === 'boss') {
      this.emit({ type: 'bossDefeated', id: e.id });
      // Los invocados caen con su amo.
      for (const o of this.enemies) if (o.summoned && o.hp > 0) this.damageEnemy(o, o.hp);
      this.dropPotion('health', e.pos);
      this.dropPotion('mana', e.pos);
    } else if (!e.summoned) {
      if (this.rng.chance(DROPS.health)) this.dropPotion('health', e.pos);
      else if (this.rng.chance(DROPS.mana)) this.dropPotion('mana', e.pos);
    }
    this.gainXp(xp);
  }

  private dropPotion(kind: 'health' | 'mana', pos: Vec2): void {
    const offset = { x: this.rng.range(-0.2, 0.2), y: this.rng.range(-0.2, 0.2) };
    const p = { x: pos.x + offset.x, y: pos.y + offset.y };
    if (!isWalkableTile(this.dungeon, Math.floor(p.x), Math.floor(p.y))) p.x = pos.x, p.y = pos.y;
    this.pickups.push({ id: this.nextId++, kind: kind === 'health' ? 'potionHealth' : 'potionMana', pos: p });
  }

  private updatePickups(): void {
    const p = this.player;
    const pots = this.progress.potions;
    this.pickups = this.pickups.filter((it) => {
      if (dist(it.pos, p.pos) > PICKUP_RADIUS) return true;
      if (it.kind === 'lore') {
        if (it.loreId) this.knownLore.add(it.loreId);
        this.emit({ type: 'pickup', kind: 'lore', loreId: it.loreId });
        return false;
      }
      const key = it.kind === 'potionHealth' ? 'health' : 'mana';
      // Con el cinturón lleno la poción se queda en el suelo.
      if (pots[key] >= MAX_POTIONS) return true;
      pots[key]++;
      this.emit({ type: 'pickup', kind: it.kind });
      return false;
    });
  }

  damagePlayer(amount: number): void {
    if (this.state !== 'playing') return;
    this.player.hp -= amount;
    this.player.hurtFlash = 0.3;
    this.emit({ type: 'playerHit', damage: amount });
  }

  // ---------------------------------------------------------------- minimapa

  private markExplored(): void {
    const { x, y } = this.player.pos;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const w = this.dungeon.width;
    const r = EXPLORE_RADIUS;
    for (let ty = cy - r; ty <= cy + r; ty++) {
      if (ty < 0 || ty >= this.dungeon.height) continue;
      for (let tx = cx - r; tx <= cx + r; tx++) {
        if (tx < 0 || tx >= w) continue;
        if ((tx - cx) ** 2 + (ty - cy) ** 2 <= r * r) this.explored[ty * w + tx] = 1;
      }
    }
  }

  // ---------------------------------------------------------------- efectos

  private addEffect(kind: EffectKind, pos: Vec2, radius: number, duration: number): Effect {
    const fx: Effect = { id: this.nextId++, kind, pos: { ...pos }, radius, age: 0, duration };
    this.effects.push(fx);
    return fx;
  }

  private updateEffects(dt: number): void {
    for (const fx of this.effects) fx.age += dt;
    this.effects = this.effects.filter((fx) => fx.age < fx.duration);
  }

  private emit(ev: GameEvent): void {
    this.events.push(ev);
  }
}
