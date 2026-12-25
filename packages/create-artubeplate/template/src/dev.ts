// The dev and QA handle, on the dev server only: `window.__GAME__`.
//
//   __GAME__.inspect()                    the core's snapshot plus the scene's (mode, cascade,
//                                         trail step, free spins, the card that is up, at rest)
//   await __GAME__.play('retrigger')      put a named round on screen (src/game/scenarios.ts)
//   await __GAME__.play('fsBig', 'buyfs') the same through the buy
//   await __GAME__.force('cap')           only arm it: the next round of that mode is that one
//   __GAME__.requestSpin(), .requestBuy('buyfs'), .network.failNext(503), .network.simulateReconnect()
//   __SCENE__.intro?.promptUp             the scene's own parts: the intro is up and takes a click
//
// Rounds are asked for by name, never by row: the rows move every time the math is generated.

import type { ArtubeGame } from '@artubeplate/core';
import * as S from './game/scenarios';
import type { ScenarioMode } from './game/scenarios';

/** The named rounds, for the kit's test bridge (`createArtubeGame({ testing: { scenarios } })`). */
export const SCENARIOS = S.SCENARIOS;

interface Mock {
  rowsWhere(mode: string, pred: (mult: number, book: string) => boolean): Promise<number[]>;
  forceRow(mode: string, row: number): unknown;
}

export function installDevHandle(game: ArtubeGame, scene: () => { inspect(): object } | null): void {
  const core = game.inspect.bind(game);
  /** Arm the mock with a round of that name; resolves to how many rows of the math match. */
  const force = async (name: string, mode: ScenarioMode = 'base'): Promise<number> => {
    const found = S.scenario(name, mode);
    const mock = game.network as unknown as Mock;
    const rows = await mock.rowsWhere(found.mode, S.predicateOf(found.where));
    // The middle match: the same round every time for one math set.
    if (rows.length) mock.forceRow(found.mode, rows[Math.floor(rows.length / 2)]!);
    return rows.length;
  };
  const play = async (name: string, mode: ScenarioMode = 'base'): Promise<boolean> =>
    (await force(name, mode)) > 0 && (mode === 'base' ? game.requestSpin() : game.requestBuy(mode));
  const handle = Object.assign(game, { inspect: () => ({ ...core(), ...scene()?.inspect() }), force, play });
  // `__SCENARIOS__` is a promise of the module, as the tests read it.
  Object.assign(window as unknown as Record<string, unknown>, { __GAME__: handle, __SCENARIOS__: Promise.resolve(S) });
  // The scene itself, for what `inspect()` does not say: `__SCENE__.intro?.promptUp`.
  Object.defineProperty(window, '__SCENE__', { get: scene, configurable: true });
}
