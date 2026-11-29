export type SpellId = 'fireball' | 'frostNova' | 'chainLightning';
export type School = 'fire' | 'frost' | 'lightning';

export interface SpellDef {
  id: SpellId;
  name: string;
  school: School;
  manaCost: number;
  /** Segundos. */
  cooldown: number;
  damage: number;
}

export interface FireballDef extends SpellDef {
  id: 'fireball';
  speed: number;
  radius: number;
}

export interface FrostNovaDef extends SpellDef {
  id: 'frostNova';
  radius: number;
  slowFactor: number;
  slowDuration: number;
}

export interface ChainLightningDef extends SpellDef {
  id: 'chainLightning';
  range: number;
  jumps: number;
  jumpRange: number;
  falloff: number;
}

/** Valores de equilibrado del vertical slice. Ajustar aquí, no en la lógica. */
export const SPELLS = {
  fireball: {
    id: 'fireball',
    name: 'Bola de fuego',
    school: 'fire',
    manaCost: 18,
    cooldown: 0.6,
    damage: 28,
    speed: 9,
    radius: 1.6,
  } satisfies FireballDef,
  frostNova: {
    id: 'frostNova',
    name: 'Nova de escarcha',
    school: 'frost',
    manaCost: 22,
    cooldown: 3,
    damage: 12,
    radius: 3.2,
    slowFactor: 0.4,
    slowDuration: 3,
  } satisfies FrostNovaDef,
  chainLightning: {
    id: 'chainLightning',
    name: 'Cadena de rayos',
    school: 'lightning',
    manaCost: 25,
    cooldown: 1.2,
    damage: 22,
    range: 9,
    jumps: 3,
    jumpRange: 4,
    falloff: 0.75,
  } satisfies ChainLightningDef,
} as const;

export const SPELL_ORDER: readonly SpellId[] = ['fireball', 'frostNova', 'chainLightning'];
