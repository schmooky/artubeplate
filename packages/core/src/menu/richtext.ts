// Rich text for the canvas menu: runs with their own look, laid out as one paragraph.
//
// pixi-silk draws a text in one style (a SilkText has no per-character looks, and its rich text
// takes inline objects, not bold words). A rules page needs a bold term inside a sentence, a
// link, a coin picture between two words. So a paragraph that carries such runs is laid out here:
// cut into words, each measured in its own style by pixi-silk, wrapped greedily, and every line
// put in visual order with pixi-silk's own bidirectional algorithm, so an Arabic sentence with an
// English game name and a bold number reads as it should. Each word is then drawn by `drawText`
// into the page's shared graphics, so a rich paragraph costs no draw call of its own.
//
// What it does not do: letters do not join across a change of style inside one Arabic word, and
// a word longer than the line is cut rather than hyphenated. A paragraph with no styled run never
// comes here: pixi-silk lays it out whole, with its full line breaking.
//
// Pure: the measurer is passed in, so the same code runs in a unit test with fixed-width letters.

import { bidiClass, paragraphLevel, resolveLevels, visualOrder, type BidiClass } from 'pixi-silk/text/bidi';
import type { MenuDir, MenuSpan } from './model';

/** How one text is set. Every size is in pixels. */
export interface TextSpec {
  font: string;
  size: number;
  weight: number;
  italic: boolean;
  /** Height of a line. */
  lineHeight: number;
  letterSpacing: number;
  dir: MenuDir;
  /** Wrap at this width. Absent: one line. */
  wrap?: number;
  /** Cut what is wider than this, with an ellipsis. */
  maxWidth?: number;
  maxLines?: number;
}

export interface TextSize {
  width: number;
  height: number;
  lines: number;
}

/** Measures a text set in a style. The menu's own wraps pixi-silk's `measureText`. */
export type MenuMeasure = (text: string, spec: TextSpec) => TextSize;

export type PhysicalAlign = 'left' | 'center' | 'right';

/** One placed piece of a rich paragraph, relative to the paragraph's box. */
export interface RichRun {
  kind: 'text' | 'box';
  x: number;
  y: number;
  w: number;
  h: number;
  /** The words, for a text run. */
  text: string;
  /** The style the words are set in. */
  spec: TextSpec;
  /** The run of the source this piece came from: its colour, its link, its picture. */
  span: MenuSpan;
  /** True when the piece reads right to left. */
  rtl: boolean;
}

export interface RichLayout {
  width: number;
  height: number;
  lines: number;
  runs: RichRun[];
}

export interface RichOptions {
  /** Width of the paragraph's box: lines wrap inside it. */
  width: number;
  align: PhysicalAlign;
  /** Weight of a bold run. */
  bold: number;
  measure: MenuMeasure;
}

/** Stands for an inline picture in the text the bidirectional algorithm reads: a neutral object. */
const OBJECT = '￼';
/** Characters a line may break after without a space: CJK ideographs, kana, Hangul, full-width forms. */
const BREAK_AFTER = /[　-ヿ㐀-鿿가-힯＀-￯]/;

interface Atom {
  kind: 'word' | 'space' | 'box';
  text: string;
  span: MenuSpan;
  level: number;
  width: number;
  spec: TextSpec;
}

/** True when a run needs this layout: it has a look, a link or a picture of its own. */
export const isStyled = (span: MenuSpan): boolean =>
  !!(span.bold || span.italic || span.color !== undefined || span.icon !== undefined || span.image !== undefined || span.href || span.onPress);

/** The style of one run over the paragraph's base style. */
export function specOf(span: MenuSpan, base: TextSpec, bold: number): TextSpec {
  if (!span.bold && !span.italic) return base;
  return { ...base, weight: span.bold ? bold : base.weight, italic: span.italic ? true : base.italic };
}

