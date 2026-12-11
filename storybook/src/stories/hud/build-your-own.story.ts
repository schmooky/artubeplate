import { Container, Graphics } from 'pixi.js';
import {
  BlockLayout,
  autoplayButton,
  betStepper,
  buyButton,
  menuButton,
  messageLine,
  readout,
  spinButton,
  turboButton,
  type BlockFace,
  type BlockPainter,
  type BlockStateFaces,
} from '@artubeplate/core/hud';
import { createSafeArea, stageViewport, type Insets } from '@artubeplate/core/scenes';
import { label } from '@artubeplate/core/ui';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

/** Insets to fake, CSS pixels: what a phone's notch and home bar take. */
const PHONE = 'a phone (follows the turn)';
const INSETS: Record<string, Partial<Insets> | null> = {
  'the device': null,
  none: {},
  'phone, upright': { top: 47, bottom: 34 },
  'phone, on its side': { left: 47, right: 47, bottom: 21 },
  'notch on the left': { left: 60 },
  '40 on every side': { top: 40, right: 40, bottom: 40, left: 40 },
};

/** A round button drawn by hand: a gold disc, a triangle to play, a square to stop. */
const goldSpin: BlockPainter = (g, v) => {
  const r = Math.min(v.width, v.height) / 2;
  const fill = v.state === 'disabled' ? 0x3a3d44 : v.state === 'pressed' ? 0xd9a514 : v.state === 'hover' ? 0xffd75e : 0xffc529;
  g.circle(0, 5, r).fill({ color: 0x000000, alpha: 0.35 });
  g.circle(0, 0, r).fill({ color: fill });
  g.circle(0, 0, r - 7).stroke({ width: 4, color: 0x000000, alpha: 0.3 });
  const ink = v.state === 'disabled' ? 0x6b6f78 : 0x15181e;
  if (v.mode === 'stop' || v.mode === 'auto') g.roundRect(-r * 0.28, -r * 0.28, r * 0.56, r * 0.56, 6).fill({ color: ink });
  else g.poly([-r * 0.22, -r * 0.36, -r * 0.22, r * 0.36, r * 0.42, 0]).fill({ color: ink });
  if (v.focused) g.circle(0, 0, r + 6).stroke({ width: 3, color: 0xffffff });
};

/** A green tile per state: any display object works, a sprite, a Spine button. */
function tiles(): BlockStateFaces {
  const tile = (color: number, word: string): Container => {
    const c = new Container();
    c.addChild(new Graphics().roundRect(-60, -60, 120, 120, 30).fill(color).stroke({ width: 4, color: 0x000000, alpha: 0.35 }), label('heading', word, { fontSize: 30 }));
    return c;
  };
  return { idle: tile(0x2fb67c, 'Spin'), hover: tile(0x45cf93, 'Spin'), pressed: tile(0x23905f, 'Spin'), disabled: tile(0x3a3d44, 'Wait') };
}

