// Named rounds to ask the mock server for: a dead spin, a long cascade, a retrigger, the cap. The
// dev tools and the tests use them to put a known round on screen instead of waiting for luck.
//
// `where` is a predicate over one row of the math, written as the text of a JavaScript expression
// so it can cross into a browser page (the e2e helper evaluates it there). It sees `mult`, the
// row's payout in credits (100 = 1x the bet), and `book`, the book line as text:
//
//   const rows = await mock.rowsWhere(s.mode, predicateOf(s.where));
//   mock.forceRow(rows[0]);   // the next round of that mode plays this book

export type ScenarioMode = 'base' | 'buyfs';

export interface Scenario {
  name: string;
  mode: ScenarioMode;
  /** One line for a dev menu. */
  about: string;
  where: string;
}

const NO_FEATURE = `!book.includes('"featureStart"')`;
const FEATURE = `book.includes('"featureStart"')`;
const WIN_STEPS = `(book.split('"winInfo"').length - 1)`;
const SCATTERS = `(book.split('"S"').length - 1)`;

/**
 * A framed symbol turned Wild and that Wild then took part in a win. The fold follows the turned
 * cells down their columns: a cell that leaves is dropped, the rest keep their order.
 */
const FRAMED_TO_WILD = `(() => {
  let turned = [], last = null, hit = false;
  for (const e of JSON.parse(book).events) {
    if (e.type === 'reveal') { turned = e.board.map((col) => col.map(() => false)); last = null; }
    else if (e.type === 'winInfo') { last = e; for (const w of e.wins) for (const p of w.positions) if (turned[p.reel][p.row]) hit = true; }
    else if (e.type === 'cascade' && last) {
      const out = turned.map((col) => col.map(() => false));
      for (const w of last.wins) for (const p of w.positions) out[p.reel][p.row] = true;
      for (const p of e.toWild || []) { out[p.reel][p.row] = false; turned[p.reel][p.row] = true; }
      turned = turned.map((col, reel) => { const kept = col.filter((_, row) => !out[reel][row]); return [...Array(col.length - kept.length).fill(false), ...kept]; });
      last = null;
    }
  }
  return hit;
})()`;

/**
 * The spin lands with exactly three scatters, the third on reel 4 or earlier, so the last reels
 * slow down for a fourth that does not come.
 */
const TEASE = `(() => {
  const reels = JSON.parse(book).events[0].board.map((col, reel) => (col.includes('S') ? reel : -1)).filter((reel) => reel >= 0);
  return reels.length === 3 && reels[2] <= 3;
})()`;

export const SCENARIOS: readonly Scenario[] = [
  // ── the base game ──────────────────────────────────────────────────────────
  { name: 'dead', mode: 'base', about: 'No win', where: `mult === 0 && ${NO_FEATURE} && ${SCATTERS} < 3` },
  { name: 'oneWin', mode: 'base', about: 'One cascade', where: `mult > 0 && ${NO_FEATURE} && ${WIN_STEPS} === 1` },
  { name: 'chain3', mode: 'base', about: 'Three or more cascades', where: `${NO_FEATURE} && ${WIN_STEPS} >= 3` },
  { name: 'trailTop', mode: 'base', about: 'The trail reaches its last step', where: `${NO_FEATURE} && book.includes('"step":4')` },
  { name: 'framedToWild', mode: 'base', about: 'A framed symbol turns Wild and the Wild wins', where: `${NO_FEATURE} && book.includes('"toWild"') && ${FRAMED_TO_WILD}` },
  { name: 'nearMiss', mode: 'base', about: 'Three scatters, no free spins', where: `mult === 0 && ${NO_FEATURE} && ${SCATTERS} === 3` },
  { name: 'tease', mode: 'base', about: 'Three scatters by reel 4: the last reels tease, no free spins', where: `${NO_FEATURE} && ${TEASE}` },
  { name: 'trigger', mode: 'base', about: 'Free spins from the base game, paying 20x to 100x', where: `${FEATURE} && !book.includes('"freeSpinTrigger"') && mult >= 2000 && mult <= 10000` },
  { name: 'retrigger', mode: 'base', about: 'Free spins with a retrigger', where: `book.includes('"freeSpinTrigger"') && mult < 500000` },
  { name: 'fsBig', mode: 'base', about: 'Free spins paying over 100x', where: `${FEATURE} && mult > 10000 && mult < 500000` },
  { name: 'bigWin', mode: 'base', about: 'A base round over 20x', where: `${NO_FEATURE} && mult > 2000` },
  { name: 'cap', mode: 'base', about: 'The 5,000x cap', where: `mult === 500000` },
  // ── the bought round ───────────────────────────────────────────────────────
  { name: 'trigger', mode: 'buyfs', about: 'A bought round with no retrigger, paying 20x to 100x', where: `${FEATURE} && !book.includes('"freeSpinTrigger"') && mult >= 2000 && mult <= 10000` },
  { name: 'fsSmall', mode: 'buyfs', about: 'A bought round paying under 20x', where: `mult < 2000` },
  { name: 'chain3', mode: 'buyfs', about: 'A free spin with three or more cascades', where: `book.includes('"step":3')` },
  { name: 'trailTop', mode: 'buyfs', about: 'The free spins trail reaches its last step', where: `book.includes('"step":4') && mult < 500000` },
  { name: 'framedToWild', mode: 'buyfs', about: 'A framed symbol turns Wild and the Wild wins', where: `book.includes('"toWild"') && mult < 500000 && ${FRAMED_TO_WILD}` },
  { name: 'retrigger', mode: 'buyfs', about: 'A bought round with a retrigger', where: `book.includes('"freeSpinTrigger"') && mult < 500000` },
  { name: 'fsBig', mode: 'buyfs', about: 'A bought round paying over 100x', where: `mult > 10000 && mult < 500000` },
  { name: 'cap', mode: 'buyfs', about: 'The 5,000x cap', where: `mult === 500000` },
];

/** The predicate of a scenario as a function (`mult` in credits, `book` the line as text). */
export function predicateOf(where: string): (mult: number, book: string) => boolean {
  return new Function('mult', 'book', `return ${where}`) as (mult: number, book: string) => boolean;
}

export function scenario(name: string, mode: ScenarioMode = 'base'): Scenario {
  const found = SCENARIOS.find((s) => s.name === name && s.mode === mode);
  if (!found) throw new Error(`no scenario "${name}" for mode "${mode}"`);
  return found;
}

export interface ScenarioCount {
  scenario: Scenario;
  /** Rows of the mode that match. */
  rows: number[];
}

/**
 * Every scenario against the math in use. `rowsWhere` is the mock's (`MockRgs.rowsWhere`); a
 * scenario that matches no row is in `missing`, and `ok` says there is none.
 */
export async function checkScenarios(
  rowsWhere: (mode: string, pred: (mult: number, book: string) => boolean) => Promise<number[]>,
): Promise<{ ok: boolean; counts: ScenarioCount[]; missing: Scenario[] }> {
  const counts: ScenarioCount[] = [];
  for (const s of SCENARIOS) counts.push({ scenario: s, rows: await rowsWhere(s.mode, predicateOf(s.where)) });
  const missing = counts.filter((c) => c.rows.length === 0).map((c) => c.scenario);
  return { ok: missing.length === 0, counts, missing };
}
