import type { EnemyKind } from './dungeon';
import type { Vec2 } from './math';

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
  /** Segundos de invulnerabilidad visual tras recibir daño (solo para feedback). */
  hurtFlash: number;
}

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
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
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  skeleton: {
    kind: 'skeleton',
    name: 'Esqueleto',
    maxHp: 40,
    speed: 1.9,
    radius: 0.3,
    aggroRange: 9,
    attackRange: 0.8,
    attackCooldown: 1.1,
    damage: 10,
    preferredRange: 0,
    xp: 10,
  },
  cultist: {
    kind: 'cultist',
    name: 'Cultista',
    maxHp: 28,
    speed: 1.5,
    radius: 0.3,
    aggroRange: 10,
    attackRange: 8,
    attackCooldown: 2.2,
    damage: 9,
    preferredRange: 5,
    xp: 15,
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
}

export type ProjectileKind = 'fireball' | 'bolt';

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

export type EffectKind = 'explosion' | 'nova' | 'lightning' | 'spark';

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
