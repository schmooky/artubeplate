// freezeGame: one picture in place of the game and the HUD, and everything given back exactly.
// The renderer here only records what it was asked to draw, so these cases check the bookkeeping:
// what is captured and when, which layers stop rendering, the order of the callbacks, the fades,
// and that a resize, a lost context or a failed capture all end in a clean release.

import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { freezeGame, type FreezeOptions } from '../src/menu/freeze';
import { createFakeStage, type FakeStage } from '../src/menu/testing';

// Pixi's filters compile shaders when they are made, which needs a browser. These stand in for
// them: the freeze only makes them, sets them on a sprite for one render and destroys them.
const filters = vi.hoisted(() => ({ fail: false, made: [] as string[], destroyed: 0 }));
vi.mock('pixi.js', async (original) => {
  const pixi = await original<typeof import('pixi.js')>();
  class FakeFilter {
    repeatEdgePixels = false;
    constructor(readonly kind: string) {
      if (filters.fail) throw new Error('no filters on this renderer');
      filters.made.push(kind);
    }
    saturate(): void {}
    destroy(): void {
      filters.destroyed++;
    }
  }
  return {
    ...pixi,
    BlurFilter: class extends FakeFilter {
      constructor() {
        super('blur');
      }
    },
    ColorMatrixFilter: class extends FakeFilter {
      constructor() {
        super('colour');
      }
    },
  };
});

/** The freeze's own layer on the stage, when it is up. */
const layerOf = (fake: FakeStage): Container | undefined => fake.stage.app.stage.children.find((c) => c.label === 'artubeplate:freeze');
/** Sharp picture only, no fades: the simplest freeze. */
const plain: FreezeOptions = { blur: 0, desaturate: 0, reducedMotion: true };

