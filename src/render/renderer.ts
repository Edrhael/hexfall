import * as THREE from 'three';
import { ENEMIES, type Enemy, type EnemyKind, type Pickup, type PickupKind, type Projectile, type ProjectileKind } from '../core/entities';
import { biomeForDepth } from '../core/lore';
import type { World } from '../core/world';
import { buildLevelGeometry } from './level';
import { ART, type PixelArt, artSize, drawPixelArt } from './pixelart';
import { ceilingCanvas, floorCanvas, glowCanvas, pixelTexture, stairsCanvas, wallCanvas } from './textures';

/** Altura interna de renderizado. Baja a propósito: estética retro y GPU barata en móvil. */
export const DEFAULT_RENDER_HEIGHT = 240;
const EYE_HEIGHT = 0.62;
const DYNAMIC_LIGHTS = 2;

interface EnemyView {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
}

interface EnemyTextures {
  idle: THREE.Texture;
  attack: THREE.Texture | null;
  dead: THREE.Texture;
}

function enemyTextures(kind: EnemyKind): EnemyTextures {
  const arts = ART as Record<string, PixelArt>;
  const idle = arts[kind]!;
  const [w, h] = artSize(idle);
  const tex = (a: PixelArt | undefined): THREE.Texture | null => (a ? pixelTexture(drawPixelArt(a, w, h)) : null);
  return { idle: tex(idle)!, attack: tex(arts[`${kind}Attack`]), dead: tex(arts[`${kind}Dead`]) ?? tex(idle)! };
}

