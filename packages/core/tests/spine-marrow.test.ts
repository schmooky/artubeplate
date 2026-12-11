import { describe, it, expect, beforeAll } from 'vitest';
import { Texture } from 'pixi.js';
import { MarrowAsset, MarrowSpine, type Track } from 'pixi-marrow';
import { importAtlas, importSkeleton } from 'pixi-marrow/core';
import { SpineButton } from '../src/spine/button';
import { spineButtonSkin } from '../src/spine/hud-skin';

// The button against the runtime it is meant for, not a fake: pixi-marrow poses a skeleton under
// Node with no renderer, so a small rig written out here is played for real. What is asserted is
// what the runtime did (the animations it started, the pose and the slots after an update), which
// is where a wrong idea of `play`, `queue`, `stop` or `finished` would show.

/** A round button: a body that scales, an icon slot with two attachments, a second skin. */
const SKELETON = {
  skeleton: { hash: 'spine-button-test', spine: '4.2.22', x: -50, y: -50, width: 100, height: 100 },
  bones: [{ name: 'root' }, { name: 'body', parent: 'root' }],
  slots: [
    { name: 'body', bone: 'body', attachment: 'body' },
    { name: 'icon', bone: 'body', attachment: 'play' },
  ],
  skins: [
    { name: 'default', attachments: { body: { body: { width: 100, height: 100 } }, icon: { play: { width: 40, height: 40 }, stop: { width: 40, height: 40 } } } },
    { name: 'gold', attachments: { body: { body: { name: 'play', width: 100, height: 100 } } } },
  ],
  animations: {
    idle: { bones: { body: { scale: [{ time: 0 }, { time: 1 }] } } },
    hover: { bones: { body: { scale: [{ time: 0, x: 1.2, y: 1.2 }, { time: 1, x: 1.2, y: 1.2 }] } } },
    pressed: { bones: { body: { scale: [{ time: 0, x: 0.9, y: 0.9 }] } } },
    press_down: { bones: { body: { scale: [{ time: 0 }, { time: 0.2, x: 0.8, y: 0.8 }] } } },
    glow: { slots: { body: { rgba: [{ time: 0, color: 'ff8800ff' }, { time: 1, color: 'ff8800ff' }] } } },
    flash: { slots: { icon: { rgba: [{ time: 0, color: 'ffffffff' }, { time: 0.3, color: 'ffff00ff' }] } } },
  },
};
const ATLAS = `page.png
size: 128,128
filter: Linear,Linear
body
bounds: 0,0,100,100
play
bounds: 0,0,40,40
stop
bounds: 40,0,40,40
`;

let asset: MarrowAsset;
beforeAll(async () => {
  const atlas = importAtlas(ATLAS);
  asset = await MarrowAsset.fromData({ model: await importSkeleton(SKELETON), atlas, textures: atlas.pages.map(() => Texture.WHITE) });
});

function rig(): { spine: MarrowSpine; started: string[]; step: (seconds: number) => void } {
  // Node has no animation frames: the skeleton is taken off the ticker and moved by hand.
  const spine = new MarrowSpine(asset, { autoUpdate: false });
  const started: string[] = [];
  spine.on('start', (track: Track) => started.push(`${track.animation}@${track.track}`));
  const step = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) spine.update(1 / 60);
  };
  return { spine, started, step };
}

const SIZE = { width: 100, height: 100 };

