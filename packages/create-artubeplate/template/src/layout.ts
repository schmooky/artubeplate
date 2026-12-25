// Where everything sits. One pure function, `arrange`, turns the play area (the screen above the
// HUD bar) into boxes for the parts of the game, in design units; the scene puts each part in
// its box and scales the whole design to the screen.
//
//   upright (the default: a portrait game)      wide (`orientation: 'any'` on a wide screen)
//
//     masthead      when there is room            masthead │           │ trail
//     strip         ways, free spins              strip    │   board   │
//     board                                                │           │ win bar
//     win bar
//     trail
//
// The board is the same in both: only the boxes around it move. To move or resize a part, change
// the numbers here; nothing else in the game holds a position.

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

/** A symbol block and the space between two, in design units. Type is taller than it is wide. */
export const CELL = { w: 162, h: 170, gap: 8 } as const;

/** The bed around the grid: the board's own padding. */
export const BED = 14;

const UPRIGHT = {
  /** The design's width: the board plus a margin each side. */
  width: 1080,
  margin: 16,
  gap: 14,
  strip: 72,
  winBar: 132,
  trail: 64,
  /** The masthead shows when at least `mastMin` is left over, and takes up to `mastMax`. */
  mastMin: 96,
  mastMax: 210,
} as const;

const WIDE = {
  margin: 24,
  gap: 28,
  /** A side panel's width: at least `panelMin`, more when the screen has it. */
  panelMin: 380,
  panelMax: 520,
  strip: 250,
  winBar: 230,
} as const;

export interface Arrangement {
  /** The wide layout (side panels) or the upright one (a column). */
  wide: boolean;
  /** Design units to CSS pixels, and where the design's top left corner goes on the screen. */
  scale: number;
  x: number;
  y: number;
  /** The design's size, in its own units. */
  width: number;
  height: number;
  masthead: Box | null;
  strip: Box;
  board: Box;
  winBar: Box;
  trail: Box;
}

export const gridSize = (reels: number, rows: number): { w: number; h: number } => ({
  w: reels * CELL.w + (reels - 1) * CELL.gap,
  h: rows * CELL.h + (rows - 1) * CELL.gap,
});

/** The column: everything stacked over and under the board, as wide as the screen, under the HUD's top strip. */
function upright(full: ScreenRect, grid: { w: number; h: number }, hudStrip: ScreenRect | null): Arrangement {
  const u = UPRIGHT;
  const top = hudStrip ? Math.max(0, hudStrip.y + hudStrip.height - full.y) : 0;
  const area = { x: full.x, y: full.y + top, width: full.width, height: Math.max(1, full.height - top) };
  const boardH = grid.h + 2 * BED;
  const need = 2 * u.margin + u.strip + boardH + u.winBar + u.trail + 3 * u.gap;
  let scale = area.width / u.width;
  let height = area.height / scale;
  // A short screen: the stack sets the scale, and the column is narrower than the screen.
  if (height < need) {
    scale = area.height / need;
    height = need;
  }
  const spare = height - need;
  const mast = spare >= u.mastMin + u.gap ? Math.min(u.mastMax, spare - u.gap) : 0;
  // What is still left goes above and below, a little more below: the board sits high.
  let y = u.margin + (spare - (mast ? mast + u.gap : 0)) * 0.4;
  const x = (u.width - grid.w - 2 * BED) / 2;
  const w = grid.w + 2 * BED;
  const next = (h: number): Box => {
    const box = { x, y, w, h };
    y += h + u.gap;
    return box;
  };
  const masthead = mast ? next(mast) : null;
  const strip = next(u.strip);
  const board = next(boardH);
  const winBar = next(u.winBar);
  const trail = next(u.trail);
  return { wide: false, scale, x: area.x + (area.width - u.width * scale) / 2, y: area.y, width: u.width, height, masthead, strip, board, winBar, trail };
}

/**
 * The wide layout: the board in the middle at full height, a panel each side. `keepOut` are the
 * HUD's controls that stand over the play area (a phone held sideways: the spin lane at the right
 * edge, the menu at the left); the design stays between them. The masthead starts under the
 * HUD's top strip when the strip stands over its panel.
 */
function wide(area: ScreenRect, grid: { w: number; h: number }, keepOut: readonly ScreenRect[], hudStrip: ScreenRect | null): Arrangement {
  const d = WIDE;
  const mid = area.x + area.width / 2;
  let left = area.x;
  let right = area.x + area.width;
  for (const k of keepOut) {
    if (k.x + k.width / 2 < mid) left = Math.max(left, k.x + k.width);
    else right = Math.min(right, k.x);
  }
  const room = Math.max(1, right - left);
  const boardW = grid.w + 2 * BED;
  const height = grid.h + 2 * BED + 2 * d.margin;
  const minWidth = boardW + 2 * (d.panelMin + d.gap) + 2 * d.margin;
  const scale = Math.min(area.height / height, room / minWidth);
  const panel = Math.min(d.panelMax, Math.max(d.panelMin, (room / scale - boardW - 2 * d.gap - 2 * d.margin) / 2));
  const width = boardW + 2 * (panel + d.gap) + 2 * d.margin;
  const top = d.margin;
  const inner = height - 2 * d.margin;
  const rightX = d.margin + panel + d.gap + boardW + d.gap;
  const x = left + (room - width * scale) / 2;
  const y = area.y + (area.height - height * scale) / 2;
  const over = hudStrip && hudStrip.x + hudStrip.width > x + d.margin * scale ? Math.max(0, (hudStrip.y + hudStrip.height - y) / scale - top) : 0;
  return {
    wide: true,
    scale,
    x,
    y,
    width,
    height,
    masthead: { x: d.margin, y: top + over, w: panel, h: inner - d.strip - d.gap - over },
    strip: { x: d.margin, y: top + inner - d.strip, w: panel, h: d.strip },
    board: { x: d.margin + panel + d.gap, y: top, w: boardW, h: inner },
    trail: { x: rightX, y: top, w: panel, h: inner - d.winBar - d.gap },
    winBar: { x: rightX, y: top + inner - d.winBar, w: panel, h: d.winBar },
  };
}

/** What the HUD puts over the play area: its controls (a phone held sideways) and its top strip. */
export interface HudOver {
  controls: readonly ScreenRect[];
  strip: ScreenRect | null;
}

/**
 * Boxes for the parts of the game in `area`. `allowWide` is the game's `orientation: 'any'`: with
 * it a screen wider than it is tall gets the wide layout; without it the column is all there is.
 */
export function arrange(area: ScreenRect, grid: { w: number; h: number }, allowWide: boolean, hud: HudOver = { controls: [], strip: null }): Arrangement {
  return allowWide && area.width > area.height * 1.15 ? wide(area, grid, hud.controls, hud.strip) : upright(area, grid, hud.strip);
}
