# Hexfall — guía para sesiones de Claude

Juego de mazmorras de hechizos en primera persona. Móvil primero, jugable en PC. Documento de diseño: `docs/DESIGN.md` (las decisiones [Decidido] no se cambian sin preguntar).

## Stack

TypeScript estricto + Three.js + Vite. Tests: Vitest (unitarios) y Playwright (e2e, escritorio y móvil táctil). Sin frameworks de UI: HUD en DOM.

## Arquitectura

- `src/core/` — lógica pura (sin Three ni DOM). **Toda regla de juego va aquí y lleva test.**
  - `world.ts` estado y reglas · `ai.ts` comportamientos de enemigos · `entities.ts` bestiario · `spells.ts` hechizos · `progression.ts` niveles y talentos · `lore.ts` textos y zonas · `dungeon.ts` generación · `save.ts` guardado, Crónica y ajustes.
- `src/render/` — Three.js. Lee el estado de `World`; nunca lo modifica.
- `src/input/` — convierte teclado/ratón/táctil en `InputFrame`.
- `src/ui/` — HUD y controles táctiles (DOM).
- `src/audio/` — efectos sintetizados con Web Audio, disparados por `GameEvent`.
- `src/main.ts` — bucle de paso fijo (60 Hz) y máquina de pantallas (menú, intro, juego, talentos, páginas, opciones, Crónica).

Flujo: input → `World.update(dt, InputFrame)` → `drainEvents()` (audio/HUD/guardado) → `GameRenderer.render()`.

Coordenadas: mapa (x, y) = mundo Three (x, z). `yaw` 0 = +x; positivo gira a la derecha (+y).

## Comandos

```
npm install
npm run dev          # servidor de desarrollo (también accesible desde el móvil en la red local)
npm test             # unitarios
npm run test:e2e     # e2e (compila antes con npm run build)
npm run check        # todo: tipos, unitarios, build y e2e
```

En contenedores con Chromium preinstalado: `PW_CHROMIUM_PATH=/ruta/a/chrome npm run test:e2e`.
`?debug` en la URL expone `window.__hexfall` (estado y métricas) para tests.

## Reglas

- Equilibrado en `spells.ts`, `entities.ts` y `progression.ts`, no en la lógica.
- Formato de guardado versionado (`version` en `save.ts`). Si cambia, añade migración y test.
- Sprites: alto máximo 1,3 (techo); hay un test que lo comprueba.
- Textos del juego en castellano de España; la historia es original, sin nombres de otras franquicias.
- Presupuesto de rendimiento (test e2e): ≤240 px de alto interno, <60 draw calls, <20k triángulos.
- Número fijo de luces en escena (cambiarlo recompila shaders).
- No compartir ni liberar la geometría de `THREE.Sprite` (es global).
- Antes de cerrar una tarea: `npm run check` en verde y `docs/DESIGN.md` al día.

## Estado

v0.2 — historia, progresión, bestiario ampliado, jefe, zonas, minimapa y menú completo. Siguiente: fase 2b (botín con afijos). Ver hoja de ruta en `docs/DESIGN.md`.
