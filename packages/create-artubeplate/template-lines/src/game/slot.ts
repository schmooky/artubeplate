// The slot's description comes from the math: the manifest's `settings.config` (schema
// `artubeplate/slot@1`) reaches the client as `session.gameSettings.config`. The board's size, the
// symbols, the paylines, the wild, the scatter and the top win all come from there, so another
// lines math in `math/` changes the game with no code change.
//
// A math with no config (or a broken one) gets a 5x3 board of placeholders and a warning in the
// console. `npm run math:config` writes a starter config from the books.

import { parseSlotConfig, type SlotConfig } from '@artubeplate/core/rules';

const FALLBACK: SlotConfig = {
  schema: 'artubeplate/slot@1',
  title: '{{name}}',
  board: { reels: 5, rows: 3 },
  symbols: ['A', 'K', 'Q', 'J', '10'].map((id) => ({ id, name: id })),
};

/** The slot config for this session, or the fallback (with the reasons logged). */
export function slotFromSession(gameConfig: unknown): SlotConfig {
  const { config, issues } = parseSlotConfig(gameConfig);
  if (config) return config;
  console.warn(`[{{name}}] settings.config is not an artubeplate slot config. Using placeholders. Run "npm run math:config".\n  ${issues.join('\n  ')}`);
  return FALLBACK;
}

/** What the scene and the phases read from the config. */
export interface Facts {
  reels: number;
  rows: number;
  ids: string[];
  /** The wild's and the scatter's ids, or '' when the math has none. */
  wild: string;
  scatter: string;
  /** The top win in bets, or 0 when the config names none. */
  maxWin: number;
  /** Wilds stay where they landed for the rest of the free spins. */
  sticky: boolean;
}

export function factsOf(slot: SlotConfig): Facts {
  return {
    reels: slot.board.reels,
    rows: slot.board.rows,
    ids: slot.symbols.map((s) => s.id),
    wild: slot.wild?.symbol ?? '',
    scatter: slot.scatter?.symbol ?? '',
    maxWin: slot.maxWin ?? 0,
    sticky: !!slot.freeSpins?.sticky,
  };
}
