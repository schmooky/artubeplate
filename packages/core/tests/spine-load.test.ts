import { describe, it, expect, vi, beforeEach } from 'vitest';

// `loadSpine` is three calls in an order that matters: the loaders are registered before Assets
// is asked for a Spine file, and the skeleton is made only once both files are there. The runtime
// and Assets are stand-ins that write the order down. (The real runtime under a SpineButton is in
// spine-marrow.test.ts; loading real files needs a browser's image decoding.)
const calls = vi.hoisted(() => ({ order: [] as string[], made: { label: 'a skeleton' } }));

vi.mock('pixi-marrow', () => ({
  registerMarrowAssets: vi.fn(() => void calls.order.push('register')),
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

describe('loadSpine', () => {
  beforeEach(() => {
    calls.order.length = 0;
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
});
