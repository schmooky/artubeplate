// Static game configuration. Almost everything the player sees comes from the SESSION (bets,
// currency, modes, prices, RTP: the platform's) and from the math's `settings.config` (board,
// symbols, paytable, the multiplier trail, card copy, rules text: yours, delivered with the
// math). This file only says how to read them, plus the few knobs the platform cannot know.

import type { AudioSpec, GameConfig } from '@artubeplate/core';
import { buildSlotRules } from '@artubeplate/core/rules';
import { slotFromSession } from './game/slot';
// The manifest of raw-assets/ (the asset pipeline): the sounds for zvuk.
import assets from 'artubeplate:assets';
import { soundsFromManifest } from '@artubeplate/core/assets';
import { FONT, INK, css } from './theme';
import { themedSlot, tileOf } from './ui/tiles';
import { ENGLISH, LANGUAGES, loadMessages, WORDS } from './words';

/**
 * The game's shape on screen. `portrait`: an upright game, a column centred on a wide window with
 * the backdrop at its sides (docs/PORTRAIT.md). `any`: the same column on an upright screen, and
 * a wide layout with side panels on a wide one (src/layout.ts). On the dev server
 * `?orientation=any` (or `=portrait`) overrides it, to look at both.
 */
const SHAPE: 'portrait' | 'any' = 'portrait';

const asked = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('orientation') : null;
export const ORIENTATION: 'portrait' | 'any' = asked === 'any' || asked === 'portrait' ? asked : SHAPE;

export const GAME_CONFIG: GameConfig = {
  title: '{{name}}',
  version: '0.1.0',
  // The languages (src/words.ts): the kit's own texts come with it, the game's are in src/locales.
  languages: LANGUAGES,
  messages: { en: ENGLISH },
  loadMessages,
  // A fallback for the hub's `game` query parameter. Artube's launch URL carries it as `?gameId=`
  // (your publicGameId; `<publicGameId>-stage` on Stage), which always wins; VITE_GAME_SERVER_ID
  // in `.env` only covers hand-made local URLs without one.
  ...(import.meta.env.VITE_GAME_SERVER_ID ? { gameServerId: import.meta.env.VITE_GAME_SERVER_ID } : {}),
  autoplay: { lossLimits: [5, 20, 50, 100], winLimits: [10, 50, 100] },
  // The free spins can be hurried like the base game: the spacebar, or a tap on the game.
  bonusSkip: true,
  // The bar and its menus in the game's face and colours (src/theme.ts).
  spec: {
    theme: {
      color: { accent: css(INK.lime), accentText: css(INK.olive), bonus: css(INK.fuchsia), featureBuy: css(INK.fuchsia), featureBuyText: css(INK.ground) },
      radius: { pill: 0, card: 0 },
      type: { family: WORDS },
    },
  },
  // Everything else is read from the math once the session arrives.
  fromSession: (session) => {
    const slot = slotFromSession(session.gameSettings.config);
    const title = slot.title && !slot.title.includes('{{') ? slot.title : '{{name}}';
    const modes: GameConfig['modes'] = {};
    for (const m of session.gameSettings.gameModes) {
      const copy = slot.modes?.[m.id];
      modes[m.id] = {
        ...(copy?.name ? { name: copy.name } : {}),
        ...(copy?.description ? { description: copy.description } : {}),
        // A bought feature's card shows the symbol that starts it.
        ...(copy?.image ? { image: copy.image } : m.type === 'BuyFeature' && slot.scatter ? { image: tileOf(slot.scatter.symbol, 320) } : {}),
      };
    }
    return {
      title,
      modes,
      ...(slot.maxWin ? { maxWinX: slot.maxWin } : {}),
      ...(slot.scatter?.freeSpins ? { freeSpins: { count: Math.min(...Object.values(slot.scatter.freeSpins)), retrigger: !!slot.freeSpins?.retrigger } } : { freeSpins: false as const }),
    };
  },
  // The rules are the core's, written from the session and the math's `settings.config` the way
  // Artube's TRC asks (the paytable with an example in money, the modes and their prices, the
  // RTP, the maximum multiplier, the free spins trigger, every control that is on, the
  // disclaimer). The one thing this game adds: the paytable shows the blocks the board draws
  // (`themedSlot`), not the kit's stand-in tiles. To add sections of your own, pass `extraRules`.
  rules: (session, kit) => {
    const slot = themedSlot(slotFromSession(session.gameSettings.config));
    const title = slot.title && !slot.title.includes('{{') ? slot.title : '{{name}}';
    return buildSlotRules({ slot, modes: session.gameSettings.gameModes, title, money: kit.money, extras: kit.extras, copy: kit.copy, ...(slot.maxWin ? { maxWinX: slot.maxWin } : {}) });
  },
};

// Audio. Every file in raw-assets/audio{m}/ is a sound (the asset pipeline encodes it to webm +
// mp3): the folder is its bus (reels, symbols, wins, ui, music…), `reel-stop.1/.2/.3` are variants
// (a different take on every play), `music/base` and `music/bonus` are the two tracks. The core
// mixes them through zvuk: a compressor on every bus, a limiter on the master, the music ducking
// under the wins bus, the HUD's SOUND / MUSIC rows and mute (saved), sound paused while the tab
// is hidden, and the base track started on the first tap. The board plays `spin-loop`,
// `reel-stop`, `scatter` and `anticipation` as the reels move (scene/board-audio.ts); the phases
// play `winline`; the cards play `big-win`, `fs-start`, `retrigger` and `fs-end` (ui/Shows.ts);
// the free spins crossfade `base` ↔ `bonus`.
export const AUDIO: AudioSpec = {
  sounds: soundsFromManifest(assets),
  // `button` covers every HUD button, the bet ▲ / ▼ included (keyboard too), so there is no `bet`
  // entry: it would click twice on each bet change.
  inputSounds: { spin: 'spin', autoplay: 'click', toggle: 'click', button: 'click', skip: 'skip' },
  bgm: 'base',
};