describe('SpineButton on pixi-marrow', () => {
  it('takes a MarrowSpine as it is and sets its default mix', () => {
    const { spine, started, step } = rig();
    const button = new SpineButton(spine, { size: SIZE, states: { idle: 'idle' }, mix: 0.15 });
    step(0.1);
    expect(started).toEqual(['idle@0']);
    expect(spine.defaultMix).toBe(0.15);
    expect(spine.parent).toBe(button);
    button.destroy();
  });

  it('checks the configuration against the names of the skeleton', () => {
    const { spine } = rig();
    expect(() => new SpineButton(spine, { size: SIZE, states: { idle: 'idle', hover: 'hoover', 'stop.idle': { animation: 'idle', skin: 'silver', slots: { ikon: { alpha: 0 } } } } })).toThrow(
      /no animation "hoover" \(state "hover"\), no skin "silver" \(state "stop.idle"\), no slot "ikon" \(state "stop.idle"\)\. Its animations are "idle", "hover", "pressed", "press_down", "glow", "flash"\./,
    );
    spine.destroy();
  });

  it('plays a transition to its end, then the state that was queued after it', () => {
    const { spine, started, step } = rig();
    const button = new SpineButton(spine, { size: SIZE, mix: 0, states: { idle: 'idle', hover: 'hover', pressed: 'pressed' }, transitions: { '*>pressed': 'press_down' } });
    step(0.1);
    button.change({ pointer: 'hover' });
    step(0.1);
    expect(spine.bone('body').scaleX).toBeCloseTo(1.2, 5);
    button.change({ pointer: 'pressed' });
    step(0.1);
    // Half-way down the press: between the 1 it starts at and the 0.8 it ends at.
    expect(spine.bone('body').scaleX).toBeGreaterThan(0.8);
    expect(spine.bone('body').scaleX).toBeLessThan(1);
    step(0.3);
    expect(started).toEqual(['idle@0', 'hover@0', 'press_down@0', 'pressed@0']);
    expect(spine.bone('body').scaleX).toBeCloseTo(0.9, 5);
    button.destroy();
  });

  it('a reaction covers the state while it plays, and gives the track back when it has played', async () => {
    const { spine, started, step } = rig();
    const button = new SpineButton(spine, { size: SIZE, states: { idle: 'idle' } });
    step(0.1);
    const done = button.oneShot('flash');
    step(0.5);
    // It does not loop, so it holds its last frame for as long as it has the track.
    expect(spine.slot('icon').tint).toBe(0xffff00);
    expect(await done).toBe('complete');
    step(0.3);
    expect(spine.slot('icon').tint).toBe(0xffffff);
    expect(started).toEqual(['idle@0', 'flash@1']);
    expect(button.state).toBe('idle');
    button.destroy();
  });

  it('lays a state on track 1 over the body and fades it out again', () => {
    const { spine, started, step } = rig();
    const button = new SpineButton(spine, { size: SIZE, states: { idle: 'idle', hover: { animation: 'glow', track: 1 } } });
    button.change({ pointer: 'hover' });
    step(0.3);
    expect(started).toEqual(['idle@0', 'glow@1']);
    expect(spine.slot('body').tint).toBe(0xff8800);
    button.change({ pointer: 'idle' });
    step(0.3);
    expect(spine.slot('body').tint).toBe(0xffffff);
    expect(started).toEqual(['idle@0', 'glow@1']); // the idle underneath was never started again
    button.destroy();
  });

  it('swaps attachments and skins with the face, and puts them back', () => {
    const { spine, step } = rig();
    const button = new SpineButton(spine, {
      size: SIZE,
      states: { idle: 'idle', 'stop.idle': { animation: 'idle', slots: { icon: { attachment: 'stop', alpha: 0.5 } } }, 'gold.idle': { animation: 'idle', skin: 'gold', slots: { icon: { attachment: 'stop' } } } },
    });
    step(0.1);
    expect(spine.slot('icon').attachment).toBe('play');
    button.mode = 'stop';
    step(0.1);
    expect(spine.slot('icon').attachment).toBe('stop');
    expect(spine.slot('icon').alpha).toBe(0.5);
    button.mode = 'gold';
    step(0.1);
    expect(spine.skin).toBe('gold');
    // The skin change reset every slot; the override of this face is there all the same.
    expect(spine.slot('icon').attachment).toBe('stop');
    expect(spine.slot('icon').alpha).toBe(1);
    button.mode = '';
    step(0.1);
    expect(spine.skin).toBeNull();
    expect(spine.slot('icon').attachment).toBe('play');
    button.destroy();
  });

  it('greys a disabled button that has no disabled state', () => {
    const { spine, step } = rig();
    const button = new SpineButton(spine, { size: SIZE, states: { idle: 'idle' } });
    button.enabled = false;
    step(0.1);
    expect(spine.tint).toBe(0x808080);
    expect(spine.alpha).toBe(0.6);
    button.enabled = true;
    expect(spine.tint).toBe(0xffffff);
    expect(spine.alpha).toBe(1);
    button.destroy();
  });

  it('as a HUD skin, shows what the HUD says', () => {
    const { spine, started, step } = rig();
    const skin = spineButtonSkin(new SpineButton(spine, { size: SIZE, mix: 0, states: { idle: 'idle', hover: 'hover', pressed: 'pressed' } }));
    skin.update({ state: 'hover', mode: 'stop', busy: false, active: false });
    step(0.1);
    skin.update({ state: 'pressed', mode: 'stop', busy: false, active: false });
    step(0.1);
    expect(started).toEqual(['idle@0', 'hover@0', 'pressed@0']);
    expect(spine.bone('body').scaleX).toBeCloseTo(0.9, 5);
    skin.destroy();
    expect(spine.destroyed).toBe(true);
  });

  it('is destroyed with a reaction still playing, and nothing calls into the dead skeleton', async () => {
    const { spine, step } = rig();
    const button = new SpineButton(spine, { size: SIZE, states: { idle: 'idle', hover: { animation: 'glow', track: 1 } }, transitions: { 'hover>idle': { animation: 'flash', track: 1 } } });
    button.change({ pointer: 'hover' });
    step(0.1);
    button.change({ pointer: 'idle' });
    const done = button.oneShot('flash');
    button.destroy();
    // The runtime resolves every track of a destroyed skeleton, and throws on any call after that.
    expect(await done).toBe('destroyed');
    expect(spine.destroyed).toBe(true);
    expect(() => spine.stop()).toThrow();
    expect(() => button.change({ mode: 'stop', enabled: false })).not.toThrow();
  });
});
