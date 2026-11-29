import { lineOfSight, moveWithCollision } from './collision';
import { type Dungeon, Tile, floodDistances, generateDungeon, isWalkableTile, tileAt } from './dungeon';
import {
  ENEMIES,
  type Effect,
  type EffectKind,
  type Enemy,
  type Player,
  type Projectile,
  type ProjectileKind,
} from './entities';
import { type Vec2, angleTo, dist, dist2, wrapAngle } from './math';
import { SPELLS, type SpellId } from './spells';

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
}

export const NO_INPUT: InputFrame = { forward: 0, strafe: 0, turn: 0, cast: null };

export type GameEvent =
  | { type: 'cast'; spell: SpellId }
  | { type: 'noMana'; spell: SpellId }
  | { type: 'noTarget'; spell: SpellId }
  | { type: 'explosion'; pos: Vec2 }
  | { type: 'enemyHit'; id: number }
  | { type: 'enemyDied'; id: number; xp: number }
  | { type: 'enemyAttack'; id: number }
  | { type: 'playerHit'; damage: number }
  | { type: 'playerDied' }
  | { type: 'descend'; depth: number };

export interface WorldOptions {
  /** Semilla de la partida; cada planta deriva la suya. */
  seed: number;
  depth?: number;
  /** Semiángulo del cono de autoapuntado en radianes. Más amplio en táctil. */
  aimCone?: number;
}

export type WorldState = 'playing' | 'dead';

