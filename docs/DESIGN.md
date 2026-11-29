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

## Controles

**Táctil**: mitad izquierda = joystick dinámico (aparece donde tocas). Mitad derecha = arrastrar para girar. Botones de hechizo a la derecha; mantener pulsado repite el lanzamiento. Autoapuntado amplio (±0,38 rad).

**PC**: WASD mover, ratón girar (clic para capturar el puntero), Q/E o flechas también giran. Clic izquierdo = fuego, clic derecho = rayo, Espacio/F/rueda = escarcha, 1-2-3 = hechizos. P o Esc = pausa. Autoapuntado leve (±0,12 rad).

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

Valores en `src/core/entities.ts`. Escalan con la planta (+15 % vida y +10 % daño por planta).

| Enemigo | Comportamiento |
|---|---|
| Esqueleto | Cuerpo a cuerpo; persigue (campo de distancias si no te ve) |
| Cultista | A distancia; mantiene ~5 casillas y dispara proyectiles lentos esquivables |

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
| 1b · Pulido del slice | Pruebas en móviles reales, ajuste de sensibilidad y equilibrado, PWA offline | Siguiente |
| 2 · Núcleo ARPG | Experiencia y niveles, botín con afijos, inventario, pociones, pueblo con tienda | Pendiente |
| 3 · Contenido | Clases nuevas, más enemigos, jefes, temas de planta | Pendiente |
| 4 · Publicación | Capacitor (Android/iOS), Tauri (Steam), rendimiento en dispositivos reales | Pendiente |

## Preguntas abiertas

- Número total de plantas y jefes.
- Cómo se eligen y desbloquean las clases.
- Arte definitivo: ¿lo produce el director (perfil de diseño gráfico) o se compran packs?
- Música: Suno o licencia.
