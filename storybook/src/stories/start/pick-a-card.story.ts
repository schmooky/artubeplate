// PICK A CARD: a complete game that is not a slot, in one file. It is the kit's example of what a
// non-slot game is made of:
//
//   1. a GameConfig that says so (`freeSpins: false`, its own idle line, its own rules);
//   2. an `interpretBook` that keeps the one fact the game shows: how many bets the round pays;
//   3. a view (three cards on the core's Pixi stage) with the hooks the core calls;
//   4. one Present phase: wait for the pick, turn the card, go to `settle`.
//
// Everything else is the core's: the loader, the session, the wallet, the HUD (painted on the
// canvas by pixi-silk), autoplay, turbo, the slam, errors and reconnects, and on the mock RGS the
// cheats isle on the right edge.

import { Container, Graphics, type Application, type Text } from 'pixi.js';
import { gsap } from 'gsap';
import { createArtubeGame, type GameConfig, type Phase, type ViewHooks } from '@artubeplate/core';
import { loadArtifact, type LoadedArtifact } from '@artubeplate/core/math';
import { SmartContainer, hudPlayArea, type HudPlayArea } from '@artubeplate/core/scenes';
import { ensureFonts, label } from '@artubeplate/core/ui';
import { disposeGame } from '../../lib/dispose-game';
import { story } from '../../story';

// ── 1. the config ────────────────────────────────────────────────────────────
const CONFIG: GameConfig = {
  title: 'Pick a Card',
  version: '0.1.0',
  // No free spins: the rules audit and the HUD's counter know not to look for them.
  freeSpins: false,
  // The HUD's own copy, key by key. A game without reels does not SPIN.
  messages: { en: { press_play: 'PRESS PLAY TO DEAL!' } },
  rules: [
    { kind: 'heading', id: 'how', text: 'How to play' },
    { kind: 'steps', id: 'steps', ordered: true, items: ['Choose your bet.', 'Press PLAY: three cards are dealt face down.', 'Pick a card. It turns and shows what the round pays.'] },
    { kind: 'text', id: 'fair', text: 'The result of a round is set when the cards are dealt. Which card you pick does not change it.' },
  ],
};

// ── 2. the model ─────────────────────────────────────────────────────────────
/** One round, as this game sees it. The book may hold more (here it is a slot's book): a game
 *  reads only what it shows, and the money always comes from the round, never from the book. */
interface Deal {
  /** The win in bets (`spinResult.winMultiplier`). */
  x: number;
}

// ── 3. the view ──────────────────────────────────────────────────────────────
const CARD = { width: 170, height: 236, gap: 26 };
/** The design canvas the table is drawn on: the SmartContainer fits it into the play area. */
const DESIGN = { landscape: [900, 420] as [number, number], portrait: [620, 640] as [number, number] };

class Card extends Container {
  private readonly back = new Graphics();
  private readonly face = new Container();
  private readonly plate = new Graphics();
  private readonly big: Text = label('badge', '', { fontSize: 58 });
  private readonly small: Text = label('caption', '');

  constructor() {
    super();
    const { width: w, height: h } = CARD;
    this.back.roundRect(-w / 2, -h / 2, w, h, 18).fill(0x1b2a4a).stroke({ color: 0xffffff, alpha: 0.85, width: 3 });
    this.back.roundRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 10).stroke({ color: 0x7ee0a1, alpha: 0.7, width: 2 });
    for (let i = -2; i <= 2; i++) this.back.poly([i * 26, -18, i * 26 + 12, 0, i * 26, 18, i * 26 - 12, 0]).fill({ color: 0x7ee0a1, alpha: 0.55 });
    this.big.anchor.set(0.5);
    this.small.anchor.set(0.5);
    this.small.y = 62;
    this.face.addChild(this.plate, this.big, this.small);
    this.addChild(this.back, this.face);
    this.faceDown();
  }

  faceDown(): void {
    this.back.visible = true;
    this.face.visible = false;
  }

  /** Paint the face: `×12` and the amount, or NO WIN. */
  setFace(x: number, amount: string): void {
    const { width: w, height: h } = CARD;
    const win = x > 0;
    this.plate
      .clear()
      .roundRect(-w / 2, -h / 2, w, h, 18)
      .fill(win ? 0x12301f : 0x15181e)
      .stroke({ color: win ? 0x7ee0a1 : 0xffffff, alpha: win ? 1 : 0.3, width: 3 });
    this.big.text = `×${Number(x.toFixed(2))}`;
    this.big.scale.set(Math.min(1, (w - 28) / Math.max(1, this.big.width / this.big.scale.x)));
    this.small.text = win ? amount : 'NO WIN';
    this.small.scale.set(Math.min(1, (w - 24) / Math.max(1, this.small.width / this.small.scale.x)));
  }

  faceUp(): void {
    this.back.visible = false;
    this.face.visible = true;
  }
}

