// The dev and QA handle, on the dev server only: `window.__GAME__`.
//
//   __GAME__.rounds                         the named rounds this math has (src/game/scenarios.ts)
//   await __GAME__.play('trigger')          put one on screen
//   await __GAME__.play('trigger', 'buyfs') the same in another mode
//   __GAME__.inspect()                      the core's snapshot plus the scene's
//
// The rounds are found in the math when the game boots, so they follow whatever is in math/.
// The kit's test bridge gets the same list (docs/TESTING.md).

import type { ArtubeGame } from '@artubeplate/core';
import { findScenarios, type Scenario } from './game/scenarios';

interface Mock {
  math(): Promise<{ betCredit: number; modes: Map<string, unknown> }>;
  rowsWhere(mode: string, test: (mult: number, book: string) => boolean): Promise<number[]>;
}

let rounds: Scenario[] = [];

/** Find the named rounds in the mock's math and hand them to the test bridge. A real session has none. */
export async function nameRounds(game: ArtubeGame, rows: number, maxWin: number): Promise<void> {
  const mock = game.network as unknown as Partial<Mock>;
  if (typeof mock.rowsWhere !== 'function' || typeof mock.math !== 'function') return;
  const math = await mock.math();
  rounds = await findScenarios({ modes: [...math.modes.keys()], rows, betCredit: math.betCredit, maxWin, rowsWhere: (mode, test) => mock.rowsWhere!(mode, test) });
  game.testing?.bridge.scenarios(rounds);
}

export function installDevHandle(game: ArtubeGame, scene: () => { inspect(): object } | null): void {
  const core = game.inspect.bind(game);
  const play = async (name: string, mode = 'base'): Promise<boolean> => !!(await game.testing?.bridge.play(`${mode}:${name}`))?.ok;
  const handle = Object.assign(game, { inspect: () => ({ ...core(), ...scene()?.inspect() }), play });
  Object.defineProperty(handle, 'rounds', { get: () => rounds, configurable: true });
  Object.assign(window as unknown as Record<string, unknown>, { __GAME__: handle });
}
