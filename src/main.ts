import './styles.css';
import { Sfx } from './audio/sfx';
import { type KeyValueStore, loadSave, writeSave } from './core/save';
import { World } from './core/world';
import { Controls } from './input/controls';
import { GameRenderer } from './render/renderer';
import { Hud } from './ui/hud';

const STEP = 1 / 60;
const MAX_STEPS = 5;

function storage(): KeyValueStore | null {
  try {
    const s = window.localStorage;
    s.getItem('hexfall.probe');
    return s;
  } catch {
    return null;
  }
}

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Falta #${id}`);
  return e as T;
}

type Screen = 'menu' | 'playing' | 'paused' | 'dead';

class Game {
  private canvas = el<HTMLCanvasElement>('game');
  private renderer = new GameRenderer(this.canvas);
  private controls = new Controls(this.canvas);
  private hud = new Hud(this.controls);
  private sfx = new Sfx();
  private store = storage();
  private world: World | null = null;
  private screen: Screen = 'menu';
  private accumulator = 0;
  private lastTime = 0;
  frames = 0;

  constructor() {
    this.applyMode();
    this.controls.onModeChange = () => this.applyMode();
    this.bindMenus();
    this.showScreen('menu');
    window.addEventListener('resize', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'playing') this.pause();
    });
    document.addEventListener('pointerlockchange', () => {
      // Salir del bloqueo de ratón con Esc pausa la partida en escritorio.
      if (!document.pointerLockElement && this.screen === 'playing' && this.controls.mode === 'desktop') this.pause();
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.screen === 'paused') this.resume();
      else if (e.code === 'KeyP' && this.screen === 'playing') this.pause();
    });
    this.onResize();
    requestAnimationFrame(this.frame);
  }

  private applyMode(): void {
    document.body.classList.toggle('touch', this.controls.mode === 'touch');
    document.body.classList.toggle('desktop', this.controls.mode === 'desktop');
    if (this.world) this.world.aimCone = this.controls.aimCone();
  }

  private onResize = (): void => {
    this.renderer.resize(window.innerWidth, window.innerHeight);
  };

  // ------------------------------------------------------------ pantallas

  private showScreen(screen: Screen): void {
    this.screen = screen;
    el('menu').hidden = screen !== 'menu';
    el('pause').hidden = screen !== 'paused';
    el('death').hidden = screen !== 'dead';
    this.hud.show(screen === 'playing' || screen === 'paused' || screen === 'dead');
    document.body.classList.toggle('playing', screen === 'playing');
    this.controls.setEnabled(screen === 'playing');
    if (screen === 'menu') this.refreshMenu();
  }

  private refreshMenu(): void {
    const save = loadSave(this.store);
    const btn = el('btn-continue');
    btn.hidden = !save;
    if (save) btn.textContent = `Continuar · planta ${save.depth}`;
  }

  private bindMenus(): void {
    const tap = (id: string, fn: () => void): void => el(id).addEventListener('click', fn);
    tap('btn-new', () => this.start((Math.random() * 2 ** 32) >>> 0, 1));
    tap('btn-continue', () => {
      const save = loadSave(this.store);
      if (save) this.start(save.runSeed, save.depth);
    });
    tap('btn-resume', () => this.resume());
    tap('btn-mute', () => {
      this.sfx.setMuted(!this.sfx.muted);
      el('btn-mute').textContent = this.sfx.muted ? 'Activar sonido' : 'Silenciar';
    });
    tap('btn-quit', () => this.showScreen('menu'));
    tap('btn-death-quit', () => this.showScreen('menu'));
    tap('btn-retry', () => {
      this.world?.restartFloor();
      this.showScreen('playing');
    });
    el('pause-btn').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.pause();
    });
  }

  private start(seed: number, depth: number): void {
    this.sfx.unlock();
    this.tryFullscreen();
    this.world = new World({ seed, depth, aimCone: this.controls.aimCone() });
    writeSave(this.store, seed, depth);
    this.accumulator = 0;
    this.showScreen('playing');
    this.hud.flash(`Planta ${depth}`, 2);
  }

  private tryFullscreen(): void {
    if (this.controls.mode !== 'touch') return;
    const root = document.documentElement;
    root.requestFullscreen?.({ navigationUI: 'hide' }).then(
      () => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => undefined),
      () => undefined,
    );
  }

  private pause(): void {
    if (this.screen !== 'playing') return;
    this.showScreen('paused');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private resume(): void {
    if (this.screen !== 'paused') return;
    this.sfx.unlock();
    this.showScreen('playing');
  }

  // ------------------------------------------------------------ bucle

  private frame = (time: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (time - (this.lastTime || time)) / 1000);
    this.lastTime = time;
    const world = this.world;
    if (!world) return;

    if (this.screen === 'playing') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= STEP && steps < MAX_STEPS) {
        world.update(STEP, this.controls.sample(STEP));
        this.accumulator -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS) this.accumulator = 0;
      for (const ev of world.drainEvents()) {
        this.sfx.handle(ev);
        this.hud.handle(ev);
        if (ev.type === 'descend') writeSave(this.store, world.runSeed, ev.depth);
        if (ev.type === 'playerDied') {
          el('death-stats').textContent = `Planta ${world.depth} · ${world.kills} enemigos destruidos`;
          this.showScreen('dead');
          if (document.pointerLockElement) document.exitPointerLock();
        }
      }
    }
    this.hud.update(world, dt);
    this.renderer.render(world, dt);
    this.frames++;
  };

  /** Acceso para tests e2e y depuración (?debug). */
  debugApi() {
    return {
      world: () => this.world,
      screen: () => this.screen,
      stats: () => this.renderer.stats(),
      frames: () => this.frames,
      mode: () => this.controls.mode,
    };
  }
}

const game = new Game();
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { __hexfall: unknown }).__hexfall = game.debugApi();
}
