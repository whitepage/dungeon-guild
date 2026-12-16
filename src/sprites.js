// Every sprite is drawn in code: string rows, one char per pixel, painted through a palette.
// '.' is transparent. Sprites are cached per palette as small canvases and blitted.

const cache = new Map()

/** A sprite painted with `pal` (char -> css color), cached. `flash` paints every pixel one color. */
export function art(name, rows, pal, flash = null) {
  const key = `${name}|${flash ?? ''}|${Object.entries(pal).join(',')}`
  let c = cache.get(key)
  if (c) return c
  const h = rows.length
  const w = Math.max(...rows.map((r) => r.length))
  c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x]
      if (ch === '.' || ch === ' ') continue
      const color = flash ?? pal[ch]
      if (!color) continue
      g.fillStyle = color
      g.fillRect(x, y, 1, 1)
    }
  }
  cache.set(key, c)
  return c
}

/** Blit a cached sprite at integer coordinates, optionally mirrored. */
export function blit(ctx, img, x, y, { flip = false, alpha = 1 } = {}) {
  x = Math.round(x)
  y = Math.round(y)
  if (alpha !== 1) ctx.globalAlpha = alpha
  if (flip) {
    ctx.save()
    ctx.translate(x + img.width, y)
    ctx.scale(-1, 1)
    ctx.drawImage(img, 0, 0)
    ctx.restore()
  } else {
    ctx.drawImage(img, x, y)
  }
  if (alpha !== 1) ctx.globalAlpha = 1
}

export const px = (ctx, color, x, y, w = 1, h = 1) => {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), w, h)
}

// ---- heroes ---------------------------------------------------------------------------------
// 16x16, facing right. H hair/helmet, h its shade, S skin, E eye, A tunic/armor, a its shade,
// C cape, B belt, L legs, F boots.

export const HERO_TOP = [
  '.....HHHHH......',
  '....HHHHHHH.....',
  '....HhHHHHHH....',
  '....hSSSSSSH....',
  '....SSSSESES....',
  '.....SSSSSS.....',
  '......SSSS......',
  '....CAAAAAA.....',
  '...CAAAaAAAA....',
  '...CAAAaAAAAS...',
  '...CSAAaAAAA....',
  '...C.BBBBBB.....',
  '....AAaAAaA.....'
]
export const HERO_STAND = [...HERO_TOP, '.....LL..LL.....', '.....LL..LL.....', '.....FF..FFF....']
export const HERO_STEP = [...HERO_TOP, '....LL....LL....', '....LL....LL....', '...FF.....FFF...']
export const HERO_SIT = [...HERO_TOP.slice(0, 12), '....AAaAAaAAA...', '....LLLLLLLLFF..']
/** Arms up: the victory pose. */
export const HERO_CHEER = [
  '...S.HHHHH..S...',
  '...SHHHHHHH.S...',
  '...AHhHHHHHHA...',
  '...AhSSSSSSHA...',
  '....SSSSESES....',
  '.....SSSSSS.....',
  '......SSSS......',
  '....CAAAAAA.....',
  '...CAAAaAAAA....',
  '...CAAAaAAAA....',
  '...CAAAaAAAA....',
  '...C.BBBBBB.....',
  '....AAaAAaA.....',
  '.....LL..LL.....',
  '.....LL..LL.....',
  '.....FF..FFF....'
]

