// Bootstrap. `createArtubeGame` runs the whole Artube boot: the mandatory Artube loader, the RGS
// connection (the real SignalR hub when the operator launched the game with a session, else the
// local mock playing this folder's math/), the session, the HUD, free rounds, reconnects, errors,
// max win, autoplay, audio. Then it runs the round loop. This game supplies the config, a pure
// interpretBook, the scene and the phases that present a round.
//
// Where things are:
//   theme.ts    every colour, stroke and font       timing.ts   every duration and ease
//   layout.ts   where the parts sit                 config.ts   the game's shape and its knobs
//   scene/      the parts (symbol, board, lines)    phases/     a round, stage by stage
//   ui/         the cards                           game/       the math's contract

// The studio theme, compiled from artubeplate.theme.json by the artubeplate Vite plugin: the bar's
// colours and corners, and the game's font, bundled with the game (docs/THEME.md, docs/FONTS.md).
import theme from 'artubeplate:theme';
// The game's own rules for the HUD's buy sheet (the kit's skin draws it white).
import './buy-sheet.css';
import { enableSilkBatching } from 'pixi-silk';
import { createArtubeGame, currencyFor } from '@artubeplate/core';
import { loadAssets } from '@artubeplate/core/assets';
// The manifest of raw-assets/, built by the asset pipeline (the artubeplate Vite plugin).
import assets from 'artubeplate:assets';
import { ensureFonts } from '@artubeplate/core/ui';
import { prebakeGlyphs } from '@artubeplate/core/silk';
import { formatAmount } from '@open-slot-ui/core';
import { Scene } from './scene/Scene';
import { makePhases } from './phases/round';
import { interpretBook, type SpinModel } from './game/model';
import { factsOf, slotFromSession } from './game/slot';
import { AUDIO, GAME_CONFIG, ORIENTATION } from './config';
import { FONT, GLYPHS, setSymbols } from './theme';
import { WORDS } from './words';

// Every rectangle and character of the game is a pixi-silk shape: with batching on, the board is
// one draw call. It must be on before the first shape is made.
enableSilkBatching();

/** The faces the canvas and the paytable tiles draw with, loaded before anything measures text. */
const faces = theme.fonts.faces;
const fonts = ensureFonts(faces, { text: GLYPHS });

let scene: Scene | null = null;
/** The board's height, known once the session is: the book reader drops a padded board's extra rows by it. */
let rows = 0;

// The dev server only (./dev.ts): `window.__GAME__`, and the rounds the tests ask for by name.
// The build Artube serves has neither: the import is not in it.
const dev = import.meta.env.DEV ? await import('./dev') : null;

const game = createArtubeGame<SpinModel, Scene, unknown>({
  config: GAME_CONFIG,
  // The studio's look, under whatever this file and config.ts set themselves.
  theme,
  // One family for the bar, the menu and the canvas text. It wins over the theme's.
  font: WORDS,
  audio: AUDIO,
  orientation: ORIENTATION,
  // Upright rectangles and distance-field text have no edge for MSAA to smooth: it is off.
  pixi: { antialias: false },
  // Pure: payload to model.
  interpretBook: (payload, info) => interpretBook(payload, info, rows),
  phases: makePhases(),
  // `manual`: the bar follows the sounds as they load (below), and the game says when it is in.
  loader: { manual: true },
  hudHost: document.getElementById('hud')!,
  sceneHost: document.getElementById('scene')!,
  mountView: async (host, ctx) => {
    const slot = slotFromSession(ctx.gameConfig);
    const facts = factsOf(slot);
    rows = facts.rows;
    setSymbols(slot.symbols, facts.wild, facts.scatter);
    // The face's Latin Extended file, when the session's words need it (Polish, Turkish): loaded
    // before a caption is drawn, or its first letter of that kind comes from another face.
    const letters = WORDS === FONT.stack ? [...new Set(Object.values(ctx.copy.messages).join(''))].join('') : '';
    // The core has the bar at 0.7 here and sets 0.9 once mountView returns: the sounds fill the gap.
    await Promise.all([fonts, letters ? ensureFonts(faces, { text: letters }) : null, loadAssets(assets, { onProgress: (p) => ctx.loader.setProgress?.(0.7 + 0.2 * p) }), dev?.nameRounds(game, facts.rows, facts.maxWin)]);
    const ss = ctx.session.sessionSettings;
    const currency = currencyFor(ss.currency, ss.currencyMinimalUnit);
    // Money on the canvas reads as the bar reads it: at the currency's minimal unit, rounded down.
    const format = (n: number): string => formatAmount(n, currency, { round: 'down' });
    // Every character the canvas will draw, baked now: the text atlas reaches its size under the
    // loader, not in the middle of a spin (docs/FONTS.md).
    prebakeGlyphs(GLYPHS + format(1234567890.12), [FONT.weight.medium, FONT.weight.bold].map((fontWeight) => ({ fontFamily: FONT.stack, fontWeight })));
    // The scene draws on the core's Pixi application (`ctx.app`), under the HUD's own layer.
    scene = new Scene(host, ctx, { facts, format });
    // Everything is in: the loader can go.
    void ctx.loader.done();
    return scene;
  },
});

dev?.installDevHandle(game, () => scene);
// The paytable's tiles are drawn in the game's face: wait for it, then boot.
void fonts.then(() => game.start()).catch((err) => console.error('[{{name}}] boot failed', err));