/** The table. `ViewHooks` are the calls the core makes into a view: all optional. */
class Table implements ViewHooks {
  /** The room the HUD leaves free: it follows the bar on every device and orientation. */
  private readonly area: HudPlayArea;
  private readonly root: SmartContainer;
  private readonly cards = [new Card(), new Card(), new Card()];
  private readonly title: Text = label('title', 'Pick a card', { fontSize: 44 });
  private waiting: ((index: number) => void) | null = null;

  constructor(app: Application, host: HTMLElement) {
    this.area = hudPlayArea(host);
    this.root = SmartContainer.canvas(DESIGN, { viewport: this.area, onLayout: (c) => this.layout(c.orientation === 'portrait' ? DESIGN.portrait : DESIGN.landscape) });
    this.title.anchor.set(0.5);
    this.root.addChild(this.title, ...this.cards);
    this.cards.forEach((card, i) => {
      card.on('pointertap', () => this.choose(i));
      card.on('pointerover', () => gsap.to(card.scale, { x: 1.05, y: 1.05, duration: 0.12 }));
      card.on('pointerout', () => gsap.to(card.scale, { x: 1, y: 1, duration: 0.12 }));
    });
    app.stage.addChild(this.root);
    this.layout(this.root.orientation === 'portrait' ? DESIGN.portrait : DESIGN.landscape);
    this.rest();
  }

  private layout([w, h]: [number, number]): void {
    this.title.position.set(w / 2, 46);
    this.cards.forEach((card, i) => card.position.set(w / 2 + (i - 1) * (CARD.width + CARD.gap), h / 2 + 34));
  }

  private tweens(): void {
    for (const card of this.cards) gsap.killTweensOf([card, card.scale]);
  }

  /** Between rounds: the cards lie face down, dimmed. */
  private rest(): void {
    this.setPickable(false);
    for (const card of this.cards) {
      card.faceDown();
      card.alpha = 0.55;
      card.scale.set(1);
    }
  }

  private setPickable(on: boolean): void {
    for (const card of this.cards) {
      card.eventMode = on ? 'static' : 'none';
      card.cursor = on ? 'pointer' : 'default';
    }
    this.title.alpha = on ? 1 : 0.45;
  }

  private choose(index: number): void {
    const done = this.waiting;
    this.waiting = null;
    this.setPickable(false);
    done?.(index);
  }

  // ViewHooks: PLAY was pressed. The request is on its way; deal now, do not wait for the answer.
  onSpinStart(): void {
    this.tweens();
    this.rest();
    this.cards.forEach((card, i) => {
      card.alpha = 0;
      const y = card.y;
      gsap.fromTo(card, { y: y - 46 }, { y, alpha: 1, duration: 0.26, delay: i * 0.07, ease: 'back.out(1.6)' });
    });
  }

  // ViewHooks: the request failed. Back to rest; the core shows the notice and restores the state.
  onSpinAbort(): void {
    this.tweens();
    this.rest();
  }

  // ViewHooks: STOP, Space or a second press. A game with nothing to slam leaves this out.
  slamStop(): void {
    if (this.waiting) this.choose(this.anyCard());
  }

  anyCard(): number {
    return Math.floor(Math.random() * this.cards.length);
  }

  /** The player's pick: resolves with the card's index once one is tapped (or `choose` is called). */
  pick(): Promise<number> {
    this.setPickable(true);
    return new Promise((resolve) => (this.waiting = resolve));
  }

  /** The pick was made for the player (the wait ran out, autoplay): stop waiting for a tap. */
  stopWaiting(): void {
    this.waiting = null;
    this.setPickable(false);
  }

