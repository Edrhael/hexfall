# Hexfall — Documento de diseño

Documento vivo. Las decisiones marcadas como **[Decidido]** las ha tomado el director del proyecto; no se cambian sin consultarle.

## Visión

Dungeon crawler de hechizos en primera persona, gótico oscuro. Combate al ritmo de los shooters clásicos de los 90 con la estructura de un ARPG clásico: pueblo, mazmorra que desciende, botín y progresión.

## Decisiones

| Tema | Decisión | Estado |
|---|---|---|
| Plataforma | Diseño **móvil primero**, plenamente jugable en PC | [Decidido] |
| Personaje | **Varias clases**: mago elemental, chamán, monje, paladín (lista abierta) | [Decidido] |
| Clase del vertical slice | Mago elemental (fuego, hielo, rayo) | [Decidido] |
| Escuelas futuras | Sombra/nigromancia y las propias de cada clase | Pendiente de detallar |
| Muerte | RPG clásico: partidas guardadas, vuelves a levantarte | [Decidido] |
| Ambientación | Gótico oscuro | [Decidido] |
| Duración | 5-10 min por planta | [Decidido] |
| Control táctil | Joystick + botones de hechizo + autoapuntado | [Decidido] |
| Estructura | Pueblo + mazmorra descendente de plantas procedurales | [Decidido] |
| Modelo de negocio | Premium, pago único, sin anuncios | [Decidido] |

## Historia

Ambientación original (`src/core/lore.ts`). Hace cuarenta inviernos la catedral de San Ilmar se hundió bajo Brumavalle. El obispo Aurel había encerrado bajo el altar una «estrella» caída, sostenida por la fe de su congregación. Aurel traicionó el sello a cambio de no morir y se convirtió en el Obispo Ceniza. El jugador pertenece al Círculo y desciende para cerrar lo que se abrió.

- Introducción al empezar partida.
- Una página de diario por planta (8 escritas). Las encontradas pasan a la **Crónica**, que se conserva entre partidas y no vuelve a generarse.
- Jefe de la planta 5: Aurel, el Obispo Ceniza.

## Progresión

- **Experiencia y niveles**: `xpToNext(n) = 50·n^1,4`. Al subir de nivel se restauran vida y maná.
- **Talentos**: al subir de nivel se elige 1 de 3 (13 talentos con rangos, `src/core/progression.ts`). Las opciones son deterministas por partida y nivel: recargar no da otras.
- **Pociones**: vida (45 %) y maná (60 %), máximo 5 de cada. Caen de enemigos (12 % y 10 %) y el jefe deja una de cada.
- **Resistencias**: cada enemigo recibe más o menos daño según la escuela. Obligan a alternar hechizos.

## Zonas

| Plantas | Zona |
|---|---|
| 1-4 | Catacumbas de San Ilmar |
| 5 | La nave hundida (jefe) |
| 6-9 | Criptas anegadas |
| 10+ | El pozo de la estrella |

Cada quinta planta es de jefe: arena de 11×11 con la escalera sellada hasta derrotarlo.

## Controles

**Táctil**: mitad izquierda = joystick dinámico (aparece donde tocas). Mitad derecha = arrastrar para girar. Botones de hechizo a la derecha; mantener pulsado repite el lanzamiento. Pociones en el hueco libre del grupo de botones. Autoapuntado amplio (±0,38 rad).

**PC**: WASD mover, ratón girar (clic para capturar el puntero), Q/E o flechas también giran. Clic izquierdo = fuego, clic derecho = rayo, Espacio/F/rueda = escarcha, 1-2-3 = hechizos, R/4 = poción de vida, T/5 = poción de maná, M = minimapa. P o Esc = pausa. Autoapuntado leve (±0,12 rad).

**Opciones**: sensibilidad, volumen, calidad (180/240/360 px de alto interno), vibración y minimapa.

No hay mirada vertical (como en Doom): simplifica el control táctil y el apuntado.

