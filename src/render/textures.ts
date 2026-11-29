import * as THREE from 'three';
import { Rng } from '../core/rng';

const SIZE = 32;

function makeCanvas(size = SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  return [c, ctx];
}

function shade(base: [number, number, number], f: number): string {
  const [r, g, b] = base.map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
  return `rgb(${r},${g},${b})`;
}

export function pixelTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Muro de sillares irregulares. */
export function wallCanvas(seed = 11): HTMLCanvasElement {
  const rng = new Rng(seed);
  const [c, ctx] = makeCanvas();
  const base: [number, number, number] = [92, 84, 78];
  ctx.fillStyle = '#1c1816';
  ctx.fillRect(0, 0, SIZE, SIZE);
  const rowH = 8;
  for (let row = 0; row < SIZE / rowH; row++) {
    const offset = row % 2 === 0 ? 0 : 8;
    for (let x = -offset; x < SIZE; x += 16) {
      const f = rng.range(0.7, 1.1);
      ctx.fillStyle = shade(base, f);
      ctx.fillRect(x + 1, row * rowH + 1, 15, rowH - 1);
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = shade(base, f * rng.range(0.75, 1.2));
        ctx.fillRect(x + 1 + rng.int(0, 14), row * rowH + 1 + rng.int(0, rowH - 2), 1, 1);
      }
      ctx.fillStyle = shade(base, f * 1.25);
      ctx.fillRect(x + 1, row * rowH + 1, 15, 1);
    }
  }
  // Manchas de humedad
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(20,30,15,0.35)';
    ctx.fillRect(rng.int(0, SIZE - 1), rng.int(SIZE / 2, SIZE - 1), 1, rng.int(2, 6));
  }
  return c;
}

/** Losas de suelo. */
export function floorCanvas(seed = 23): HTMLCanvasElement {
  const rng = new Rng(seed);
  const [c, ctx] = makeCanvas();
  const base: [number, number, number] = [70, 62, 58];
  ctx.fillStyle = '#141110';
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const f = rng.range(0.75, 1.05);
      ctx.fillStyle = shade(base, f);
      ctx.fillRect(x * 16 + 1, y * 16 + 1, 15, 15);
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = shade(base, f * rng.range(0.7, 1.15));
        ctx.fillRect(x * 16 + 1 + rng.int(0, 14), y * 16 + 1 + rng.int(0, 14), 1, 1);
      }
    }
  }
  return c;
}

export function ceilingCanvas(seed = 37): HTMLCanvasElement {
  const rng = new Rng(seed);
  const [c, ctx] = makeCanvas();
  const base: [number, number, number] = [42, 36, 34];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      ctx.fillStyle = shade(base, rng.range(0.7, 1.1));
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#1a1412';
  ctx.fillRect(0, 15, SIZE, 1);
  return c;
}

/** Escalera hacia abajo: peldaños que se oscurecen hacia el fondo. */
export function stairsCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas();
  for (let i = 0; i < 6; i++) {
    const f = 1 - i * 0.16;
    ctx.fillStyle = shade([90, 80, 72], f);
    ctx.fillRect(0, i * 5, SIZE, 4);
    ctx.fillStyle = shade([30, 24, 22], f);
    ctx.fillRect(0, i * 5 + 4, SIZE, 1);
  }
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 30, SIZE, 2);
  return c;
}

/** Degradado radial para fuego, chispas y brillos (blending aditivo). */
export function glowCanvas(inner: string, outer: string, size = 32): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, inner);
  g.addColorStop(0.6, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}
