// Right to left: which languages mirror the bar, the root's dir that the skin and the Silk HUD
// read, the skin rules that move what flex does not, and the Silk text that keeps its word order.
import { describe, it, expect } from 'vitest';
import type { DomHud } from '@open-slot-ui/dom';
import { directionOf } from '../src/ui/direction';
import { hudDirection } from '../src/game/hudAdapter';
import { linesOf } from '../src/hud/css';
import { artubeplateSkinCss } from '../src/skin';

/** A root with attributes and a locale signal, enough for hudDirection. */
function fakeHud(locale: string) {
  const attrs = new Map<string, string>();
  const subs = new Set<(v: string) => void>();
  let value = locale;
  const hud = {
    root: {
      setAttribute: (k: string, v: string) => void attrs.set(k, v),
      removeAttribute: (k: string) => void attrs.delete(k),
      getAttribute: (k: string) => attrs.get(k) ?? null,
    },
    ui: {
      locale: {
        get: () => value,
        subscribe: (fn: (v: string) => void) => {
          subs.add(fn);
          return () => subs.delete(fn);
        },
      },
    },
  } as unknown as Pick<DomHud, 'root' | 'ui'>;
  const setLocale = (next: string): void => {
    value = next;
    for (const fn of subs) fn(next);
  };
  return { hud, dir: () => attrs.get('dir') ?? null, setLocale, listeners: () => subs.size };
}

describe('directionOf', () => {
  it('reads the right-to-left languages', () => {
    for (const lang of ['ar', 'he', 'fa', 'ur', 'ps', 'yi', 'iw', 'ckb']) expect(directionOf(lang)).toBe('rtl');
    for (const lang of ['en', 'de', 'ru', 'tr', 'ja', 'hi', 'ku']) expect(directionOf(lang)).toBe('ltr');
  });
  it('takes a tag, in any case, with either separator', () => {
    expect(directionOf('ar-EG')).toBe('rtl');
    expect(directionOf('FA_ir')).toBe('rtl');
    expect(directionOf(' en-US ')).toBe('ltr');
  });
  it('lets a script subtag win over the language', () => {
    expect(directionOf('az-Arab')).toBe('rtl');
    expect(directionOf('pa-Arab-PK')).toBe('rtl');
    expect(directionOf('ks-Deva')).toBe('ltr');
    expect(directionOf('ar-Latn')).toBe('ltr');
  });
});

describe('hudDirection', () => {
  it('mirrors the bar for an Arabic session and leaves an English one without dir', () => {
    const ar = fakeHud('ar');
    hudDirection(ar.hud);
    expect(ar.dir()).toBe('rtl');
    const en = fakeHud('en');
    hudDirection(en.hud);
    expect(en.dir()).toBeNull();
  });
  it('follows a language change while auto', () => {
    const f = fakeHud('en');
    hudDirection(f.hud, 'auto');
    f.setLocale('he');
    expect(f.dir()).toBe('rtl');
    f.setLocale('de');
    expect(f.dir()).toBeNull();
  });
  it('holds a fixed direction whatever the language', () => {
    const f = fakeHud('ar');
    hudDirection(f.hud, 'ltr');
    expect(f.dir()).toBeNull();
    expect(f.listeners()).toBe(0);
    const g = fakeHud('en');
    hudDirection(g.hud, 'rtl');
    expect(g.dir()).toBe('rtl');
  });
  it('lets go of the root and the signal on dispose', () => {
    const f = fakeHud('ar');
    const off = hudDirection(f.hud);
    off();
    expect(f.dir()).toBeNull();
    expect(f.listeners()).toBe(0);
  });
});

describe('the skin in right to left', () => {
  const block = artubeplateSkinCss.slice(artubeplateSkinCss.indexOf('right to left ──'));
  const rules = block.split('\n').filter((l) => l.includes('{'));

  it('scopes every right-to-left rule to dir="rtl", so a left-to-right bar is untouched', () => {
    expect(rules.length).toBeGreaterThan(10);
    for (const rule of rules) expect(rule.startsWith('.OpenSlotUiContainer[dir="rtl"]')).toBe(true);
  });
  it('hangs the buy button off the right of the plate on a desktop', () => {
    expect(block).toMatch(/:not\(\[data-channel="mobile"\]\) \.ToggleButton__container--feature-buy \{ right: auto; left: 100%;/);
  });
  it('keeps the SPIN lane in its own order on a phone held sideways', () => {
    expect(block).toMatch(/\[data-orientation="landscape"\] \.ActionPanel \{ direction: ltr; \}/);
  });
});

describe('Silk text in right to left', () => {
  it('keeps the words of a right-to-left line in the order the node holds them', () => {
    // "رصيد الحساب" laid out right to left: the first word stands on the right.
    const [line] = linesOf(
      [
        { text: 'رصيد', x: 80, y: 10, width: 40, height: 14 },
        { text: 'الحساب', x: 30, y: 10, width: 50, height: 14 },
      ],
      14,
      true,
    );
    expect(line!.text).toBe('رصيد الحساب');
    // Middle of the extent: from 5 to 100.
    expect(line!.x).toBeCloseTo(52.5);
  });
  it('keeps a Latin label whole when the bar runs right to left', () => {
    // PRESS PLAY TO SPIN! in a right-to-left box: the browser may place the words in any order on
    // screen; the text stays as written and the shaper places the "!".
    const [line] = linesOf(
      [
        { text: 'PRESS', x: 60, y: 10, width: 50, height: 14 },
        { text: 'PLAY', x: 105, y: 10, width: 40, height: 14 },
        { text: 'TO', x: 135, y: 10, width: 20, height: 14 },
        { text: 'SPIN!', x: 20, y: 10, width: 40, height: 14 },
      ],
      14,
      true,
    );
    expect(line!.text).toBe('PRESS PLAY TO SPIN!');
  });
});
