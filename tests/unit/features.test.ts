import { describe, expect, it } from 'vitest';
import { generateDungeon, isBossDepth, Tile, tileAt, eligibleEnemies } from '../../src/core/dungeon';
import { LORE, biomeForDepth } from '../../src/core/lore';
import { MAX_POTIONS, xpToNext } from '../../src/core/progression';
import { SPELLS } from '../../src/core/spells';
import { NO_INPUT, World, createPlayer, spellStats } from '../../src/core/world';
import { dungeonFromAscii, makeEnemy } from './helpers';

const ROOM = dungeonFromAscii([
  '############',
  '#..........#',
  '#..........#',
  '#.........>#',
  '############',
]);

function room(): World {
  const w = new World({ seed: 9 });
  w.dungeon = ROOM;
  w.player = createPlayer({ x: 2.5, y: 2.5 }, w.mods);
  w.enemies = [];
  w.pickups = [];
  w.explored = new Uint8Array(ROOM.width * ROOM.height);
  w.drainEvents();
  return w;
}

describe('experiencia y talentos en partida', () => {
  it('matar enemigos da experiencia y sube de nivel restaurando vida', () => {
    const w = room();
    w.player.hp = 30;
    const needed = xpToNext(1);
    while (w.progress.level === 1) {
      const e = makeEnemy('skeleton', 6, 2);
      w.enemies.push(e);
      w.damageEnemy(e, 9999);
      expect(w.progress.xp + (w.progress.level > 1 ? needed : 0)).toBeGreaterThan(0);
    }
    expect(w.progress.pendingChoices).toBe(1);
    expect(w.player.hp).toBe(w.player.maxHp);
    expect(w.drainEvents().some((e) => e.type === 'levelUp')).toBe(true);
  });

  it('elegir un talento cambia las estadísticas del jugador', () => {
    const w = room();
    w.progress.pendingChoices = 2;
    expect(w.chooseTalent('vigor')).toBe(true);
    expect(w.player.maxHp).toBe(120);
    expect(w.chooseTalent('efficiency')).toBe(true);
    expect(spellStats('fireball', w.mods).cost).toBe(Math.round(SPELLS.fireball.manaCost * 0.9));
    expect(w.chooseTalent('vigor')).toBe(false); // sin elecciones pendientes
  });

  it('Llamatormentas añade saltos a la cadena de rayos', () => {
    const w = room();
    w.progress.pendingChoices = 1;
    w.chooseTalent('stormcaller');
    const foes = [4, 5.5, 7, 8.5, 10].map((x) => makeEnemy('skeleton', x, 2.5));
    w.enemies = foes;
    w.tryCast('chainLightning');
    // 1 objetivo + 3 saltos base + 1 por talento
    expect(foes.filter((e) => e.hp < e.def.maxHp)).toHaveLength(5);
  });
});

describe('pociones y objetos', () => {
  it('beber una poción cura y la gasta; sin pociones avisa', () => {
    const w = room();
    w.player.hp = 20;
    w.progress.potions.health = 1;
    w.update(1 / 60, { ...NO_INPUT, potion: 'health' });
    expect(w.player.hp).toBeGreaterThan(60);
    expect(w.progress.potions.health).toBe(0);
    w.player.hp = 20;
    w.update(1 / 60, { ...NO_INPUT, potion: 'health' });
    expect(w.drainEvents().some((e) => e.type === 'potionEmpty')).toBe(true);
  });

  it('no gasta poción con la vida llena', () => {
    const w = room();
    w.progress.potions.health = 2;
    expect(w.usePotion('health')).toBe(false);
    expect(w.progress.potions.health).toBe(2);
  });

  it('recoge pociones al pasar por encima, salvo con el cinturón lleno', () => {
    const w = room();
    w.pickups = [
      { id: 1, kind: 'potionMana', pos: { x: 2.6, y: 2.5 } },
      { id: 2, kind: 'potionHealth', pos: { x: 2.4, y: 2.5 } },
    ];
    w.progress.potions = { health: MAX_POTIONS, mana: 0 };
    w.update(1 / 60, NO_INPUT);
    expect(w.progress.potions.mana).toBe(1);
    expect(w.pickups.map((p) => p.id)).toEqual([2]);
  });

  it('recoger una página la añade a lo conocido y emite el evento', () => {
    const w = room();
    w.pickups = [{ id: 5, kind: 'lore', pos: { x: 2.5, y: 2.5 }, loreId: 'sacristan-1' }];
    w.update(1 / 60, NO_INPUT);
    expect(w.knownLore.has('sacristan-1')).toBe(true);
    expect(w.drainEvents()).toContainEqual({ type: 'pickup', kind: 'lore', loreId: 'sacristan-1' });
  });

  it('cada planta con página la genera una vez; las ya leídas no reaparecen', () => {
    const fresh = new World({ seed: 11, depth: 1 });
    expect(fresh.pickups.filter((p) => p.kind === 'lore')).toHaveLength(1);
    const known = new World({ seed: 11, depth: 1, knownLore: new Set([LORE[0]!.id]) });
    expect(known.pickups.filter((p) => p.kind === 'lore')).toHaveLength(0);
  });
});

