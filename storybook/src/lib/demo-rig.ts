// Spine rigs built in code, for the stories that need a skeleton. The repository ships no Spine
// art, so the atlas page is painted on a canvas and the skeleton is Spine 4.2 JSON written out
// below: the same data an animator's export contains, small enough to read. pixi-marrow imports
// both in the browser exactly as it imports a `.json` + `.atlas` pair from disk.
//
// In a game none of this exists: `loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas' })`.

import { Texture, type Ticker } from 'pixi.js';
import { MarrowAsset, MarrowSpine } from 'pixi-marrow';
import { importAtlas, importSkeleton } from 'pixi-marrow/core';

export interface DemoRig {
  spine: MarrowSpine;
  /** Frees the asset and the painted page (the skeleton itself is the caller's to destroy). */
  destroy(): void;
}

async function build(json: object, atlasText: string, page: HTMLCanvasElement, ticker: Ticker): Promise<DemoRig> {
  const atlas = importAtlas(atlasText);
  const texture = Texture.from(page);
  const asset = await MarrowAsset.fromData({ model: await importSkeleton(json), atlas, textures: atlas.pages.map(() => texture) });
  const spine = new MarrowSpine(asset, { ticker });
  return {
    spine,
    destroy() {
      if (!spine.destroyed) spine.destroy();
      texture.destroy(true);
    },
  };
}

