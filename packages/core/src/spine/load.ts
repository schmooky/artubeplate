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
import { MarrowSpine, registerMarrowAssets, type MarrowAssetsOptions, type MarrowNames, type MarrowSpineOptions } from 'pixi-marrow';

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
  return MarrowSpine.from<N>(options);
}