const PROJECTILE_STYLE: Record<ProjectileKind, { inner: string; outer: string; scale: number; light: number }> = {
  fireball: { inner: '#ffd040', outer: '#ff4010', scale: 0.45, light: 0xff7020 },
  bolt: { inner: '#e0a0ff', outer: '#7020c0', scale: 0.35, light: 0xa040ff },
  ember: { inner: '#ffe080', outer: '#ff5000', scale: 0.32, light: 0xff6010 },
  shade: { inner: '#e0f0ff', outer: '#3060ff', scale: 0.35, light: 0x6080ff },
};

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  renderHeight = DEFAULT_RENDER_HEIGHT;

  private levelGroup = new THREE.Group();
  private entityGroup = new THREE.Group();
  private torch: THREE.PointLight;
  private ambient: THREE.AmbientLight;
  private dynamicLights: THREE.PointLight[] = [];
  private stairsGlow: THREE.PointLight;
  private enemyViews = new Map<number, EnemyView>();
  private projectileViews = new Map<number, THREE.Sprite>();
  private pickupViews = new Map<number, THREE.Sprite>();
  private effectViews = new Map<number, THREE.Object3D>();
  private currentDungeon: unknown = null;
  private bobPhase = 0;
  private lastPos = { x: 0, y: 0 };

  private readonly enemyTex = Object.fromEntries(
    (Object.keys(ENEMIES) as EnemyKind[]).map((k) => [k, enemyTextures(k)]),
  ) as Record<EnemyKind, EnemyTextures>;

  private readonly projectileTex = Object.fromEntries(
    (Object.keys(PROJECTILE_STYLE) as ProjectileKind[]).map((k) => [k, pixelTexture(glowCanvas(PROJECTILE_STYLE[k].inner, PROJECTILE_STYLE[k].outer, 16))]),
  ) as unknown as Record<ProjectileKind, THREE.Texture>;

  private readonly pickupTex: Record<PickupKind, THREE.Texture> = {
    potionHealth: pixelTexture(drawPixelArt(ART.potionHealth, 8, 10)),
    potionMana: pixelTexture(drawPixelArt(ART.potionMana, 8, 10)),
    lore: pixelTexture(drawPixelArt(ART.lorePage, 8, 10)),
  };

  private readonly tex = {
    explosion: pixelTexture(glowCanvas('#ffc040', '#c02000', 32)),
    spark: pixelTexture(glowCanvas('#e0f0ff', '#4060ff', 16)),
    blink: pixelTexture(glowCanvas('#d0b0ff', '#4020a0', 16)),
    heal: pixelTexture(glowCanvas('#ffe0e0', '#c02040', 16)),
  };

  private readonly materials = {
    wall: new THREE.MeshLambertMaterial({ map: pixelTexture(wallCanvas(), true) }),
    floor: new THREE.MeshLambertMaterial({ map: pixelTexture(floorCanvas(), true) }),
    ceiling: new THREE.MeshLambertMaterial({ map: pixelTexture(ceilingCanvas(), true) }),
    stairs: new THREE.MeshLambertMaterial({ map: pixelTexture(stairsCanvas()), emissive: new THREE.Color(0x200404) }),
  };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.background = new THREE.Color(0x000000);
    this.scene.fog = new THREE.Fog(0x000000, 2, 11);

    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 30);
    this.camera.rotation.order = 'YXZ';

    this.ambient = new THREE.AmbientLight(0x6a5a70, 0.9);
    this.scene.add(this.ambient);
    this.torch = new THREE.PointLight(0xffb070, 3.2, 9, 1.2);
    this.scene.add(this.torch);
    this.stairsGlow = new THREE.PointLight(0xff3020, 2.5, 4, 1.5);
    this.scene.add(this.stairsGlow);
    // Número fijo de luces: cambiarlo en caliente obliga a recompilar shaders.
    for (let i = 0; i < DYNAMIC_LIGHTS; i++) {
      const l = new THREE.PointLight(0xff8030, 0, 5, 1.5);
      this.dynamicLights.push(l);
      this.scene.add(l);
    }
    this.scene.add(this.levelGroup, this.entityGroup);
  }

  /** Ajusta la resolución interna manteniendo el aspecto del contenedor. */
  resize(cssWidth: number, cssHeight: number): void {
    const aspect = cssWidth / Math.max(cssHeight, 1);
    const h = Math.min(this.renderHeight, Math.round(cssHeight));
    const w = Math.max(1, Math.round(h * aspect));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = aspect;
    // En retrato se abre el campo de visión para no ver solo un pasillo estrecho.
    this.camera.fov = aspect < 1 ? 90 : 70;
    this.camera.updateProjectionMatrix();
  }

  private rebuildLevel(world: World): void {
    for (const child of [...this.levelGroup.children]) {
      this.levelGroup.remove(child);
      (child as THREE.Mesh).geometry.dispose();
    }
    for (const view of this.enemyViews.values()) {
      this.entityGroup.remove(view.sprite);
      view.material.dispose();
    }
    this.enemyViews.clear();
    for (const sprite of this.pickupViews.values()) {
      this.entityGroup.remove(sprite);
      sprite.material.dispose();
    }
    this.pickupViews.clear();
    const biome = biomeForDepth(world.depth);
    for (const m of Object.values(this.materials)) m.color.setRGB(...biome.tint);
    (this.scene.fog as THREE.Fog).color.setHex(biome.fog);
    (this.scene.background as THREE.Color).setHex(biome.fog);
    this.ambient.color.setHex(biome.ambient);
    const geo = buildLevelGeometry(world.dungeon);
    this.levelGroup.add(
      new THREE.Mesh(geo.walls, this.materials.wall),
      new THREE.Mesh(geo.floor, this.materials.floor),
      new THREE.Mesh(geo.ceiling, this.materials.ceiling),
      new THREE.Mesh(geo.stairs, this.materials.stairs),
    );
    const s = world.dungeon.stairs;
    this.stairsGlow.position.set(s.x + 0.5, 0.4, s.y + 0.5);
    this.currentDungeon = world.dungeon;
    this.lastPos = { ...world.player.pos };
  }

  render(world: World, dt: number): void {
    if (this.currentDungeon !== world.dungeon) this.rebuildLevel(world);
    const p = world.player;

    // Cámara con balanceo al caminar
    const moved = Math.hypot(p.pos.x - this.lastPos.x, p.pos.y - this.lastPos.y);
    this.lastPos = { ...p.pos };
    this.bobPhase += moved * 9;
    const bob = Math.sin(this.bobPhase) * 0.025 * Math.min(1, moved / (dt * p.speed + 1e-6));
    this.camera.position.set(p.pos.x, EYE_HEIGHT + bob, p.pos.y);
    // yaw del juego: 0 = +x. La cámara de Three mira a -z con rotación 0.
    this.camera.rotation.set(0, -p.yaw - Math.PI / 2, 0);
    if (p.hurtFlash > 0) this.camera.rotation.z = Math.sin(world.time * 60) * 0.01 * (p.hurtFlash / 0.3);

    this.torch.position.set(p.pos.x, EYE_HEIGHT + 0.2, p.pos.y);
    this.torch.intensity = 3 + Math.sin(world.time * 11) * 0.15 + Math.sin(world.time * 23) * 0.1;

    this.stairsGlow.intensity = world.stairsOpen ? 2.5 + Math.sin(world.time * 3) * 0.5 : 0;
    this.syncEnemies(world);
    this.syncPickups(world.pickups, world.time);
    this.syncProjectiles(world.projectiles);
    this.syncEffects(world);
    this.renderer.render(this.scene, this.camera);
  }

  private syncEnemies(world: World): void {
    for (const e of world.enemies) {
      let view = this.enemyViews.get(e.id);
      if (!view) {
        const ghost = e.def.kind === 'wraith';
        const material = new THREE.SpriteMaterial({
          map: this.enemyTex[e.def.kind].idle,
          transparent: true,
          alphaTest: ghost ? 0.05 : 0.5,
          opacity: ghost ? 0.75 : 1,
          depthWrite: !ghost,
          fog: true,
        });
        const sprite = new THREE.Sprite(material);
        sprite.center.set(0.5, 0);
        sprite.scale.set(...e.def.size);
        this.entityGroup.add(sprite);
        view = { sprite, material };
        this.enemyViews.set(e.id, view);
      }
      this.styleEnemy(e, view, world.time);
    }
  }

  private styleEnemy(e: Enemy, view: EnemyView, time: number): void {
    const dead = e.hp <= 0;
    const t = this.enemyTex[e.def.kind];
    const attacking = e.attackAnim > 0;
    const map = dead ? t.dead : attacking && t.attack ? t.attack : t.idle;
    if (view.material.map !== map) view.material.map = map;
    const floating = e.def.kind === 'wraith';
    const bob = dead ? 0 : floating ? 0.12 + Math.sin(time * 2.5 + e.id) * 0.06 : Math.abs(Math.sin(time * 6 + e.id)) * 0.03;
    view.sprite.position.set(e.pos.x, bob, e.pos.y);
    view.sprite.renderOrder = dead ? -1 : 0;
    // Sin fotograma de ataque propio: un pequeño "golpe" de escala.
    const pulse = !dead && attacking && !t.attack ? 1.08 : 1;
    const windup = e.charge.state === 'windup';
    view.sprite.scale.set(e.def.size[0] * pulse, e.def.size[1], 1);
    if (dead && e.summoned) view.material.opacity = 0;
    if (e.hitFlash > 0) view.material.color.setRGB(3, 3, 3);
    else if (windup) view.material.color.setRGB(2.2, 0.6, 0.5);
    else if (e.slowFactor < 1) view.material.color.setRGB(0.55, 0.8, 1.6);
    else view.material.color.setRGB(1, 1, 1);
  }

  private syncPickups(pickups: Pickup[], time: number): void {
    const alive = new Set<number>();
    for (const it of pickups) {
      alive.add(it.id);
      let sprite = this.pickupViews.get(it.id);
      if (!sprite) {
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.pickupTex[it.kind], transparent: true, alphaTest: 0.5, fog: true }));
        sprite.center.set(0.5, 0);
        sprite.scale.set(0.2, 0.25, 1);
        this.entityGroup.add(sprite);
        this.pickupViews.set(it.id, sprite);
      }
      const glow = 1.2 + Math.sin(time * 4 + it.id) * 0.3;
      sprite.material.color.setRGB(glow, glow, glow);
      sprite.position.set(it.pos.x, 0.05 + Math.abs(Math.sin(time * 2 + it.id)) * 0.08, it.pos.y);
    }
    for (const [id, sprite] of this.pickupViews) {
      if (alive.has(id)) continue;
      this.entityGroup.remove(sprite);
      sprite.material.dispose();
      this.pickupViews.delete(id);
    }
  }

  private syncProjectiles(projectiles: Projectile[]): void {
    const alive = new Set<number>();
    for (const pr of projectiles) {
      alive.add(pr.id);
      let sprite = this.projectileViews.get(pr.id);
      if (!sprite) {
        sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.projectileTex[pr.kind], blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        sprite.scale.setScalar(PROJECTILE_STYLE[pr.kind].scale);
        this.entityGroup.add(sprite);
        this.projectileViews.set(pr.id, sprite);
      }
      sprite.position.set(pr.pos.x, EYE_HEIGHT - 0.12, pr.pos.y);
    }
    for (const [id, sprite] of this.projectileViews) {
      if (alive.has(id)) continue;
      this.entityGroup.remove(sprite);
      sprite.material.dispose();
      this.projectileViews.delete(id);
    }

    // Luces dinámicas: primero proyectiles y luego explosiones, hasta el máximo fijo.
    const sources: { x: number; y: number; color: number; intensity: number }[] = [];
    for (const pr of projectiles) sources.push({ ...pr.pos, color: PROJECTILE_STYLE[pr.kind].light, intensity: 2.2 });
    this.pendingLightSources = sources;
  }

  private pendingLightSources: { x: number; y: number; color: number; intensity: number }[] = [];

  private syncEffects(world: World): void {
    const alive = new Set<number>();
    const lights = this.pendingLightSources;
    for (const fx of world.effects) {
      alive.add(fx.id);
      const t = fx.age / fx.duration;
      let obj = this.effectViews.get(fx.id);
      if (!obj) {
        obj = this.createEffect(fx.kind);
        this.entityGroup.add(obj);
        this.effectViews.set(fx.id, obj);
      }
      switch (fx.kind) {
        case 'explosion': {
          const s = 0.4 + t * fx.radius * 1.6;
          obj.position.set(fx.pos.x, EYE_HEIGHT - 0.15, fx.pos.y);
          obj.scale.setScalar(s);
          ((obj as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 1 - t;
          lights.push({ ...fx.pos, color: 0xff6010, intensity: 4 * (1 - t) });
          break;
        }
        case 'blink':
        case 'heal': {
          obj.position.set(fx.pos.x, fx.kind === 'heal' ? EYE_HEIGHT - 0.3 + t * 0.3 : 0.6, fx.pos.y);
          obj.scale.setScalar(fx.kind === 'heal' ? 0.6 : 0.4 + t * 1.2);
          ((obj as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 1 - t;
          break;
        }
        case 'spark': {
          obj.position.set(fx.pos.x, EYE_HEIGHT - 0.12, fx.pos.y);
          obj.scale.setScalar(0.3 + t * 0.4);
          ((obj as THREE.Sprite).material as THREE.SpriteMaterial).opacity = 1 - t;
          break;
        }
        case 'nova': {
          obj.position.set(fx.pos.x, 0.05, fx.pos.y);
          obj.scale.setScalar(0.3 + t * fx.radius);
          ((obj as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
          lights.push({ ...fx.pos, color: 0x60b0ff, intensity: 3 * (1 - t) });
          break;
        }
        case 'lightning': {
          // Tres trazos con ruido distinto + destellos en cada impacto: legible a baja resolución.
          const group = obj as THREE.Group;
          const pts = fx.points ?? [];
          for (const child of group.children) {
            if (child instanceof THREE.Line) {
              child.geometry.setFromPoints(jaggedPath(pts, EYE_HEIGHT - 0.15));
              (child.material as THREE.LineBasicMaterial).opacity = 1 - t;
            }
          }
          const sparks = group.children.filter((c): c is THREE.Sprite => c instanceof THREE.Sprite);
          for (let i = sparks.length; i < pts.length - 1; i++) {
            const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.spark, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
            group.add(spr);
            sparks.push(spr);
          }
          sparks.forEach((spr, i) => {
            const at = pts[i + 1]!;
            spr.position.set(at.x, EYE_HEIGHT - 0.15, at.y);
            spr.scale.setScalar(0.6 + Math.random() * 0.3);
            spr.material.opacity = 1 - t;
          });
          const last = pts[pts.length - 1];
          if (last) lights.push({ ...last, color: 0xb0d0ff, intensity: 4 * (1 - t) });
          break;
        }
      }
    }
    for (const [id, obj] of this.effectViews) {
      if (alive.has(id)) continue;
      this.entityGroup.remove(obj);
      disposeObject(obj);
      this.effectViews.delete(id);
    }
    this.dynamicLights.forEach((light, i) => {
      const src = lights[i];
      if (!src) {
        light.intensity = 0;
        return;
      }
      light.color.setHex(src.color);
      light.intensity = src.intensity;
      light.position.set(src.x, EYE_HEIGHT, src.y);
    });
  }

  private createEffect(kind: string): THREE.Object3D {
    switch (kind) {
      case 'explosion':
        return new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex.explosion, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      case 'spark':
      case 'blink':
      case 'heal':
        return new THREE.Sprite(
          new THREE.SpriteMaterial({ map: this.tex[kind as 'spark' | 'blink' | 'heal'], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
        );
      case 'nova': {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.75, 1, 32),
          new THREE.MeshBasicMaterial({ color: 0x80c8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        return ring;
      }
      default: {
        const group = new THREE.Group();
        for (const color of [0xffffff, 0xa0c0ff, 0x8090ff]) {
          group.add(
            new THREE.Line(
              new THREE.BufferGeometry(),
              new THREE.LineBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
            ),
          );
        }
        return group;
      }
    }
  }

  /** Métricas para tests de rendimiento (draw calls, triángulos). */
  stats(): { calls: number; triangles: number; width: number; height: number } {
    const size = this.renderer.getSize(new THREE.Vector2());
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, width: size.x, height: size.y };
  }
}

function jaggedPath(points: { x: number; y: number }[], height: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1];
    out.push(new THREE.Vector3(a.x, i === 0 ? height - 0.1 : height, a.y));
    if (!b) break;
    const segs = 5;
    for (let s = 1; s < segs; s++) {
      const t = s / segs;
      out.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 0.25,
          height + (Math.random() - 0.5) * 0.25,
          a.y + (b.y - a.y) * t + (Math.random() - 0.5) * 0.25,
        ),
      );
    }
  }
  return out;
}

function disposeObject(obj: THREE.Object3D): void {
  if (obj instanceof THREE.Group) {
    obj.children.forEach(disposeObject);
    return;
  }
  const anyObj = obj as THREE.Mesh;
  // Los Sprite comparten una geometría global de Three: no se libera.
  if (!(obj instanceof THREE.Sprite)) anyObj.geometry?.dispose();
  const m = anyObj.material;
  if (Array.isArray(m)) m.forEach((x) => x.dispose());
  else m?.dispose();
}
