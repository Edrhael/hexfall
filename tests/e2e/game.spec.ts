import { type Page, expect, test } from '@playwright/test';

interface DebugWorld {
  player: { pos: { x: number; y: number }; mana: number; maxMana: number; hp: number; maxHp: number; yaw: number };
  depth: number;
  enemies: { pos: { x: number; y: number }; hp: number; aggro: boolean; def: { behavior: string; maxHp: number } }[];
  progress: { level: number; xp: number; pendingChoices: number; potions: { health: number; mana: number }; talents: Record<string, number> };
  damageEnemy(e: unknown, amount: number): void;
  dungeon: { width: number; tiles: Uint8Array };
}

interface DebugApi {
  world(): DebugWorld | null;
  startAt(depth: number, seed?: number): void;
  screen(): string;
  stats(): { calls: number; triangles: number; width: number; height: number };
  frames(): number;
  mode(): string;
}

declare global {
  interface Window {
    __hexfall: DebugApi;
  }
}

async function startGame(page: Page, errors: string[]): Promise<void> {
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?debug');
  await expect(page.locator('#menu h1')).toHaveText('Hexfall');
  await page.locator('#btn-new').click();
  // Nueva partida: primero la introducción
  await expect(page.locator('#intro .paper-title')).toHaveText('Brumavalle');
  await page.locator('#btn-intro-continue').click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.waitForFunction(() => window.__hexfall.frames() > 10);
}

/** Aparta a los enemigos para que no interfieran en pruebas de control. */
async function clearEnemies(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window.__hexfall.world() as unknown as { enemies: unknown[] };
    w.enemies = [];
  });
}

