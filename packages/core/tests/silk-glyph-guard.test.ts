import { describe, expect, it, vi } from 'vitest';

vi.mock('pixi-silk/text', () => ({ SdfAtlas: { _shared: null } }));

import { guardSilkGlyphs, rebindSilkGlyphs } from '../src/silk/glyph-guard';

interface FakeSource {
  style: object;
  destroyed?: boolean;
}
const source = (): FakeSource => ({ style: {} });
const silk = (glyphs: FakeSource | null, children: unknown[] = []) => ({ shader: { resources: { uGlyphs: glyphs, uGlyphsSampler: glyphs?.style ?? null, uPolys: {} } }, children });
const plain = (children: unknown[] = []) => ({ children });
const ticker = () => {
  const fns: Array<() => void> = [];
  return { add: (fn: () => void) => fns.push(fn), remove: (fn: () => void) => fns.splice(fns.indexOf(fn), 1), tick: () => fns.slice().forEach((f) => f()), count: () => fns.length };
};

describe('rebindSilkGlyphs', () => {
  it('moves the shaders that hold the old, a destroyed or no texture, and only those', () => {
    const old = source();
    const now = source();
    const other = source();
    const dead = { ...source(), destroyed: true };
    const a = silk(old);
    const b = silk(null);
    const c = silk(dead);
    const d = silk(other);
    const e = silk(now);
    const root = plain([a, plain([b, c]), d, e, { children: [], shader: { resources: { uTexture: old } } }]);
    expect(rebindSilkGlyphs(root as never, now, old)).toBe(3);
    for (const g of [a, b, c]) {
      expect(g.shader.resources.uGlyphs).toBe(now);
      expect(g.shader.resources.uGlyphsSampler).toBe(now.style);
    }
    expect(d.shader.resources.uGlyphs).toBe(other);
    expect(e.shader.resources.uGlyphs).toBe(now);
  });

  it('walks under a silk shape too', () => {
    const old = source();
    const now = source();
    const inner = silk(old);
    expect(rebindSilkGlyphs(silk(now, [inner]) as never, now, old)).toBe(1);
    expect(inner.shader.resources.uGlyphs).toBe(now);
  });
});

describe('guardSilkGlyphs', () => {
  it('does nothing until the atlas texture is replaced, then repairs once', () => {
    const first = source();
    let current: FakeSource | null = first;
    const face = silk(first);
    const stage = plain([face]);
    const t = ticker();
    const stop = guardSilkGlyphs({ stage, ticker: t } as never, () => current);
    t.tick();
    expect(face.shader.resources.uGlyphs).toBe(first);
    const second = source();
    current = second;
    first.destroyed = true;
    t.tick();
    expect(face.shader.resources.uGlyphs).toBe(second);
    stop();
    expect(t.count()).toBe(0);
  });

  it('runs one check per stage however many callers start it', () => {
    const t = ticker();
    const stage = plain();
    const a = guardSilkGlyphs({ stage, ticker: t } as never, () => null);
    const b = guardSilkGlyphs({ stage, ticker: t } as never, () => null);
    expect(t.count()).toBe(1);
    a();
    a();
    expect(t.count()).toBe(1);
    b();
    expect(t.count()).toBe(0);
  });

  it('looks again after each frame when it has the renderer', () => {
    const first = source();
    let current: FakeSource = first;
    const face = silk(first);
    const t = ticker();
    const items = new Set<{ postrender(): void }>();
    const renderer = { runners: { postrender: { add: (i: { postrender(): void }) => items.add(i), remove: (i: { postrender(): void }) => items.delete(i) } } };
    const stop = guardSilkGlyphs({ stage: plain([face]), ticker: t, renderer } as never, () => current);
    expect(items.size).toBe(1);
    current = source();
    for (const item of items) item.postrender();
    expect(face.shader.resources.uGlyphs).toBe(current);
    stop();
    expect(items.size).toBe(0);
  });

  it('an atlas made later counts as a change and leaves healthy shaders alone', () => {
    let current: FakeSource | null = null;
    const white = source();
    const face = silk(white);
    const lost = silk(null);
    const t = ticker();
    guardSilkGlyphs({ stage: plain([face, lost]), ticker: t } as never, () => current);
    current = source();
    t.tick();
    expect(face.shader.resources.uGlyphs).toBe(white);
    expect(lost.shader.resources.uGlyphs).toBe(current);
  });
});
