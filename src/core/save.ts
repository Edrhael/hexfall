/** Guardado clásico: se guarda al entrar en cada planta. */
export interface SaveData {
  version: 1;
  runSeed: number;
  depth: number;
  deepest: number;
}

/** Subconjunto de Storage; permite usar localStorage o un sustituto en tests. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'hexfall.save';

export function loadSave(store: KeyValueStore | null): SaveData | null {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (data.version !== 1) return null;
    if (!Number.isInteger(data.runSeed) || !Number.isInteger(data.depth) || (data.depth ?? 0) < 1) return null;
    return {
      version: 1,
      runSeed: data.runSeed as number,
      depth: data.depth as number,
      deepest: Math.max(data.depth as number, data.deepest ?? 1),
    };
  } catch {
    return null;
  }
}

export function writeSave(store: KeyValueStore | null, runSeed: number, depth: number): void {
  if (!store) return;
  const prev = loadSave(store);
  const deepest = Math.max(depth, prev && prev.runSeed === runSeed ? prev.deepest : 1);
  const data: SaveData = { version: 1, runSeed, depth, deepest };
  try {
    store.setItem(KEY, JSON.stringify(data));
  } catch {
    // Almacenamiento lleno o bloqueado (modo privado): el juego sigue sin guardar.
  }
}

export function clearSave(store: KeyValueStore | null): void {
  try {
    store?.removeItem(KEY);
  } catch {
    /* ignorado */
  }
}
