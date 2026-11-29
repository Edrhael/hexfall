import { describe, expect, it } from 'vitest';
import { type KeyValueStore, clearSave, loadSave, writeSave } from '../../src/core/save';

function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

describe('guardado', () => {
  it('guarda y carga la planta actual y la más profunda', () => {
    const s = memoryStore();
    writeSave(s, 99, 1);
    writeSave(s, 99, 3);
    writeSave(s, 99, 2);
    expect(loadSave(s)).toEqual({ version: 1, runSeed: 99, depth: 2, deepest: 3 });
  });

  it('ignora datos corruptos o de otra versión', () => {
    const s = memoryStore();
    s.setItem('hexfall.save', '{no json');
    expect(loadSave(s)).toBeNull();
    s.setItem('hexfall.save', JSON.stringify({ version: 2, runSeed: 1, depth: 1 }));
    expect(loadSave(s)).toBeNull();
  });

  it('funciona sin almacenamiento disponible', () => {
    expect(() => writeSave(null, 1, 1)).not.toThrow();
    expect(loadSave(null)).toBeNull();
    const s = memoryStore();
    writeSave(s, 1, 1);
    clearSave(s);
    expect(loadSave(s)).toBeNull();
  });
});
