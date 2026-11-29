import './styles.css';
import { Sfx } from './audio/sfx';
import { INTRO, LORE, type LorePage, biomeForDepth, loreById } from './core/lore';
import { type Progress, TALENTS, newProgress, rollTalentChoices } from './core/progression';
import {
  type KeyValueStore,
  type Settings,
  loadCodex,
  loadSave,
  loadSettings,
  saveCodex,
  saveSettings,
  writeSave,
} from './core/save';
import { World } from './core/world';
import { Controls } from './input/controls';
import { GameRenderer } from './render/renderer';
import { Hud } from './ui/hud';

const STEP = 1 / 60;
const MAX_STEPS = 5;
const MENU_SEED = 0x5eed;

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

type Screen = 'menu' | 'intro' | 'playing' | 'paused' | 'dead' | 'levelup' | 'lore' | 'options' | 'codex';

/** Pantallas que muestran el HUD de partida debajo. */
const IN_GAME: ReadonlySet<Screen> = new Set(['playing', 'paused', 'dead', 'levelup', 'lore']);
const OVERLAYS: Record<Exclude<Screen, 'playing'>, string> = {
  menu: 'menu',
  intro: 'intro',
  paused: 'pause',
  dead: 'death',
  levelup: 'levelup',
  lore: 'lore',
  options: 'options',
  codex: 'codex',
};

class Game {
  private canvas = el<HTMLCanvasElement>('game');
  private renderer = new GameRenderer(this.canvas);
  private controls = new Controls(this.canvas);
  private hud = new Hud(this.controls);
  private sfx = new Sfx();
  private store = storage();
  private settings: Settings = loadSettings(this.store);
  private codex = loadCodex(this.store);
  private world: World | null = null;
  /** Mazmorra de fondo del menú principal. */
  private menuWorld = new World({ seed: MENU_SEED, depth: 1 });
  private screen: Screen = 'menu';
  /** Pantalla a la que vuelven Opciones, Crónica y el lector de páginas. */
  private returnTo: Screen = 'menu';
  private loreFromCodex = false;
  private accumulator = 0;
  private lastTime = 0;
  frames = 0;

