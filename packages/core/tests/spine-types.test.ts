import { describe, it, expect } from 'vitest';
import type { Container } from 'pixi.js';
import type { MarrowNames, MarrowSpine, Slot, Track } from 'pixi-marrow';
import { SpineButton, type SpineButtonOptions } from '../src/spine/button';
import { spineButtonSkin } from '../src/spine/hud-skin';
import type { loadSpine } from '../src/spine/load';
import type { HudButtonSkin, SpineLike, SpineSlotLike, SpineTrackLike, SpineView } from '../src/spine/types';

// The promise of src/spine/types.ts, held to the compiler: a real `MarrowSpine` is a `SpineView`
// as it is, with no cast and no adapter. Nothing here runs against a skeleton. The assignments are
// the test, and `tsc --noEmit` (the package's typecheck, which covers tests/) is what runs it:
// a pixi-marrow release that renames or retypes one of the calls a button makes fails there.

/** The names type that `pixi-marrow typegen` writes for a skeleton, here by hand. */
interface SpinNames extends MarrowNames {
  animations: 'idle' | 'hover' | 'pressed';
  skins: 'default' | 'gold';
  bones: 'root';
  slots: 'icon';
  events: never;
}

// A skeleton with plain names, and one with the names of its file.
export const plain = (spine: MarrowSpine): SpineView => spine;
export const named = (spine: MarrowSpine<SpinNames>): SpineView => spine;
export const asLike = (spine: MarrowSpine<SpinNames>): SpineLike => spine;
export const asContainer = (spine: MarrowSpine): Container => spine;
// Its handles.
export const track = (t: Track<SpinNames>): SpineTrackLike => t;
export const slot = (s: Slot<SpinNames>): SpineSlotLike => s;
// What `loadSpine` resolves with goes straight into a button, typed names or not.
export const fromLoad = (spine: Awaited<ReturnType<typeof loadSpine<SpinNames>>>, options: SpineButtonOptions): SpineButton => new SpineButton(spine, options);
export const fromPlainLoad = (spine: Awaited<ReturnType<typeof loadSpine>>, options: SpineButtonOptions): SpineButton => new SpineButton(spine, options);
// And the adapter gives the HUD exactly its skin.
export const skin = (button: SpineButton): HudButtonSkin => spineButtonSkin(button);

// The checks above have teeth: something that is not a skeleton is refused.
// @ts-expect-error a container alone plays nothing
export const notASkeleton = (container: Container): SpineView => container;
// @ts-expect-error a skeleton that cannot queue is not enough for transitions
export const noQueue = (spine: Omit<SpineLike, 'queue'>): SpineLike => spine;
// @ts-expect-error `states.idle` is required
export const noIdle: SpineButtonOptions = { size: { width: 1, height: 1 }, states: { hover: 'hover' } };

describe('spine types', () => {
  it('are checked by tsc: a MarrowSpine is a SpineView without a cast', () => {
    // Identity functions, so that the file is a test and not only declarations.
    const view = {} as MarrowSpine;
    expect(plain(view)).toBe(view);
    expect(asContainer(view)).toBe(view);
  });
});
