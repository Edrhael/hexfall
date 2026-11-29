import { MAX_POTIONS, type Progress, TALENTS, type TalentId, type TalentRanks, newProgress } from './progression';

/** Guardado clásico: se guarda al entrar en cada planta y al elegir talento. */
export interface SaveData {
  version: 2;
  runSeed: number;
  depth: number;
  deepest: number;
  progress: Progress;
}

/** Subconjunto de Storage; permite usar localStorage o un sustituto en tests. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'hexfall.save';
const CODEX_KEY = 'hexfall.codex';
const SETTINGS_KEY = 'hexfall.settings';

const isInt = (v: unknown): v is number => Number.isInteger(v);

function sanitizeProgress(raw: unknown): Progress {
  const base = newProgress();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Progress>;
  const talents: TalentRanks = {};
  for (const [id, rank] of Object.entries(r.talents ?? {})) {
    const t = TALENTS[id as TalentId];
    if (t && isInt(rank) && rank > 0) talents[id as TalentId] = Math.min(rank, t.maxRank);
  }
  const clampPot = (v: unknown, def: number): number => (isInt(v) ? Math.max(0, Math.min(MAX_POTIONS, v)) : def);
  return {
    level: isInt(r.level) && r.level >= 1 ? r.level : 1,
    xp: isInt(r.xp) && r.xp >= 0 ? r.xp : 0,
    talents,
    pendingChoices: isInt(r.pendingChoices) && r.pendingChoices >= 0 ? r.pendingChoices : 0,
    potions: { health: clampPot(r.potions?.health, base.potions.health), mana: clampPot(r.potions?.mana, base.potions.mana) },
  };
}

export function loadSave(store: KeyValueStore | null): SaveData | null {
  if (!store) return null;
  try {
    const raw = store.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (data.version !== 1 && data.version !== 2) return null;
    if (!isInt(data.runSeed) || !isInt(data.depth) || data.depth < 1) return null;
    const depth = data.depth;
    return {
      version: 2,
      runSeed: data.runSeed,
      depth,
      deepest: Math.max(depth, isInt(data.deepest) ? data.deepest : 1),
      // v1 no tenía progresión: se migra con una progresión nueva.
      progress: data.version === 2 ? sanitizeProgress(data.progress) : newProgress(),
    };
  } catch {
    return null;
  }
}

export function writeSave(store: KeyValueStore | null, runSeed: number, depth: number, progress: Progress): void {
  if (!store) return;
  const prev = loadSave(store);
  const deepest = Math.max(depth, prev && prev.runSeed === runSeed ? prev.deepest : 1);
  const data: SaveData = { version: 2, runSeed, depth, deepest, progress };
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

// ---------------------------------------------------------------- Crónica (persistente entre partidas)

export function loadCodex(store: KeyValueStore | null): Set<string> {
  try {
    const raw = store?.getItem(CODEX_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveCodex(store: KeyValueStore | null, codex: ReadonlySet<string>): void {
  try {
    store?.setItem(CODEX_KEY, JSON.stringify([...codex]));
  } catch {
    /* ignorado */
  }
}

// ---------------------------------------------------------------- ajustes

export interface Settings {
  /** Multiplicador de sensibilidad de giro (0,4–2,5). */
  sensitivity: number;
  /** Volumen general 0–1. */
  volume: number;
  /** Altura interna de render: 180 (bajo), 240 (medio), 360 (alto). */
  renderHeight: 180 | 240 | 360;
  vibration: boolean;
  minimap: boolean;
}

export const DEFAULT_SETTINGS: Settings = { sensitivity: 1, volume: 0.7, renderHeight: 240, vibration: true, minimap: true };

export function loadSettings(store: KeyValueStore | null): Settings {
  try {
    const raw = store?.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const s = JSON.parse(raw) as Partial<Settings>;
    const num = (v: unknown, min: number, max: number, def: number): number =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
    return {
      sensitivity: num(s.sensitivity, 0.4, 2.5, DEFAULT_SETTINGS.sensitivity),
      volume: num(s.volume, 0, 1, DEFAULT_SETTINGS.volume),
      renderHeight: s.renderHeight === 180 || s.renderHeight === 360 ? s.renderHeight : 240,
      vibration: typeof s.vibration === 'boolean' ? s.vibration : DEFAULT_SETTINGS.vibration,
      minimap: typeof s.minimap === 'boolean' ? s.minimap : DEFAULT_SETTINGS.minimap,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(store: KeyValueStore | null, settings: Settings): void {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* ignorado */
  }
}
