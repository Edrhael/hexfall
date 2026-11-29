import { type Dungeon, Tile } from '../../src/core/dungeon';
import { ENEMIES, type Enemy, type EnemyKind } from '../../src/core/entities';

let nextId = 1000;

/** Enemigo de prueba con valores base (sin escalado por profundidad). */
export function makeEnemy(kind: EnemyKind, x: number, y: number, overrides: Partial<Enemy> = {}): Enemy {
  const def = ENEMIES[kind];
  return {
    id: nextId++,
    def,
    pos: { x, y },
    hp: def.maxHp,
    aggro: false,
    attackTimer: 0,
    slowTimer: 0,
    slowFactor: 1,
    hitFlash: 0,
    attackAnim: 0,
    abilityTimer: 0,
    charge: { state: 'none', time: 0, dir: 0, hit: false },
    phase: 1,
    summoned: false,
    ...overrides,
  };
}

/** Construye una mazmorra a partir de un mapa ASCII: '#' muro, '.' suelo, '>' escalera. */
export function dungeonFromAscii(rows: string[]): Dungeon {
  const height = rows.length;
  const width = rows[0]!.length;
  const tiles = new Uint8Array(width * height);
  let stairs = { x: 0, y: 0 };
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const t = ch === '#' ? Tile.Wall : ch === '>' ? Tile.Stairs : Tile.Floor;
      tiles[y * width + x] = t;
      if (ch === '>') stairs = { x, y };
    });
  });
  return { width, height, tiles, rooms: [], start: { x: 1.5, y: 1.5 }, stairs, spawns: [], loreSpot: { x: 1, y: 1 }, isBossFloor: false };
}
