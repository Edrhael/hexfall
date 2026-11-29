import { type Dungeon, Tile } from '../../src/core/dungeon';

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
  return { width, height, tiles, rooms: [], start: { x: 1.5, y: 1.5 }, stairs, spawns: [] };
}
