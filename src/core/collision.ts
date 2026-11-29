import { type Dungeon, isWalkableTile } from './dungeon';
import type { Vec2 } from './math';

/** ¿Un círculo de radio r centrado en (x, y) cabe sin tocar muros? */
export function circleFits(d: Dungeon, x: number, y: number, r: number): boolean {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r);
  const y1 = Math.floor(y + r);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (isWalkableTile(d, tx, ty)) continue;
      // Punto del muro más cercano al centro del círculo
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      if ((cx - x) ** 2 + (cy - y) ** 2 < r * r) return false;
    }
  }
  return true;
}

/**
 * Mueve un círculo resolviendo cada eje por separado, lo que permite
 * deslizarse a lo largo de las paredes. Subdivide pasos largos para no atravesar muros.
 */
export function moveWithCollision(d: Dungeon, pos: Vec2, dx: number, dy: number, r: number): void {
  const maxStep = r * 0.5;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / maxStep));
  const sx = dx / steps;
  const sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx !== 0 && circleFits(d, pos.x + sx, pos.y, r)) pos.x += sx;
    if (sy !== 0 && circleFits(d, pos.x, pos.y + sy, r)) pos.y += sy;
  }
}

/** Línea de visión entre dos puntos (muestreo fino; suficiente para distancias de juego). */
export function lineOfSight(d: Dungeon, a: Vec2, b: Vec2): boolean {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.ceil(len / 0.1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (!isWalkableTile(d, Math.floor(x), Math.floor(y))) return false;
  }
  return true;
}
