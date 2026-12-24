// The slot's description comes FROM THE MATH: the manifest's `settings.config` (schema
// `artubeplate/slot@1`) reaches the client as `session.gameSettings.config`. Board size, symbols,
// paytable, the multiplier trail and the free spins awards all come from there, so a new math
// drop in `math/` changes the board, the trail and the rules with no code change.
//
// If a math drop carries no (or a broken) config, the client falls back to an empty 6×5 board
// description and warns in the console.

import { parseSlotConfig, type SlotConfig } from '@artubeplate/core/rules';
import { SYMBOLS } from '../theme';
import { SCATTER, WILD } from './model';

const FALLBACK: SlotConfig = {
  schema: 'artubeplate/slot@1',
  title: '{{name}}',
  board: { reels: 6, rows: 5 },
  symbols: Object.keys(SYMBOLS).map((id) => ({ id, name: id })),
};

/** The slot config for this session, or the fallback (with the reasons logged). */
export function slotFromSession(gameConfig: unknown): SlotConfig {
  const { config, issues } = parseSlotConfig(gameConfig);
  if (config) return config;
  console.warn(`[{{name}}] settings.config is not an artubeplate slot config. Using placeholders.\n  ${issues.join('\n  ')}`);
  return FALLBACK;
}

/** What the client reads from the math's config beyond the kit's slot schema. */
export interface Facts {
  reels: number;
  rows: number;
  ids: string[];
  wild: string;
  scatter: string;
  /** Ways the board pays. */
  ways: number;
  /** The multiplier trail of the base game and of the free spins. */
  trail: { base: number[]; free: number[] };
  /** Scatters that start the free spins, and that add spins during them. */
  trigger: number;
  retrigger: number;
}

const numbers = (v: unknown, fallback: number[]): number[] => (Array.isArray(v) && v.length && v.every((n) => typeof n === 'number') ? (v as number[]) : fallback);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
/** The smallest count a table of awards starts at ({ "4": 10, "5": 12 } gives 4). */
const firstKey = (table: unknown, fallback: number): number => {
  const keys = Object.keys(rec(table)).map(Number).filter(Number.isFinite);
  return keys.length ? Math.min(...keys) : fallback;
};

export function factsOf(gameConfig: unknown, slot: SlotConfig): Facts {
  const raw = rec(gameConfig);
  const trail = rec(rec(raw.cascade).trail);
  const awards = rec(raw.awards);
  const { reels, rows } = slot.board;
  return {
    reels,
    rows,
    ids: slot.symbols.map((s) => s.id),
    wild: slot.wild?.symbol ?? WILD,
    scatter: slot.scatter?.symbol ?? SCATTER,
    ways: slot.pays?.ways ?? rows ** reels,
    trail: { base: numbers(trail.base, [1]), free: numbers(trail.free, numbers(trail.base, [1])) },
    trigger: typeof awards.trigger === 'number' ? awards.trigger : firstKey(slot.scatter?.freeSpins, 4),
    retrigger: typeof awards.retrigger === 'number' ? awards.retrigger : firstKey(slot.freeSpins?.retriggers, 3),
  };
}
