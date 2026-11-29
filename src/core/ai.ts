import { circleFits, lineOfSight, moveWithCollision } from './collision';
import { type Dungeon, isWalkableTile } from './dungeon';
import type { Enemy, EnemyKind, Player, ProjectileSpec } from './entities';
import { type Vec2, angleTo, dist } from './math';
import type { Rng } from './rng';

/** Lo que la IA necesita del mundo. World lo implementa; los tests pueden simularlo. */
export interface AiContext {
  dungeon: Dungeon;
  player: Player;
  enemies: Enemy[];
  rng: Rng;
  /** Siguiente casilla hacia el jugador por el campo de distancias, o null. */
  stepTowardsPlayer(e: Enemy): Vec2 | null;
  fireAtPlayer(e: Enemy, spec: ProjectileSpec, damage: number): void;
  damagePlayer(amount: number): void;
  summon(kind: EnemyKind, pos: Vec2, by: Enemy): void;
  emitAi(ev: AiEvent): void;
}

export type AiEvent =
  | { type: 'enemyAttack'; id: number }
  | { type: 'blink'; id: number; from: Vec2; to: Vec2 }
  | { type: 'chargeWindup'; id: number }
  | { type: 'bossAwake'; id: number }
  | { type: 'bossPhase'; id: number; phase: number };

const CHARGE = { minRange: 2.5, maxRange: 7, windup: 0.7, rush: 0.9, speed: 6.5, cooldown: 4 };
const BLINK = { minRing: 2.5, maxRing: 5, cooldown: 4 };
const BOSS = { summonEvery: 9, summonEveryPhase2: 6.5, maxSummons: 6, phase2At: 0.5 };

export function updateEnemy(ctx: AiContext, e: Enemy, dt: number): void {
  const p = ctx.player;
  e.hitFlash = Math.max(0, e.hitFlash - dt);
  e.attackAnim = Math.max(0, e.attackAnim - dt);
  e.attackTimer = Math.max(0, e.attackTimer - dt);
  e.abilityTimer = Math.max(0, e.abilityTimer - dt);
  if (e.slowTimer > 0) {
    e.slowTimer -= dt;
    if (e.slowTimer <= 0) e.slowFactor = 1;
  }

  const d = dist(e.pos, p.pos);
  const sees = d <= e.def.aggroRange + 4 && lineOfSight(ctx.dungeon, e.pos, p.pos);
  if (!e.aggro && sees && d <= e.def.aggroRange) {
    e.aggro = true;
    if (e.def.behavior === 'boss') ctx.emitAi({ type: 'bossAwake', id: e.id });
  }
  if (!e.aggro) return;

  if (e.def.behavior === 'charger' && updateCharge(ctx, e, dt, d, sees)) return;
  if (e.def.behavior === 'blinker' && sees && e.abilityTimer <= 0) blink(ctx, e);
  if (e.def.behavior === 'boss') updateBoss(ctx, e);

  move(ctx, e, dt, d, sees);
  separate(ctx, e);
  attack(ctx, e, d, sees);
}

function move(ctx: AiContext, e: Enemy, dt: number, d: number, sees: boolean): void {
  const p = ctx.player;
  const speed = e.def.speed * e.slowFactor * dt;
  let goal: Vec2 | null = null;
  let away = false;
  if (sees) {
    if (e.def.preferredRange > 0 && d < e.def.preferredRange - 1.5) away = true;
    else if (d > Math.max(e.def.preferredRange, e.def.attackRange * 0.85)) goal = p.pos;
  } else {
    goal = ctx.stepTowardsPlayer(e);
  }
  if (!goal && !away) return;
  let ang = angleTo(e.pos, goal ?? p.pos);
  if (away) ang += Math.PI;
  moveWithCollision(ctx.dungeon, e.pos, Math.cos(ang) * speed, Math.sin(ang) * speed, e.def.radius);
}

/** Evita que los enemigos se apilen en el mismo punto. */
function separate(ctx: AiContext, e: Enemy): void {
  for (const o of ctx.enemies) {
    if (o === e || o.hp <= 0) continue;
    const dd = dist(e.pos, o.pos);
    const min = e.def.radius + o.def.radius;
    if (dd > 0 && dd < min) {
      const push = (min - dd) * 0.5;
      moveWithCollision(ctx.dungeon, e.pos, ((e.pos.x - o.pos.x) / dd) * push, ((e.pos.y - o.pos.y) / dd) * push, e.def.radius);
    }
  }
}

