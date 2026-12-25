// Where everything sits. One pure function, `arrange`, fits the game into the space the HUD
// leaves, for a board of any size and a screen of any shape:
//
//     top row     the free spins counter, in the free spins
//     board
//     (win)       comes up over the board's bottom edge when a round wins
//
// The parts are placed in design units and the whole design is scaled to the screen. To move or
// resize a part, change the numbers here: nothing else in the game holds a position.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A rectangle in CSS pixels (the play area, a HUD control). */
export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A symbol block and the space between two, in design units. */
export const CELL = { size: 170, gap: 8 } as const;

/** The bed around the grid: the board's own padding. */
export const BED = 14;

/** The row above the board, the space around the design, and between its parts. */
const TOP = 64;
const MARGIN = 20;
const GAP = 12;

/** The win box: how tall it is, and how far it reaches over the board's bottom edge. */
export const WIN = { h: 84, over: 28 } as const;

export interface Arrangement {
  /** Design units to CSS pixels, and where the design's top left corner goes on the screen. */
  scale: number;
  x: number;
  y: number;
  /** The design's size, in its own units. */
  width: number;
  height: number;
  top: Box;
  board: Box;
  /** Where the win box comes up: centred in this box. */
  win: Box;
}

export const gridSize = (reels: number, rows: number): { w: number; h: number } => ({
  w: reels * CELL.size + (reels - 1) * CELL.gap,
  h: rows * CELL.size + (rows - 1) * CELL.gap,
});

/** What the HUD puts over the play area: its controls (a phone held sideways) and its top strip. */
export interface HudOver {
  controls: readonly ScreenRect[];
  strip: ScreenRect | null;
}

const overlap = (a: ScreenRect, b: ScreenRect): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Boxes for the parts of the game in `area` (the screen above the HUD's bar). The design stays
 * between the controls the HUD stands at the sides, and moves under the top strip only when it
 * would otherwise be written over.
 */
export function arrange(area: ScreenRect, grid: { w: number; h: number }, hud: HudOver = { controls: [], strip: null }): Arrangement {
  const mid = area.x + area.width / 2;
  let left = area.x;
  let right = area.x + area.width;
  for (const k of hud.controls) {
    if (k.x + k.width / 2 < mid) left = Math.max(left, k.x + k.width);
    else right = Math.min(right, k.x);
  }
  const boardW = grid.w + 2 * BED;
  const boardH = grid.h + 2 * BED;
  const width = boardW + 2 * MARGIN;
  const height = 2 * MARGIN + TOP + GAP + boardH + WIN.h - WIN.over;
  const fit = (room: ScreenRect): Arrangement => {
    const scale = Math.max(0.01, Math.min(room.width / width, room.height / height));
    const top = { x: MARGIN, y: MARGIN, w: boardW, h: TOP };
    const board = { x: MARGIN, y: MARGIN + TOP + GAP, w: boardW, h: boardH };
    const win = { x: MARGIN, y: board.y + boardH - WIN.over, w: boardW, h: WIN.h };
    return { scale, x: room.x + (room.width - width * scale) / 2, y: room.y + (room.height - height * scale) / 2, width, height, top, board, win };
  };
  const room = { x: left, y: area.y, width: Math.max(1, right - left), height: Math.max(1, area.height) };
  const a = fit(room);
  const strip = hud.strip;
  if (!strip || !overlap(strip, { x: a.x, y: a.y, width: a.width * a.scale, height: a.height * a.scale })) return a;
  const cut = Math.min(room.height - 1, Math.max(0, strip.y + strip.height - room.y));
  return fit({ ...room, y: room.y + cut, height: room.height - cut });
}
