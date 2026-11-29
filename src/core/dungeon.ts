import { Rng } from './rng';
import type { Vec2 } from './math';

export enum Tile {
  Wall = 0,
  Floor = 1,
  Stairs = 2,
}

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type EnemyKind = 'skeleton' | 'cultist';

export interface Spawn {
  x: number;
  y: number;
  kind: EnemyKind;
}

export interface Dungeon {
  width: number;
  height: number;
  /** Índice: y * width + x. */
  tiles: Uint8Array;
  rooms: Room[];
  /** Centro (en coordenadas de mundo) de la casilla de inicio. */
  start: Vec2;
  /** Casilla de la escalera de bajada. */
  stairs: { x: number; y: number };
  spawns: Spawn[];
}

export interface DungeonOptions {
  width?: number;
  height?: number;
  /** Profundidad (planta 1, 2, ...). Aumenta tamaño y dificultad. */
  depth?: number;
}

export function tileAt(d: Dungeon, x: number, y: number): Tile {
  if (x < 0 || y < 0 || x >= d.width || y >= d.height) return Tile.Wall;
  return d.tiles[y * d.width + x] as Tile;
}

export function isWalkableTile(d: Dungeon, x: number, y: number): boolean {
  return tileAt(d, x, y) !== Tile.Wall;
}

const center = (r: Room): { x: number; y: number } => ({
  x: r.x + Math.floor(r.w / 2),
  y: r.y + Math.floor(r.h / 2),
});

function overlaps(a: Room, b: Room, margin: number): boolean {
  return (
    a.x - margin < b.x + b.w &&
    a.x + a.w + margin > b.x &&
    a.y - margin < b.y + b.h &&
    a.y + a.h + margin > b.y
  );
}

/**
 * Genera una planta: salas rectangulares unidas por pasillos de 2 casillas
 * (cómodos con controles táctiles) y algunos bucles extra para poder esquivar.
 */
export function generateDungeon(seed: number, opts: DungeonOptions = {}): Dungeon {
  const depth = Math.max(1, opts.depth ?? 1);
  const width = opts.width ?? Math.min(36 + depth * 4, 64);
  const height = opts.height ?? width;
  const rng = new Rng(seed);
  const tiles = new Uint8Array(width * height);

  const carve = (x: number, y: number): void => {
    if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1) return;
    tiles[y * width + x] = Tile.Floor;
  };

  // 1. Salas
  const targetRooms = Math.min(6 + depth, 12);
  const rooms: Room[] = [];
  for (let attempt = 0; attempt < 400 && rooms.length < targetRooms; attempt++) {
    const w = rng.int(5, 9);
    const h = rng.int(5, 9);
    const room: Room = { x: rng.int(1, width - w - 2), y: rng.int(1, height - h - 2), w, h };
    if (rooms.some((r) => overlaps(r, room, 2))) continue;
    rooms.push(room);
  }
  if (rooms.length < 2) throw new Error('generateDungeon: no caben suficientes salas');

  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) carve(x, y);
  }

  // 2. Pasillos en L de 2 casillas de ancho
  const corridor = (a: Room, b: Room): void => {
    const ca = center(a);
    const cb = center(b);
    const horizontalFirst = rng.chance(0.5);
    const hLine = (x0: number, x1: number, y: number): void => {
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 1; x++) {
        carve(x, y);
        carve(x, y + 1);
      }
    };
    const vLine = (y0: number, y1: number, x: number): void => {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + 1; y++) {
        carve(x, y);
        carve(x + 1, y);
      }
    };
    if (horizontalFirst) {
      hLine(ca.x, cb.x, ca.y);
      vLine(ca.y, cb.y, cb.x);
    } else {
      vLine(ca.y, cb.y, ca.x);
      hLine(ca.x, cb.x, cb.y);
    }
  };

  // Ordenar por posición produce un recorrido razonable sin cruces excesivos.
  const ordered = [...rooms].sort((a, b) => a.x + a.y - (b.x + b.y));
  for (let i = 1; i < ordered.length; i++) corridor(ordered[i - 1]!, ordered[i]!);
  const loops = Math.max(1, Math.floor(rooms.length / 3));
  for (let i = 0; i < loops; i++) corridor(rng.pick(rooms), rng.pick(rooms));

  const dungeon: Dungeon = {
    width,
    height,
    tiles,
    rooms: ordered,
    start: { x: 0, y: 0 },
    stairs: { x: 0, y: 0 },
    spawns: [],
  };

  // 3. Inicio y escalera: la escalera va a la sala más lejana (por recorrido) del inicio.
  const startRoom = ordered[0]!;
  const sc = center(startRoom);
  dungeon.start = { x: sc.x + 0.5, y: sc.y + 0.5 };
  const distances = floodDistances(dungeon, sc.x, sc.y);
  let stairsRoom = ordered[ordered.length - 1]!;
  let best = -1;
  for (const r of ordered) {
    if (r === startRoom) continue;
    const c = center(r);
    const dd = distances[c.y * width + c.x] ?? -1;
    if (dd > best) {
      best = dd;
      stairsRoom = r;
    }
  }
  const stc = center(stairsRoom);
  dungeon.stairs = stc;
  tiles[stc.y * width + stc.x] = Tile.Stairs;

  // 4. Enemigos: ninguno en la sala de inicio; los cultistas aparecen más con la profundidad.
  const cultistChance = Math.min(0.15 + depth * 0.1, 0.5);
  for (const r of ordered) {
    if (r === startRoom) continue;
    const count = rng.int(1, 2 + Math.floor(depth / 2));
    for (let i = 0; i < count; i++) {
      const x = rng.int(r.x + 1, r.x + r.w - 2);
      const y = rng.int(r.y + 1, r.y + r.h - 2);
      if (x === stc.x && y === stc.y) continue;
      if (dungeon.spawns.some((s) => s.x === x && s.y === y)) continue;
      dungeon.spawns.push({ x, y, kind: rng.chance(cultistChance) ? 'cultist' : 'skeleton' });
    }
  }

  return dungeon;
}

/** Distancia en pasos (4 vecinos) desde una casilla; -1 si es inalcanzable. */
export function floodDistances(d: Dungeon, sx: number, sy: number): Int32Array {
  const out = new Int32Array(d.width * d.height).fill(-1);
  if (!isWalkableTile(d, sx, sy)) return out;
  const queue: number[] = [sy * d.width + sx];
  out[queue[0]!] = 0;
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head]!;
    const x = idx % d.width;
    const y = (idx - x) / d.width;
    const base = out[idx]!;
    const neighbours: [number, number][] = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];
    for (const [nx, ny] of neighbours) {
      if (!isWalkableTile(d, nx, ny)) continue;
      const n = ny * d.width + nx;
      if (out[n] !== -1) continue;
      out[n] = base + 1;
      queue.push(n);
    }
  }
  return out;
}