export const CLASSES = [
  {
    id: 'knight', ko: '기사', en: 'Knight', speed: 14, ranged: false,
    pal: { H: '#c9ced8', h: '#8b919e', A: '#4a6fc4', a: '#33509a', C: '#b8363a', B: '#6b4a2a', L: '#3a3f55', F: '#5a3a22', E: '#1d1b26' }
  },
  {
    id: 'mage', ko: '마법사', en: 'Mage', speed: 18, ranged: 'fire',
    pal: { H: '#6a3fb5', h: '#4a2a85', A: '#7d4fd0', a: '#5a35a0', C: '#2e2457', B: '#d6a93a', L: '#3a2d5c', F: '#2a2140', E: '#1d1b26' }
  },
  {
    id: 'archer', ko: '궁수', en: 'Archer', speed: 16, ranged: 'arrow',
    pal: { H: '#3f8a3a', h: '#2a6227', A: '#5aa04a', a: '#3f7a35', C: '#2f5a2a', B: '#7a5530', L: '#6b5236', F: '#4a3420', E: '#1d1b26' }
  },
  {
    id: 'rogue', ko: '도적', en: 'Rogue', speed: 9, ranged: false,
    pal: { H: '#3a3346', h: '#25212e', A: '#4d465c', a: '#363042', C: '#7a2a3a', B: '#a07a3a', L: '#2c2836', F: '#1f1b26', E: '#e04050' }
  },
  {
    id: 'cleric', ko: '성직자', en: 'Cleric', speed: 16, ranged: 'holy',
    pal: { H: '#f0e2b8', h: '#c9b98a', A: '#f4f0e6', a: '#c9bfa5', C: '#d4a73a', B: '#d4a73a', L: '#b8ae96', F: '#7a6a4a', E: '#1d1b26' }
  }
]
export const SKINS = ['#f2c79a', '#e0a878', '#b87a4a', '#ffdcb8', '#8a5a36']

// ---- monsters -------------------------------------------------------------------------------
// 16x16, facing left (toward the hero).

export const MONSTERS = {
  orc: {
    ko: '오크', en: 'Orc', hp: [5, 8],
    rows: [
      '................',
      '......GGGGG.....',
      '.....GGGGGGG....',
      '.....GRGGRGGG...',
      '.....GGGGGGGG...',
      '.....GWGGGWGG...',
      '......GGGGGG....',
      '....BBBBBBBBB...',
      '...GBBBbBBBBBG..',
      '...GBBBbBBBBBG..',
      '...G.BBBBBBB.G..',
      '.....KKKKKKK....',
      '.....PPP.PPP....',
      '.....PPP.PPP....',
      '....FFF..FFF....',
      '................'
    ],
    pal: { G: '#5f9e3a', R: '#e8302a', W: '#f4f0dc', B: '#7a5532', b: '#5a3d22', K: '#3a2a1a', P: '#4a3a2a', F: '#2a2018' },
    weapon: 'axe'
  },
  goblin: {
    ko: '고블린', en: 'Goblin', hp: [3, 5],
    rows: [
      '................',
      '................',
      '................',
      '...G..GGGG..G...',
      '...GGGGGGGGGG...',
      '.....GYGGYG.....',
      '.....GGGGGG.....',
      '......GWWG......',
      '.....RRRRRR.....',
      '....GRRrRRRG....',
      '....GRRrRRRG....',
      '.....KKKKKK.....',
      '.....PP..PP.....',
      '.....PP..PP.....',
      '....FF...FF.....',
      '................'
    ],
    pal: { G: '#9ab83a', Y: '#ffe040', W: '#f4f0dc', R: '#8a3a3a', r: '#6a2a2a', K: '#3a2a1a', P: '#5a4a32', F: '#2a2018' },
    weapon: 'club'
  },
  skeleton: {
    ko: '스켈레톤', en: 'Skeleton', hp: [4, 7],
    rows: [
      '................',
      '......WWWWW.....',
      '.....WWWWWWW....',
      '.....WKKWKKW....',
      '.....WKrWKrW....',
      '.....WWWWWWW....',
      '......WKWKW.....',
      '.......WWW......',
      '....W.WWWWW.W...',
      '....W..W.W..W...',
      '....W.WWWWW.W...',
      '.......W.W......',
      '......WWWWW.....',
      '......W...W.....',
      '......W...W.....',
      '.....WW...WW....'
    ],
    pal: { W: '#e8e4d4', K: '#2a2430', r: '#ff3a3a' },
    weapon: 'rusty'
  },
  slime: {
    ko: '슬라임', en: 'Slime', hp: [3, 5],
    rows: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '.......SSSS.....',
      '.....SSSSSSSS...',
      '....SSlSSSSSSS..',
      '...SSllSSSSSSSS.',
      '...SSKSSSKSSSSS.',
      '...SSSSSSSSSSSS.',
      '...sSSSSSSSSSSs.',
      '....ssssssssss..'
    ],
    pal: { S: '#4ac0e8', s: '#2a8ab8', l: '#c8f0ff', K: '#1a2a40' },
    weapon: null
  },
  bat: {
    ko: '박쥐', en: 'Bat', hp: [2, 4], fly: true,
    rows: [
      '................',
      '................',
      '..B..........B..',
      '..BB..B..B..BB..',
      '..BBBBBBBBBBBB..',
      '...BBBRBBRBBB...',
      '....BBBBBBBB....',
      '.....B.BB.B.....'
    ],
    pal: { B: '#5a3a7a', R: '#ff4060' },
    weapon: null
  }
}
export const BAT_UP = [
  '..B..........B..',
  '..BB........BB..',
  '...BB.B..B.BB...',
  '....BBBBBBBB....',
  '.....BRBBRB.....',
  '......BBBB......',
  '.......BB.......',
  '................'
]

