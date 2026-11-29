/**
 * Sprites en pixel art definidos como texto: cada carácter es un píxel y su color
 * sale de la paleta. '.' es transparente. Pensado para editarse a mano o
 * sustituirse más adelante por PNG sin tocar el resto del código.
 */
export type Palette = Record<string, string>;

export interface PixelArt {
  palette: Palette;
  rows: string[];
}

export const SPRITE_W = 16;
export const SPRITE_H = 24;

export function drawPixelArt(art: PixelArt, width = SPRITE_W, height = SPRITE_H): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D no disponible');
  // Las filas se alinean abajo: los sprites "pisan" el suelo.
  const offsetY = height - art.rows.length;
  art.rows.forEach((row, y) => {
    for (let x = 0; x < row.length && x < width; x++) {
      const color = art.palette[row[x]!];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y + offsetY, 1, 1);
    }
  });
  return canvas;
}

const BONE: Palette = { W: '#d8d0b8', G: '#8f8670', K: '#1a1410', R: '#ff3a1a' };
const ROBE: Palette = { H: '#4a0d12', h: '#7a1820', D: '#120808', Y: '#ffd23a', S: '#c9b59a', P: '#c060ff' };

export const ART = {
  skeleton: {
    palette: BONE,
    rows: [
      '......WWWW......',
      '.....WWWWWW.....',
      '.....WRWWRW.....',
      '.....WWWWWW.....',
      '......WKKW......',
      '.......WW.......',
      '....GWWWWWWG....',
      '...W.WGWWGW.W...',
      '...W.WWWWWW.W...',
      '...W.WGWWGW.W...',
      '..W..WWWWWW..W..',
      '..W...GWWG...W..',
      '..W....WW....W..',
      '.......WW.......',
      '......WWWW......',
      '.....WG..GW.....',
      '.....W....W.....',
      '.....W....W.....',
      '.....G....G.....',
      '.....W....W.....',
      '.....W....W.....',
      '.....W....W.....',
      '....WW....WW....',
      '....WW....WW....',
    ],
  },
  skeletonAttack: {
    palette: BONE,
    rows: [
      '.W....WWWW....W.',
      '.W...WWWWWW...W.',
      '..W..WRWWRW..W..',
      '..W..WWWWWW..W..',
      '...W..WKKW..W...',
      '...W...WW...W...',
      '....GWWWWWWG....',
      '.....WGWWGW.....',
      '.....WWWWWW.....',
      '.....WGWWGW.....',
      '.....WWWWWW.....',
      '......GWWG......',
      '.......WW.......',
      '.......WW.......',
      '......WWWW......',
      '.....WG..GW.....',
      '.....W....W.....',
      '....W......W....',
      '....G......G....',
      '....W......W....',
      '....W......W....',
      '....W......W....',
      '...WW......WW...',
      '...WW......WW...',
    ],
  },
  skeletonDead: {
    palette: BONE,
    rows: [
      '...W.WW..W.W....',
      '..WWGWWWWGW.WW..',
      '.WRWW.GWWWWGWW..',
      'WWWWWWWWWWWWWWWW',
    ],
  },
  cultist: {
    palette: ROBE,
    rows: [
      '......HHHH......',
      '.....HHHHHH.....',
      '....HHDDDDHH....',
      '....HDYDDYDH....',
      '....HDDDDDDH....',
      '....HHDDDDHH....',
      '...HHHHHHHHHH...',
      '..HhhhhhhhhhhH..',
      '..HhhHhhhhHhhH..',
      '.SHhhHhhhhHhhHS.',
      '.S.hhhhhhhhhh.S.',
      '...hhhhhhhhhh...',
      '...hhhHhhHhhh...',
      '...hhhhhhhhhh...',
      '..hhhhhhhhhhhh..',
      '..hhhhHhhHhhhh..',
      '..hhhhhhhhhhhh..',
      '.hhhhhhhhhhhhhh.',
      '.hhhhhhhhhhhhhh.',
      '.hhhhhHhhHhhhhh.',
      '.hhhhhhhhhhhhhh.',
      'hhhhhhhhhhhhhhhh',
      'hhhhhhhhhhhhhhhh',
      '.DD..........DD.',
    ],
  },
  cultistAttack: {
    palette: ROBE,
    rows: [
      '.P....HHHH....P.',
      'PPP..HHHHHH..PPP',
      '.S..HHDDDDHH..S.',
      '.S..HDYDDYDH..S.',
      '.S..HDDDDDDH..S.',
      '.SH.HHDDDDHH.HS.',
      '..HHHHHHHHHHHH..',
      '..HhhhhhhhhhhH..',
      '...hhHhhhhHhh...',
      '...hhHhhhhHhh...',
      '...hhhhhhhhhh...',
      '...hhhhhhhhhh...',
      '...hhhHhhHhhh...',
      '...hhhhhhhhhh...',
      '..hhhhhhhhhhhh..',
      '..hhhhHhhHhhhh..',
      '..hhhhhhhhhhhh..',
      '.hhhhhhhhhhhhhh.',
      '.hhhhhhhhhhhhhh.',
      '.hhhhhHhhHhhhhh.',
      '.hhhhhhhhhhhhhh.',
      'hhhhhhhhhhhhhhhh',
      'hhhhhhhhhhhhhhhh',
      '.DD..........DD.',
    ],
  },
  cultistDead: {
    palette: ROBE,
    rows: [
      '.....HHHH.......',
      '..hhhHDYDHhhh...',
      '.hhhhhhhhhhhhhh.',
      'hhhhhhhhhhhhhhhh',
    ],
  },
} satisfies Record<string, PixelArt>;
