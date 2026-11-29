/**
 * Historia de Hexfall. Textos originales; la ambientación es propia.
 * Cada planta guarda una página (índice = planta − 1). Las plantas sin página no la generan.
 */
export interface LorePage {
  id: string;
  title: string;
  body: string;
}

export const INTRO = {
  title: 'Brumavalle',
  paragraphs: [
    'Hace cuarenta inviernos, la catedral de San Ilmar se hundió en una sola noche. No hubo terremoto ni incendio: la tierra se abrió con un suspiro y se tragó la nave, el campanario y a toda la congregación de la vigilia.',
    'Brumavalle levantó sus casas sobre los escombros y aprendió a no preguntar. Hasta este otoño, cuando los pozos empezaron a oler a ceniza y los muertos del cementerio amanecieron con las uñas llenas de tierra.',
    'El Círculo te ha enviado a ti, la última de sus manos que aún sabe conjurar. Bajo el altar hundido duerme algo que el obispo Aurel quiso encadenar. Algo que, según los viejos, cayó del cielo.',
    'Desciende. Averigua qué rompió el sello. Y si puedes, ciérralo.',
  ],
};

export const LORE: LorePage[] = [
  {
    id: 'sacristan-1',
    title: 'Diario del sacristán Odo, I',
    body: 'Su Ilustrísima ha mandado tapiar la cripta norte. Dice que la piedra que trajeron los pastores debe descansar donde no la alcance la luz. Yo la vi antes de que la envolvieran: negra como el carbón y caliente al tacto, aunque llevaba tres días en la nieve.',
  },
  {
    id: 'sacristan-2',
    title: 'Diario del sacristán Odo, II',
    body: 'Por las noches se oye un zumbido bajo el coro, como un enjambre muy lejano. El obispo Aurel ya no duerme. Lo encontré rezando de cara a la pared con las manos quemadas. Me sonrió y me dijo que la estrella le hablaba en la lengua de antes de los nombres.',
  },
  {
    id: 'novice-1',
    title: 'Carta de una novicia',
    body: 'Madre: no vengas a la vigilia. Han traído cadenas nuevas y cuarenta cirios negros. El obispo dice que esta noche la congregación entera sostendrá el sello con sus oraciones. Nadie ha preguntado qué pasa si alguien deja de rezar.',
  },
  {
    id: 'mason',
    title: 'Marca de cantero',
    body: 'Grabado torpemente en un sillar: «Nos mandaron cavar hacia abajo, siempre hacia abajo. Cada piso que abrimos está más caliente. Hoy Berengar oyó su nombre en la roca y siguió cavando con las manos hasta que ya no tuvo manos».',
  },
  {
    id: 'aurel',
    title: 'Sermón inacabado de Aurel',
    body: '«El sello no se sostiene con oraciones, hermanos. Se sostiene con lo que somos. Si he de convertirme en ceniza para que la estrella no despierte, ardamos juntos y que nuestra ceniza sea la cerradura». La última línea está escrita encima, con otra tinta: «Mentí. La estrella me prometió no morir».',
  },
  {
    id: 'circle-1',
    title: 'Informe del Círculo',
    body: 'El primer enviado del Círculo, Matthias Grell, alcanzó el quinto nivel hace veinte años. Sus notas describen al obispo como «una vela que no se consume». Las últimas páginas solo repiten un dibujo: una estrella con un ojo cerrado. El ojo está cada vez más abierto.',
  },
  {
    id: 'drowned',
    title: 'Inscripción en el agua',
    body: 'En las criptas anegadas alguien ha rayado la pared, por encima del nivel del agua: «La estrella no cayó. La empujaron. Y quien la empujó todavía la busca».',
  },
  {
    id: 'grell',
    title: 'Última nota de Matthias Grell',
    body: 'Si lees esto, ya has visto lo que fue Aurel. No lo culpes del todo. La cosa del fondo no necesita sirvientes: necesita puertas. Cada criatura que matas aquí abajo es una puerta que se cierra. Sigue cerrándolas. No dejes que te convierta en la siguiente.',
  },
];

export function loreForDepth(depth: number): LorePage | null {
  return LORE[depth - 1] ?? null;
}

export function loreById(id: string): LorePage | null {
  return LORE.find((l) => l.id === id) ?? null;
}

/** Zonas visuales por profundidad. */
export interface Biome {
  id: 'catacombs' | 'cathedral' | 'drowned' | 'abyss';
  name: string;
  /** Tinte de muros y suelo (multiplicador RGB). */
  tint: [number, number, number];
  fog: number;
  ambient: number;
}

export const BIOMES: Record<Biome['id'], Biome> = {
  catacombs: { id: 'catacombs', name: 'Catacumbas de San Ilmar', tint: [1, 1, 1], fog: 0x000000, ambient: 0x6a5a70 },
  cathedral: { id: 'cathedral', name: 'La nave hundida', tint: [1.15, 0.85, 0.8], fog: 0x0a0202, ambient: 0x7a4a4a },
  drowned: { id: 'drowned', name: 'Criptas anegadas', tint: [0.75, 0.95, 0.95], fog: 0x010607, ambient: 0x4a6a70 },
  abyss: { id: 'abyss', name: 'El pozo de la estrella', tint: [1.2, 0.7, 0.55], fog: 0x080100, ambient: 0x803a20 },
};

export function biomeForDepth(depth: number): Biome {
  if (depth === 5) return BIOMES.cathedral;
  if (depth <= 4) return BIOMES.catacombs;
  if (depth <= 9) return BIOMES.drowned;
  return BIOMES.abyss;
}
