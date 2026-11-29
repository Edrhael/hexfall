import { describe, expect, it } from 'vitest';
import { Tile, floodDistances, generateDungeon, tileAt } from '../../src/core/dungeon';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('generateDungeon', () => {
  it('es determinista', () => {
    const a = generateDungeon(1234, { depth: 3 });
    const b = generateDungeon(1234, { depth: 3 });
    expect([...a.tiles]).toEqual([...b.tiles]);
    expect(a.spawns).toEqual(b.spawns);
  });

  it.each(SEEDS)('semilla %i: toda la planta es alcanzable y el borde es muro', (seed) => {
    for (const depth of [1, 4, 8]) {
      const d = generateDungeon(seed, { depth });
      const sx = Math.floor(d.start.x);
      const sy = Math.floor(d.start.y);
      expect(tileAt(d, sx, sy)).toBe(Tile.Floor);
      const dist = floodDistances(d, sx, sy);

      expect(tileAt(d, d.stairs.x, d.stairs.y)).toBe(Tile.Stairs);
      expect(dist[d.stairs.y * d.width + d.stairs.x]).toBeGreaterThan(0);

      for (let i = 0; i < d.tiles.length; i++) {
        if (d.tiles[i] !== Tile.Wall) expect(dist[i]).toBeGreaterThanOrEqual(0);
      }
      for (let x = 0; x < d.width; x++) {
        expect(tileAt(d, x, 0)).toBe(Tile.Wall);
        expect(tileAt(d, x, d.height - 1)).toBe(Tile.Wall);
      }
      for (let y = 0; y < d.height; y++) {
        expect(tileAt(d, 0, y)).toBe(Tile.Wall);
        expect(tileAt(d, d.width - 1, y)).toBe(Tile.Wall);
      }
      for (const s of d.spawns) expect(tileAt(d, s.x, s.y)).toBe(Tile.Floor);
    }
  });

  it('no coloca enemigos en la sala de inicio', () => {
    for (const seed of SEEDS) {
      const d = generateDungeon(seed);
      const r = d.rooms[0]!;
      for (const s of d.spawns) {
        const inside = s.x >= r.x && s.x < r.x + r.w && s.y >= r.y && s.y < r.y + r.h;
        expect(inside).toBe(false);
      }
    }
  });

  it('las plantas profundas tienen más enemigos de media', () => {
    const avg = (depth: number): number =>
      SEEDS.reduce((acc, s) => acc + generateDungeon(s, { depth }).spawns.length, 0) / SEEDS.length;
    expect(avg(6)).toBeGreaterThan(avg(1));
  });
});
