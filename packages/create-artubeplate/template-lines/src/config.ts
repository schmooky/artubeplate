// Static game configuration. Almost everything the player sees comes from the session (bets,
// currency, modes, prices, RTP: the platform's) and from the math's `settings.config` (board,
// symbols, paytable, paylines, card copy, rules text: yours, delivered with the math). This file
// only says how to read them, plus the few knobs the platform cannot know.

import type { AudioSpec, GameConfig } from '@artubeplate/core';
import { buildSlotRules } from '@artubeplate/core/rules';
import { slotFromSession } from './game/slot';
// The manifest of raw-assets/ (the asset pipeline): the sounds for zvuk.
import assets from 'artubeplate:assets';
import { soundsFromManifest } from '@artubeplate/core/assets';
import { INK, css, setSymbols } from './theme';
import { themedSlot, tileOf } from './ui/tiles';
import { ENGLISH, LANGUAGES, loadMessages, WORDS } from './words';

/**
 * The game's shape on screen. `any`: the board is fitted to whatever the screen leaves, upright
 * or wide (src/layout.ts). `portrait`: an upright game, a column centred on a wide window, and a
 * phone held sideways is asked to turn (docs/PORTRAIT.md).
 */
export const ORIENTATION: 'portrait' | 'any' = 'any';

/** The slot of a session, with the board's blocks registered and drawn on its symbols. */
const slotOf = (gameConfig: unknown): ReturnType<typeof themedSlot> => {
  const slot = slotFromSession(gameConfig);
  setSymbols(slot.symbols, slot.wild?.symbol, slot.scatter?.symbol);
  return themedSlot(slot);
};
const titleOf = (title: string | undefined): string => (title && !title.includes('{{') ? title : '{{name}}');

export const GAME_CONFIG: GameConfig = {
  title: '{{name}}',
  version: '0.1.0',
  // The languages (src/words.ts): the kit's own texts come with it, the game's are in src/locales.
  languages: LANGUAGES,
  messages: { en: ENGLISH },
  loadMessages,
  // A fallback for the hub's `game` query parameter. Artube's launch URL carries it as `?gameId=`,
  // which always wins. VITE_GAME_SERVER_ID in `.env` only covers hand-made local URLs without one.
  ...(import.meta.env.VITE_GAME_SERVER_ID ? { gameServerId: import.meta.env.VITE_GAME_SERVER_ID } : {}),
  autoplay: { lossLimits: [5, 20, 50, 100], winLimits: [10, 50, 100] },
  // The free spins can be hurried like the base game: the spacebar, or a tap on the game.
  bonusSkip: true,
  // The bar and its menus in the game's face and colours (src/theme.ts).
  spec: {
    theme: {
      color: { accent: css(INK.lime), accentText: css(INK.olive), bonus: css(INK.lime), featureBuy: css(INK.lime), featureBuyText: css(INK.olive) },
      radius: { pill: 0, card: 0 },
      type: { family: WORDS },
    },
  },
  // Everything else is read from the math once the session arrives.
  fromSession: (session) => {
    const slot = slotOf(session.gameSettings.config);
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
      title: titleOf(slot.title),
      modes,
      ...(slot.maxWin ? { maxWinX: slot.maxWin } : {}),
      ...(slot.scatter?.freeSpins ? { freeSpins: { count: Math.min(...Object.values(slot.scatter.freeSpins)), retrigger: !!slot.freeSpins?.retrigger } } : { freeSpins: false as const }),
    };
  },
  // The rules are the core's, written from the session and the math's `settings.config` the way
  // Artube's TRC asks. The paytable shows the blocks the board draws. To add sections of your
  // own, pass `extraRules`.
  rules: (session, kit) => {
    const slot = slotOf(session.gameSettings.config);
    return buildSlotRules({ slot, modes: session.gameSettings.gameModes, title: titleOf(slot.title), money: kit.money, extras: kit.extras, copy: kit.copy, ...(slot.maxWin ? { maxWinX: slot.maxWin } : {}) });
  },
};

// Audio. Every file in raw-assets/audio{m}/ is a sound (the asset pipeline encodes it to webm and
// mp3): the folder is its bus, `reel-stop.1/.2/.3` are variants, `music/base` and `music/bonus`
// are the two tracks. The board plays `spin-loop`, `reel-stop` and `scatter` (scene/board-audio.ts),
// the phases play `winline`, the cards play `big-win`, `fs-start`, `retrigger` and `fs-end`
// (ui/Shows.ts), and the free spins crossfade `base` and `bonus`.
export const AUDIO: AudioSpec = {
  sounds: soundsFromManifest(assets),
  inputSounds: { spin: 'spin', autoplay: 'click', toggle: 'click', button: 'click', skip: 'skip' },
  bgm: 'base',
};