/** Semilla de una planta a partir de la semilla de partida (hash entero simple). */
export function floorSeed(runSeed: number, depth: number): number {
  let h = (runSeed ^ Math.imul(depth, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function createPlayer(pos: Vec2): Player {
  return {
    pos: { ...pos },
    yaw: 0,
    hp: 100,
    maxHp: 100,
    mana: 100,
    maxMana: 100,
    manaRegen: 7,
    speed: 3.2,
    radius: 0.25,
    cooldowns: {},
    hurtFlash: 0,
  };
}

/**
 * Estado y reglas del juego. No depende de Three.js ni del DOM:
 * todo lo que hay aquí se prueba con tests unitarios.
 */
export class World {
  readonly runSeed: number;
  depth: number;
  aimCone: number;
  dungeon!: Dungeon;
  player!: Player;
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  effects: Effect[] = [];
  state: WorldState = 'playing';
  time = 0;
  kills = 0;
  xp = 0;

  private events: GameEvent[] = [];
  private nextId = 1;
  private flowField: Int32Array | null = null;
  private flowTimer = 0;
  private flowOrigin = -1;

  constructor(opts: WorldOptions) {
    this.runSeed = opts.seed >>> 0;
    this.depth = Math.max(1, opts.depth ?? 1);
    this.aimCone = opts.aimCone ?? 0.3;
    this.loadFloor(this.depth, null);
  }

  /** Devuelve y vacía los eventos pendientes (audio, HUD, efectos). */
  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Carga una planta. Si se pasa el jugador anterior, conserva vida y maná. */
  loadFloor(depth: number, keep: Player | null): void {
    this.depth = depth;
    this.dungeon = generateDungeon(floorSeed(this.runSeed, depth), { depth });
    const player = createPlayer(this.dungeon.start);
    if (keep) {
      player.hp = keep.hp;
      player.mana = keep.mana;
      player.maxHp = keep.maxHp;
      player.maxMana = keep.maxMana;
    }
    player.yaw = this.initialYaw();
    this.player = player;
    this.projectiles = [];
    this.effects = [];
    this.flowField = null;
    this.flowOrigin = -1;
    this.state = 'playing';
    this.enemies = this.dungeon.spawns.map((s) => {
      const def = ENEMIES[s.kind];
      const hpScale = 1 + (depth - 1) * 0.15;
      return {
        id: this.nextId++,
        def: { ...def, maxHp: Math.round(def.maxHp * hpScale), damage: Math.round(def.damage * (1 + (depth - 1) * 0.1)) },
        pos: { x: s.x + 0.5, y: s.y + 0.5 },
        hp: Math.round(def.maxHp * hpScale),
        aggro: false,
        attackTimer: 0.5,
        slowTimer: 0,
        slowFactor: 1,
        hitFlash: 0,
        attackAnim: 0,
      };
    });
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
    this.updateEnemies(dt);
    this.updateProjectiles(dt);

    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.state = 'dead';
      this.emit({ type: 'playerDied' });
      return;
    }

    const p = this.player.pos;
    if (tileAt(this.dungeon, Math.floor(p.x), Math.floor(p.y)) === Tile.Stairs) {
      this.loadFloor(this.depth + 1, this.player);
      this.emit({ type: 'descend', depth: this.depth });
    }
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
    const def = SPELLS[id];
    if ((p.cooldowns[id] ?? 0) > 0) return false;
    if (p.mana < def.manaCost) {
      this.emit({ type: 'noMana', spell: id });
      return false;
    }

    switch (id) {
      case 'fireball': {
        const spell = SPELLS.fireball;
        const target = this.findAutoAimTarget(14);
        const yaw = target ? angleTo(p.pos, target.pos) : p.yaw;
        const start = { x: p.pos.x + Math.cos(yaw) * 0.3, y: p.pos.y + Math.sin(yaw) * 0.3 };
        this.spawnProjectile('fireball', 'player', start, yaw, spell.speed, 0.15, spell.damage);
        break;
      }
      case 'frostNova': {
        const spell = SPELLS.frostNova;
        for (const e of this.enemies) {
          if (e.hp <= 0 || dist(p.pos, e.pos) > spell.radius) continue;
          if (!lineOfSight(this.dungeon, p.pos, e.pos)) continue;
          e.slowTimer = spell.slowDuration;
          e.slowFactor = spell.slowFactor;
          this.damageEnemy(e, spell.damage);
        }
        this.addEffect('nova', p.pos, spell.radius, 0.45);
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
        let damage = spell.damage;
        for (let jump = 0; current && jump <= spell.jumps; jump++) {
          hit.add(current);
          points.push({ ...current.pos });
          this.damageEnemy(current, damage);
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

    p.mana -= def.manaCost;
    p.cooldowns[id] = def.cooldown;
    this.emit({ type: 'cast', spell: id });
    return true;
  }

  // ---------------------------------------------------------------- enemigos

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

  private stepTowardsPlayer(e: Enemy): Vec2 | null {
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

  private updateEnemies(dt: number): void {
    const p = this.player;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.attackAnim = Math.max(0, e.attackAnim - dt);
      e.attackTimer = Math.max(0, e.attackTimer - dt);
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowFactor = 1;
      }

      const d = dist(e.pos, p.pos);
      const sees = d <= e.def.aggroRange + 4 && lineOfSight(this.dungeon, e.pos, p.pos);
      if (!e.aggro && sees && d <= e.def.aggroRange) e.aggro = true;
      if (!e.aggro) continue;

      // Movimiento
      const speed = e.def.speed * e.slowFactor * dt;
      let goal: Vec2 | null = null;
      let away = false;
      if (sees) {
        if (e.def.preferredRange > 0 && d < e.def.preferredRange - 1.5) away = true;
        else if (d > Math.max(e.def.preferredRange, e.def.attackRange * 0.85)) goal = p.pos;
      } else {
        goal = this.stepTowardsPlayer(e);
      }
      if (goal || away) {
        const target = goal ?? p.pos;
        let ang = angleTo(e.pos, target);
        if (away) ang += Math.PI;
        moveWithCollision(this.dungeon, e.pos, Math.cos(ang) * speed, Math.sin(ang) * speed, e.def.radius);
      }

      // Separación entre enemigos para que no se apilen en el mismo punto.
      for (const o of this.enemies) {
        if (o === e || o.hp <= 0) continue;
        const dd = dist(e.pos, o.pos);
        const min = e.def.radius + o.def.radius;
        if (dd > 0 && dd < min) {
          const push = (min - dd) * 0.5;
          moveWithCollision(this.dungeon, e.pos, ((e.pos.x - o.pos.x) / dd) * push, ((e.pos.y - o.pos.y) / dd) * push, e.def.radius);
        }
      }

      // Ataque
      if (e.attackTimer > 0 || !sees || d > e.def.attackRange) continue;
      e.attackTimer = e.def.attackCooldown / Math.max(e.slowFactor, 0.5);
      e.attackAnim = 0.3;
      this.emit({ type: 'enemyAttack', id: e.id });
      if (e.def.preferredRange > 0) {
        const ang = angleTo(e.pos, p.pos);
        this.spawnProjectile('bolt', 'enemy', { ...e.pos }, ang, 5, 0.15, e.def.damage);
      } else {
        this.damagePlayer(e.def.damage);
      }
    }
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
      const radius = SPELLS.fireball.radius;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(e.pos, pr.pos);
        if (d > radius + e.def.radius) continue;
        if (!lineOfSight(this.dungeon, pr.pos, e.pos)) continue;
        // Daño completo en el centro, mitad en el borde.
        const falloff = 1 - 0.5 * Math.min(1, d / radius);
        this.damageEnemy(e, pr.damage * falloff);
      }
      this.addEffect('explosion', pr.pos, radius, 0.4);
      this.emit({ type: 'explosion', pos: { ...pr.pos } });
    } else if (pr.owner === 'enemy') {
      if (dist(this.player.pos, pr.pos) < this.player.radius + pr.radius + 0.05) this.damagePlayer(pr.damage);
      this.addEffect('spark', pr.pos, 0.3, 0.2);
    }
  }

  damageEnemy(e: Enemy, amount: number): void {
    if (e.hp <= 0) return;
    e.hp -= Math.round(amount);
    e.hitFlash = 0.15;
    e.aggro = true;
    this.emit({ type: 'enemyHit', id: e.id });
    if (e.hp <= 0) {
      e.hp = 0;
      this.kills++;
      this.xp += e.def.xp;
      this.emit({ type: 'enemyDied', id: e.id, xp: e.def.xp });
    }
  }

  damagePlayer(amount: number): void {
    if (this.state !== 'playing') return;
    this.player.hp -= amount;
    this.player.hurtFlash = 0.3;
    this.emit({ type: 'playerHit', damage: amount });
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