describe('plantas de jefe y escalera', () => {
  it('cada quinta planta es de jefe con el obispo junto a la escalera', () => {
    expect(isBossDepth(5)).toBe(true);
    expect(isBossDepth(4)).toBe(false);
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = generateDungeon(seed, { depth: 5 });
      expect(d.isBossFloor).toBe(true);
      const bosses = d.spawns.filter((s) => s.kind === 'bishop');
      expect(bosses).toHaveLength(1);
      expect(tileAt(d, d.stairs.x, d.stairs.y)).toBe(Tile.Stairs);
      expect(Math.hypot(bosses[0]!.x - d.stairs.x, bosses[0]!.y - d.stairs.y)).toBeLessThan(8);
    }
  });

  it('la escalera está sellada mientras viva el jefe', () => {
    const w = new World({ seed: 21, depth: 5 });
    const { x, y } = w.dungeon.stairs;
    w.player.pos = { x: x + 0.5, y: y + 0.5 };
    w.update(1 / 60, NO_INPUT);
    expect(w.depth).toBe(5);
    expect(w.drainEvents().some((e) => e.type === 'stairsSealed')).toBe(true);
    w.damageEnemy(w.boss!, 1e6);
    w.player.pos = { x: x - 1.5, y: y + 0.5 };
    w.update(1 / 60, NO_INPUT);
    w.player.pos = { x: x + 0.5, y: y + 0.5 };
    w.update(1 / 60, NO_INPUT);
    expect(w.depth).toBe(6);
  });

  it('los enemigos aparecen según la profundidad', () => {
    const kinds = (d: number): string[] => eligibleEnemies(d).map((e) => e.kind).sort();
    expect(kinds(1)).toEqual(['cultist', 'skeleton']);
    expect(kinds(4)).toEqual(expect.arrayContaining(['ghoul', 'wraith', 'imp', 'brute']));
    expect(kinds(99)).not.toContain('bishop');
  });

  it('cada zona tiene su ambientación', () => {
    expect(biomeForDepth(1).id).toBe('catacombs');
    expect(biomeForDepth(5).id).toBe('cathedral');
    expect(biomeForDepth(7).id).toBe('drowned');
    expect(biomeForDepth(12).id).toBe('abyss');
  });

  it('el minimapa marca lo explorado alrededor del jugador', () => {
    const w = room();
    w.update(1 / 60, NO_INPUT);
    expect(w.explored[2 * ROOM.width + 2]).toBe(1);
    expect(w.explored[2 * ROOM.width + 10]).toBe(0);
  });
});

describe('invariantes visuales', () => {
  it('ningún enemigo atraviesa el techo (incluido el balanceo del espectro)', async () => {
    const { ENEMIES } = await import('../../src/core/entities');
    const { WALL_HEIGHT } = await import('../../src/render/level');
    for (const def of Object.values(ENEMIES)) {
      const float = def.kind === 'wraith' ? 0.18 : 0.03;
      expect(def.size[1] + float, def.kind).toBeLessThanOrEqual(WALL_HEIGHT);
    }
  });
});
