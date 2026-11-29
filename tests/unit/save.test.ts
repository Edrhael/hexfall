import { describe, expect, it } from 'vitest';
import { newProgress } from '../../src/core/progression';
import {
  DEFAULT_SETTINGS,
  type KeyValueStore,
  clearSave,
  loadCodex,
  loadSave,
  loadSettings,
  saveCodex,
  saveSettings,
  writeSave,
} from '../../src/core/save';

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
    const pr = newProgress();
    writeSave(s, 99, 1, pr);
    writeSave(s, 99, 3, pr);
    writeSave(s, 99, 2, pr);
    expect(loadSave(s)).toMatchObject({ version: 2, runSeed: 99, depth: 2, deepest: 3 });
  });

  it('ignora datos corruptos o de otra versión', () => {
    const s = memoryStore();
    s.setItem('hexfall.save', '{no json');
    expect(loadSave(s)).toBeNull();
    s.setItem('hexfall.save', JSON.stringify({ version: 3, runSeed: 1, depth: 1 }));
    expect(loadSave(s)).toBeNull();
  });

  it('funciona sin almacenamiento disponible', () => {
    expect(() => writeSave(null, 1, 1, newProgress())).not.toThrow();
    expect(loadSave(null)).toBeNull();
    const s = memoryStore();
    writeSave(s, 1, 1, newProgress());
    clearSave(s);
    expect(loadSave(s)).toBeNull();
  });
});

describe('migración y saneado', () => {
  it('convierte una partida v1 en v2 con progresión nueva', () => {
    const s = memoryStore();
    s.setItem('hexfall.save', JSON.stringify({ version: 1, runSeed: 7, depth: 3, deepest: 4 }));
    const save = loadSave(s)!;
    expect(save).toMatchObject({ version: 2, runSeed: 7, depth: 3, deepest: 4 });
    expect(save.progress).toEqual(newProgress());
  });

  it('conserva la progresión y descarta valores inválidos', () => {
    const s = memoryStore();
    const progress = {
      level: 6,
      xp: 40,
      talents: { vigor: 2, pyromancy: 99, inventado: 1 },
      pendingChoices: 1,
      potions: { health: 9, mana: -3 },
    };
    s.setItem('hexfall.save', JSON.stringify({ version: 2, runSeed: 1, depth: 2, deepest: 2, progress }));
    const save = loadSave(s)!;
    expect(save.progress.level).toBe(6);
    expect(save.progress.talents).toEqual({ vigor: 2, pyromancy: 5 });
    expect(save.progress.potions).toEqual({ health: 5, mana: 0 });
  });
});

describe('crónica y ajustes', () => {
  it('la crónica persiste entre partidas', () => {
    const s = memoryStore();
    saveCodex(s, new Set(['sacristan-1', 'aurel']));
    expect([...loadCodex(s)].sort()).toEqual(['aurel', 'sacristan-1']);
    clearSave(s);
    expect(loadCodex(s).size).toBe(2);
  });

  it('los ajustes se limitan a rangos válidos', () => {
    const s = memoryStore();
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    s.setItem('hexfall.settings', JSON.stringify({ sensitivity: 9, volume: -1, renderHeight: 1080, vibration: 'si' }));
    expect(loadSettings(s)).toEqual({ ...DEFAULT_SETTINGS, sensitivity: 2.5, volume: 0 });
    saveSettings(s, { ...DEFAULT_SETTINGS, renderHeight: 360 });
    expect(loadSettings(s).renderHeight).toBe(360);
  });
});
