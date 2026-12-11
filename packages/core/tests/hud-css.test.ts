// The Silk HUD reads computed CSS into numbers. These are the readers, on the strings a browser
// returns, plus the two pieces of geometry the mirror leans on (line grouping, prim keys).

import { describe, expect, it } from 'vitest';
import { IDENTITY, applyTextTransform, iconNameOf, linesOf, mulLinear, parseColor, parseMatrix, parseRadius, parseShadows, rotateAbout, rotationOf, scaleOf, splitTopLevel } from '../src/hud/css';
import { primKey, type BoxPrim, type TextPrim } from '../src/hud/mirror';
import { HUD_ICONS, iconOfMask } from '../src/hud/icons';
import { ICONS } from '../src/skin/icons';

describe('parseColor', () => {
  it('reads what getComputedStyle returns', () => {
    expect(parseColor('rgb(255, 94, 0)')).toEqual({ color: 0xff5e00, alpha: 1 });
    expect(parseColor('rgba(0, 0, 0, 0.6)')).toEqual({ color: 0, alpha: 0.6 });
    expect(parseColor('rgb(38 38 38 / 50%)')).toEqual({ color: 0x262626, alpha: 0.5 });
    expect(parseColor('color(srgb 1 0.5 0 / 0.25)')).toEqual({ color: 0xff8000, alpha: 0.25 });
    expect(parseColor('#fa0')).toEqual({ color: 0xffaa00, alpha: 1 });
  });
  it('is null for what paints nothing', () => {
    for (const v of ['transparent', 'rgba(0, 0, 0, 0)', '', 'none', null, undefined, 'linear-gradient(red, blue)']) expect(parseColor(v)).toBeNull();
  });
});

describe('parseShadows', () => {
  it('reads an outer shadow and inset rings in order', () => {
    const s = parseShadows('rgba(0, 0, 0, 0.3) 0px 3px 5px 3px, rgb(255, 94, 0) 0px 0px 0px 3px inset, rgb(255, 255, 255) 0px 0px 0px 5px inset');
    expect(s).toHaveLength(3);
    expect(s[0]).toEqual({ color: 0, alpha: 0.3, x: 0, y: 3, blur: 5, spread: 3, inset: false });
    expect(s[1]).toMatchObject({ color: 0xff5e00, spread: 3, inset: true });
    expect(s[2]).toMatchObject({ color: 0xffffff, spread: 5, inset: true });
  });
  it('handles none and negative offsets', () => {
    expect(parseShadows('none')).toEqual([]);
    expect(parseShadows('rgb(0, 0, 0) -2px -4.5px 6px 0px')[0]).toMatchObject({ x: -2, y: -4.5, blur: 6 });
  });
  it('splits only on top-level commas', () => {
    expect(splitTopLevel('rgba(1, 2, 3, 0.5) 0 0, rgb(4, 5, 6) 1px')).toEqual(['rgba(1, 2, 3, 0.5) 0 0', 'rgb(4, 5, 6) 1px']);
  });
});

describe('geometry', () => {
  it('resolves radii against the box', () => {
    expect(parseRadius('50%', 84, 84)).toBe(42);
    expect(parseRadius('3px', 100, 40)).toBe(3);
    expect(parseRadius('999px', 100, 40)).toBe(20);
    expect(parseRadius('0px', 10, 10)).toBe(0);
  });
  it('reads rotation and scale from a matrix', () => {
    const m = parseMatrix('matrix(0.707107, -0.707107, 0.707107, 0.707107, 0, 0)');
    expect(rotationOf(m)).toBeCloseTo(-Math.PI / 4, 4);
    expect(scaleOf(m)).toBeCloseTo(1, 4);
    expect(parseMatrix('none')).toBe(IDENTITY);
    expect(scaleOf(parseMatrix('matrix(0.96, 0, 0, 0.96, 0, 0)'))).toBeCloseTo(0.96);
    const both = mulLinear(parseMatrix('matrix(0.5, 0, 0, 0.5, 0, 0)'), m);
    expect(scaleOf(both)).toBeCloseTo(0.5, 4);
    expect(rotationOf(both)).toBeCloseTo(-Math.PI / 4, 4);
  });
  it('rotates a point about a centre', () => {
    const p = rotateAbout(10, 0, 0, 0, Math.PI / 2);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });
});

