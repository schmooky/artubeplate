// A portrait-only game: where its column goes on a screen, when the turn prompt shows, its copy.
import { describe, it, expect } from 'vitest';
import { PORTRAIT_CSS, PORTRAIT_MESSAGES, portraitLayout, portraitText } from '../src/game/portrait';

describe('portraitLayout: the column', () => {
  it('stands in the middle of a desktop at full height, 9:16 by default', () => {
    expect(portraitLayout({ width: 1440, height: 900 })).toEqual({ mode: 'column', column: { x: 467, y: 0, width: 506, height: 900 } });
    expect(portraitLayout({ width: 1920, height: 1080 }).column).toEqual({ x: 656, y: 0, width: 608, height: 1080 });
  });

  it('takes the aspect it is given', () => {
    expect(portraitLayout({ width: 1600, height: 1000 }, { aspect: 9 / 19.5 }).column).toEqual({ x: 569, y: 0, width: 462, height: 1000 });
  });

  it('fills an upright phone, a 20:9 one, a phone with its browser bars and a tablet held upright', () => {
    for (const [width, height] of [
      [390, 844],
      [360, 800],
      [390, 664],
      [768, 1024],
      [744, 1060],
    ] as const) {
      expect(portraitLayout({ width, height, touch: true }), `${width}×${height}`).toEqual({ mode: 'fill', column: { x: 0, y: 0, width, height } });
    }
  });

  it('a screen narrower than minAspect gets a column of minAspect, centred down the screen', () => {
    expect(portraitLayout({ width: 300, height: 1000 })).toEqual({ mode: 'column', column: { x: 0, y: 150, width: 300, height: 700 } });
  });

  it('wider than maxAspect, the column snaps to the aspect', () => {
    expect(portraitLayout({ width: 830, height: 1000 }).mode).toBe('fill');
    expect(portraitLayout({ width: 900, height: 1000 }).column).toEqual({ x: 169, y: 0, width: 563, height: 1000 });
    expect(portraitLayout({ width: 900, height: 1000 }, { maxAspect: 1 }).mode).toBe('fill');
  });

  it('never runs wider than the screen, and survives a zero-sized one', () => {
    expect(portraitLayout({ width: 0, height: 0 }).column.width).toBeLessThanOrEqual(1);
    const l = portraitLayout({ width: 500, height: 520 }, { aspect: 2 });
    expect(l.column.width).toBeLessThanOrEqual(500);
  });
});

describe('portraitLayout: the turn prompt', () => {
  it('shows on a phone held sideways, and the column keeps the upright size', () => {
    expect(portraitLayout({ width: 844, height: 390, touch: true })).toEqual({ mode: 'turn', column: { x: 0, y: 0, width: 390, height: 844 } });
    expect(portraitLayout({ width: 932, height: 430, touch: true }).mode).toBe('turn');
  });

  it('does not show on a tablet held sideways: the column does', () => {
    expect(portraitLayout({ width: 1024, height: 768, touch: true })).toEqual({ mode: 'column', column: { x: 296, y: 0, width: 432, height: 768 } });
  });

  it('does not show without a touch screen, however small the window', () => {
    expect(portraitLayout({ width: 800, height: 400 }).mode).toBe('column');
    expect(portraitLayout({ width: 800, height: 400, touch: false }).mode).toBe('column');
  });

  it('does not show on an upright phone or a square one', () => {
    expect(portraitLayout({ width: 390, height: 844, touch: true }).mode).toBe('fill');
    expect(portraitLayout({ width: 500, height: 500, touch: true }).mode).toBe('column');
  });

  it('phoneMax moves the line; 0 turns the prompt off', () => {
    expect(portraitLayout({ width: 1024, height: 768, touch: true }, {}, 800).mode).toBe('turn');
    expect(portraitLayout({ width: 844, height: 390, touch: true }, {}, 0)).toEqual({ mode: 'column', column: { x: 313, y: 0, width: 219, height: 390 } });
  });
});

describe('portraitText: the prompt copy', () => {
  it('has English defaults', () => {
    expect(portraitText(undefined)).toEqual({ title: PORTRAIT_MESSAGES.portrait_turn_title, note: PORTRAIT_MESSAGES.portrait_turn_note, dir: 'ltr' });
  });

  it('takes the game messages: the language, then its base, then English', () => {
    const messages = {
      en: { portrait_turn_title: 'Rotate me' },
      de: { portrait_turn_title: 'Bitte drehen', portrait_turn_note: 'Hochformat.' },
    };
    expect(portraitText(messages, 'de-AT')).toMatchObject({ title: 'Bitte drehen', note: 'Hochformat.' });
    expect(portraitText(messages, 'fr')).toMatchObject({ title: 'Rotate me', note: PORTRAIT_MESSAGES.portrait_turn_note });
  });

  it('reads right to left for Arabic and Hebrew', () => {
    expect(portraitText(undefined, 'ar').dir).toBe('rtl');
    expect(portraitText(undefined, 'he-IL').dir).toBe('rtl');
  });
});

describe('the frame CSS', () => {
  it('contains fixed children in the column and stops the icon for reduced motion', () => {
    expect(PORTRAIT_CSS).toMatch(/\.ap-portrait__column \{[^}]*contain: strict/);
    expect(PORTRAIT_CSS).toMatch(/prefers-reduced-motion: reduce\) \{ \.ap-portrait__phone \{ animation: none/);
  });
});
