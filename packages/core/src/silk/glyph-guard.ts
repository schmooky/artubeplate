// A guard against one failure of pixi-silk 1.6: a frame that dies in `GlTextureSystem.bind` with
// "Cannot read properties of null (reading 'source')".
//
// Every SilkGraphics shader samples the glyph atlas (`uGlyphs`), whether it draws text or not.
// pixi-silk creates a new atlas texture when the atlas grows (more glyphs than fit), and moves
// the shaders that HAVE drawn a glyph to it. A shape that never drew one (a button face, a card
// back, a panel) keeps pointing at the old texture, which is destroyed a moment later. The next
// time that shape is drawn, the renderer throws and the frame is lost; a shape drawn every frame
// then loses every frame.
//
// The guard watches the shared atlas. When its texture is replaced it walks the stage once and
// points every silk shader that still holds the old (or a dead) texture at the new one. The cost
// in a frame where nothing changed is one comparison.

import type { Container, Ticker } from 'pixi.js';
import { SdfAtlas } from 'pixi-silk/text';

interface GlyphSource {
  readonly style: unknown;
  readonly destroyed?: boolean;
}

interface SilkResources {
  uGlyphs: GlyphSource | null;
  uGlyphsSampler: unknown;
}

const silkResources = (node: unknown): SilkResources | null => {
  const res = (node as { shader?: { resources?: Record<string, unknown> } | null }).shader?.resources;
  return res && 'uGlyphs' in res && 'uPolys' in res ? (res as unknown as SilkResources) : null;
};

/**
 * Points every silk shader under `root` that holds `old`, a destroyed texture or none at `source`.
 * Returns how many it moved.
 */
export function rebindSilkGlyphs(root: Container, source: GlyphSource, old: GlyphSource | null = null): number {
  let moved = 0;
  const walk = (node: Container): void => {
    const res = silkResources(node);
    if (res) {
      const now = res.uGlyphs;
      if (now !== source && (now == null || now === old || now.destroyed)) {
        res.uGlyphs = source;
        res.uGlyphsSampler = source.style;
        moved++;
      }
    }
    const children = node.children;
    if (children) for (let i = 0; i < children.length; i++) walk(children[i] as Container);
  };
  walk(root);
  return moved;
}

/** The shared atlas's texture, without creating the atlas for a game that has drawn no text yet. */
function sharedSource(): GlyphSource | null {
  const cls = SdfAtlas as unknown as { _shared?: SdfAtlas | null };
  const atlas = '_shared' in cls ? cls._shared : SdfAtlas.shared;
  return atlas ? (atlas.source as unknown as GlyphSource) : null;
}

export interface SilkGlyphGuardTarget {
  readonly stage: Container;
  readonly ticker: Ticker;
  /**
   * The renderer, when there is one to ask: the guard then looks again right after each frame, so
   * an atlas that grew while the frame was drawn is repaired before its old texture is destroyed
   * (Pixi warns about a texture destroyed while bound).
   */
  readonly renderer?: { readonly runners?: { readonly postrender?: { add(item: object): unknown; remove(item: object): unknown } } };
}

const guards = new WeakMap<Container, { uses: number; stop: () => void }>();

/**
 * Starts the guard for a Pixi application (anything with `stage` and `ticker`). Safe to call from
 * several places: one guard runs per stage, and it stops when the last caller has called the
 * function this returns. The core starts it for its own stage; call it yourself for a Pixi
 * application of your own that draws SilkGraphics next to pixi-silk text.
 */
export function guardSilkGlyphs(target: SilkGlyphGuardTarget, read: () => GlyphSource | null = sharedSource): () => void {
  const { stage, ticker } = target;
  let entry = guards.get(stage);
  if (!entry) {
    let last = read();
    const check = (): void => {
      const now = read();
      if (now === last) return;
      const old = last;
      last = now;
      if (now && !stage.destroyed) rebindSilkGlyphs(stage, now, old);
    };
    // Before the frame is drawn: the HUD's and the game's own updates run at the default
    // priority, the renderer after them.
    ticker.add(check, undefined, -10);
    const after = { postrender: check };
    const runner = target.renderer?.runners?.postrender;
    runner?.add(after);
    entry = {
      uses: 0,
      stop: () => {
        ticker.remove(check);
        runner?.remove(after);
      },
    };
    guards.set(stage, entry);
  }
  entry.uses++;
  const held = entry;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--held.uses > 0) return;
    held.stop();
    guards.delete(stage);
  };
}
