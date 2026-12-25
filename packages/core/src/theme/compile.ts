// The theme compiler: a theme file in, one part per consumer out, and a list of what is wrong
// with the file. Pure: no file is read here and nothing of Node or the DOM is imported, so it
// runs at build time (the Vite plugin, the CLI) and in a browser (the storybook page). What needs
// a disk (does a font file exist, which characters does it hold) comes in as a `ThemeProbe`,
// read by `@artubeplate/core/node`.

import type { CompiledTheme, FontFacts, StudioTheme, StudioThemeFontFile, ThemeIssue, ThemeProbe } from './types';

/** The default name of the theme file, next to `vite.config.ts`. */
export const THEME_FILE = 'artubeplate.theme.json';

/** Every key the file may hold, by group. The JSON Schema is checked against this list. */
export const THEME_KEYS = {
  color: ['ground', 'surface', 'line', 'text', 'muted', 'accent', 'onAccent', 'feature', 'onFeature', 'danger'],
  font: ['family', 'package', 'files', 'weights', 'extraWeights', 'fallback', 'glyphs'],
  'font.weights': ['body', 'strong', 'heading', 'display'],
  'font.files[]': ['path', 'weight', 'style'],
  shape: ['radius', 'stroke'],
  motion: ['press', 'hover', 'spinRate', 'menuOpen', 'menuClose', 'menuSlide', 'toggle'],
} as const;

const GROUPS = ['color', 'font', 'shape', 'motion'] as const;

/** Printable basic Latin: what every game shows whatever its language (digits, money punctuation, English). */
export const BASE_GLYPHS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');

const DEFAULT_FALLBACK = 'system-ui, sans-serif';

// What the checks measure a colour against when the file leaves the other side out: the bar's
// own defaults (open-slot-ui's reference theme), which the menu wears too.
const REFERENCE = { ground: '#000000', surface: '#0d0d0d', text: '#fafafa', accent: '#ffc529', onAccent: '#000000', feature: '#ff5e00', onFeature: '#ffffff' } as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `#rgb` or `#rrggbb` as `0xRRGGBB`; null for anything else. */
export function parseThemeColor(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!m) return null;
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return Number.parseInt(hex, 16);
}

const cssOf = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