export default story({
  id: 'hud/build-your-own',
  order: 7,
  group: 'HUD',
  title: 'Build your own bar',
  summary: 'The stock bar off, a layout of your own from ready blocks: other places upright and on its side, clear of a notch.',
  source: 'packages/core/src/hud/blocks.ts',
  viewport: 'desktop',
  controls: {
    insets: { type: 'select', value: PHONE, options: [PHONE, ...Object.keys(INSETS)], label: 'fake safe-area insets' },
    bands: { type: 'boolean', value: true, label: 'show the insets' },
    face: { type: 'select', value: 'stock', options: ['stock', 'painter (gold disc)', 'one object per state'], label: 'spin face' },
    spin: { type: 'action', label: 'spin.press() from code' },
  },
  docs: `
## What it is

A bar made from parts. The game says \`bar: 'own'\`: the stock bar is no longer drawn and takes no
taps. The blocks from \`@artubeplate/core/hud\` stand in for it, each a canvas Container wired to
the same logic (\`game.hud.ui\`), placed by a \`BlockLayout\`.

- **Balance and win** at the top left, or across the top when upright.
- **The bet stepper** at the bottom left, or over the round button when upright.
- **Autoplay, spin, speed** in a column on the right, or a row at the bottom when upright.
- **Menu** at the top right (top left upright), **buy** at the left (top right upright).

Everything stays clear of the safe area and of the HUD's top strip. Pick fake insets to see it on a
desktop: the red bands are what a notch and a home bar would take. Resize the viewport, or pick an
upright one: the groups move to their other places.

## How to use it

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';
import { BlockLayout, spinButton, betStepper, readout, menuButton } from '@artubeplate/core/hud';

createArtubeGame({
  bar: 'own',
  mountView: async (host, ctx) => {
    const hud = ctx.hud!;
    const invalidate = () => ctx.stage?.invalidate();
    const bar = new BlockLayout({ hud, invalidate });
    bar.add([menuButton(hud, { invalidate }), readout(hud, 'balance', { invalidate })], { anchor: 'top-left' });
    bar.add([betStepper(hud, { invalidate })], { anchor: 'bottom-left' });
    bar.add([spinButton(hud, { invalidate })], {
      landscape: { anchor: 'right' },
      portrait: { anchor: 'bottom' },
    });
    ctx.stage!.hud.addChild(bar);
    // …
  },
});
\`\`\`

See [Your own layout](https://artubeplate.schmooky.dev/#layout) for every block and option.

## Gotchas

- A block fires what the stock button fires and greys out when it does. The buy button opens the
  stock buy sheet, and the autoplay button the stock autoplay sheet: those stay HTML.
- Tab still reaches the hidden stock buttons with \`hudOptions: { focus: true }\`; the block whose
  twin has the focus draws a ring (\`view.focused\`).
- The insets are CSS pixels from the browser, read only on a page with \`viewport-fit=cover\`.
`,
  async mount(ctx) {
    const mini = await startMiniGame(ctx, { bar: 'own', hudOptions: { focus: true } });
    const hud = mini.game.hud;
    if (!hud) throw new Error('the HUD did not mount');
    const stage = mini.stage;
    const invalidate = (): void => stage.invalidate();

    // A safe area of the story's own, so faking insets here leaves the page's alone.
    const area = createSafeArea();
    const view = stageViewport(stage);

    // The bands: what the insets take.
    const bands = new Graphics();
    const drawBands = (): void => {
      bands.clear();
      if (!ctx.values.bands) return invalidate();
      const { top, right, bottom, left } = area.insets;
      const w = stage.width;
      const h = stage.height;
      const rects: Array<[number, number, number, number]> = [
        [0, 0, w, top],
        [0, h - bottom, w, bottom],
        [0, 0, left, h],
        [w - right, 0, right, h],
      ];
      for (const [x, y, rw, rh] of rects) if (rw > 0 && rh > 0) bands.rect(x, y, rw, rh).fill({ color: 0xff3b6b, alpha: 0.28 });
      const inner = area.clip({ x: 0, y: 0, width: w, height: h });
      bands.rect(inner.x, inner.y, inner.width, inner.height).stroke({ width: 2, color: 0xff3b6b, alpha: 0.9 });
      invalidate();
    };

    const log = (what: string) => () => ctx.log(`${what} pressed`);
    const spin = spinButton(hud, { invalidate, onPress: log('spin') });
    const auto = autoplayButton(hud, { invalidate, onPress: log('autoplay') });
    const turbo = turboButton(hud, { invalidate, onPress: log('turbo') });
    const menu = menuButton(hud, { invalidate, onPress: log('menu') });
    const buy = buyButton(hud, { invalidate, onPress: log('buy') });
    const bet = betStepper(hud, { invalidate, up: { onPress: log('bet up') }, down: { onPress: log('bet down') } });
    const balance = readout(hud, 'balance', { invalidate });
    const win = readout(hud, 'win', { invalidate });
    const message = messageLine(hud, { invalidate });

    const bar = new BlockLayout({ hud, safeArea: area, viewport: view, invalidate });
    bar.add([balance, win], {
      landscape: { anchor: 'top-left', direction: 'column', gap: 10 },
      portrait: { anchor: 'top', gap: 12 },
    });
    bar.add([menu], { landscape: { anchor: 'top-right' }, portrait: { anchor: 'top-left', offsetY: 84 } });
    bar.add([bet], { landscape: { anchor: 'bottom-left' }, portrait: { anchor: 'bottom', offsetY: -150 } });
    bar.add([auto, spin, turbo], {
      gap: 22,
      landscape: { anchor: 'right', direction: 'column' },
      portrait: { anchor: 'bottom', gap: 40 },
    });
    bar.add([buy], { landscape: { anchor: 'left' }, portrait: { anchor: 'top-right', offsetY: 84 } });
    bar.add([message], { landscape: { anchor: 'bottom', offsetY: -8 }, portrait: { anchor: 'bottom', offsetY: -250 } });
    bar.on('layout', (orientation: string) => ctx.log(`layout: ${orientation}`));
    stage.hud.addChild(bands, bar);

    let faces: BlockStateFaces | null = null;
    const setFace = (name: string): void => {
      const face: BlockFace | undefined = name === 'painter (gold disc)' ? goldSpin : name === 'one object per state' ? (faces ??= tiles()) : undefined;
      // No face: the stock one comes back.
      spin.setFace(face);
    };

    // The insets picked; "a phone" takes the upright or the side ones as the screen turns.
    let picked = String(ctx.values.insets);
    const fake = (): void => {
      const upright = stage.height > stage.width;
      area.simulate(picked === PHONE ? INSETS[upright ? 'phone, upright' : 'phone, on its side']! : (INSETS[picked] ?? null));
    };
    const offArea = area.subscribe(drawBands);
    const offStage = stage.onResize(() => (fake(), drawBands()));
    fake();
    drawBands();
    setFace(String(ctx.values.face));

    ctx.onControl((name, value) => {
      if (name === 'insets') {
        picked = String(value);
        fake();
        ctx.log(`insets: ${JSON.stringify(area.insets)}`);
      }
      if (name === 'bands') drawBands();
      if (name === 'face') setFace(String(value));
      if (name === 'spin') ctx.log(`spin.press() returned ${spin.press()}`);
    });
    ctx.expose('bar', bar);
    ctx.expose('blocks', { spin, auto, turbo, menu, buy, bet, balance, win, message });
    ctx.expose('safeArea', area);

    return () => {
      offArea();
      offStage();
      bar.destroy({ children: true });
      bands.destroy();
      if (faces) for (const f of new Set(Object.values(faces))) f.destroy({ children: true });
      view.dispose();
      area.dispose();
      mini.destroy();
    };
  },
});
