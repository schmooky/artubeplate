// The canvas menu's look, as tokens.
//
// The defaults are the kit's own skin (skin/index.ts), which wears open-slot-ui's default theme:
// a near-black panel, white type, grey secondary copy, the yellow accent on what is switched on.
// A game changes tokens, not painters: colours, the corner radius, the font stack, the sizes.
// `mountSilkMenu` (bind.ts) fills the colours and the font from the HUD's own theme, so a game
// that themed its bar gets a menu in the same palette without saying it twice.
//
// For more than tokens there are the skin hooks (paint.ts): the panel's back as a texture, a
// nine-slice or a pixi-silk shape, and the looks of rows, switches, sliders, tabs and the close
// button.

export interface MenuTheme {
  /** CSS font stack of every text in the menu. */
  font: string;
  color: {
    /** The veil over the frozen game when the freeze does not draw one. */
    scrim: number;
    /** The panel's back. */
    panel: number;
    /** Raised parts: callouts, the selected rail row, a choice's track. */
    surface: number;
    text: number;
    /** Secondary copy, captions, what is switched off. */
    textDim: number;
    /** What is on, selected or pressed: a switch, the active tab, a filled button. */
    accent: number;
    /** Text on the accent. */
    accentText: number;
    divider: number;
    /** The keyboard focus ring. */
    focus: number;
    danger: number;
    link: number;
    /** A switch that is off, and a slider's empty track. */
    track: number;
    /** A switch's knob when off, a slider's thumb. */
    knob: number;
    /** A switch's knob when on. */
    knobOn: number;
  };
  alpha: {
    scrim: number;
    panel: number;
    divider: number;
    /** White laid over what a mouse is on. */
    hover: number;
    /** White laid over what is pressed. */
    press: number;
    /** Opacity of a control that takes no input. */
    disabled: number;
    /** Opacity of body copy: the skin sets rules text a notch under full white. */
    body: number;
  };
  radius: {
    /** Corners of the panel, of a row's hover and of a button. All 0 by default: square. */
    panel: number;
    row: number;
    button: number;
  };
  text: {
    /** Body copy. */
    body: number;
    /** Fine print, captions, table headers. */
    small: number;
    /** A control's label. */
    label: number;
    /** A control's second line. */
    hint: number;
    /** The header's title. */
    title: number;
    tab: number;
    /** Heading sizes for levels 1, 2 and 3. */
    heading: readonly [number, number, number];
    /** Line height as a multiple of the font size. */
    lineHeight: number;
    /** How far a line that must fit may shrink before it is cut, as a share of its size. */
    minScale: number;
    weight: number;
    bold: number;
    headingWeight: number;
    /** Captions of tabs, the title, control labels and level 1 headings in capitals, as the skin has them. */
    uppercase: boolean;
    /** Extra space between the letters of those capitals. */
    tracking: number;
  };
  space: {
    /** Padding of the panel's content. */
    pad: number;
    /** The same on a phone. */
    padPhone: number;
    /** Between two blocks. */
    gap: number;
    /** Least height of a control row: a comfortable touch target. */
    row: number;
    header: number;
    tab: number;
    /** Width of the section list when it stands beside the content. */
    rail: number;
    /** Width of the centred sheet. */
    sheetWidth: number;
    /** Least distance from the sheet to the window's edge. */
    sheetMargin: number;
    sideWidth: number;
    /** Side of the close button's touch target. */
    close: number;
    /** Widest the content column gets, for a readable line length. */
    contentMax: number;
    /** Side of a table row's picture. */
    image: number;
  };
  control: {
    switchWidth: number;
    switchHeight: number;
    /** Thickness of a slider's track. */
    track: number;
    /** Diameter of a slider's thumb. */
    thumb: number;
  };
  motion: {
    /** Milliseconds the panel takes to come in and to leave. */
    open: number;
    close: number;
    /** Pixels the panel travels as it comes in. */
    slide: number;
    /** Milliseconds of a switch's knob. */
    toggle: number;
  };
  /** The soft shadow under a sheet or a side panel. Null for none. */
  shadow: { color: number; alpha: number; blur: number; y: number } | null;
}

/** A theme with only the tokens that differ. Groups merge key by key. */
export type MenuThemeInput = {
  [K in keyof MenuTheme]?: MenuTheme[K] extends string | number | boolean | null ? MenuTheme[K] : MenuTheme[K] extends infer G | null ? Partial<G> | (null extends MenuTheme[K] ? null : never) : never;
};

export const DEFAULT_MENU_THEME: MenuTheme = {
  font: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", "Noto Sans Hebrew", sans-serif',
  color: {
    scrim: 0x0e0e10,
    panel: 0x0d0d0d,
    surface: 0x262626,
    text: 0xfafafa,
    textDim: 0xadb5bd,
    accent: 0xffc529,
    accentText: 0x000000,
    divider: 0xadb5bd,
    focus: 0xffc529,
    danger: 0xe03131,
    link: 0xffc529,
    track: 0x595959,
    knob: 0xffffff,
    knobOn: 0x262626,
  },
  alpha: { scrim: 0.8, panel: 0.96, divider: 0.25, hover: 0.05, press: 0.1, disabled: 0.45, body: 0.86 },
  radius: { panel: 0, row: 0, button: 0 },
  text: {
    body: 15.5,
    small: 13,
    label: 15,
    hint: 12.5,
    title: 20,
    tab: 13,
    heading: [17, 15, 14],
    lineHeight: 1.6,
    minScale: 0.7,
    weight: 400,
    bold: 700,
    headingWeight: 700,
    uppercase: true,
    tracking: 0.6,
  },
  space: {
    pad: 28,
    padPhone: 16,
    gap: 14,
    row: 56,
    header: 60,
    tab: 48,
    rail: 208,
    sheetWidth: 860,
    sheetMargin: 32,
    sideWidth: 440,
    close: 44,
    contentMax: 760,
    image: 52,
  },
  control: { switchWidth: 44, switchHeight: 24, track: 4, thumb: 20 },
  motion: { open: 240, close: 170, slide: 24, toggle: 140 },
  shadow: { color: 0x000000, alpha: 0.5, blur: 28, y: 12 },
};

const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `base` with the given tokens over it. Groups merge key by key; anything else replaces. */
export function resolveMenuTheme(input: MenuThemeInput = {}, base: MenuTheme = DEFAULT_MENU_THEME): MenuTheme {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    const was = out[key];
    out[key] = isGroup(value) && isGroup(was) ? { ...was, ...Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) } : value;
  }
  return out as unknown as MenuTheme;
}

/** `#rgb`, `#rrggbb` or `rgb(r, g, b)` as `0xRRGGBB`; null for anything else. */
export function parseHexColor(css: string | null | undefined): number | null {
  if (!css) return null;
  const s = css.trim().toLowerCase();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    const full = hex.length === 3 || hex.length === 4 ? [...hex].map((c) => c + c).join('') : hex;
    if (full.length < 6) return null;
    const n = Number.parseInt(full.slice(0, 6), 16);
    return Number.isNaN(n) ? null : n;
  }
  const m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (!m) return null;
  const c = (v: string | undefined): number => Math.max(0, Math.min(255, Number(v)));
  return (c(m[1]) << 16) | (c(m[2]) << 8) | c(m[3]);
}

/** A colour between two, `t` of the way from `a` to `b`, mixed per channel. */
export function mixColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (shift: number): number => Math.round(((a >> shift) & 0xff) + (((b >> shift) & 0xff) - ((a >> shift) & 0xff)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
