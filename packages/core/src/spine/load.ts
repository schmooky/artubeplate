// Loading a skeleton the way the rest of a game loads its art: through Pixi's Assets.
//
//   const spin = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker });
//
// pixi-marrow registers nothing at import, so Assets does not know what a `.skel` or an `.atlas`
// is until it is told. Forgetting that is the usual first error with the runtime (`not-registered`),
// and `loadSpine` is the three lines that avoid it. Assets owns what it loaded: free it with
// `Assets.unload` once the skeletons made from it are destroyed.
//
// A game whose manifest lists its Spine files loads them with the bundle instead. It must then
// call `registerMarrowAssets()` (from pixi-marrow) before that bundle loads, or Assets does not
// know what the files are. `loadSpine` is still the way to make each skeleton afterwards: the
// load inside it finds the files in the cache.

import { Assets } from 'pixi.js';
import { MarrowSpine, preloadMarrowCode, registerMarrowAssets, type MarrowAssetsOptions, type MarrowNames, type MarrowSpineOptions } from 'pixi-marrow';
import { activeRenderer } from '../pixi/renderer';

/**
 * The aliases (or URLs) of a skeleton and its atlas, and the options of the display object. Pass
 * `ticker: app.ticker` so that the app's speed, frame cap and `stop()` reach the skeleton.
 */
export type LoadSpineOptions = MarrowAssetsOptions & MarrowSpineOptions;

/**
 * Registers pixi-marrow's loaders with Pixi Assets (once: later calls do nothing), loads the
 * skeleton and its atlas with the atlas pages, and returns a new skeleton in its setup pose.
 * Calls for the same files share one asset, so a second button of the same rig costs one instance.
 *
 * Pass the names type that `pixi-marrow typegen` writes to have animation names checked.
 */
export async function loadSpine<N extends MarrowNames = MarrowNames>(options: LoadSpineOptions): Promise<MarrowSpine<N>> {
  registerMarrowAssets();
  await Assets.load([options.skeleton, options.atlas]);
  return MarrowSpine.from<N>(await forRenderer(options));
}

let warned = false;

/**
 * What a skeleton needs on the lower rungs of the renderer ladder (docs/RENDERERS.md). On Canvas
 * 2D pixi-marrow's canvas code is loaded first, or the first frames show no skeleton. On WebGL1
 * `skinning: 'gpu'` and `instancing` draw nothing, so they are taken off, with one warning.
 */
async function forRenderer<T extends LoadSpineOptions>(options: T): Promise<T> {
  const kind = activeRenderer()?.kind;
  if (kind === 'canvas') {
    await preloadMarrowCode(['canvas']).catch((error: unknown) => console.warn('[artubeplate] Spine on Canvas 2D: pixi-marrow could not load its canvas code, skeletons will not draw.', error));
    return options;
  }
  if (kind !== 'webgl1') return options;
  const { skinning, instancing } = options as { skinning?: string; instancing?: string };
  if (skinning !== 'gpu' && (instancing === undefined || instancing === 'off')) return options;
  if (!warned) {
    warned = true;
    console.warn("[artubeplate] Spine on WebGL1: `skinning: 'gpu'` and `instancing` draw nothing there, so this device places vertices on the CPU with no instancing.");
  }
  return { ...options, skinning: 'cpu', instancing: 'off' };
}
