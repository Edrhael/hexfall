import { describe, expect, it } from 'vitest';
import { circleFits, lineOfSight, moveWithCollision } from '../../src/core/collision';
import { dungeonFromAscii } from './helpers';

const map = dungeonFromAscii([
  '#######',
  '#.....#',
  '#..#..#',
  '#.....#',
  '#######',
]);

describe('colisiones', () => {
  it('no deja atravesar muros aunque el paso sea grande', () => {
    const pos = { x: 1.5, y: 1.5 };
    moveWithCollision(map, pos, -5, 0, 0.25);
    expect(pos.x).toBeGreaterThanOrEqual(1.25 - 1e-9);
  });

  it('permite deslizarse por una pared', () => {
    const pos = { x: 1.5, y: 1.3 };
    moveWithCollision(map, pos, 1, -1, 0.25);
    expect(pos.x).toBeCloseTo(2.5, 5);
    expect(pos.y).toBeGreaterThanOrEqual(1.25 - 1e-9);
  });

  it('circleFits detecta solapes con esquinas', () => {
    expect(circleFits(map, 2.5, 2.5, 0.25)).toBe(true);
    expect(circleFits(map, 2.9, 2.5, 0.25)).toBe(false);
  });

  it('la línea de visión se corta con muros', () => {
    expect(lineOfSight(map, { x: 1.5, y: 2.5 }, { x: 5.5, y: 2.5 })).toBe(false);
    expect(lineOfSight(map, { x: 1.5, y: 1.5 }, { x: 5.5, y: 1.5 })).toBe(true);
  });
});