## Hechizos del vertical slice

Valores en `src/core/spells.ts`.

| Hechizo | Rol | Coste | Enfriamiento | Notas |
|---|---|---|---|---|
| Bola de fuego | Daño en área a distancia | 18 | 0,6 s | Proyectil; explota al impactar (radio 1,6, 50 % de daño en el borde) |
| Nova de escarcha | Defensa / control | 22 | 3 s | Alrededor del jugador, radio 3,2; ralentiza al 40 % durante 3 s |
| Cadena de rayos | Daño instantáneo a grupos | 25 | 1,2 s | Requiere objetivo; salta hasta 3 veces (−25 % por salto). Sin objetivo no gasta maná |

Maná 100, regenera 7/s. Vida 100.

## Enemigos

Valores en `src/core/entities.ts` (bestiario) y comportamientos en `src/core/ai.ts`. Escalan con la planta (+15 % vida y +10 % daño por planta).

| Enemigo | Desde | Comportamiento | Resistencias (daño recibido) |
|---|---|---|---|
| Esqueleto | 1 | Cuerpo a cuerpo; persigue aunque no te vea | — |
| Cultista | 1 | A distancia; mantiene ~5 casillas | — |
| Necrófago | 2 | Muy rápido y débil; en grupos de 3-4 | Escarcha ×1,5 |
| Espectro | 3 | Se teletransporta alrededor del jugador y dispara | Escarcha ×0,3 (sin ralentización), rayo ×1,4 |
| Diablillo ígneo | 3 | A distancia, rápido, en grupos | Fuego ×0,2, escarcha ×1,5 |
| Abominación | 4 | Tanque lento; carga con aviso (se tiñe de rojo 0,7 s) que se puede esquivar; la nova la retrasa | Rayo ×0,6, fuego ×1,2 |
| **Aurel, el Obispo Ceniza** | 5 | Jefe: abanico de brasas, invoca esqueletos; fase 2 al 50 % (más proyectiles, invoca necrófagos) | Fuego ×0,5, inmune a ralentización |

## Mazmorra

Salas rectangulares unidas por pasillos de 2 casillas (cómodos en táctil) con bucles para poder esquivar. La escalera está en la sala más alejada del inicio. Cada planta se genera de forma determinista a partir de la semilla de la partida.

## Estética

- Render interno a 240 px de alto, escalado con píxeles nítidos.
- Escenario 3D simple; enemigos y efectos como sprites 2D.
- Pixel art definido como texto en `src/render/pixelart.ts`: se puede editar o sustituir por PNG.
- Antorcha cálida en el jugador, niebla negra y luz roja en la escalera.

## Hoja de ruta

| Fase | Contenido | Estado |
|---|---|---|
| 1 · Vertical slice | Movimiento, 3 hechizos, 2 enemigos, mazmorra procedural, HUD, guardado por planta, sonido sintetizado | **Hecho (v0.1)** |
| 2a · Profundidad | Historia y Crónica, niveles y talentos, pociones, 4 enemigos nuevos, jefe, zonas, minimapa, menú con opciones | **Hecho (v0.2)** |
| 2b · Botín | Objetos con afijos (anillos, amuletos), inventario, oro | Siguiente |
| 2c · Pueblo | Brumavalle como zona segura con tienda y PNJ que hilan la historia | Pendiente |
| 1b · Pulido | Pruebas en móviles reales, equilibrado, PWA offline | Continuo |
| 3 · Contenido | Clases nuevas, más enemigos, jefes, temas de planta | Pendiente |
| 4 · Publicación | Capacitor (Android/iOS), Tauri (Steam), rendimiento en dispositivos reales | Pendiente |

## Preguntas abiertas

- Número total de plantas y jefes.
- Cómo se eligen y desbloquean las clases.
- Arte definitivo: ¿lo produce el director (perfil de diseño gráfico) o se compran packs?
- Música: Suno o licencia.