  /** Turn `index` over; the other two step back. `speed` < 1 is turbo. */
  async reveal(index: number, x: number, amount: string, speed: number): Promise<void> {
    const card = this.cards[index]!;
    card.setFace(x, amount);
    this.cards.forEach((other, i) => i !== index && gsap.to(other, { alpha: 0.22, duration: 0.2 * speed }));
    await gsap.to(card.scale, { x: 0, duration: 0.14 * speed, ease: 'power2.in' });
    card.faceUp();
    await gsap.to(card.scale, { x: 1, duration: 0.22 * speed, ease: 'back.out(2)' });
    if (x > 0) await gsap.fromTo(card.scale, { x: 1.14, y: 1.14 }, { x: 1, y: 1, duration: 0.4 * speed, ease: 'elastic.out(1, 0.5)' });
  }

  destroy(): void {
    this.tweens();
    this.waiting = null;
    this.area.dispose();
    if (!this.root.destroyed) this.root.destroy({ children: true });
  }
}

// ── 4. the round ─────────────────────────────────────────────────────────────
/** How long the player has to pick before the game picks for them (ms, shortened by turbo). */
const PICK_MS = 8000;

/**
 * The Present phase. The core has sent the request, the platform has settled the money and
 * `ctx.round` is the answer; this shows it and hands over to `settle` (the HUD's WIN, the
 * balance, the next autoplay round). `ctx.turbo.delay` is the game's clock: turbo shortens it and
 * a slam resolves it at once, so the phase needs no code for either.
 */
function presentPhase(report: (text: string) => void): Phase<Deal, Table> {
  return {
    name: 'present',
    async enter(ctx) {
      const round = ctx.round!;
      const table = ctx.view;
      // Autoplay and a replay (a round restored after a reload) never wait for a tap.
      const wait = ctx.turbo.autoplay || round.replay ? 450 : PICK_MS;
      const picked = await Promise.race([table.pick(), ctx.turbo.delay(wait).then(() => table.anyCard())]);
      table.stopWaiting();
      // Show the platform's numbers: the credited win (`totalWin`), formatted by the HUD.
      await table.reveal(picked, round.data.x, ctx.hud.format(round.totalWin), ctx.turbo.skipped ? 0.05 : ctx.turbo.speed);
      report(`round ${round.roundId}: card ${picked + 1} pays ×${round.data.x} = ${ctx.hud.format(round.totalWin)} on a bet of ${ctx.hud.format(round.bet)}`);
      await ctx.turbo.delay(round.totalWin > 0 ? 700 : 300);
      await ctx.fsm.transition('settle');
    },
  };
}

// ── the math this story plays ────────────────────────────────────────────────
/**
 * The showcase slot's math, cut down to its base mode. A real non-slot game ships its own math
 * folder and passes nothing here (`mock.math` defaults to `./math/`). With one mode of type
 * `None` in the session there is nothing to buy, so the HUD shows no buy button.
 */
async function baseModeOnly(url: string): Promise<LoadedArtifact> {
  const art = await loadArtifact(url);
  const base = art.gameModes.find((m) => m.type === 'None') ?? art.gameModes[0]!;
  return { ...art, modes: new Map([[base.id, art.modes.get(base.id)!]]), gameModes: [base] };
}

