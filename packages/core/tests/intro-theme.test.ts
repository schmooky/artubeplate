import { describe, it, expect } from 'vitest';
import { Graphics } from 'pixi.js';
import { INTRO_LOOKS, introHighlight, introType, keepLastWord, mixColor, resolveIntroTheme } from '../src/scenes/intro-theme';
import { drawIntroLookBack, drawIntroPager, introGradients, introInnerBox, introLinear } from '../src/scenes/intro-looks';

describe('resolveIntroTheme', () => {
  it('is the plate look when nothing is asked for: a dark square rect, nothing that moves', () => {
    const t = resolveIntroTheme(undefined);
    expect(t).toMatchObject({ look: 'plate', accent: 0xdcfa43, radius: 0, padding: 26, frame: 2, rays: false, idle: false, dots: true, highlight: 'numbers' });
    expect(t.prompt).toEqual({ tap: 'Tap to continue', click: 'Click to continue', motion: 'pulse' });
    // The stroke is a quiet rule, not the accent; the accent is for the highlights.
    expect([t.colors.back[0], t.colors.frame, t.colors.highlight]).toEqual([0x13160e, 0x2b3020, 0xdcfa43]);
    expect(introType('plate')).toEqual({ stroke: { width: 0 }, dropShadow: false });
    expect(introType('framed')).toEqual({});
  });

  it('keeps the framed look in gold one word away', () => {
    const t = resolveIntroTheme('framed');
    expect(t).toMatchObject({ look: 'framed', accent: 0xf2c14e, radius: 26, padding: 28, frame: 7, rays: true });
    // No look moves the insides of a card unless asked.
    expect((['plate', 'framed', 'glass', 'minimal'] as const).map((look) => resolveIntroTheme(look).idle)).toEqual([false, false, false, false]);
    expect(resolveIntroTheme({ look: 'framed', idle: true }).idle).toBe(true);
    expect(t.colors.frame).toBe(0xf2c14e);
  });

  it('takes a look by name, with its own defaults', () => {
    expect(INTRO_LOOKS).toEqual(['plate', 'framed', 'glass', 'minimal']);
    expect(resolveIntroTheme('glass')).toMatchObject({ look: 'glass', radius: 34, frame: 2, bleed: 0, rays: false });
    expect(resolveIntroTheme('minimal')).toMatchObject({ look: 'minimal', frame: 0, rays: false });
    // A look it does not know is the default one.
    expect(resolveIntroTheme({ look: 'neon' as never }).look).toBe('plate');
  });

  it('colours the look from the accent: the theme`s, else the scene`s, else the look`s', () => {
    expect(resolveIntroTheme({ look: 'framed', accent: 0x33ccff }).colors.frame).toBe(0x33ccff);
    expect(resolveIntroTheme({ accent: 0x33ccff }).colors.highlight).toBe(0x33ccff);
    expect(resolveIntroTheme(undefined, 0xff3355).accent).toBe(0xff3355);
    expect(resolveIntroTheme({ accent: 0x33ccff }, 0xff3355).accent).toBe(0x33ccff);
    expect(resolveIntroTheme({ look: 'framed', accent: 0x33ccff }).colors.title).toBe(mixColor(0x33ccff, 0xffffff, 0.62));
  });

  it('lays the game`s changes over the look', () => {
    const t = resolveIntroTheme({ look: 'glass', radius: 12, colors: { text: 0x101010 }, fonts: { family: 'Lilita One' }, prompt: { tap: 'Toca para seguir', motion: 'fade' }, highlight: false, scrim: 2, bleed: -1 });
    expect(t).toMatchObject({ look: 'glass', radius: 12, padding: 30, highlight: false, fonts: { family: 'Lilita One' } });
    expect(t.colors.text).toBe(0x101010);
    expect(t.colors.title).toBe(0xffffff); // the rest of the look's colours stay
    expect(t.prompt).toEqual({ tap: 'Toca para seguir', click: 'Click to continue', motion: 'fade' });
    expect([t.scrim, t.bleed]).toEqual([1, 0]); // kept in range
  });
});