/** Lay a paragraph of runs out in a box `width` wide. */
export function layoutRich(spans: readonly MenuSpan[], base: TextSpec, options: RichOptions): RichLayout {
  const { width, align, bold, measure } = options;
  const one: TextSpec = { ...base };
  delete one.wrap;
  delete one.maxWidth;
  delete one.maxLines;
  const lineHeight = base.lineHeight;
  // A space measured alone may come back with no width (a line's trailing blank is not ink), so
  // it is taken as the difference between two words with and without one between them.
  const spaceWidths = new Map<string, number>();
  const spaceOf = (spec: TextSpec): number => {
    const key = `${spec.weight}|${spec.italic ? 1 : 0}`;
    let w = spaceWidths.get(key);
    if (w === undefined) {
      w = Math.max(0, measure('n n', spec).width - measure('nn', spec).width);
      if (!(w > 0)) w = spec.size * 0.28;
      spaceWidths.set(key, w);
    }
    return w;
  };

  const runs: RichRun[] = [];
  let y = 0;
  let widest = 0;
  let lineCount = 0;

  const placeLine = (line: Atom[]): void => {
    // A line never ends in a blank: it would push a right-aligned line off its edge.
    while (line.length && line[line.length - 1]?.kind === 'space') line.pop();
    while (line.length && line[0]?.kind === 'space') line.shift();
    const total = line.reduce((sum, a) => sum + a.width, 0);
    const order = visualOrder(line.map((a) => a.level));
    let x = align === 'left' ? 0 : align === 'center' ? (width - total) / 2 : width - total;
    for (const index of order) {
      const atom = line[index];
      if (!atom) continue;
      if (atom.kind !== 'space') {
        const boxSide = atom.kind === 'box' ? atom.width : lineHeight;
        runs.push({
          kind: atom.kind === 'box' ? 'box' : 'text',
          x,
          y: atom.kind === 'box' ? y + (lineHeight - boxSide) / 2 : y,
          w: atom.width,
          h: boxSide,
          text: atom.kind === 'box' ? '' : atom.text,
          spec: { ...atom.spec, dir: atom.level % 2 === 1 ? 'rtl' : 'ltr' },
          span: atom.span,
          rtl: atom.level % 2 === 1,
        });
      }
      x += atom.width;
    }
    widest = Math.max(widest, total);
    y += lineHeight;
    lineCount++;
  };

  for (const paragraph of splitParagraphs(spans)) {
    if (!paragraph.length) {
      // An empty line between two paragraphs keeps its height.
      y += lineHeight;
      lineCount++;
      continue;
    }
    const chars = paragraph.map((c) => c.char);
    const types: BidiClass[] = chars.map((c) => (c === OBJECT ? 'ON' : bidiClass(c.codePointAt(0) ?? 0)));
    const level = paragraphLevel(types, base.dir);
    const levels = resolveLevels(types, level, chars);

    // Words: a run of characters of one source run and one direction, cut at blanks.
    const atoms: Atom[] = [];
    let at = 0;
    while (at < paragraph.length) {
      const first = paragraph[at];
      if (!first) break;
      const lv = levels[at] ?? level;
      const spec = specOf(first.span, one, bold);
      if (first.char === OBJECT) {
        const side = Math.round((first.span.size ?? 1.25) * base.size);
        atoms.push({ kind: 'box', text: OBJECT, span: first.span, level: lv, width: side, spec });
        at++;
        continue;
      }
      const blank = isBlank(first.char);
      let end = at + 1;
      if (!blank && !BREAK_AFTER.test(first.char)) {
        while (end < paragraph.length) {
          const next = paragraph[end];
          if (!next || next.span !== first.span || next.char === OBJECT || isBlank(next.char) || (levels[end] ?? level) !== lv || BREAK_AFTER.test(next.char)) break;
          end++;
        }
      } else if (blank) {
        while (end < paragraph.length && paragraph[end]?.span === first.span && isBlank(paragraph[end]?.char ?? '') && (levels[end] ?? level) === lv) end++;
      }
      const text = chars.slice(at, end).join('');
      if (blank) atoms.push({ kind: 'space', text, span: first.span, level: lv, width: spaceOf(spec) * (end - at), spec });
      else {
        // A word wider than the whole line is cut with an ellipsis: it has nowhere to wrap to.
        const natural = measure(text, spec).width;
        atoms.push({ kind: 'word', text, span: first.span, level: lv, width: Math.min(natural, width), spec: natural > width ? { ...spec, maxWidth: width } : spec });
      }
      at = end;
    }

    // Greedy wrap, in reading order. Pieces of one word (a styled half, a number beside a
    // unit) stay together: a line breaks only at a blank or after a character that allows it.
    let line: Atom[] = [];
    let used = 0;
    let lastBreak = -1;
    let usedAtBreak = 0;
    for (const atom of atoms) {
      if (atom.kind === 'space') {
        lastBreak = line.length;
        usedAtBreak = used;
      } else if (used + atom.width > width + 0.01 && line.length) {
        if (lastBreak >= 0) {
          const rest = line.splice(lastBreak);
          placeLine(line);
          line = rest;
          used -= usedAtBreak;
          while (line.length && line[0]?.kind === 'space') {
            used -= line[0].width;
            line.shift();
          }
        } else {
          placeLine(line);
          line = [];
          used = 0;
        }
        lastBreak = -1;
        usedAtBreak = 0;
      }
      line.push(atom);
      used += atom.width;
      if (atom.kind !== 'space' && BREAK_AFTER.test(atom.text.slice(-1))) {
        lastBreak = line.length;
        usedAtBreak = used;
      }
    }
    if (line.length) placeLine(line);
  }

  return { width: Math.min(widest, width), height: Math.max(y, lineHeight), lines: Math.max(1, lineCount), runs };
}

const isBlank = (char: string): boolean => char === ' ' || char === '\t' || char === ' ';

interface SourceChar {
  char: string;
  span: MenuSpan;
}

/** The runs as characters, cut into paragraphs at every line feed. */
function splitParagraphs(spans: readonly MenuSpan[]): SourceChar[][] {
  const out: SourceChar[][] = [[]];
  const last = (): SourceChar[] => out[out.length - 1] as SourceChar[];
  for (const span of spans) {
    if (span.icon !== undefined || span.image !== undefined) {
      last().push({ char: OBJECT, span });
      continue;
    }
    for (const char of span.text ?? '') {
      if (char === '\n') out.push([]);
      else if (char !== '\r') last().push({ char, span });
    }
  }
  return out;
}
