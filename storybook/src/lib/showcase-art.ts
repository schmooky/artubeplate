// The showcase game's look, for the stories that show a game: its symbols as the game draws them
// (a square block with one character, from the template's theme) and a wall of them to stand
// behind a game. Drawn in code on a 2D canvas: the showcase ships no pictures.

// The game's face. It is the template's dependency, not the storybook's: read from there.
import '../../../packages/create-artubeplate/template/node_modules/@fontsource-variable/stack-sans-notch/index.css';
import { FONT, INK, SYMBOLS, css } from '../../../packages/create-artubeplate/template/src/theme';
import { paintTile, tileOf } from '../../../packages/create-artubeplate/template/src/ui/tiles';

/**
 * Resolves once the game's face is loaded. Wait for it before the first picture: a 2D canvas
 * draws a face it does not have yet in the fallback, without a word.
 */
export const showcaseFont: Promise<unknown> = Promise.all(
  Object.values(FONT.weight).map((weight) =>
    document.fonts.load(
      `${weight} 1em "${FONT.family}"`,
      Object.values(SYMBOLS)
        .map((s) => s.glyph)
        .join(''),
    ),
  ),
).catch(() => undefined);

/** A symbol of the showcase game (`H1`, `W`, `S`…) as an image URL, `size` pixels square. */
export const symbolArt = (id: string, size = 320): string => tileOf(id, size);

/**
 * A wall of the game's blocks, stepped back into the ground so type reads over it. The same wall
 * every time. `cell` is the side of one block with its gap.
 */
export function blockWall(width = 1440, height = 1440, cell = 180): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = css(INK.ground);
  g.fillRect(0, 0, width, height);
  const ids = (tier: string): string[] => Object.keys(SYMBOLS).filter((id) => SYMBOLS[id]!.tier === tier);
  const [low, high, wild, scatter] = [ids('low'), ids('high'), ids('wild'), ids('scatter')];
  let seed = 11;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pick = (from: string[]): string => from[Math.floor(rnd() * from.length)]!;
  const gap = Math.round(cell * 0.05);
  for (let y = 0; y < height; y += cell)
    for (let x = 0; x < width; x += cell) {
      const r = rnd();
      paintTile(g, pick(r < 0.6 ? low : r < 0.9 ? high : r < 0.95 ? wild : scatter), x + gap / 2, y + gap / 2, cell - gap);
    }
  g.globalAlpha = 0.62;
  g.fillStyle = css(INK.ground);
  g.fillRect(0, 0, width, height);
  return canvas;
}
