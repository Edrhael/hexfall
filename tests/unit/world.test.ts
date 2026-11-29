import { beforeEach, describe, expect, it } from 'vitest';
import { ENEMIES, type Enemy } from '../../src/core/entities';
import type { EnemyKind } from '../../src/core/dungeon';
import { SPELLS } from '../../src/core/spells';
import { NO_INPUT, World, createPlayer } from '../../src/core/world';
import { dungeonFromAscii } from './helpers';

const ARENA = dungeonFromAscii([
  '################',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#..............#',
  '#.............>#',
  '################',
]);

let nextId = 1000;
function enemy(kind: EnemyKind, x: number, y: number): Enemy {
  const def = ENEMIES[kind];
  return { id: nextId++, def, pos: { x, y }, hp: def.maxHp, aggro: false, attackTimer: 0, slowTimer: 0, slowFactor: 1, hitFlash: 0, attackAnim: 0 };
}

function arenaWorld(): World {
  const w = new World({ seed: 1 });
  w.dungeon = ARENA;
  w.player = createPlayer({ x: 2.5, y: 3.5 });
  w.player.yaw = 0;
  w.enemies = [];
  w.drainEvents();
  return w;
}

function step(w: World, seconds: number, input = NO_INPUT): void {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) w.update(dt, input);
}

describe('World', () => {
  let w: World;
  beforeEach(() => {
    w = arenaWorld();
  });

  it('el jugador avanza en la dirección que mira', () => {
    step(w, 0.5, { ...NO_INPUT, forward: 1 });
    expect(w.player.pos.x).toBeGreaterThan(3.5);
    expect(w.player.pos.y).toBeCloseTo(3.5, 5);
  });

  it('el strafe a la derecha mueve hacia +y cuando se mira a +x', () => {
    step(w, 0.3, { ...NO_INPUT, strafe: 1 });
    expect(w.player.pos.y).toBeGreaterThan(3.5);
  });

  it('lanzar consume maná, aplica enfriamiento y lo regenera', () => {
    expect(w.tryCast('fireball')).toBe(true);
    expect(w.player.mana).toBe(100 - SPELLS.fireball.manaCost);
    expect(w.tryCast('fireball')).toBe(false);
    step(w, SPELLS.fireball.cooldown + 0.05);
    expect(w.tryCast('fireball')).toBe(true);
  });

  it('sin maná no se lanza y se avisa', () => {
    w.player.mana = 5;
    expect(w.tryCast('fireball')).toBe(false);
    expect(w.drainEvents()).toContainEqual({ type: 'noMana', spell: 'fireball' });
  });

  it('la bola de fuego busca al enemigo dentro del cono y lo daña en área', () => {
    const a = enemy('skeleton', 8.5, 4.2); // ligeramente desviado: autoapuntado
    const b = enemy('skeleton', 9.3, 4.6); // dentro del radio de explosión
    const far = enemy('skeleton', 13.5, 1.5);
    w.enemies = [a, b, far];
    w.tryCast('fireball');
    step(w, 1);
    expect(a.hp).toBeLessThan(a.def.maxHp);
    expect(b.hp).toBeLessThan(b.def.maxHp);
    expect(far.hp).toBe(far.def.maxHp);
  });

  it('la nova de escarcha daña y ralentiza solo a los cercanos', () => {
    const near = enemy('skeleton', 4, 3.5);
    const far = enemy('skeleton', 10, 3.5);
    w.enemies = [near, far];
    w.tryCast('frostNova');
    expect(near.hp).toBe(near.def.maxHp - SPELLS.frostNova.damage);
    expect(near.slowFactor).toBe(SPELLS.frostNova.slowFactor);
    expect(far.hp).toBe(far.def.maxHp);
    expect(far.slowFactor).toBe(1);
  });

  it('la cadena de rayos salta entre enemigos con daño decreciente', () => {
    const a = enemy('skeleton', 6.5, 3.5);
    const b = enemy('skeleton', 9, 3.5);
    const c = enemy('skeleton', 11.5, 3.5);
    const fourth = enemy('skeleton', 13.5, 6.5); // a 3,6 casillas de c: recibe el último salto
    w.enemies = [a, b, c, fourth];
    expect(w.tryCast('chainLightning')).toBe(true);
    const dmg = SPELLS.chainLightning.damage;
    expect(a.def.maxHp - a.hp).toBe(Math.round(dmg));
    expect(b.def.maxHp - b.hp).toBe(Math.round(dmg * 0.75));
    expect(c.def.maxHp - c.hp).toBe(Math.round(dmg * 0.75 * 0.75));
  });

  it('la cadena de rayos no gasta maná si no hay objetivo', () => {
    w.enemies = [enemy('skeleton', 2.5, 6.5)]; // a 90º, fuera del cono
    expect(w.tryCast('chainLightning')).toBe(false);
    expect(w.player.mana).toBe(100);
  });

  it('los enemigos detrás de un muro no son objetivo', () => {
    const walled = dungeonFromAscii([
      '##########',
      '#...#....#',
      '#...#....#',
      '##########',
    ]);
    w.dungeon = walled;
    w.player.pos = { x: 1.5, y: 1.5 };
    w.enemies = [enemy('skeleton', 6.5, 1.5)];
    expect(w.findAutoAimTarget(10)).toBeNull();
  });

  it('un esqueleto detecta, persigue y ataca al jugador', () => {
    const s = enemy('skeleton', 7.5, 3.5);
    w.enemies = [s];
    step(w, 5);
    expect(s.aggro).toBe(true);
    expect(w.player.hp).toBeLessThan(100);
  });

  it('un cultista mantiene la distancia y dispara', () => {
    const c = enemy('cultist', 4.5, 3.5);
    w.enemies = [c];
    step(w, 4);
    expect(c.pos.x).toBeGreaterThan(5);
    expect(w.player.hp).toBeLessThan(100);
  });

  it('al morir el jugador el mundo pasa a "dead" y se puede reiniciar la planta', () => {
    w.damagePlayer(500);
    step(w, 0.1);
    expect(w.state).toBe('dead');
    const real = new World({ seed: 5, depth: 2 });
    real.damagePlayer(500);
    step(real, 0.1);
    real.restartFloor();
    expect(real.state).toBe('playing');
    expect(real.depth).toBe(2);
    expect(real.player.hp).toBe(real.player.maxHp);
  });

  it('pisar la escalera carga la planta siguiente conservando vida', () => {
    const real = new World({ seed: 77 });
    real.player.hp = 60;
    const { x, y } = real.dungeon.stairs;
    real.player.pos = { x: x + 0.5, y: y + 0.5 };
    real.update(1 / 60, NO_INPUT);
    expect(real.depth).toBe(2);
    expect(real.player.hp).toBe(60);
    expect(real.drainEvents()).toContainEqual({ type: 'descend', depth: 2 });
  });

  it('dos partidas con la misma semilla y entrada son idénticas', () => {
    const run = (): string => {
      const x = new World({ seed: 2024 });
      const inputs = [
        { ...NO_INPUT, forward: 1 },
        { ...NO_INPUT, turn: 0.05, cast: 'fireball' as const },
        { ...NO_INPUT, strafe: -1, cast: 'frostNova' as const },
      ];
      for (let i = 0; i < 600; i++) x.update(1 / 60, inputs[i % 3]!);
      return JSON.stringify({ p: x.player.pos, e: x.enemies.map((e) => [e.pos, e.hp]) });
    };
    expect(run()).toBe(run());
  });
});
