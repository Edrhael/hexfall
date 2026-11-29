import { describe, expect, it } from 'vitest';
import { isWalkableTile } from '../../src/core/dungeon';
import { dist } from '../../src/core/math';
import { NO_INPUT, World, createPlayer } from '../../src/core/world';
import { dungeonFromAscii, makeEnemy } from './helpers';

const ARENA = dungeonFromAscii([
  '####################',
  '#..................#',
  '#..................#',
  '#..................#',
  '#..................#',
  '#..................#',
  '#..................#',
  '#..................#',
  '#..................#',
  '####################',
]);

function arena(): World {
  const w = new World({ seed: 3 });
  w.dungeon = ARENA;
  w.player = createPlayer({ x: 3.5, y: 5 });
  w.enemies = [];
  w.pickups = [];
  w.explored = new Uint8Array(ARENA.width * ARENA.height);
  w.drainEvents();
  return w;
}

function step(w: World, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 60) w.update(1 / 60, NO_INPUT);
}

describe('IA de enemigos', () => {
  it('el necrófago es más rápido que el esqueleto', () => {
    const w = arena();
    const g = makeEnemy('ghoul', 15.5, 3, { aggro: true });
    const s = makeEnemy('skeleton', 15.5, 7, { aggro: true });
    w.enemies = [g, s];
    step(w, 1);
    expect(15.5 - g.pos.x).toBeGreaterThan(15.5 - s.pos.x);
  });

  it('la abominación prepara la carga, embiste y golpea', () => {
    const w = arena();
    const b = makeEnemy('brute', 8.5, 5, { aggro: true });
    w.enemies = [b];
    step(w, 0.1);
    expect(b.charge.state).toBe('windup');
    expect(w.drainEvents().some((e) => e.type === 'chargeWindup')).toBe(true);
    step(w, 1.4);
    expect(w.player.hp).toBeLessThan(w.player.maxHp);
    expect(b.charge.state).toBe('none');
  });

  it('la carga se puede esquivar apartándose durante la preparación', () => {
    const w = arena();
    const b = makeEnemy('brute', 8.5, 5, { aggro: true });
    w.enemies = [b];
    step(w, 0.5); // casi al final de la preparación
    w.player.pos = { x: 3.5, y: 8 }; // esquiva en perpendicular
    step(w, 1);
    // El golpe de carga no llegó (solo podría haber cuerpo a cuerpo si se acerca después).
    expect(b.charge.hit).toBe(false);
  });

  it('el espectro se teletransporta a una casilla válida con visión del jugador', () => {
    const w = arena();
    const wr = makeEnemy('wraith', 16.5, 2.5, { aggro: true, abilityTimer: 0 });
    w.enemies = [wr];
    const before = { ...wr.pos };
    w.update(1 / 60, NO_INPUT);
    const events = w.drainEvents();
    expect(events.some((e) => e.type === 'blink')).toBe(true);
    expect(dist(before, wr.pos)).toBeGreaterThan(0.5);
    expect(isWalkableTile(ARENA, Math.floor(wr.pos.x), Math.floor(wr.pos.y))).toBe(true);
    const d = dist(wr.pos, w.player.pos);
    expect(d).toBeGreaterThanOrEqual(2.4);
    expect(d).toBeLessThanOrEqual(5.1);
  });

  it('el espectro no se ralentiza con la escarcha y la resiste', () => {
    const w = arena();
    const wr = makeEnemy('wraith', 5, 5, { abilityTimer: 99 });
    w.enemies = [wr];
    w.tryCast('frostNova');
    expect(wr.slowFactor).toBe(1);
    expect(wr.def.maxHp - wr.hp).toBeLessThan(12);
  });

  it('el diablillo apenas sufre daño de fuego', () => {
    const w = arena();
    const imp = makeEnemy('imp', 6, 5);
    const sk = makeEnemy('skeleton', 6, 5);
    w.damageEnemy(imp, 20, 'fire');
    w.damageEnemy(sk, 20, 'fire');
    expect(imp.def.maxHp - imp.hp).toBe(4);
    expect(sk.def.maxHp - sk.hp).toBe(20);
  });

  it('el jefe invoca esbirros y entra en fase 2 a mitad de vida', () => {
    const w = arena();
    const boss = makeEnemy('bishop', 14.5, 5, { aggro: true, abilityTimer: 0 });
    w.enemies = [boss];
    w.update(1 / 60, NO_INPUT);
    const summoned = w.enemies.filter((e) => e.summoned);
    expect(summoned.length).toBeGreaterThan(0);
    expect(summoned.every((e) => e.aggro)).toBe(true);

    w.damageEnemy(boss, boss.def.maxHp * 0.55);
    w.update(1 / 60, NO_INPUT);
    expect(boss.phase).toBe(2);
    expect(w.drainEvents().some((e) => e.type === 'bossPhase')).toBe(true);
  });

  it('el jefe dispara en abanico', () => {
    const w = arena();
    const boss = makeEnemy('bishop', 9.5, 5, { aggro: true, abilityTimer: 99 });
    w.enemies = [boss];
    w.update(1 / 60, NO_INPUT);
    expect(w.projectiles.filter((p) => p.owner === 'enemy').length).toBe(boss.def.projectile!.count);
  });

  it('al morir el jefe caen sus esbirros y suelta pociones', () => {
    const w = arena();
    const boss = makeEnemy('bishop', 14.5, 5, { aggro: true, abilityTimer: 0 });
    w.enemies = [boss];
    w.update(1 / 60, NO_INPUT);
    w.damageEnemy(boss, 99999);
    expect(w.enemies.filter((e) => e.summoned && e.hp > 0)).toHaveLength(0);
    expect(w.pickups.filter((p) => p.kind !== 'lore').length).toBe(2);
    expect(w.drainEvents().some((e) => e.type === 'bossDefeated')).toBe(true);
  });
});
