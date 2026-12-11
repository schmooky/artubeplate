import { describe, expect, it } from 'vitest';
import { assetPackConfig, type ResolvedAssets } from '../src/assets/pipeline';

const resolved: ResolvedAssets = { entry: '/game/raw-assets', output: '/game/public/assets', cacheDir: '/game/.assetpack', manifestFile: '/game/.assetpack/manifest.json' } as ResolvedAssets;

describe('the AssetPack config', () => {
  it('runs a game\'s own pipes after the kit\'s', async () => {
    const own = { name: 'bitmap-font' };
    const base = (await assetPackConfig(resolved, {})) as { pipes: unknown[] };
    const more = (await assetPackConfig(resolved, { pipes: [own] })) as { pipes: unknown[] };
    expect(more.pipes.length).toBe(base.pipes.length + 1);
    expect(more.pipes.at(-1)).toBe(own);
  });

  it('lets `assetpack` replace a whole key, pipes included', async () => {
    const config = (await assetPackConfig(resolved, { assetpack: { pipes: [], logLevel: 'info' } })) as { pipes: unknown[]; logLevel: string };
    expect(config.pipes).toEqual([]);
    expect(config.logLevel).toBe('info');
  });
});