const mix = (a: number, b: number, t: number): number => {
  const ch = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** Relative luminance of a colour (WCAG 2). */
export function luminance(color: number): number {
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((color >> 16) & 255) + 0.7152 * lin((color >> 8) & 255) + 0.0722 * lin(color & 255);
}

/** The WCAG contrast ratio of two colours, 1 to 21. */
export function contrastRatio(a: number, b: number): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `"Brand Sans"` when the name needs quotes in a CSS stack, else the name. */
const quoted = (family: string): string => (/^[a-z][a-z0-9-]*$/i.test(family) ? family : `"${family.replace(/"/g, '\\"')}"`);

/** A file's `weight` as a range: `700` is `[700, 700]`, `"200 700"` is `[200, 700]`. */
export function weightRange(weight: StudioThemeFontFile['weight']): [number, number] | null {
  if (weight === undefined) return [400, 400];
  if (typeof weight === 'number') return Number.isFinite(weight) ? [weight, weight] : null;
  const m = /^(\d{1,4})(?:\s+(\d{1,4}))?$/.exec(String(weight).trim());
  if (!m) return null;
  const lo = Number(m[1]);
  return [lo, m[2] ? Number(m[2]) : lo];
}

export interface CompileResult {
  theme: CompiledTheme;
  issues: ThemeIssue[];
}

/**
 * Compile a theme file's content. `probe` carries what was read from the disk about the fonts;
 * without it the font file, weight and glyph checks are skipped.
 */
export function compileTheme(input: unknown, probe: ThemeProbe = {}): CompileResult {
  const issues: ThemeIssue[] = [];
  const issue = (severity: ThemeIssue['severity'], code: string, path: string, message: string): void => void issues.push({ severity, code, path, message });
  const file: StudioTheme = isObject(input) ? (input as StudioTheme) : {};
  if (!isObject(input)) issue('error', 'value', '', 'the theme file must hold one JSON object');

  // ── what the file holds ─────────────────────────────────────────────────────
  const unknown = (path: string, value: unknown, known: readonly string[]): void => {
    if (!isObject(value)) return;
    for (const key of Object.keys(value)) {
      if (!known.includes(key)) issue('warn', 'unknown-key', path ? `${path}.${key}` : key, `unknown key: nothing reads it${known.length ? ` (known: ${known.join(', ')})` : ''}`);
    }
  };
  unknown('', file, ['$schema', ...GROUPS]);
  const group = <K extends (typeof GROUPS)[number]>(name: K): NonNullable<StudioTheme[K]> => {
    const value = file[name];
    if (value === undefined) return {} as NonNullable<StudioTheme[K]>;
    if (!isObject(value)) {
      issue('error', 'value', name, 'must be an object');
      return {} as NonNullable<StudioTheme[K]>;
    }
    unknown(name, value, THEME_KEYS[name]);
    return value as NonNullable<StudioTheme[K]>;
  };
  const colors = group('color');
  const font = group('font');
  const shape = group('shape');
  const motion = group('motion');

  const color = (key: (typeof THEME_KEYS.color)[number]): number | undefined => {
    const raw = colors[key];
    if (raw === undefined) return undefined;
    const value = parseThemeColor(raw);
    if (value === null) issue('error', 'value', `color.${key}`, `${JSON.stringify(raw)} is not a colour: write #rgb or #rrggbb`);
    return value ?? undefined;
  };
  const number = (path: string, raw: unknown, min: number, max: number): number | undefined => {
    if (raw === undefined) return undefined;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min || raw > max) {
      issue('error', 'value', path, `${JSON.stringify(raw)} must be a number from ${min} to ${max}`);
      return undefined;
    }
    return raw;
  };
  const text = (path: string, raw: unknown): string | undefined => {
    if (raw === undefined) return undefined;
    if (typeof raw !== 'string' || !raw.trim()) {
      issue('error', 'value', path, 'must be a text that is not empty');
      return undefined;
    }
    return raw;
  };

  const ground = color('ground');
  const surface = color('surface');
  const line = color('line');
  const ink = color('text');
  const muted = color('muted');
  const accent = color('accent');
  const onAccent = color('onAccent');
  const feature = color('feature');
  const onFeature = color('onFeature');
  const danger = color('danger');
  // Raised parts stand a step off the panel, toward the text.
  const raised = surface === undefined ? undefined : mix(surface, ink ?? parseThemeColor(REFERENCE.text)!, 0.1);
  const track = surface === undefined ? undefined : mix(surface, ink ?? parseThemeColor(REFERENCE.text)!, 0.3);

  const radius = number('shape.radius', shape.radius, 0, 999);
  const stroke = number('shape.stroke', shape.stroke, 0, 32);

  const press = number('motion.press', motion.press, 0.5, 1);
  const hover = number('motion.hover', motion.hover, 0, 1);
  const spinRate = number('motion.spinRate', motion.spinRate, 0, 10);
  const menuOpen = number('motion.menuOpen', motion.menuOpen, 0, 5000);
  const menuClose = number('motion.menuClose', motion.menuClose, 0, 5000);
  const menuSlide = number('motion.menuSlide', motion.menuSlide, 0, 500);
  const toggle = number('motion.toggle', motion.toggle, 0, 5000);

  // ── the font ────────────────────────────────────────────────────────────────
  const family = text('font.family', font.family);
  const fallback = text('font.fallback', font.fallback);
  const pkg = text('font.package', font.package);
  const extraGlyphs = font.glyphs === undefined ? '' : typeof font.glyphs === 'string' ? font.glyphs : (issue('error', 'value', 'font.glyphs', 'must be a text'), '');
  const stack = family ? `${quoted(family)}, ${fallback ?? DEFAULT_FALLBACK}` : undefined;
  if (!family && (pkg || font.files || font.weights || font.extraWeights || fallback)) {
    issue('warn', 'font-family', 'font.family', 'the font has no family name: nothing can ask for it');
  }
  const weightsIn = font.weights === undefined ? {} : isObject(font.weights) ? font.weights : (issue('error', 'value', 'font.weights', 'must be an object'), {});
  unknown('font.weights', weightsIn, THEME_KEYS['font.weights']);
  const weight = (role: (typeof THEME_KEYS)['font.weights'][number]): number | undefined => number(`font.weights.${role}`, (weightsIn as Record<string, unknown>)[role], 1, 1000);
  const body = weight('body');
  const strong = weight('strong');
  const heading = weight('heading');
  const display = weight('display');
  const extra: number[] = [];
  if (font.extraWeights !== undefined) {
    if (!Array.isArray(font.extraWeights)) issue('error', 'value', 'font.extraWeights', 'must be a list of weights');
    else font.extraWeights.forEach((w, i) => void (number(`font.extraWeights[${i}]`, w, 1, 1000) !== undefined && extra.push(w)));
  }
  const roles: [string, number | undefined][] = [
    ['font.weights.body', body],
    ['font.weights.strong', strong],
    ['font.weights.heading', heading],
    ['font.weights.display', display],
    ...extra.map((w, i): [string, number] => [`font.extraWeights[${i}]`, w]),
  ];
  const asked = roles.flatMap(([, w]) => (w === undefined ? [] : [w]));
  // With a family and no weight named, the two the menu sets its copy in.
  const loaded = family ? [...new Set(asked.length ? asked : [400, 700])].sort((a, b) => a - b) : [];
  const glyphs = [...new Set(BASE_GLYPHS + extraGlyphs)].join('');

  const files: StudioThemeFontFile[] = [];
  if (font.files !== undefined) {
    if (!Array.isArray(font.files)) issue('error', 'value', 'font.files', 'must be a list of font files');
    else {
      font.files.forEach((f, i) => {
        const at = `font.files[${i}]`;
        if (!isObject(f) || typeof f['path'] !== 'string' || !f['path']) return void issue('error', 'value', at, 'must be an object with a path');
        unknown(at, f, THEME_KEYS['font.files[]']);
        if (weightRange(f['weight'] as StudioThemeFontFile['weight']) === null) issue('error', 'value', `${at}.weight`, `${JSON.stringify(f['weight'])} must be a weight (700) or a range ("200 700")`);
        if (f['style'] !== undefined && f['style'] !== 'normal' && f['style'] !== 'italic') issue('error', 'value', `${at}.style`, 'must be normal or italic');
        if (!/\.(woff2|woff|ttf|otf)$/i.test(f['path'])) issue('error', 'value', `${at}.path`, 'must be a .woff2, .woff, .ttf or .otf file');
        files.push(f as unknown as StudioThemeFontFile);
      });
    }
  }

  // ── the font checks, from what the disk said ────────────────────────────────
  const facts: FontFacts[] = [];
  files.forEach((f, i) => {
    const fact = probe.files?.[i];
    if (!fact) return;
    if (!fact.exists) return void issue('error', 'font-file', `font.files[${i}].path`, `${f.path} does not exist`);
    // The `@font-face` rule serves the file for the weights the theme declares, whatever it holds.
    const declared = weightRange(f.weight) ?? undefined;
    const holds = fact.weights;
    if (declared && holds && (declared[0] < holds[0] || declared[1] > holds[1] || (f.weight === undefined && holds[0] !== holds[1]))) {
      const said = f.weight === undefined ? 'no weight (400)' : `weight ${JSON.stringify(f.weight)}`;
      issue('warn', 'font-weight', `font.files[${i}].weight`, `${f.path} holds ${holds[0] === holds[1] ? `weight ${holds[0]}` : `weights ${holds[0]} to ${holds[1]}`} and the theme gives it ${said}: write ${holds[0] === holds[1] ? holds[0] : `"${holds[0]} ${holds[1]}"`}`);
    }
    facts.push({ ...fact, weights: declared });
  });
  if (pkg && probe.package === false) issue('error', 'font-package', 'font.package', `${pkg} is not installed: npm install ${pkg}`);
  if (pkg && probe.package) {
    const mine = family ? probe.package.filter((f) => !f.family || f.family === family) : probe.package;
    if (family && !mine.length) {
      const names = [...new Set(probe.package.flatMap((f) => (f.family ? [f.family] : [])))];
      issue('warn', 'font-family', 'font.family', `${pkg} registers ${names.map((n) => `"${n}"`).join(', ') || 'no family'}, not "${family}"`);
    }
    facts.push(...mine.filter((f) => f.exists));
  }
  if (facts.length) {
    const ranges = facts.flatMap((f) => (f.weights ? [f.weights] : []));
    if (ranges.length === facts.length) {
      const have = [...new Set(ranges.map(([lo, hi]) => (lo === hi ? String(lo) : `${lo} to ${hi}`)))].join(', ');
      for (const [path, w] of roles) {
        if (w !== undefined && !ranges.some(([lo, hi]) => w >= lo && w <= hi)) issue('warn', 'font-weight', path, `the font has no weight ${w} (it has ${have}): the browser draws the nearest one`);
      }
    }
    const readable = facts.filter((f) => f.has);
    if (readable.length === facts.length) {
      const missing = [...glyphs].filter((ch) => ch !== ' ' && !readable.some((f) => f.has!(ch.codePointAt(0)!)));
      if (missing.length) {
        const fromFile = missing.some((ch) => extraGlyphs.includes(ch));
        issue('warn', 'glyph', fromFile ? 'font.glyphs' : 'font', `the font files do not hold ${missing.map((ch) => `${ch} (U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')})`).join(', ')}: they are drawn in the fallback font`);
      }
    }
  }

  // ── contrast ────────────────────────────────────────────────────────────────
  const pairs: [fg: keyof typeof REFERENCE | 'muted' | 'danger', bg: keyof typeof REFERENCE, least: number][] = [
    ['text', 'ground', 4.5],
    ['text', 'surface', 4.5],
    ['muted', 'surface', 4.5],
    ['onAccent', 'accent', 4.5],
    ['onFeature', 'feature', 4.5],
    // marks and large type: a switch that is on, the loading bar, a heading in the accent
    ['accent', 'surface', 3],
    ['accent', 'ground', 3],
    ['danger', 'surface', 3],
  ];
  const set: Record<string, number | undefined> = { ground, surface, text: ink, muted, accent, onAccent, feature, onFeature, danger };
  for (const [fg, bg, least] of pairs) {
    // a pair is checked when the file sets at least one side; the other is the kit's default
    if (set[fg] === undefined && set[bg] === undefined) continue;
    const a = set[fg] ?? parseThemeColor((REFERENCE as Record<string, string>)[fg]);
    const b = set[bg] ?? parseThemeColor(REFERENCE[bg])!;
    if (a === null || a === undefined) continue;
    const ratio = contrastRatio(a, b);
    if (ratio < least) {
      const side = (name: string, value: number): string => `${name} ${cssOf(value)}${set[name] === undefined ? ' (the default)' : ''}`;
      issue('warn', 'contrast', `color.${set[fg] === undefined ? bg : fg}`, `${side(fg, a)} on ${side(bg, b)} has a contrast of ${ratio.toFixed(2)}, under ${least} (${least === 3 ? 'large text and marks' : 'body text'})`);
    }
  }

  // ── the parts ───────────────────────────────────────────────────────────────
  // `put` leaves out what the file did not set, so a part never carries an undefined key.
  const put = <T extends object>(entries: { [K in keyof T]?: T[K] | undefined }): T => Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== undefined)) as T;
  const css = (value: number | undefined): string | undefined => (value === undefined ? undefined : cssOf(value));
  const part = <T extends object>(entries: Record<string, object | string | number | undefined>): T =>
    Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== undefined && !(isObject(v) && !Object.keys(v).length))) as T;

  const theme: CompiledTheme = {
    bar: part({
      color: put({
        accent: css(accent),
        accentText: css(onAccent),
        surface: css(raised),
        surfaceAlt: css(surface),
        menu: css(surface),
        text: css(ink),
        textDim: css(muted),
        label: css(muted),
        bar: css(ground),
        edge: css(line),
        featureBuy: css(feature),
        featureBuyText: css(onFeature),
        bonus: css(feature),
        danger: css(danger),
      }),
      radius: put({ pill: radius, card: radius }),
      type: put({ family: stack }),
    }),
    hud: put({ press, hover, spinRate }),
    menu: part({
      font: stack,
      color: put({
        scrim: ground,
        panel: surface,
        surface: raised,
        text: ink,
        textDim: muted,
        accent,
        accentText: onAccent,
        focus: accent,
        link: accent,
        divider: line,
        danger,
        track,
        knobOn: raised,
      }),
      // a divider in the theme's own line colour is drawn solid
      alpha: put({ divider: line === undefined ? undefined : 1 }),
      radius: put({ panel: radius, row: radius, button: radius }),
      text: put({ weight: body, bold: strong, headingWeight: heading }),
      motion: put({ open: menuOpen, close: menuClose, slide: menuSlide, toggle }),
    }),
    intro: part({
      accent,
      colors: put({ back: surface === undefined ? undefined : [surface, surface], frame: line, title: ink, text: ink, pageTitle: ink, prompt: ink }),
      radius,
      frame: stroke,
      fonts: put({ family: stack }),
    }),
    announcer: put({ fontFamily: stack, fontWeight: display, shade: ground }),
    loader: put({ color: ground, accent, ink, font: stack }),
    splash: part({ color: css(ground), accent: css(accent), font: stack, bar: put({ radius }) }),
    transition: put({ color: ground }),
    typography: put({ fontFamily: stack, fill: ink, muted }),
    css: put({
      '--ap-ground': css(ground),
      '--ap-surface': css(surface),
      '--ap-line': css(line),
      '--ap-text': css(ink),
      '--ap-muted': css(muted),
      '--ap-accent': css(accent),
      '--ap-on-accent': css(onAccent),
      '--ap-feature': css(feature),
      '--ap-on-feature': css(onFeature),
      '--ap-danger': css(danger),
      '--ap-radius': radius === undefined ? undefined : `${radius}px`,
      '--ap-stroke': stroke === undefined ? undefined : `${stroke}px`,
      '--ap-font': stack,
    }),
    fonts: {
      ...put({ family, stack }),
      faces: family ? loaded.map((w) => `${w} 1em ${quoted(family)}`) : [],
      glyphs,
      styles: stack ? loaded.map((w) => ({ fontFamily: stack, fontWeight: w })) : [],
    },
    silkText: {
      $silk: 2,
      base: put({ family, weight: display, fill: css(ink) }),
      styles: part({ accent: put({ fill: css(accent) }), feature: put({ fill: css(feature) }), muted: put({ fill: css(muted) }) }),
    },
  };
  return { theme, issues };
}

/** One line per issue, errors first: what the CLI and the Vite plugin print. */
export function formatThemeIssues(issues: readonly ThemeIssue[]): string[] {
  return [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1)).map((i) => `${i.severity === 'error' ? 'error' : 'warn '} ${i.code}${i.path ? ` ${i.path}` : ''}: ${i.message}`);
}
