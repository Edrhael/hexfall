import * as THREE from 'three';
import { type Dungeon, Tile, isWalkableTile, tileAt } from '../core/dungeon';

export const WALL_HEIGHT = 1.3;

class GeometryBuilder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];

  /** Cuadrilátero a partir de 4 vértices en orden antihorario visto desde la normal. */
  quad(v: [number, number, number][], n: [number, number, number], uvScale: [number, number] = [1, 1]): void {
    const base = this.positions.length / 3;
    for (const p of v) this.positions.push(...p);
    for (let i = 0; i < 4; i++) this.normals.push(...n);
    const [u, w] = uvScale;
    this.uvs.push(0, 0, u, 0, u, w, 0, w);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

export interface LevelGeometry {
  walls: THREE.BufferGeometry;
  floor: THREE.BufferGeometry;
  ceiling: THREE.BufferGeometry;
  stairs: THREE.BufferGeometry;
}

/**
 * Convierte la rejilla en tres mallas fusionadas (una por material): solo se
 * generan las caras de muro que dan a una casilla transitable. Mapa (x, y) → mundo (x, z).
 */
export function buildLevelGeometry(d: Dungeon): LevelGeometry {
  const walls = new GeometryBuilder();
  const floor = new GeometryBuilder();
  const ceiling = new GeometryBuilder();
  const stairs = new GeometryBuilder();
  const H = WALL_HEIGHT;

  for (let y = 0; y < d.height; y++) {
    for (let x = 0; x < d.width; x++) {
      if (!isWalkableTile(d, x, y)) continue;
      const target = tileAt(d, x, y) === Tile.Stairs ? stairs : floor;
      target.quad([[x, 0, y + 1], [x + 1, 0, y + 1], [x + 1, 0, y], [x, 0, y]], [0, 1, 0]);
      ceiling.quad([[x, H, y], [x + 1, H, y], [x + 1, H, y + 1], [x, H, y + 1]], [0, -1, 0]);

      if (!isWalkableTile(d, x, y - 1)) walls.quad([[x, 0, y], [x + 1, 0, y], [x + 1, H, y], [x, H, y]], [0, 0, 1], [1, H]);
      if (!isWalkableTile(d, x, y + 1)) walls.quad([[x + 1, 0, y + 1], [x, 0, y + 1], [x, H, y + 1], [x + 1, H, y + 1]], [0, 0, -1], [1, H]);
      if (!isWalkableTile(d, x - 1, y)) walls.quad([[x, 0, y + 1], [x, 0, y], [x, H, y], [x, H, y + 1]], [1, 0, 0], [1, H]);
      if (!isWalkableTile(d, x + 1, y)) walls.quad([[x + 1, 0, y], [x + 1, 0, y + 1], [x + 1, H, y + 1], [x + 1, H, y]], [-1, 0, 0], [1, H]);
    }
  }

  return { walls: walls.build(), floor: floor.build(), ceiling: ceiling.build(), stairs: stairs.build() };
}