/** The skeleton king: what stands over a blocked hero. Drawn at 2x. */
export const KING = {
  rows: [
    '....Y.Y.Y.....',
    '....YYYYY.....',
    '...WWWWWWW....',
    '...WKKWKKW....',
    '...WKrWKrW....',
    '...WWWWWWW....',
    '....WKWKW.....',
    '..PPPWWWPPP...',
    '.PPPWWWWWPPP..',
    '.PP.W.W.W.PP..',
    '.PP.WWWWW.PP..',
    '.PP..W.W..PP..',
    '..P.WWWWW.P...',
    '....W...W.....',
    '....W...W.....',
    '...WW...WW....'
  ],
  pal: { Y: '#ffd040', W: '#d8d4c4', K: '#1a1420', r: '#ff2a2a', P: '#4a2a6a' }
}

export const CHEST_SHUT = [
  '.BBBBBBBBBB.',
  'BbbbbbbbbbbB',
  'BbbbbYYbbbbB',
  'KKKKKYYKKKKK',
  'BbbbbbbbbbbB',
  'BbbbbbbbbbbB',
  'BBBBBBBBBBBB'
]
export const CHEST_OPEN = [
  '.BBBBBBBBBB.',
  'B..........B',
  'BGGGGGGGGGGB',
  'KKKKKYYKKKKK',
  'BbbbbbbbbbbB',
  'BbbbbbbbbbbB',
  'BBBBBBBBBBBB'
]
export const CHEST_PAL = { B: '#6a4020', b: '#a8702e', Y: '#ffd040', K: '#3a2410', G: '#ffe680' }

export const TENT = [
  '......T.......',
  '.....TTt......',
  '....TTTtt.....',
  '...TTTTttt....',
  '..TTTTKtttt...',
  '.TTTTKKKtttt..',
  'TTTTTKKKttttt.'
]
export const TENT_PAL = { T: '#c8603a', t: '#9a4428', K: '#2a1a14' }

export const CROWN = ['Y.Y.Y', 'YYYYY']
export const CROWN_PAL = { Y: '#ffd040' }

// ---- 3x5 pixel font -------------------------------------------------------------------------
const GLYPHS = {
  0: ['###', '#.#', '#.#', '#.#', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '.##', '..#', '###'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  '-': ['...', '...', '###', '...', '...'],
  '!': ['.#.', '.#.', '.#.', '...', '.#.'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  L: ['#..', '#..', '#..', '#..', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  E: ['###', '#..', '##.', '#..', '###'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  N: ['##.', '#.#', '#.#', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  '.': ['...', '...', '...', '...', '.#.'],
  ' ': ['...', '...', '...', '...', '...']
}

/** Pixel text with a dark outline; returns its width. */
export function text(ctx, s, x, y, color, outline = '#120e18') {
  s = String(s).toUpperCase()
  const draw = (dx, dy, c) => {
    let cx = x + dx
    for (const ch of s) {
      const g = GLYPHS[ch] ?? GLYPHS[' ']
      ctx.fillStyle = c
      for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (g[r][k] === '#') ctx.fillRect(Math.round(cx + k), Math.round(y + dy + r), 1, 1)
      cx += 4
    }
  }
  if (outline) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) draw(dx, dy, outline)
  draw(0, 0, color)
  return s.length * 4 - 1
}
