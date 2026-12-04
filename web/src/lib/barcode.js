/**
 * Code 39. Nine elements per character, five bars and four spaces, three of
 * which are wide. Real encoding rather than a decorative pattern, so a printed
 * tag scans with any handheld reader.
 */
const TABLE = {
  '0': 'NNNWWNWNN', '1': 'WNNWNNNNW', '2': 'NNWWNNNNW', '3': 'WNWWNNNNN', '4': 'NNNWWNNNW',
  '5': 'WNNWWNNNN', '6': 'NNWWWNNNN', '7': 'NNNWNNWNW', '8': 'WNNWNNWNN', '9': 'NNWWNNWNN',
  A: 'WNNNNWNNW', B: 'NNWNNWNNW', C: 'WNWNNWNNN', D: 'NNNNWWNNW', E: 'WNNNWWNNN',
  F: 'NNWNWWNNN', G: 'NNNNNWWNW', H: 'WNNNNWWNN', I: 'NNWNNWWNN', J: 'NNNNWWWNN',
  K: 'WNNNNNNWW', L: 'NNWNNNNWW', M: 'WNWNNNNWN', N: 'NNNNWNNWW', O: 'WNNNWNNWN',
  P: 'NNWNWNNWN', Q: 'NNNNNNWWW', R: 'WNNNNNWWN', S: 'NNWNNNWWN', T: 'NNNNWNWWN',
  U: 'WWNNNNNNW', V: 'NWWNNNNNW', W: 'WWWNNNNNN', X: 'NWNNWNNNW', Y: 'WWNNWNNNN',
  Z: 'NWWNWNNNN', '-': 'NWNNNNWNW', '.': 'WWNNNNWNN', ' ': 'NWWNNNWNN', '*': 'NWNNWNWNN',
};

const NARROW = 2;
const WIDE = 5;

/** Returns { width, bars: [{x, width}] } for rendering as SVG rects. */
export function code39(text) {
  const payload = '*' + String(text || '').toUpperCase().replace(/[^0-9A-Z\-. ]/g, '-') + '*';
  const bars = [];
  let x = 0;

  for (const ch of payload) {
    const pattern = TABLE[ch];
    if (!pattern) continue;
    for (let i = 0; i < 9; i++) {
      const w = pattern[i] === 'W' ? WIDE : NARROW;
      if (i % 2 === 0) bars.push({ x, width: w });
      x += w;
    }
    x += NARROW; // inter-character gap
  }

  return { width: Math.max(x, 1), bars };
}
