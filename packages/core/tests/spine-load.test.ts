import { describe, it, expect, vi, beforeEach } from 'vitest';

// `loadSpine` is three calls in an order that matters: the loaders are registered before Assets
// is asked for a Spine file, and the skeleton is made only once both files are there. The runtime
// and Assets are stand-ins that write the order down. (The real runtime under a SpineButton is in
// spine-marrow.test.ts; loading real files needs a browser's image decoding.)
const calls = vi.hoisted(() => ({ order: [] as string[], made: { label: 'a skeleton' } }));

vi.mock('pixi-marrow', () => ({
  registerMarrowAssets: vi.fn(() => void calls.order.push('register')),
  preloadMarrowCode: vi.fn(async (parts: string[]) => void calls.order.push(`preload ${parts.join(',')}`)),
  MarrowSpine: {
    from: vi.fn((options: object) => {
      calls.order.push(`from ${JSON.stringify(options)}`);
      return calls.made;
    }),
  },
}));
vi.mock('pixi.js', () => ({
  Assets: {
    load: vi.fn(async (urls: string[]) => {
      await Promise.resolve();
      calls.order.push(`load ${urls.join(' + ')}`);
    }),
  },
}));

const { loadSpine } = await import('../src/spine/load');
const { setActiveRenderer } = await import('../src/pixi/renderer');

describe('loadSpine', () => {
  beforeEach(() => {
    calls.order.length = 0;
    setActiveRenderer(null);
  });

  it('registers the loaders, loads the skeleton and the atlas, then makes the skeleton with every option', async () => {
    const ticker = { add: () => undefined, remove: () => undefined };
    const spine = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker, label: 'spin' });
    expect(spine).toBe(calls.made);
    expect(calls.order).toEqual(['register', 'load spin.skel + spin.atlas', 'from {"skeleton":"spin.skel","atlas":"spin.atlas","ticker":{},"label":"spin"}']);
  });

  it('rejects, and makes nothing, when a file does not load', async () => {
    const { Assets } = await import('pixi.js');
    vi.mocked(Assets.load).mockRejectedValueOnce(new Error('404'));
    await expect(loadSpine({ skeleton: 'nope.skel', atlas: 'nope.atlas' })).rejects.toThrow('404');
    expect(calls.order).toEqual(['register']);
  });

  // The lower rungs of the renderer ladder (docs/RENDERERS.md).
  it('on Canvas 2D loads pixi-marrow\'s canvas code before the skeleton is made', async () => {
    setActiveRenderer({ kind: 'canvas', lowEnd: true, maxFps: 30, forced: false });
    await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas' });
    expect(calls.order).toEqual(['register', 'load spin.skel + spin.atlas', 'preload canvas', 'from {"skeleton":"spin.skel","atlas":"spin.atlas"}']);
  });

  it('on WebGL1 takes GPU skinning and instancing off, and says so once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setActiveRenderer({ kind: 'webgl1', lowEnd: false, maxFps: null, forced: false });
    await loadSpine({ skeleton: 'a.skel', atlas: 'a.atlas', skinning: 'gpu' });
    await loadSpine({ skeleton: 'a.skel', atlas: 'a.atlas', instancing: 'auto' });
    await loadSpine({ skeleton: 'a.skel', atlas: 'a.atlas' });
    const made = calls.order.filter((c) => c.startsWith('from'));
    expect(made).toEqual([
      'from {"skeleton":"a.skel","atlas":"a.atlas","skinning":"cpu","instancing":"off"}',
      'from {"skeleton":"a.skel","atlas":"a.atlas","instancing":"off","skinning":"cpu"}',
      'from {"skeleton":"a.skel","atlas":"a.atlas"}',
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
