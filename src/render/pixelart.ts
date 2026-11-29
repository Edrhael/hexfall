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

/** Dimensiones de un sprite: ancho de la fila más larga y número de filas. */
export function artSize(art: PixelArt): [number, number] {
  return [Math.max(...art.rows.map((r) => r.length)), art.rows.length];
}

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

const GHOUL: Palette = { g: '#7d8a6a', d: '#3d4434', R: '#ff2a1a', w: '#d8d0b8', K: '#120d0a' };
const WRAITH: Palette = { b: '#8fb8ff', B: '#4a6ad0', W: '#ffffff', K: '#0a0a20' };
const IMP: Palette = { r: '#c0301a', R: '#701808', Y: '#ffe040', H: '#2a1a10', K: '#200806', F: '#ffa030' };
const FLESH: Palette = { f: '#b08070', F: '#704840', s: '#2a1a14', E: '#ffe060', w: '#e0d0c0', r: '#7a1a14' };
const BISHOP: Palette = { W: '#d8cfb8', G: '#c8a030', A: '#5a5450', K: '#1a1210', E: '#ff7020', S: '#6a4a2a', O: '#ffa030', R: '#8a1a14' };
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
  ghoul: {
    palette: GHOUL,
    rows: [
      '................',
      '.....gggg.......',
      '....gRggRg......',
      '....gggggg......',
      '.....gwwg.......',
      '..gggggggggg....',
      '.g.gggdggggg.g..',
      'g..ggggggdgg..g.',
      'g...gggggggg..g.',
      '.g..ggdggggg.g..',
      '....gggggggg....',
      '....gg....gg....',
      '...gg......gg...',
      '...g........g...',
      '..gg........gg..',
      '.ggg........ggg.',
    ],
  },
  ghoulAttack: {
    palette: GHOUL,
    rows: [
      '................',
      '......gggg......',
      'g....gRggRg....g',
      '.g...gggggg...g.',
      '..g...gwwwg..g..',
      '...gggggggggg...',
      '....ggdgggggg...',
      '....ggggggdgg...',
      '....gggggggg....',
      '....ggdggggg....',
      '....gggggggg....',
      '....gg....gg....',
      '...gg......gg...',
      '...g........g...',
      '..gg........gg..',
      '.ggg........ggg.',
    ],
  },
  ghoulDead: {
    palette: GHOUL,
    rows: ['....gRgg........', '..ggggggdggg.g..', '.ggdgggggggggggg'],
  },
  wraith: {
    palette: WRAITH,
    rows: [
      '.....bbbbbb.....',
      '....bbbbbbbb....',
      '...bbKKbbKKbb...',
      '...bbKWbbWKbb...',
      '...bbbbbbbbbb...',
      '...bbbbKKbbbb...',
      '....bbbbbbbb....',
      '..bbbbbbbbbbbb..',
      '.bbBbbbbbbbbBbb.',
      'bb.BbbbbbbbbB.bb',
      'b..BbbbbbbbbB..b',
      '...BbbbbbbbbB...',
      '...bbbbbbbbbb...',
      '...bBbbbbbbBb...',
      '....bbbbbbbb....',
      '....bBbbbbBb....',
      '.....bbbbbb.....',
      '.....bBbbBb.....',
      '......bbbb......',
      '......bBBb......',
      '.......bb.......',
      '.......bB.......',
      '........b.......',
      '........b.......',
    ],
  },
  wraithAttack: {
    palette: WRAITH,
    rows: [
      'b....bbbbbb....b',
      'bb..bbbbbbbb..bb',
      '.b.bbKKbbKKbb.b.',
      '.bbbbKWbbWKbbbb.',
      '..bbbbbbbbbbbb..',
      '...bbbKKKKbbb...',
      '....bbbbbbbb....',
      '....bbbbbbbb....',
      '...bBbbbbbbBb...',
      '...BbbbbbbbbB...',
      '...BbbbbbbbbB...',
      '...BbbbbbbbbB...',
      '...bbbbbbbbbb...',
      '...bBbbbbbbBb...',
      '....bbbbbbbb....',
      '....bBbbbbBb....',
      '.....bbbbbb.....',
      '.....bBbbBb.....',
      '......bbbb......',
      '......bBBb......',
      '.......bb.......',
      '.......bB.......',
      '........b.......',
      '........b.......',
    ],
  },
  wraithDead: {
    palette: WRAITH,
    rows: ['......b..b......', '...b..bBBb..b...', '.b..bbbbbbbb..b.'],
  },
  imp: {
    palette: IMP,
    rows: [
      '..H........H..',
      '..HH......HH..',
      '...rrrrrrrr...',
      '..rrYrrrrYrr..',
      '..rrrrrrrrrr..',
      '...rrKKKKrr...',
      '....rrrrrr....',
      '..rrrrrrrrrr..',
      '.r.rrRrrRrr.r.',
      'r..rrrrrrrr..r',
      'F..rrrrrrrr...',
      '...rr....rr...',
      '...rr....rr...',
      '..rr......rr..',
      '..R........R..',
      '.RR........RR.',
    ],
  },
  impAttack: {
    palette: IMP,
    rows: [
      'F.H........H.F',
      'FFHH......HHFF',
      'r..rrrrrrrr..r',
      'r.rrYrrrrYrr.r',
      '.rrrrrrrrrrrr.',
      '...rrKKKKrr...',
      '....rrrrrr....',
      '...rrrrrrrr...',
      '...rrRrrRrr...',
      '...rrrrrrrr...',
      '...rrrrrrrr...',
      '...rr....rr...',
      '...rr....rr...',
      '..rr......rr..',
      '..R........R..',
      '.RR........RR.',
    ],
  },
  impDead: {
    palette: IMP,
    rows: ['..H.rrYr..H...', '.rrrrrrrrrrRR.'],
  },
  brute: {
    palette: FLESH,
    rows: [
      '.......ffffff.......',
      '......ffEffEff......',
      '......ffffffff......',
      '.......fsssff.......',
      '....ffffffffffff....',
      '..ffffffffffffffff..',
      '.fffFffsfffffsfFfff.',
      'fffFfffsfffffsffFfff',
      'fffFffffsssssffffFff',
      'ffFfffffffffffffFfff',
      'ffFffffffFfffffffFff',
      'fFFffffffFfffffffFFf',
      'fF.ffffffrrrffffff.F',
      'wF.ffFffrrrrrffFff.F',
      'ww.ffFfffrrrfffFff.w',
      'ww.ffffffffffffffff.',
      '...fffffffffffffff..',
      '...ffffffsffffffff..',
      '...fffffsssfffffff..',
      '....ffffffffffffff..',
      '....ffff....ffff....',
      '....ffff....ffff....',
      '....fFff....ffFf....',
      '....ffff....ffff....',
      '...fffff....fffff...',
      '..FFFFFF....FFFFFF..',
    ],
  },
  bruteDead: {
    palette: FLESH,
    rows: ['........ffEff.......', '...ffffffsssffffff..', '.ffFfffrrrrrfffFfff.', 'wwffffffffffffffffww'],
  },
  bishop: {
    palette: BISHOP,
    rows: [
      '..........GG............',
      '.........GWWG...........',
      '........GWWWWG......O...',
      '........GWGGWG.....OOO..',
      '........GWWWWG......O...',
      '........GGGGGG......S...',
      '........KKKKKK......S...',
      '........KEKKEK......S...',
      '........KKKKKK......S...',
      '.........KAAK.......S...',
      '......WWWGGGGWWW....S...',
      '.....WWWWWGGWWWWW...S...',
      '....WWAWWWGGWWWAWWKKS...',
      '...WWAWWWWGGWWWWAWWKS...',
      '..KKWWWWWWGGWWWWWW..S...',
      '..KK.WWWWWGGWWWWW...S...',
      '.....WWWWWGGWWWWW...S...',
      '.....WWWWRGGRWWWW...S...',
      '.....WWWWWGGWWWWW...S...',
      '....WWWWWWGGWWWWWW..S...',
      '....WWWWWWGGWWWWWW..S...',
      '....WWWAWWGGWWAWWW..S...',
      '...WWWWWWWGGWWWWWWW.S...',
      '...WWWWWWWGGWWWWWWW.S...',
      '...WWAWWWWGGWWWWAWW.S...',
      '..WWWWWWWWGGWWWWWWWWS...',
      '..WWWWWWWWGGWWWWWWWWS...',
      '..WAWWWWWWGGWWWWWWAWS...',
      '.WWWWWWWWWGGWWWWWWWWW...',
      '.WWWWWWWWWGGWWWWWWWWW...',
      '.AAAAAAAAAAAAAAAAAAAA...',
      '..AA.AA.AA.AA.AA.AA.....',
    ],
  },
  potionHealth: {
    palette: { G: '#c8c0b0', K: '#2a1a14', R: '#d0201a', r: '#8a1010', W: '#ffd0c0' },
    rows: ['...KK...', '...GG...', '...GG...', '..GGGG..', '.GRRRRG.', 'GRWRRRRG', 'GRRRRRrG', 'GRRRRrrG', '.GrrrrG.', '..GGGG..'],
  },
  potionMana: {
    palette: { G: '#c8c0b0', K: '#2a1a14', B: '#2a5ae0', b: '#1a2a8a', W: '#d0e0ff' },
    rows: ['...KK...', '...GG...', '...GG...', '..GGGG..', '.GBBBBG.', 'GBWBBBBG', 'GBBBBBbG', 'GBBBBbbG', '.GbbbbG.', '..GGGG..'],
  },
  lorePage: {
    palette: { P: '#e8d8a8', p: '#b8a070', I: '#4a3020', R: '#a01a14' },
    rows: ['.PPPPPP.', 'PPPPPPPp', 'PIIPIIPp', 'PPPPPPPp', 'PIPIIIPp', 'PPPPPPPp', 'PIIIPIPp', 'PPPPPPPp', 'PPPPRRPp', '.ppppppp'],
  },
  bishopDead: {
    palette: BISHOP,
    rows: [
      '.........GWWG...........',
      '......AAAKEKAAAA........',
      '...AAWAWWWGGWWWAWAAA.S..',
      '.AAAAAAAAAAAAAAAAAAAAASO',
    ],
  },
} satisfies Record<string, PixelArt>;