describe('mixColor', () => {
  it('mixes channel by channel', () => {
    expect(mixColor(0x000000, 0xffffff, 0)).toBe(0x000000);
    expect(mixColor(0x000000, 0xffffff, 1)).toBe(0xffffff);
    expect(mixColor(0xff0000, 0x0000ff, 0.5)).toBe(0x800080);
  });
});

describe('introHighlight', () => {
  it('picks out numbers with their multiplier sign or percent', () => {
    expect(introHighlight('Win up to 5,000× the bet', 'numbers')).toEqual({ text: 'Win up to <hi>5,000×</hi> the bet', tagged: true });
    expect(introHighlight('Wilds carry ×2 or x3, at 1.5x for 25%', 'numbers').text).toBe('Wilds carry <hi>×2</hi> or <hi>x3</hi>, at <hi>1.5x</hi> for <hi>25%</hi>');
    expect(introHighlight('3, 4 or 5 Scatters award 8, 12 or 16 spins', 'numbers').text).toBe('<hi>3</hi>, <hi>4</hi> or <hi>5</hi> Scatters award <hi>8</hi>, <hi>12</hi> or <hi>16</hi> spins');
  });

  it('marks words between `**` instead, and nothing when switched off', () => {
    expect(introHighlight('Buy it for **100×** the bet, 3 times', 'numbers').text).toBe('Buy it for <hi>100×</hi> the bet, 3 times');
    expect(introHighlight('**Sticky** wilds, 3 of them', false).text).toBe('<hi>Sticky</hi> wilds, 3 of them');
    expect(introHighlight('3 of them', false)).toEqual({ text: '3 of them', tagged: false });
    expect(introHighlight('No numbers here', 'numbers')).toEqual({ text: 'No numbers here', tagged: false });
  });

  it('takes the game`s own rule, and keeps a `<` of the text from reading as a tag', () => {
    expect(introHighlight('The Golden Cat pays most', /Golden Cat/).text).toBe('The <hi>Golden Cat</hi> pays most');
    expect(introHighlight('Pays <5 or 10', 'numbers').text).toBe('Pays ‹<hi>5</hi> or <hi>10</hi>');
  });
});

describe('the looks without a canvas', () => {
  it('draws flat colours where a gradient needs a canvas', () => {
    expect(introGradients()).toBe(false);
    expect(introLinear([[0, 0xffffff], [1, 0x000000]])).toBeNull();
    for (const look of INTRO_LOOKS) {
      const theme = resolveIntroTheme(look);
      const back = drawIntroLookBack(look, { width: 480, height: 560, k: 1, theme, accent: theme.accent });
      expect(back.label).toBe(`intro-back-${look}`);
      const inner = introInnerBox(look, { width: 480, height: 560, k: 1, theme });
      expect(inner.x).toBe(inner.y);
      expect(inner.width).toBe(480 - inner.x * 2);
    }
  });

  it('draws the pager: one lit pill, the other pages dots', () => {
    const g = drawIntroPager(new Graphics(), 3, 1, 0xf2c14e);
    const b = g.getLocalBounds();
    expect(b.width).toBeGreaterThan(44);
    expect(b.x).toBeCloseTo(-b.width / 2, 6); // centred under the cards
  });
});

describe('keepLastWord', () => {
  it('ties a short last word to the one before it', () => {
    expect(keepLastWord('Each one carries ×2 or ×3.')).toBe('Each one carries ×2 or ×3.');
  });

  it('counts the word without its highlight tags', () => {
    expect(keepLastWord('Each one carries <hi>×2</hi> or <hi>×3</hi>.')).toBe('Each one carries <hi>×2</hi> or <hi>×3</hi>.');
  });

  it('leaves long last words and two-word texts alone', () => {
    expect(keepLastWord('Wilds stick until the feature ends.')).toBe('Wilds stick until the feature ends.');
    expect(keepLastWord('Free spins')).toBe('Free spins');
  });
});