const disc = (g: CanvasRenderingContext2D, x: number, y: number, size: number, top: string, bottom: string, rim: string): void => {
  const c = size / 2;
  const body = g.createLinearGradient(0, y, 0, y + size);
  body.addColorStop(0, top);
  body.addColorStop(1, bottom);
  g.fillStyle = body;
  g.beginPath();
  g.arc(x + c, y + c, c - 8, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = rim;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.ellipse(x + c, y + c * 0.55, c * 0.62, c * 0.3, 0, 0, Math.PI * 2);
  g.fill();
};

// ── the button ──────────────────────────────────────────────────────────────
// A round button, 200 units across, drawn around the origin. One skeleton, two faces (the icon
// slot shows `play` or `stop`), a second skin (`gold`), a glow slot the animations fade in.
const BUTTON_ATLAS = `button.png
size: 640,256
filter: Linear,Linear
body
bounds: 0,0,200,200
body_gold
bounds: 208,0,200,200
play
bounds: 416,0,96,96
stop
bounds: 520,0,96,96
glow
bounds: 416,104,128,128
`;

const s = (x: number, y = x): { x: number; y: number } => ({ x, y });
const BUTTON = {
  skeleton: { hash: 'storybook-button', spine: '4.2.22', x: -100, y: -100, width: 200, height: 200 },
  bones: [{ name: 'root' }, { name: 'body', parent: 'root' }, { name: 'icon', parent: 'body' }],
  slots: [
    { name: 'glow', bone: 'body', attachment: 'glow', color: 'ffffff00' },
    { name: 'body', bone: 'body', attachment: 'body' },
    { name: 'icon', bone: 'icon', attachment: 'play' },
  ],
  skins: [
    {
      name: 'default',
      attachments: {
        glow: { glow: { width: 128, height: 128, scaleX: 2.2, scaleY: 2.2 } },
        body: { body: { width: 200, height: 200 } },
        icon: { play: { width: 96, height: 96 }, stop: { width: 96, height: 96 } },
      },
    },
    { name: 'gold', attachments: { body: { body: { name: 'body_gold', width: 200, height: 200 } } } },
  ],
  animations: {
    // A slow breath. Loops; first and last key are the same pose.
    idle: { bones: { body: { scale: [{ time: 0, ...s(1) }, { time: 1, ...s(1.04) }, { time: 2, ...s(1) }] } } },
    // Bigger, with the glow up. Loops.
    hover: {
      bones: { body: { scale: [{ time: 0, ...s(1.1) }, { time: 0.5, ...s(1.14) }, { time: 1, ...s(1.1) }] } },
      slots: { glow: { rgba: [{ time: 0, color: 'ffffff99' }, { time: 0.5, color: 'ffffffcc' }, { time: 1, color: 'ffffff99' }] } },
    },
    // Held down: one pose.
    pressed: { bones: { body: { scale: [{ time: 0, ...s(0.92) }] } } },
    // The way down: a one-shot that overshoots, then the `pressed` pose takes over.
    press_down: { bones: { body: { scale: [{ time: 0, ...s(1.05) }, { time: 0.08, ...s(0.86) }, { time: 0.14, ...s(0.92) }] } } },
    // The other face at rest: the glow pulses while the round runs.
    stop_idle: { slots: { glow: { rgba: [{ time: 0, color: 'ff6a5a55' }, { time: 0.4, color: 'ff6a5acc' }, { time: 0.8, color: 'ff6a5a55' }] } } },
    // Between the faces: the icon flips over.
    play_to_stop: { bones: { icon: { rotate: [{ time: 0, value: 0 }, { time: 0.25, value: -180 }], scale: [{ time: 0, ...s(1) }, { time: 0.12, ...s(0.5) }, { time: 0.25, ...s(1) }] } } },
    // A one-shot for the game to fire (`oneShot('win')`).
    win: {
      bones: { body: { scale: [{ time: 0, ...s(1) }, { time: 0.15, ...s(1.3) }, { time: 0.5, ...s(1) }] } },
      slots: { glow: { rgba: [{ time: 0, color: 'ffe066ff' }, { time: 0.5, color: 'ffe06600' }] } },
    },
  },
};

function buttonPage(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  disc(g, 0, 0, 200, '#4aa8ff', '#1747b5', '#dff1ff');
  disc(g, 208, 0, 200, '#ffe27a', '#c57a00', '#fff6d6');
  g.fillStyle = '#ffffff';
  g.beginPath(); // play
  g.moveTo(416 + 30, 14);
  g.lineTo(416 + 84, 48);
  g.lineTo(416 + 30, 82);
  g.closePath();
  g.fill();
  g.beginPath(); // stop
  g.roundRect(520 + 20, 20, 56, 56, 8);
  g.fill();
  const glow = g.createRadialGradient(480, 168, 0, 480, 168, 64);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(416, 104, 128, 128);
  return canvas;
}

/** A round button rig: animations `idle`, `hover`, `pressed`, `press_down`, `stop_idle`, `play_to_stop`, `win`; skins `default`, `gold`; slots `glow`, `body`, `icon` (attachments `play`, `stop`). */
export const buttonRig = (ticker: Ticker): Promise<DemoRig> => build(BUTTON, BUTTON_ATLAS, buttonPage(), ticker);

// ── the announcer ───────────────────────────────────────────────────────────
// A banner authored for a 1920×1080 frame around the origin: a plate, two stars, and two EMPTY
// slots (`title`, `amount`) on bones of their own, where the game puts its texts. Three
// animations by the contract's default names, and a `count` event in the intro.
const BANNER_ATLAS = `banner.png
size: 1024,512
filter: Linear,Linear
plate
bounds: 0,0,900,360
star
bounds: 904,0,110,110
`;

const BANNER = {
  skeleton: { hash: 'storybook-banner', spine: '4.2.22', x: -450, y: -180, width: 900, height: 360 },
  bones: [
    { name: 'root' },
    { name: 'plate', parent: 'root' },
    { name: 'title', parent: 'plate', y: 70 },
    { name: 'amount', parent: 'plate', y: -60 },
    { name: 'starL', parent: 'plate', x: -430, y: 150 },
    { name: 'starR', parent: 'plate', x: 430, y: 150 },
  ],
  slots: [
    { name: 'plate', bone: 'plate', attachment: 'plate' },
    { name: 'starL', bone: 'starL', attachment: 'star' },
    { name: 'starR', bone: 'starR', attachment: 'star' },
    { name: 'title', bone: 'title' },
    { name: 'amount', bone: 'amount' },
  ],
  skins: [
    {
      name: 'default',
      attachments: {
        plate: { plate: { width: 900, height: 360 } },
        starL: { star: { width: 110, height: 110 } },
        starR: { star: { width: 110, height: 110 } },
      },
    },
  ],
  events: { count: {}, slam: {} },
  animations: {
    // Once; ends in the pose `loop` starts from.
    intro: {
      bones: {
        plate: { scale: [{ time: 0, ...s(0) }, { time: 0.35, ...s(1.15) }, { time: 0.55, ...s(0.97) }, { time: 0.8, ...s(1) }] },
        starL: { rotate: [{ time: 0, value: 0 }, { time: 0.8, value: 360 }], scale: [{ time: 0, ...s(0) }, { time: 0.5, ...s(0) }, { time: 0.8, ...s(1) }] },
        starR: { rotate: [{ time: 0, value: 0 }, { time: 0.8, value: -360 }], scale: [{ time: 0, ...s(0) }, { time: 0.5, ...s(0) }, { time: 0.8, ...s(1) }] },
      },
      events: [
        { time: 0.35, name: 'slam' },
        { time: 0.6, name: 'count' },
      ],
    },
    // Seamless: first and last key are the same pose.
    loop: {
      bones: {
        plate: { scale: [{ time: 0, ...s(1) }, { time: 1, ...s(1.03) }, { time: 2, ...s(1) }] },
        starL: { rotate: [{ time: 0, value: 0 }, { time: 2, value: 360 }] },
        starR: { rotate: [{ time: 0, value: 0 }, { time: 2, value: -360 }] },
      },
    },
    // Once; ends with nothing visible.
    outro: {
      bones: {
        plate: { scale: [{ time: 0, ...s(1) }, { time: 0.15, ...s(1.1) }, { time: 0.45, ...s(0) }] },
        starL: { scale: [{ time: 0, ...s(1) }, { time: 0.3, ...s(0) }] },
        starR: { scale: [{ time: 0, ...s(1) }, { time: 0.3, ...s(0) }] },
      },
    },
  },
};

function bannerPage(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const body = g.createLinearGradient(0, 0, 0, 360);
  body.addColorStop(0, '#7a2bd9');
  body.addColorStop(1, '#2a0f5c');
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(10, 10, 880, 340, 60);
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = '#ffd23f';
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,210,63,0.5)';
  g.beginPath();
  g.roundRect(34, 34, 832, 292, 40);
  g.stroke();
  g.fillStyle = '#ffd23f';
  g.beginPath(); // star
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 52 : 22;
    g.lineTo(959 + r * Math.sin((Math.PI / 5) * i), 55 - r * Math.cos((Math.PI / 5) * i));
  }
  g.closePath();
  g.fill();
  return canvas;
}

/** A banner rig: animations `intro`, `loop`, `outro`; empty slots `title` and `amount`; events `slam`, `count`. */
export const bannerRig = (ticker: Ticker): Promise<DemoRig> => build(BANNER, BANNER_ATLAS, bannerPage(), ticker);
