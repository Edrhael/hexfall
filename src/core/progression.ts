import { Rng } from './rng';
import type { School, SpellId } from './spells';

export type TalentId =
  | 'vigor'
  | 'arcana'
  | 'meditation'
  | 'pyromancy'
  | 'wintersEdge'
  | 'stormcaller'
  | 'conflagration'
  | 'glacialReach'
  | 'haste'
  | 'efficiency'
  | 'siphon'
  | 'stride'
  | 'alchemy';

/** Modificadores acumulados de todos los talentos. Valores neutros en BASE_MODS. */
export interface Mods {
  maxHp: number;
  maxMana: number;
  manaRegen: number;
  speedMult: number;
  damageMult: Record<School, number>;
  cooldownMult: number;
  costMult: number;
  fireballRadius: number;
  novaRadius: number;
  slowDuration: number;
  chainJumps: number;
  killHeal: number;
  potionMult: number;
}

export const BASE_MODS: Mods = {
  maxHp: 100,
  maxMana: 100,
  manaRegen: 7,
  speedMult: 1,
  damageMult: { fire: 1, frost: 1, lightning: 1 },
  cooldownMult: 1,
  costMult: 1,
  fireballRadius: 0,
  novaRadius: 0,
  slowDuration: 0,
  chainJumps: 0,
  killHeal: 0,
  potionMult: 1,
};

export interface Talent {
  id: TalentId;
  name: string;
  /** Descripción de un rango, para la tarjeta de elección. */
  description: string;
  maxRank: number;
  /** Escuela asociada (color de la tarjeta). */
  school?: School;
  apply(m: Mods): void;
}

export const TALENTS: Record<TalentId, Talent> = {
  vigor: { id: 'vigor', name: 'Vigor', description: '+20 de vida máxima', maxRank: 5, apply: (m) => void (m.maxHp += 20) },
  arcana: { id: 'arcana', name: 'Pozo arcano', description: '+20 de maná máximo', maxRank: 5, apply: (m) => void (m.maxMana += 20) },
  meditation: { id: 'meditation', name: 'Meditación', description: '+2 de maná por segundo', maxRank: 5, apply: (m) => void (m.manaRegen += 2) },
  pyromancy: {
    id: 'pyromancy', name: 'Piromancia', description: '+20 % de daño de fuego', maxRank: 5, school: 'fire',
    apply: (m) => void (m.damageMult.fire += 0.2),
  },
  wintersEdge: {
    id: 'wintersEdge', name: 'Filo del invierno', description: '+20 % de daño de escarcha y +1 s de ralentización', maxRank: 5, school: 'frost',
    apply: (m) => {
      m.damageMult.frost += 0.2;
      m.slowDuration += 1;
    },
  },
  stormcaller: {
    id: 'stormcaller', name: 'Llamatormentas', description: '+15 % de daño de rayo y +1 salto', maxRank: 3, school: 'lightning',
    apply: (m) => {
      m.damageMult.lightning += 0.15;
      m.chainJumps += 1;
    },
  },
  conflagration: {
    id: 'conflagration', name: 'Conflagración', description: '+0,4 de radio de la bola de fuego', maxRank: 3, school: 'fire',
    apply: (m) => void (m.fireballRadius += 0.4),
  },
  glacialReach: {
    id: 'glacialReach', name: 'Alcance glacial', description: '+0,6 de radio de la nova de escarcha', maxRank: 3, school: 'frost',
    apply: (m) => void (m.novaRadius += 0.6),
  },
  haste: { id: 'haste', name: 'Presteza', description: '−10 % de enfriamiento de hechizos', maxRank: 3, apply: (m) => void (m.cooldownMult *= 0.9) },
  efficiency: { id: 'efficiency', name: 'Economía arcana', description: '−10 % de coste de maná', maxRank: 3, apply: (m) => void (m.costMult *= 0.9) },
  siphon: { id: 'siphon', name: 'Sifón vital', description: '+4 de vida por enemigo abatido', maxRank: 3, apply: (m) => void (m.killHeal += 4) },
  stride: { id: 'stride', name: 'Zancada', description: '+8 % de velocidad de movimiento', maxRank: 3, apply: (m) => void (m.speedMult += 0.08) },
  alchemy: { id: 'alchemy', name: 'Alquimia', description: '+30 % de efecto de las pociones', maxRank: 2, apply: (m) => void (m.potionMult += 0.3) },
};

export type TalentRanks = Partial<Record<TalentId, number>>;

export function computeMods(ranks: TalentRanks): Mods {
  const m: Mods = { ...BASE_MODS, damageMult: { ...BASE_MODS.damageMult } };
  for (const [id, rank] of Object.entries(ranks) as [TalentId, number][]) {
    const t = TALENTS[id];
    if (!t) continue;
    for (let i = 0; i < Math.min(rank, t.maxRank); i++) t.apply(m);
  }
  return m;
}

/** Experiencia necesaria para pasar del nivel `level` al siguiente. */
export function xpToNext(level: number): number {
  return Math.round(50 * level ** 1.4);
}

export const MAX_LEVEL = 30;

/** Tres talentos distintos, sin rango máximo, deterministas por partida y nivel. */
export function rollTalentChoices(runSeed: number, level: number, ranks: TalentRanks): TalentId[] {
  const rng = new Rng((runSeed ^ Math.imul(level + 17, 0x27d4eb2d)) >>> 0);
  const pool = (Object.keys(TALENTS) as TalentId[]).filter((id) => (ranks[id] ?? 0) < TALENTS[id].maxRank);
  const out: TalentId[] = [];
  while (out.length < 3 && pool.length > 0) {
    const i = Math.floor(rng.next() * pool.length);
    out.push(pool.splice(i, 1)[0]!);
  }
  return out;
}

export interface Progress {
  level: number;
  xp: number;
  talents: TalentRanks;
  /** Niveles subidos cuyo talento aún no se ha elegido. */
  pendingChoices: number;
  potions: { health: number; mana: number };
}

export const MAX_POTIONS = 5;

export function newProgress(): Progress {
  return { level: 1, xp: 0, talents: {}, pendingChoices: 0, potions: { health: 2, mana: 1 } };
}

/** Suma experiencia y devuelve cuántos niveles se han subido. */
export function addXp(p: Progress, amount: number): number {
  let ups = 0;
  p.xp += amount;
  while (p.level < MAX_LEVEL && p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    p.pendingChoices++;
    ups++;
  }
  if (p.level >= MAX_LEVEL) p.xp = 0;
  return ups;
}

/** Hechizos afectados por cada modificador de escuela (para describir en la UI). */
export const SPELL_SCHOOL: Record<SpellId, School> = { fireball: 'fire', frostNova: 'frost', chainLightning: 'lightning' };
