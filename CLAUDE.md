# Hexfall — guía para sesiones de Claude

Juego de mazmorras de hechizos en primera persona. Móvil primero, jugable en PC. Documento de diseño: `docs/DESIGN.md` (las decisiones [Decidido] no se cambian sin preguntar).

## Stack

TypeScript estricto + Three.js + Vite. Tests: Vitest (unitarios) y Playwright (e2e, escritorio y móvil táctil). Sin frameworks de UI: HUD en DOM.

## Arquitectura

- `src/core/` — lógica pura (sin Three ni DOM): mazmorra, colisiones, hechizos, IA, guardado. **Toda regla de juego va aquí y lleva test.**
- `src/render/` — Three.js. Lee el estado de `World`; nunca lo modifica.
- `src/input/` — convierte teclado/ratón/táctil en `InputFrame`.
- `src/ui/` — HUD y controles táctiles (DOM).
- `src/audio/` — efectos sintetizados con Web Audio, disparados por `GameEvent`.
- `src/main.ts` — bucle de paso fijo (60 Hz) y pantallas.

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

- Equilibrado en `src/core/spells.ts` y `src/core/entities.ts`, no en la lógica.
- Presupuesto de rendimiento (test e2e): ≤240 px de alto interno, <60 draw calls, <20k triángulos.
- Número fijo de luces en escena (cambiarlo recompila shaders).
- No compartir ni liberar la geometría de `THREE.Sprite` (es global).
- Antes de cerrar una tarea: `npm run check` en verde y `docs/DESIGN.md` al día.

## Estado

v0.1 — vertical slice completo (fase 1). Siguiente: fase 1b (ver hoja de ruta en el documento de diseño).
