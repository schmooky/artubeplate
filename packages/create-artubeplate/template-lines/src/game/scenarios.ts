// Named rounds, found in the math in use: a dead spin, a line win, a wild with a multiplier, a
// scatter pay, a respin, free spins, a retrigger, a big win, the top win. The dev handle and the
// tests ask for a round by name instead of waiting for luck.
//
// Nothing here names a row or a symbol. Each kind of round is a test on the round model the game
// itself reads from a book (./model), and `findScenarios` keeps the first row of each mode that
// passes it. A kind the math does not have is left out.

import { interpretBook, type SpinModel } from './model';

export interface Kind {
  name: string;
  /** One line for a dev menu. */
  about: string;
  /** A cheap test on the book's text: only books that pass it are parsed. */
  hint?: RegExp;
  /** `x`: what the row pays, in bets. `top`: the math's top win in bets (0: none named). */
  test(model: SpinModel, x: number, top: number): boolean;
}

/** A win of this many bets gets the big win card: the kit's first tier. */
const BIG = 15;
const lineWins = (m: SpinModel): number => m.base.wins.length;
const retriggers = (m: SpinModel): number => m.free?.spins.reduce((n, s) => n + s.retrigger, 0) ?? 0;
const atTop = (m: SpinModel, x: number, top: number): boolean => m.capped || (top > 0 && x >= top);

export const KINDS: readonly Kind[] = [
  { name: 'dead', about: 'No win', test: (m, x) => x === 0 && !m.free },
  { name: 'lineWin', about: 'A line win', test: (m, x) => lineWins(m) > 0 && !m.respins.length && !m.scatter && !m.free && x < BIG },
  { name: 'wildWin', about: 'A win with a wild multiplier', hint: /"mult"/, test: (m, x) => !m.free && x < BIG && [m.base, ...m.respins].some((s) => s.wins.some((w) => w.mult > 1)) },
  { name: 'scatterPay', about: 'A scatter pay', hint: /scatterWin/, test: (m) => (m.scatter?.win ?? 0) > 0 },
  { name: 'respin', about: 'A respin', hint: /respin/i, test: (m) => m.respins.length > 0 && !m.free },
  { name: 'trigger', about: 'Free spins', test: (m, x, top) => !!m.free?.spins.length && !retriggers(m) && !atTop(m, x, top) },
  { name: 'retrigger', about: 'Free spins with a retrigger', test: (m, x, top) => retriggers(m) > 0 && !atTop(m, x, top) },
  { name: 'bigWin', about: 'A big win with no free spins', test: (m, x, top) => !m.free && x >= BIG && !atTop(m, x, top) },
  { name: 'topWin', about: 'The top win', test: atTop },
];

/** A named round as the kit's test bridge takes it (`testing.scenarios`, docs/TESTING.md). */
export interface Scenario {
  name: string;
  mode: string;
  about: string;
  /** A JavaScript expression over the row: here always the row that was found. */
  where: string;
}

export interface FindOptions {
  modes: readonly string[];
  /** The board's height, for the book reader. */
  rows: number;
  /** Credits in one bet (`settings.betCredit`), and the top win in bets. */
  betCredit: number;
  maxWin: number;
  /** The mock's `rowsWhere`: it calls `test` with every row of a mode, in order. */
  rowsWhere(mode: string, test: (mult: number, book: string) => boolean): Promise<unknown>;
}

/** The first row of each mode for each kind of round the math has. */
export async function findScenarios(o: FindOptions): Promise<Scenario[]> {
  const found: Scenario[] = [];
  for (const mode of o.modes) {
    const open = new Set(KINDS);
    let row = -1;
    await o.rowsWhere(mode, (mult, book) => {
      row++;
      const todo = [...open].filter((k) => !k.hint || k.hint.test(book));
      if (!todo.length) return false;
      const x = mult / o.betCredit;
      let model: SpinModel;
      try {
        model = interpretBook(JSON.parse(book), { multiplier: x, totalWin: x } as Parameters<typeof interpretBook>[1], o.rows);
      } catch {
        return false;
      }
      for (const kind of todo) {
        if (!kind.test(model, x, o.maxWin)) continue;
        open.delete(kind);
        found.push({ name: kind.name, mode, about: kind.about, where: `row === ${row}` });
      }
      return false;
    });
  }
  return found;
}