describe('text', () => {
  it('applies text-transform', () => {
    expect(applyTextTransform('Buy bonus', 'uppercase')).toBe('BUY BONUS');
    expect(applyTextTransform('buy bonus', 'capitalize')).toBe('Buy Bonus');
    expect(applyTextTransform('Buy', 'none')).toBe('Buy');
  });
  it('groups words into the lines the browser broke them on', () => {
    const lines = linesOf(
      [
        { text: 'PRESS', x: 30, y: 10, width: 50, height: 14 },
        { text: 'PLAY', x: 82, y: 10.4, width: 40, height: 14 },
        { text: 'BONUS', x: 40, y: 28, width: 60, height: 14 },
      ],
      14,
      true,
    );
    expect(lines.map((l) => l.text)).toEqual(['PRESS PLAY', 'BONUS']);
    // Middle of the extent: from 5 to 102.
    expect(lines[0]!.x).toBeCloseTo(53.5);
    expect(lines[1]).toMatchObject({ x: 40, y: 28 });
    // The painter squeezes a wider line back to this.
    expect(lines[0]!.width).toBeCloseTo(97);
    expect(lines[1]!.width).toBe(60);
  });
  it('centres a tilted line between its outer words', () => {
    const [line] = linesOf(
      [
        { text: 'A', x: 0, y: 0, width: 30, height: 30 },
        { text: 'B', x: 20, y: 1, width: 30, height: 30 },
      ],
      14,
      false,
    );
    expect(line!.x).toBe(10);
  });
});

describe('glyphs', () => {
  it('names a glyph from its class', () => {
    expect(iconNameOf('icon-spin branding-logo')).toBe('spin');
    expect(iconNameOf('Button icon-arrow-up')).toBe('arrow-up');
    expect(iconNameOf('Button')).toBeNull();
  });
  it('finds a glyph by its mask, whatever the quoting', () => {
    expect(iconOfMask(ICONS.plus!)).toBe('plus');
    expect(iconOfMask(ICONS.spin!.replace(/"/g, "'"))).toBe('spin');
    expect(iconOfMask('url("data:image/svg+xml;utf8,<svg/>")')).toBeNull();
  });
  it('draws every glyph the bar uses as a vector', () => {
    for (const name of ['menu', 'spin', 'stop', 'autoplay2', 'arrow-up', 'arrow-down', 'plus', 'minus']) expect(HUD_ICONS[name]).toBeDefined();
  });
});

describe('primKey', () => {
  const box: BoxPrim = { kind: 'box', owner: null, root: 0, source: 'x', x: 10, y: 20, alpha: 1, rotation: 0, width: 100, height: 40, radius: 3, fill: { color: 0x262626, alpha: 1 }, border: null, shadows: [] };
  const text: TextPrim = { kind: 'text', owner: null, root: 0, source: 'BalanceValue', x: 0, y: 0, alpha: 1, rotation: 0, text: '€1,000.00', fontSize: 20, fontWeight: '700', fontFamily: 'Montserrat', letterSpacing: 0, fill: { color: 0xffffff, alpha: 1 } };
  it('is stable under sub-quarter-pixel jitter and changes with what is painted', () => {
    expect(primKey({ ...box, x: 10.05 })).toBe(primKey(box));
    expect(primKey({ ...box, x: 10.5 })).not.toBe(primKey(box));
    expect(primKey({ ...box, fill: { color: 0x333333, alpha: 1 } })).not.toBe(primKey(box));
    expect(primKey({ ...box, alpha: 0.5 })).not.toBe(primKey(box));
    expect(primKey({ ...text, text: '€999.00' })).not.toBe(primKey(text));
  });
});