describe('freezeGame', () => {
  it('takes one picture of what is under the modal layer, then stops those layers', () => {
    const fake = createFakeStage();
    const log: string[] = [];
    const seen: Array<{ game: boolean; modal: boolean; overlay: boolean }> = [];
    const render = fake.stage.app.renderer.render.bind(fake.stage.app.renderer);
    (fake.stage.app.renderer as unknown as { render: (o: { container: Container; target: unknown }) => void }).render = (options) => {
      // What the capture sees: the game and the HUD, not the modal layer or the dev overlay.
      seen.push({ game: fake.game.visible && fake.game.renderable, modal: fake.modal.visible, overlay: fake.overlay.visible });
      log.push('render');
      (render as unknown as (o: unknown) => void)(options);
    };
    const handle = freezeGame(fake.stage, { ...plain, onFreeze: (frozen) => log.push(`frozen:${frozen}`) });

    expect(fake.renders).toHaveLength(1);
    expect(fake.renders[0]?.container).toBe(fake.stage.app.stage);
    expect(seen).toEqual([{ game: true, modal: false, overlay: false }]);
    // The game is told after its picture is up.
    expect(log).toEqual(['render', 'frozen:true']);
    expect(handle.frozen).toBe(true);

    expect(fake.game.renderable).toBe(false);
    expect(fake.hud.renderable).toBe(false);
    expect(fake.modal.renderable).toBe(true);
    expect(fake.overlay.renderable).toBe(true);
    expect(fake.modal.visible).toBe(true);
    expect(fake.overlay.visible).toBe(true);

    // The picture sits just under the modal layer, above the HUD.
    const layer = layerOf(fake);
    expect(layer).toBeDefined();
    expect(layer?.zIndex).toBeLessThan(fake.modal.zIndex);
    expect(layer?.zIndex).toBeGreaterThan(fake.hud.zIndex);
    expect(layer?.children.length).toBe(2);
  });

  it('gives every layer back the renderable it had, and reports after they draw again', async () => {
    const fake = createFakeStage();
    const hidden = new Container({ label: 'hidden-by-the-game' });
    hidden.renderable = false;
    fake.stage.app.stage.addChild(hidden);
    const order: string[] = [];
    const handle = freezeGame(fake.stage, { ...plain, onFreeze: (frozen) => order.push(`frozen:${frozen}:game=${fake.game.renderable}`) });
    expect(hidden.renderable).toBe(false);
    await handle.release();
    expect(fake.game.renderable).toBe(true);
    expect(fake.hud.renderable).toBe(true);
    // What the game itself had switched off stays off.
    expect(hidden.renderable).toBe(false);
    expect(order).toEqual(['frozen:true:game=false', 'frozen:false:game=true']);
    expect(handle.frozen).toBe(false);
    expect(layerOf(fake)).toBeUndefined();
    expect(fake.tickers).toBe(0);
    expect(fake.holds).toBe(0);
  });

  it('never touches the ticker beyond its own fade', async () => {
    const fake = createFakeStage();
    const round = vi.fn();
    fake.stage.app.ticker.add(round as never);
    const handle = freezeGame(fake.stage, { blur: 0, desaturate: 0, fadeIn: 100, fadeOut: 100, reducedMotion: false });
    fake.step(16, 20);
    // The round's own callback ran every frame; the freeze's is gone once the fade is done.
    expect(round).toHaveBeenCalledTimes(20);
    expect(fake.tickers).toBe(1);
    const done = handle.release();
    fake.step(16, 20);
    await done;
    expect(round).toHaveBeenCalledTimes(40);
    expect(fake.tickers).toBe(1);
  });

  it('fades the veil in over the picture and the whole layer out over the live game', async () => {
    const fake = createFakeStage();
    const handle = freezeGame(fake.stage, { blur: 0, desaturate: 0, dim: 0.5, fadeIn: 200, fadeOut: 100, reducedMotion: false });
    const layer = layerOf(fake);
    const veil = layer?.children[layer.children.length - 1];
    const sharp = layer?.children[0];
    // The sharp picture is solid from the first frame: the switch cannot be seen.
    expect(sharp?.alpha).toBe(1);
    expect(layer?.alpha).toBe(1);
    expect(veil?.alpha).toBe(0);
    expect(fake.game.renderable).toBe(false);
    expect(fake.holds).toBe(1);
    fake.step(100);
    expect(veil?.alpha).toBeCloseTo(0.25);
    fake.step(100);
    expect(veil?.alpha).toBeCloseTo(0.5);
    fake.step(16);
    expect(fake.holds).toBe(0);
    expect(fake.tickers).toBe(0);

    let resolved = false;
    const done = handle.release().then(() => (resolved = true));
    expect(fake.game.renderable).toBe(true);
    expect(fake.holds).toBe(1);
    fake.step(50);
    expect(layer?.alpha).toBeCloseTo(0.5);
    await Promise.resolve();
    expect(resolved).toBe(false);
    fake.step(60);
    await done;
    expect(resolved).toBe(true);
    expect(layerOf(fake)).toBeUndefined();
    expect(fake.holds).toBe(0);
  });

  it('bakes a soft picture once and drops the sharp one when it is covered', () => {
    const fake = createFakeStage();
    filters.made.length = 0;
    filters.destroyed = 0;
    freezeGame(fake.stage, { blur: 12, desaturate: 0.6, fadeIn: 100, reducedMotion: false });
    // The scene once, then the stamp through the filters: two renders, ever.
    expect(fake.renders).toHaveLength(2);
    expect(fake.renders[1]?.container).not.toBe(fake.stage.app.stage);
    // The filters live for that one render: no filter runs while the menu is open.
    expect(filters.made).toEqual(['blur', 'colour']);
    expect(filters.destroyed).toBe(2);
    const layer = layerOf(fake);
    expect(layer?.children).toHaveLength(3);
    expect(layer?.children[1]?.alpha).toBe(0);
    fake.step(50);
    expect(layer?.children[1]?.alpha).toBeCloseTo(0.5);
    fake.step(60);
    // Soft picture and veil: the full-resolution copy is gone.
    expect(layer?.children).toHaveLength(2);
    fake.step(16, 30);
    expect(fake.renders).toHaveLength(2);
  });

  it('keeps the sharp picture under the veil when the filters cannot be made', async () => {
    const fake = createFakeStage();
    filters.fail = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const handle = freezeGame(fake.stage, { blur: 12, desaturate: 0.6, reducedMotion: true });
    filters.fail = false;
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(fake.renders).toHaveLength(1);
    expect(layerOf(fake)?.children).toHaveLength(2);
    expect(fake.game.renderable).toBe(false);
    await handle.release();
    expect(fake.game.renderable).toBe(true);
  });

  it('takes the picture again after a resize, with the layers drawing for that one render', () => {
    const fake = createFakeStage();
    const handle = freezeGame(fake.stage, plain);
    const layer = layerOf(fake);
    fake.resize(844, 390);
    // Stretched at once; taken again two frames later, when the game has laid itself out.
    const sprite = layer?.children[0] as Container;
    expect(sprite.width).toBeCloseTo(844);
    expect(sprite.height).toBeCloseTo(390);
    expect(fake.renders).toHaveLength(1);
    fake.step(16);
    expect(fake.renders).toHaveLength(1);
    let drawingDuringCapture = false;
    const render = fake.stage.app.renderer.render.bind(fake.stage.app.renderer) as unknown as (o: unknown) => void;
    (fake.stage.app.renderer as unknown as { render: (o: unknown) => void }).render = (options) => {
      drawingDuringCapture = fake.game.renderable;
      render(options);
    };
    fake.step(16);
    expect(fake.renders).toHaveLength(2);
    expect(drawingDuringCapture).toBe(true);
    expect(fake.game.renderable).toBe(false);
    expect(layerOf(fake)).toBe(layer);
    fake.step(16, 5);
    expect(fake.tickers).toBe(0);
    void handle.release();
    expect(fake.game.renderable).toBe(true);
  });

  it('takes the picture again when a lost context comes back', () => {
    const fake = createFakeStage();
    const handle = freezeGame(fake.stage, plain);
    fake.emitCanvas('webglcontextrestored');
    fake.step(16, 3);
    expect(fake.renders).toHaveLength(2);
    expect(fake.game.renderable).toBe(false);
    void handle.release();
    // After release the canvas is no longer listened to.
    fake.emitCanvas('webglcontextrestored');
    fake.step(16, 3);
    expect(fake.renders).toHaveLength(2);
    expect(fake.tickers).toBe(0);
  });

  it('degrades to a veil over a live game when the capture fails, and still releases cleanly', async () => {
    const fake = createFakeStage();
    fake.failRenders = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log: boolean[] = [];
    const handle = freezeGame(fake.stage, { ...plain, onFreeze: (frozen) => log.push(frozen) });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    // Nothing was stopped: the game keeps drawing under the veil.
    expect(fake.game.renderable).toBe(true);
    expect(fake.hud.renderable).toBe(true);
    expect(fake.modal.visible).toBe(true);
    expect(layerOf(fake)?.children).toHaveLength(1);
    expect(log).toEqual([true]);
    await handle.release();
    expect(log).toEqual([true, false]);
    expect(layerOf(fake)).toBeUndefined();
  });

  it('stops what joins the stage behind the picture, and gives it back', async () => {
    const fake = createFakeStage();
    const handle = freezeGame(fake.stage, plain);
    const late = new Container({ label: 'late' });
    fake.stage.app.stage.addChild(late);
    expect(late.renderable).toBe(false);
    const above = new Container({ label: 'above', zIndex: 3000 });
    fake.stage.app.stage.addChild(above);
    expect(above.renderable).toBe(true);
    await handle.release();
    expect(late.renderable).toBe(true);
  });

  it('is shared: the game thaws when the last holder lets go', async () => {
    const fake = createFakeStage();
    const log: string[] = [];
    const menu = freezeGame(fake.stage, { ...plain, onFreeze: (f) => log.push(`menu:${f}`) });
    const dialog = freezeGame(fake.stage, { ...plain, onFreeze: (f) => log.push(`dialog:${f}`) });
    expect(fake.renders).toHaveLength(1);
    await menu.release();
    expect(fake.game.renderable).toBe(false);
    expect(layerOf(fake)).toBeDefined();
    await dialog.release();
    expect(fake.game.renderable).toBe(true);
    expect(layerOf(fake)).toBeUndefined();
    expect(log).toEqual(['menu:true', 'dialog:true', 'menu:false', 'dialog:false']);
    // Releasing twice is harmless.
    await dialog.release();
    expect(log).toHaveLength(4);
  });

  it('takes over a fade-out that is still running, without a blink', () => {
    const fake = createFakeStage();
    const first = freezeGame(fake.stage, { blur: 0, desaturate: 0, dim: 0.6, fadeIn: 100, fadeOut: 100, reducedMotion: false });
    fake.step(16, 10);
    void first.release();
    fake.step(40);
    expect(layerOf(fake)?.alpha).toBeCloseTo(0.6);
    const second = freezeGame(fake.stage, { blur: 0, desaturate: 0, dim: 0.6, fadeIn: 100, fadeOut: 100, reducedMotion: false });
    const layer = layerOf(fake);
    const veil = layer?.children[layer.children.length - 1];
    // A fresh picture of the live game, and the veil where the old one had faded to.
    expect(fake.renders).toHaveLength(2);
    expect(layer?.alpha).toBe(1);
    expect(veil?.alpha).toBeCloseTo(0.36);
    expect(fake.game.renderable).toBe(false);
    expect(fake.stage.app.stage.children.filter((c) => c.label === 'artubeplate:freeze')).toHaveLength(1);
    void second.release();
  });

  it('waits for a round to end when given the busy rule', async () => {
    const fake = createFakeStage();
    let busy = true;
    const log: boolean[] = [];
    const handle = freezeGame(fake.stage, { ...plain, busy: () => busy, onFreeze: (f) => log.push(f) });
    expect(handle.frozen).toBe(false);
    fake.step(16, 5);
    expect(fake.renders).toHaveLength(0);
    expect(fake.game.renderable).toBe(true);
    busy = false;
    fake.step(16);
    await handle.ready;
    expect(handle.frozen).toBe(true);
    expect(log).toEqual([true]);
    expect(fake.game.renderable).toBe(false);
    await handle.release();
    expect(log).toEqual([true, false]);
  });

  it('can be released before the round it waited for has ended', async () => {
    const fake = createFakeStage();
    const log: boolean[] = [];
    const handle = freezeGame(fake.stage, { ...plain, busy: () => true, onFreeze: (f) => log.push(f) });
    await handle.release();
    await handle.ready;
    fake.step(16, 5);
    expect(log).toEqual([]);
    expect(fake.tickers).toBe(0);
    expect(fake.renders).toHaveLength(0);
  });

  it('hands the backdrop to the caller when asked: nothing captured, the game keeps drawing', async () => {
    const fake = createFakeStage();
    const glass = new Container({ label: 'glass' });
    let removed = false;
    const handle = freezeGame(fake.stage, {
      ...plain,
      backdrop: (layer) => {
        layer.addChild(glass);
        return () => (removed = true);
      },
    });
    expect(fake.renders).toHaveLength(0);
    expect(fake.game.renderable).toBe(true);
    expect(glass.parent?.label).toBe('artubeplate:freeze');
    await handle.release();
    expect(removed).toBe(true);
  });

  it('ends quietly when the stage was destroyed before the freeze was let go', async () => {
    const fake = createFakeStage();
    const log: boolean[] = [];
    const handle = freezeGame(fake.stage, { blur: 0, desaturate: 0, fadeIn: 100, fadeOut: 100, reducedMotion: false, onFreeze: (f) => log.push(f) });
    // What Pixi leaves of a destroyed application.
    const app = fake.stage.app as unknown as { stage: Container | null; ticker: unknown };
    app.stage?.destroy({ children: true });
    app.stage = null;
    app.ticker = null;
    await expect(handle.release()).resolves.toBeUndefined();
    expect(log).toEqual([true, false]);
    expect(handle.frozen).toBe(false);
  });

  it('survives a callback that throws', async () => {
    const fake = createFakeStage();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const handle = freezeGame(fake.stage, {
      ...plain,
      onFreeze: () => {
        throw new Error('game bug');
      },
    });
    expect(fake.game.renderable).toBe(false);
    await handle.release();
    warn.mockRestore();
    expect(fake.game.renderable).toBe(true);
  });
});
