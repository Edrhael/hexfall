import type { Vec2 } from './math';
import type { School } from './spells';

export type EnemyKind = 'skeleton' | 'cultist' | 'ghoul' | 'wraith' | 'brute' | 'imp' | 'bishop';

export type Behavior = 'melee' | 'ranged' | 'blinker' | 'charger' | 'boss';

export type ProjectileKind = 'fireball' | 'bolt' | 'ember' | 'shade';

export interface ProjectileSpec {
  kind: ProjectileKind;
  speed: number;
  /** Proyectiles por ataque (abanico). */
  count: number;
  /** Separación angular entre proyectiles del abanico (rad). */
  spread: number;
}

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  behavior: Behavior;
  maxHp: number;
  speed: number;
  radius: number;
  aggroRange: number;
  attackRange: number;
  attackCooldown: number;
  damage: number;
  /** Distancia que intenta mantener (atacantes a distancia). 0 = cuerpo a cuerpo. */
  preferredRange: number;
  xp: number;
  /** Multiplicador de daño recibido por escuela (0,25 = resiste un 75 %). */
  resist: Partial<Record<School, number>>;
  /** Si es true, la escarcha daña pero no ralentiza. */
  slowImmune?: boolean;
  projectile?: ProjectileSpec;
  /** Tamaño del sprite en unidades de mundo [ancho, alto]. Alto máximo 1,3 (techo). */
  size: [number, number];
  /** Generación: profundidad mínima, peso relativo y tamaño de grupo. */
  minDepth: number;
  weight: number;
  pack: [number, number];
}

const NONE = {};

/** Bestiario. Equilibrado aquí; la lógica no contiene números de enemigos. */
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  skeleton: {
    kind: 'skeleton', name: 'Esqueleto', behavior: 'melee',
    maxHp: 40, speed: 1.9, radius: 0.3, aggroRange: 9, attackRange: 0.8, attackCooldown: 1.1, damage: 10,
    preferredRange: 0, xp: 10, resist: NONE, size: [0.8, 1.2], minDepth: 1, weight: 10, pack: [1, 2],
  },
  cultist: {
    kind: 'cultist', name: 'Cultista', behavior: 'ranged',
    maxHp: 28, speed: 1.5, radius: 0.3, aggroRange: 10, attackRange: 8, attackCooldown: 2.2, damage: 9,
    preferredRange: 5, xp: 15, resist: NONE, size: [0.8, 1.2], minDepth: 1, weight: 4, pack: [1, 1],
    projectile: { kind: 'bolt', speed: 5, count: 1, spread: 0 },
  },
  ghoul: {
    kind: 'ghoul', name: 'Necrófago', behavior: 'melee',
    maxHp: 20, speed: 3.1, radius: 0.25, aggroRange: 10, attackRange: 0.7, attackCooldown: 0.7, damage: 5,
    preferredRange: 0, xp: 6, resist: { frost: 1.5 }, size: [0.7, 0.85], minDepth: 2, weight: 6, pack: [3, 4],
  },
  wraith: {
    kind: 'wraith', name: 'Espectro', behavior: 'blinker',
    maxHp: 34, speed: 1.6, radius: 0.3, aggroRange: 11, attackRange: 8, attackCooldown: 1.8, damage: 8,
    preferredRange: 4, xp: 18, resist: { frost: 0.3, lightning: 1.4 }, slowImmune: true, size: [0.8, 1.08],
    minDepth: 3, weight: 4, pack: [1, 2],
    projectile: { kind: 'shade', speed: 6, count: 1, spread: 0 },
  },
  imp: {
    kind: 'imp', name: 'Diablillo ígneo', behavior: 'ranged',
    maxHp: 30, speed: 2.4, radius: 0.25, aggroRange: 10, attackRange: 7, attackCooldown: 1.6, damage: 7,
    preferredRange: 4, xp: 14, resist: { fire: 0.2, frost: 1.5 }, size: [0.7, 0.8], minDepth: 3, weight: 5, pack: [2, 3],
    projectile: { kind: 'ember', speed: 7, count: 1, spread: 0 },
  },
  brute: {
    kind: 'brute', name: 'Abominación', behavior: 'charger',
    maxHp: 150, speed: 1.1, radius: 0.42, aggroRange: 9, attackRange: 1.05, attackCooldown: 1.6, damage: 20,
    preferredRange: 0, xp: 45, resist: { lightning: 0.6, fire: 1.2 }, size: [1.15, 1.27], minDepth: 4, weight: 2, pack: [1, 1],
  },
  bishop: {
    kind: 'bishop', name: 'Aurel, el Obispo Ceniza', behavior: 'boss',
    maxHp: 650, speed: 1.0, radius: 0.5, aggroRange: 12, attackRange: 11, attackCooldown: 2.4, damage: 11,
    preferredRange: 5, xp: 300, resist: { fire: 0.5 }, slowImmune: true, size: [1.0, 1.25], minDepth: 99, weight: 0, pack: [1, 1],
    projectile: { kind: 'ember', speed: 6, count: 3, spread: 0.22 },
  },
};

export interface Enemy {
  id: number;
  def: EnemyDef;
  pos: Vec2;
  hp: number;
  aggro: boolean;
  attackTimer: number;
  slowTimer: number;
  slowFactor: number;
  /** Segundos de parpadeo al recibir daño (feedback visual). */
  hitFlash: number;
  /** Fase de animación de ataque (0 = reposo). */
  attackAnim: number;
  /** Temporizador genérico de habilidad (teletransporte, carga, invocación). */
  abilityTimer: number;
  /** Carga de la abominación: preparación (telegraph) y embestida. */
  charge: { state: 'none' | 'windup' | 'rush'; time: number; dir: number; hit: boolean };
  /** Jefes: fase actual (1, 2...). */
  phase: number;
  /** Invocado por un jefe (no da botín ni cuenta para la escalera). */
  summoned: boolean;
}

export interface Projectile {
  id: number;
  kind: ProjectileKind;
  owner: 'player' | 'enemy';
  pos: Vec2;
  vel: Vec2;
  radius: number;
  damage: number;
  ttl: number;
}

export type EffectKind = 'explosion' | 'nova' | 'lightning' | 'spark' | 'blink' | 'heal';

export interface Effect {
  id: number;
  kind: EffectKind;
  pos: Vec2;
  /** Para rayos: puntos de la cadena (incluido el origen). */
  points?: Vec2[];
  radius: number;
  age: number;
  duration: number;
}

export type PickupKind = 'potionHealth' | 'potionMana' | 'lore';

export interface Pickup {
  id: number;
  kind: PickupKind;
  pos: Vec2;
  loreId?: string;
}

export interface Player {
  pos: Vec2;
  /** Orientación en radianes (0 = +x). */
  yaw: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  manaRegen: number;
  speed: number;
  radius: number;
  cooldowns: Record<string, number>;
  /** Segundos de parpadeo rojo tras recibir daño (solo feedback). */
  hurtFlash: number;
}