  constructor() {
    this.applyMode();
    this.applySettings();
    this.controls.onModeChange = () => this.applyMode();
    this.hud.onPlayerHit = () => {
      if (this.settings.vibration && this.controls.mode === 'touch') navigator.vibrate?.(50);
    };
    this.bindMenus();
    this.bindOptions();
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
    window.addEventListener('keydown', this.onKey);
    this.onResize();
    requestAnimationFrame(this.frame);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.screen === 'paused') this.resume();
      else if (this.screen === 'options' || this.screen === 'codex') this.back();
      else if (this.screen === 'lore') this.closeLore();
    } else if (e.code === 'KeyP' && this.screen === 'playing') this.pause();
    else if (e.code === 'KeyM' && this.screen === 'playing') {
      this.settings.minimap = !this.settings.minimap;
      this.applySettings();
      saveSettings(this.store, this.settings);
    }
  };

  private applyMode(): void {
    document.body.classList.toggle('touch', this.controls.mode === 'touch');
    document.body.classList.toggle('desktop', this.controls.mode === 'desktop');
    if (this.world) this.world.aimCone = this.controls.aimCone();
  }

  private applySettings(): void {
    const s = this.settings;
    this.controls.sensitivity = s.sensitivity;
    this.sfx.setVolume(s.volume);
    this.hud.showMinimap = s.minimap;
    if (this.renderer.renderHeight !== s.renderHeight) {
      this.renderer.renderHeight = s.renderHeight;
      this.onResize();
    }
  }

  private onResize = (): void => {
    this.renderer.resize(window.innerWidth, window.innerHeight);
  };

  // ------------------------------------------------------------ pantallas

  private showScreen(screen: Screen): void {
    this.screen = screen;
    for (const [s, id] of Object.entries(OVERLAYS)) el(id).hidden = s !== screen;
    this.hud.show(IN_GAME.has(screen) || (this.world !== null && (screen === 'options' || screen === 'codex') && this.returnTo === 'paused'));
    document.body.classList.toggle('playing', screen === 'playing');
    this.controls.setEnabled(screen === 'playing');
    if (screen !== 'playing' && document.pointerLockElement) document.exitPointerLock();
    if (screen === 'menu') this.refreshMenu();
  }

  private refreshMenu(): void {
    const save = loadSave(this.store);
    const btn = el('btn-continue');
    btn.hidden = !save;
    if (save) btn.textContent = `Continuar · planta ${save.depth} · nivel ${save.progress.level}`;
    el('confirm-new').hidden = true;
  }

  private back(): void {
    this.showScreen(this.returnTo);
  }

  private bindMenus(): void {
    const tap = (id: string, fn: () => void): void => el(id).addEventListener('click', fn);
    tap('btn-new', () => {
      if (loadSave(this.store)) el('confirm-new').hidden = false;
      else this.newGame();
    });
    tap('btn-confirm-new', () => this.newGame());
    tap('btn-cancel-new', () => (el('confirm-new').hidden = true));
    tap('btn-continue', () => {
      const save = loadSave(this.store);
      if (save) this.start(save.runSeed, save.depth, save.progress);
    });
    tap('btn-intro-continue', () => {
      this.showScreen('playing');
      this.hud.flash(`${biomeForDepth(this.world!.depth).name} · Planta ${this.world!.depth}`, 2.5);
    });
    tap('btn-codex', () => this.openCodex('menu'));
    tap('btn-pause-codex', () => this.openCodex('paused'));
    tap('btn-options', () => this.openOptions('menu'));
    tap('btn-pause-options', () => this.openOptions('paused'));
    tap('btn-options-back', () => this.back());
    tap('btn-codex-back', () => this.back());
    tap('btn-lore-continue', () => this.closeLore());
    tap('btn-resume', () => this.resume());
    tap('btn-quit', () => this.quitToMenu());
    tap('btn-death-quit', () => this.quitToMenu());
    tap('btn-retry', () => {
      this.world?.restartFloor();
      this.showScreen('playing');
    });
    el('pause-btn').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.pause();
    });
  }

  private quitToMenu(): void {
    this.world = null;
    this.returnTo = 'menu';
    this.showScreen('menu');
  }

  // ------------------------------------------------------------ opciones

  private bindOptions(): void {
    const sens = el<HTMLInputElement>('opt-sensitivity');
    const vol = el<HTMLInputElement>('opt-volume');
    const quality = el<HTMLSelectElement>('opt-quality');
    const vib = el<HTMLInputElement>('opt-vibration');
    const mini = el<HTMLInputElement>('opt-minimap');
    const sync = (): void => {
      sens.value = String(this.settings.sensitivity);
      vol.value = String(this.settings.volume);
      quality.value = String(this.settings.renderHeight);
      vib.checked = this.settings.vibration;
      mini.checked = this.settings.minimap;
      el('out-sensitivity').textContent = `×${this.settings.sensitivity.toFixed(1)}`;
      el('out-volume').textContent = `${Math.round(this.settings.volume * 100)} %`;
    };
    const commit = (): void => {
      this.settings = {
        sensitivity: Number(sens.value),
        volume: Number(vol.value),
        renderHeight: Number(quality.value) as Settings['renderHeight'],
        vibration: vib.checked,
        minimap: mini.checked,
      };
      saveSettings(this.store, this.settings);
      this.applySettings();
      sync();
    };
    for (const input of [sens, vol, quality, vib, mini]) input.addEventListener('input', commit);
    vol.addEventListener('change', () => {
      this.sfx.unlock();
      this.sfx.jingle([523]);
    });
    sync();
  }

  private openOptions(from: Screen): void {
    this.returnTo = from;
    this.showScreen('options');
  }

  // ------------------------------------------------------------ crónica y páginas

  private openCodex(from: Screen): void {
    this.returnTo = from;
    const list = el('codex').querySelector('.codex-list')!;
    list.replaceChildren(
      ...LORE.map((page, i) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        const known = this.codex.has(page.id);
        li.className = known ? '' : 'locked';
        btn.textContent = known ? page.title : `Página ${i + 1} · sin descubrir`;
        btn.disabled = !known;
        if (known) btn.addEventListener('click', () => this.showLore(page, true));
        li.append(btn);
        return li;
      }),
    );
    el('codex-count').textContent = `${this.codex.size} de ${LORE.length} páginas`;
    this.showScreen('codex');
  }

  private fillPaper(container: HTMLElement, title: string, paragraphs: string[]): void {
    container.querySelector('.paper-title')!.textContent = title;
    container.querySelector('.paper-body')!.replaceChildren(
      ...paragraphs.map((t) => {
        const p = document.createElement('p');
        p.textContent = t;
        return p;
      }),
    );
  }

  private showLore(page: LorePage, fromCodex: boolean): void {
    this.loreFromCodex = fromCodex;
    const root = el('lore');
    this.fillPaper(root, page.title, [page.body]);
    root.querySelector('.paper-kicker')!.textContent = fromCodex ? 'Crónica' : 'Has encontrado una página';
    el('btn-lore-continue').textContent = fromCodex ? 'Volver' : 'Guardar en la Crónica';
    this.screen = 'lore';
    for (const [s, id] of Object.entries(OVERLAYS)) el(id).hidden = s !== 'lore';
    this.controls.setEnabled(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private closeLore(): void {
    if (this.loreFromCodex) {
      this.openCodex(this.returnTo);
      return;
    }
    this.afterModal();
  }

  // ------------------------------------------------------------ partida

  private newGame(): void {
    const seed = (Math.random() * 2 ** 32) >>> 0;
    this.start(seed, 1, newProgress(), true);
  }

  private start(seed: number, depth: number, progress: Progress, intro = false): void {
    this.sfx.unlock();
    this.tryFullscreen();
    this.world = new World({ seed, depth, aimCone: this.controls.aimCone(), progress, knownLore: this.codex });
    writeSave(this.store, seed, depth, this.world.progress);
    this.accumulator = 0;
    this.returnTo = 'paused';
    if (intro) {
      this.fillPaper(el('intro'), INTRO.title, INTRO.paragraphs);
      this.showScreen('intro');
      return;
    }
    this.afterModal();
    this.hud.flash(`${biomeForDepth(depth).name} · Planta ${depth}`, 2.5);
  }

  /** Tras cerrar una ventana modal, atiende los talentos pendientes o vuelve al juego. */
  private afterModal(): void {
    if (this.world && this.world.progress.pendingChoices > 0) this.openLevelUp();
    else this.showScreen('playing');
  }

  private openLevelUp(): void {
    const world = this.world!;
    const pr = world.progress;
    // El nivel cuyo talento se elige (determinista aunque se recargue la partida).
    const level = pr.level - pr.pendingChoices + 1;
    const choices = rollTalentChoices(world.runSeed, level, pr.talents);
    if (choices.length === 0) {
      pr.pendingChoices = 0;
      this.showScreen('playing');
      return;
    }
    el('levelup').querySelector('.level')!.textContent = String(level);
    const cards = el('levelup').querySelector('.cards')!;
    cards.replaceChildren(
      ...choices.map((id) => {
        const t = TALENTS[id];
        const rank = pr.talents[id] ?? 0;
        const card = document.createElement('button');
        card.className = 'card';
        card.dataset.talent = id;
        if (t.school) card.dataset.school = t.school;
        const name = document.createElement('span');
        name.className = 'name';
        name.textContent = t.name;
        const desc = document.createElement('span');
        desc.className = 'desc';
        desc.textContent = t.description;
        const r = document.createElement('span');
        r.className = 'rank';
        r.textContent = `Rango ${rank + 1} de ${t.maxRank}`;
        card.append(name, desc, r);
        card.addEventListener('click', () => {
          world.chooseTalent(id);
          writeSave(this.store, world.runSeed, world.depth, world.progress);
          this.afterModal();
        });
        return card;
      }),
    );
    this.showScreen('levelup');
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
    if (this.screen !== 'playing' || !this.world) return;
    const w = this.world;
    el('pause-stats').textContent = `${biomeForDepth(w.depth).name} · planta ${w.depth} · nivel ${w.progress.level} · ${w.kills} enemigos destruidos`;
    this.returnTo = 'paused';
    this.showScreen('paused');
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

    if (!world) {
      // Menú: la cámara gira despacio en la sala inicial.
      this.menuWorld.player.yaw += dt * 0.12;
      this.menuWorld.time += dt;
      this.renderer.render(this.menuWorld, dt);
      this.frames++;
      return;
    }

    if (this.screen === 'playing') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= STEP && steps < MAX_STEPS) {
        world.update(STEP, this.controls.sample(STEP));
        this.accumulator -= STEP;
        steps++;
      }
      if (steps === MAX_STEPS) this.accumulator = 0;
      this.handleEvents(world);
    }
    this.hud.update(world, dt);
    this.renderer.render(world, dt);
    this.frames++;
  };

  private handleEvents(world: World): void {
    let lore: LorePage | null = null;
    let leveled = false;
    for (const ev of world.drainEvents()) {
      this.sfx.handle(ev);
      this.hud.handle(ev);
      switch (ev.type) {
        case 'descend':
          writeSave(this.store, world.runSeed, ev.depth, world.progress);
          break;
        case 'levelUp':
          leveled = true;
          break;
        case 'pickup':
          if (ev.kind === 'lore' && ev.loreId) {
            this.codex.add(ev.loreId);
            saveCodex(this.store, this.codex);
            lore = loreById(ev.loreId);
          }
          break;
        case 'playerDied':
          el('death-stats').textContent = `Planta ${world.depth} · nivel ${world.progress.level} · ${world.kills} enemigos destruidos`;
          this.showScreen('dead');
          return;
      }
    }
    if (lore) this.showLore(lore, false);
    else if (leveled && this.screen === 'playing') this.afterModal();
  }

  /** Acceso para tests e2e y depuración (?debug). */
  debugApi() {
    return {
      world: () => this.world,
      screen: () => this.screen,
      stats: () => this.renderer.stats(),
      frames: () => this.frames,
      mode: () => this.controls.mode,
      /** Empieza una partida directamente en una planta (sin introducción). */
      startAt: (depth: number, seed = 1234) => this.start(seed, depth, newProgress()),
    };
  }
}

const game = new Game();
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { __hexfall: unknown }).__hexfall = game.debugApi();
}