function attack(ctx: AiContext, e: Enemy, d: number, sees: boolean): void {
  if (e.attackTimer > 0 || !sees || d > e.def.attackRange) return;
  const phaseMult = e.phase >= 2 ? 0.7 : 1;
  e.attackTimer = (e.def.attackCooldown * phaseMult) / Math.max(e.slowFactor, 0.5);
  e.attackAnim = 0.3;
  ctx.emitAi({ type: 'enemyAttack', id: e.id });
  const spec = e.def.projectile;
  if (spec) {
    const s = e.phase >= 2 ? { ...spec, count: spec.count + 2 } : spec;
    ctx.fireAtPlayer(e, s, e.def.damage);
  } else {
    ctx.damagePlayer(e.def.damage);
  }
}

/** Devuelve true si la carga controla el turno (no hay movimiento normal). */
function updateCharge(ctx: AiContext, e: Enemy, dt: number, d: number, sees: boolean): boolean {
  const c = e.charge;
  const p = ctx.player;
  if (c.state === 'none') {
    if (sees && e.abilityTimer <= 0 && d >= CHARGE.minRange && d <= CHARGE.maxRange) {
      c.state = 'windup';
      c.time = CHARGE.windup;
      c.dir = angleTo(e.pos, p.pos);
      c.hit = false;
      ctx.emitAi({ type: 'chargeWindup', id: e.id });
      return true;
    }
    return false;
  }
  c.time -= dt;
  if (c.state === 'windup') {
    // Sigue apuntando durante la preparación salvo los últimos instantes: da tiempo a esquivar.
    if (c.time > 0.25) c.dir = angleTo(e.pos, p.pos);
    if (c.time <= 0) {
      c.state = 'rush';
      c.time = CHARGE.rush;
    }
    return true;
  }
  // Embestida
  const step = CHARGE.speed * e.slowFactor * dt;
  const before = { ...e.pos };
  moveWithCollision(ctx.dungeon, e.pos, Math.cos(c.dir) * step, Math.sin(c.dir) * step, e.def.radius);
  const moved = dist(before, e.pos);
  if (!c.hit && dist(e.pos, p.pos) < e.def.radius + p.radius + 0.15) {
    c.hit = true;
    ctx.damagePlayer(Math.round(e.def.damage * 1.2));
    // La embestida se detiene al impactar.
    c.time = Math.min(c.time, 0.05);
  }
  if (c.time <= 0 || moved < step * 0.3) {
    c.state = 'none';
    e.abilityTimer = CHARGE.cooldown;
  }
  return true;
}

function blink(ctx: AiContext, e: Enemy): void {
  const p = ctx.player;
  for (let tries = 0; tries < 12; tries++) {
    const ang = ctx.rng.range(0, Math.PI * 2);
    const r = ctx.rng.range(BLINK.minRing, BLINK.maxRing);
    const to = { x: p.pos.x + Math.cos(ang) * r, y: p.pos.y + Math.sin(ang) * r };
    if (!isWalkableTile(ctx.dungeon, Math.floor(to.x), Math.floor(to.y))) continue;
    if (!circleFits(ctx.dungeon, to.x, to.y, e.def.radius)) continue;
    if (!lineOfSight(ctx.dungeon, to, p.pos)) continue;
    const from = { ...e.pos };
    e.pos.x = to.x;
    e.pos.y = to.y;
    // Breve pausa antes de disparar tras aparecer: el jugador puede reaccionar.
    e.attackTimer = Math.max(e.attackTimer, 0.6);
    ctx.emitAi({ type: 'blink', id: e.id, from, to: { ...to } });
    break;
  }
  e.abilityTimer = BLINK.cooldown + ctx.rng.range(0, 2);
}

function updateBoss(ctx: AiContext, e: Enemy): void {
  if (e.phase < 2 && e.hp <= e.def.maxHp * BOSS.phase2At) {
    e.phase = 2;
    e.abilityTimer = 0;
    ctx.emitAi({ type: 'bossPhase', id: e.id, phase: 2 });
  }
  if (e.abilityTimer > 0) return;
  const alive = ctx.enemies.filter((o) => o.summoned && o.hp > 0).length;
  if (alive < BOSS.maxSummons) {
    for (let i = 0; i < 2; i++) {
      const ang = ctx.rng.range(0, Math.PI * 2);
      const pos = { x: e.pos.x + Math.cos(ang) * 1.2, y: e.pos.y + Math.sin(ang) * 1.2 };
      if (circleFits(ctx.dungeon, pos.x, pos.y, 0.3)) ctx.summon(e.phase >= 2 ? 'ghoul' : 'skeleton', pos, e);
    }
  }
  e.abilityTimer = e.phase >= 2 ? BOSS.summonEveryPhase2 : BOSS.summonEvery;
}