test('arranca, renderiza y no hay errores de consola', async ({ page }) => {
  const errors: string[] = [];
  await startGame(page, errors);
  expect(await page.evaluate(() => window.__hexfall.screen())).toBe('playing');
  expect(await page.evaluate(() => window.__hexfall.world()!.enemies.length)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('respeta el presupuesto de rendimiento', async ({ page }) => {
  const errors: string[] = [];
  await startGame(page, errors);
  const stats = await page.evaluate(() => window.__hexfall.stats());
  // Resolución interna baja y pocas llamadas de dibujo: clave para móviles modestos.
  expect(stats.height).toBeLessThanOrEqual(240);
  expect(stats.calls).toBeLessThan(60);
  expect(stats.triangles).toBeLessThan(20_000);
});

test('guarda la partida y ofrece continuar', async ({ page }) => {
  const errors: string[] = [];
  await startGame(page, errors);
  await page.reload();
  await expect(page.locator('#btn-continue')).toBeVisible();
  await expect(page.locator('#btn-continue')).toHaveText('Continuar · planta 1 · nivel 1');
  // Nueva partida con guardado existente pide confirmación
  await page.locator('#btn-new').click();
  await expect(page.locator('#confirm-new')).toBeVisible();
  await page.locator('#btn-cancel-new').click();
  await expect(page.locator('#confirm-new')).toBeHidden();
});

test('subir de nivel muestra tres talentos y elegir uno lo aplica', async ({ page }) => {
  const errors: string[] = [];
  await startGame(page, errors);
  await page.evaluate(() => {
    const w = window.__hexfall.world()!;
    w.progress.xp = 49;
    w.damageEnemy(w.enemies[0], 9999);
  });
  await expect(page.locator('#levelup')).toBeVisible();
  await expect(page.locator('#levelup .card')).toHaveCount(3);
  const before = await page.evaluate(() => window.__hexfall.screen());
  expect(before).toBe('levelup');
  await page.locator('#levelup .card').first().click();
  await expect(page.locator('#levelup')).toBeHidden();
  const ranks = await page.evaluate(() => Object.values(window.__hexfall.world()!.progress.talents).reduce((a, b) => a + b, 0));
  expect(ranks).toBe(1);
  expect(errors).toEqual([]);
});

test('planta de jefe: barra de vida al despertar al obispo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?debug');
  await page.waitForFunction(() => !!window.__hexfall);
  await page.evaluate(() => window.__hexfall.startAt(5));
  await expect(page.locator('#hud')).toBeVisible();
  await page.evaluate(() => {
    const w = window.__hexfall.world()!;
    const boss = w.enemies.find((e) => e.def.behavior === 'boss')!;
    w.damageEnemy(boss, 1);
  });
  await expect(page.locator('#boss-bar')).toBeVisible();
  await expect(page.locator('#boss-bar .name')).toContainText('Obispo Ceniza');
  expect(errors).toEqual([]);
});

test('opciones se guardan y la crónica lista las páginas', async ({ page }) => {
  await page.goto('/?debug');
  await page.locator('#btn-options').click();
  await expect(page.locator('#options')).toBeVisible();
  await page.locator('#opt-quality').selectOption('180');
  await page.locator('#opt-minimap').uncheck();
  await page.locator('#btn-options-back').click();
  await page.reload();
  await page.locator('#btn-options').click();
  await expect(page.locator('#opt-quality')).toHaveValue('180');
  await expect(page.locator('#opt-minimap')).not.toBeChecked();
  expect(await page.evaluate(() => window.__hexfall.stats().height)).toBeLessThanOrEqual(180);
  await page.locator('#btn-options-back').click();
  await page.locator('#btn-codex').click();
  await expect(page.locator('#codex .codex-list li')).toHaveCount(8);
  await expect(page.locator('#codex-count')).toHaveText('0 de 8 páginas');
});

test.describe('escritorio', () => {
  test.skip(({ isMobile }) => isMobile, 'solo escritorio');

  test('teclado: avanzar y lanzar hechizos', async ({ page }) => {
    const errors: string[] = [];
    await startGame(page, errors);
    await clearEnemies(page);
    expect(await page.evaluate(() => window.__hexfall.mode())).toBe('desktop');
    const before = await page.evaluate(() => ({ ...window.__hexfall.world()!.player.pos }));
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(400);
    await page.keyboard.up('KeyW');
    const after = await page.evaluate(() => ({ ...window.__hexfall.world()!.player.pos }));
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(0.3);

    await page.keyboard.press('Digit1');
    await expect.poll(() => page.evaluate(() => window.__hexfall.world()!.player.mana)).toBeLessThan(95);
    expect(errors).toEqual([]);
  });

  test('Escape abre y cierra la pausa', async ({ page }) => {
    const errors: string[] = [];
    await startGame(page, errors);
    await page.keyboard.press('KeyP');
    await expect(page.locator('#pause')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#pause')).toBeHidden();
  });
});

test.describe('móvil', () => {
  test.skip(({ isMobile }) => !isMobile, 'solo móvil');

  test('usa la interfaz táctil y los controles caben en pantalla', async ({ page }) => {
    const errors: string[] = [];
    await startGame(page, errors);
    expect(await page.evaluate(() => window.__hexfall.mode())).toBe('touch');
    const viewport = page.viewportSize()!;
    const hp = (await page.locator('.orb.hp').boundingBox())!;
    for (const spell of ['fireball', 'frostNova', 'chainLightning']) {
      const box = (await page.locator(`.spell[data-spell="${spell}"]`).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44); // tamaño mínimo táctil
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(box.y).toBeGreaterThan(hp.y + hp.height);
    }
  });

  test('tocar una poción la bebe', async ({ page }) => {
    const errors: string[] = [];
    await startGame(page, errors);
    await clearEnemies(page);
    await page.evaluate(() => {
      window.__hexfall.world()!.player.hp = 20;
    });
    await page.locator('.potion[data-potion="health"]').tap();
    await expect.poll(() => page.evaluate(() => window.__hexfall.world()!.player.hp)).toBeGreaterThan(50);
    expect(await page.evaluate(() => window.__hexfall.world()!.progress.potions.health)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('tocar un hechizo lo lanza', async ({ page }) => {
    const errors: string[] = [];
    await startGame(page, errors);
    await clearEnemies(page);
    await page.locator('.spell[data-spell="frostNova"]').tap();
    await expect.poll(() => page.evaluate(() => window.__hexfall.world()!.player.mana)).toBeLessThan(90);
    expect(errors).toEqual([]);
  });

  test('el joystick mueve y arrastrar a la derecha gira', async ({ page }) => {
    const errors: string[] = [];
    await startGame(page, errors);
    await clearEnemies(page);
    const before = await page.evaluate(() => ({ ...window.__hexfall.world()!.player.pos, yaw: window.__hexfall.world()!.player.yaw }));
    const vp = page.viewportSize()!;
    await page.evaluate(
      ({ w, h }) => {
        const fire = (el: Element, type: string, id: number, x: number, y: number): void => {
          el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1 }));
        };
        const move = document.getElementById('touch-move')!;
        const look = document.getElementById('touch-look')!;
        fire(move, 'pointerdown', 1, w * 0.2, h * 0.6);
        fire(move, 'pointermove', 1, w * 0.2, h * 0.6 - 60);
        fire(look, 'pointerdown', 2, w * 0.6, h * 0.5);
        fire(look, 'pointermove', 2, w * 0.6 + 40, h * 0.5);
      },
      { w: vp.width, h: vp.height },
    );
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ ...window.__hexfall.world()!.player.pos, yaw: window.__hexfall.world()!.player.yaw }));
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(0.3);
    expect(after.yaw).not.toBeCloseTo(before.yaw, 2);
    expect(errors).toEqual([]);
  });
});