export default story({
  id: 'start/pick-a-card',
  order: 2,
  group: 'Start here',
  title: 'A whole game that is not a slot',
  summary: 'Pick a card: an instant-win game on the mock RGS, with the Silk HUD and the cheats isle, in one file.',
  source: 'storybook/src/stories/start/pick-a-card.story.ts',
  viewport: 'desktop',
  controls: {
    play: { type: 'action', label: 'Play a round (game.requestSpin)' },
    cheats: { type: 'action', label: 'Open or close the cheats isle' },
    maxWin: { type: 'action', label: 'Play the max win (game.dev.play)' },
  },
  docs: `
## What you are looking at

A complete game: press PLAY, three cards are dealt, pick one, it shows what the round pays. The
bar at the bottom is the kit's HUD (bet, balance, autoplay, turbo, the menu). The tab on the right
edge is the **cheats isle**: it lists outcomes from the math the game ships with (no win, a 20× win,
the max win) and plays the one you click. All of it runs on the **mock RGS**, a local stand-in for
the Artube server that draws real books from the math folder.

There are no reels anywhere. The kit does not need them: a game is a config, a function that
reads a book, a view and one phase.

## What a non-slot game sets

\`\`\`ts
import { createArtubeGame, type GameConfig, type Phase } from '@artubeplate/core';

const CONFIG: GameConfig = {
  title: 'Pick a Card',
  freeSpins: false,                                       // the game has none
  messages: { en: { press_play: 'PRESS PLAY TO DEAL!' } }, // the HUD's idle line
  rules: [{ kind: 'heading', id: 'how', text: 'How to play' } /* … */],
};

const present: Phase<Deal, Table> = {
  name: 'present',                                         // replaces the core's default
  async enter(ctx) {
    const picked = await Promise.race([ctx.view.pick(), ctx.turbo.delay(8000).then(() => 0)]);
    await ctx.view.reveal(picked, ctx.round!.data.x, ctx.hud.format(ctx.round!.totalWin));
    await ctx.fsm.transition('settle');
  },
};

const game = createArtubeGame<Deal, Table>({
  config: CONFIG,
  interpretBook: (_payload, info) => ({ x: info.multiplier }),
  mountView: (host, ctx) => new Table(ctx.app!, host),
  phases: [present],
});
await game.start();
\`\`\`

- **\`freeSpins: false\`** tells the rules audit and the HUD there is no feature counter.
- **\`messages\`** replaces the HUD's copy key by key; \`press_play\` is the line over the bar.
- **No buy button**: the HUD shows one only when the session lists a mode of type
  \`BuyFeature\` or \`LuckyBet\`. A math folder with one base mode has none. Nothing to switch off.
- **\`interpretBook\`** is pure. The win is \`info.multiplier\` (in bets) and \`round.totalWin\`
  (the credited money): show those, never your own arithmetic.
- **The view's hooks** (\`onSpinStart\`, \`onSpinAbort\`, \`slamStop\`) are optional. The core calls
  \`onSpinStart\` the moment PLAY is pressed, before the server answers: start moving then.

## Gotchas

- The outcome is fixed when the request returns. The pick is presentation: say so in the rules,
  and never show what the other cards "would have paid".
- Autoplay must not wait for a tap. The phase checks \`ctx.turbo.autoplay\` and picks by itself.
- Use \`ctx.turbo.delay(ms)\` for every wait in a round. Turbo shortens it and a slam (STOP, Space)
  ends it; a plain \`setTimeout\` ignores both.
- The view keeps clear of the bar with \`hudPlayArea(host)\`; dispose it with the view.
- This story cuts the showcase slot's math down to its base mode. Your game ships its own math
  folder; see [the math contract](https://artubeplate.schmooky.dev/#math-contract).
- The long form of all of this, with the list of what changes for a game without reels, is
  [Games that are not slots](https://artubeplate.schmooky.dev/#non-slot).
`,
  async mount(ctx) {
    // The page of a game: a box for the scene and a box for the HUD (see the template's index.html).
    const scene = document.createElement('div');
    scene.style.cssText = 'position:absolute;inset:0';
    const hud = document.createElement('div');
    ctx.host.append(scene, hud);

    let table: Table | null = null;
    const game = createArtubeGame<Deal, Table>({
      config: CONFIG,
      interpretBook: (_payload, info) => ({ x: info.multiplier }),
      phases: [presentPhase(ctx.log)],
      sceneHost: scene,
      hudHost: hud,
      mock: { math: () => baseModeOnly(ctx.mathUrl), balance: 1000 },
      // The cheats isle lists the win tiers only: the books here are a slot's, and their events
      // (a scatter, a feature start) mean nothing to a card game.
      dev: { events: false },
      mountView: async (host, view) => {
        // Text is rasterized once: wait for the font, or it measures in a fallback.
        await ensureFonts(['700 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat']);
        if (!view.app) throw new Error('no Pixi renderer could start on this device');
        return (table = new Table(view.app, host));
      },
    });
    ctx.expose('game', game);
    await game.start();
    const s = game.inspect();
    ctx.log(`ready on the ${s.transport} RGS: balance ${s.balance} ${s.currency ?? ''}, bet ${s.bet}`);

    ctx.onControl((name) => {
      if (name === 'play') ctx.log(game.requestSpin() ? 'requestSpin() → true' : `requestSpin() → false (the game is in "${game.inspect().phase}")`);
      if (name === 'cheats') game.isles?.cheats?.toggle();
      if (name === 'maxWin') void game.dev?.play('base:win:max').then((run) => ctx.log(run ? `dev.play('base:win:max') → row ${run.row} of ${run.cheat.rows.length}, started: ${run.started}` : 'no such cheat in this math'));
    });

    return () => {
      table?.destroy();
      // In a game this is `game.dispose()`. The helper works around the order the core tears its
      // stage down in (see lib/dispose-game.ts).
      disposeGame(game);
    };
  },
});
