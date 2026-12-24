// Replay every book of the generated set through the client's own `interpretBook` and check it
// against the rules of the game, worked out again here from game.ts. The platform cannot check
// that a book agrees with its row, so this is the proof that what the client will animate is what
// the weights table pays.
//
// For every row of every mode it fails unless:
//   - the wins the model lists add up to the row's payout (or reach the cap, in a capped round);
//   - each paying board is the board before it after its cells left, its frames turned Wild, the
//     columns fell and the drops landed;
//   - the wins on each board are exactly the ways wins of that board, paid at the trail step;
//   - a framed symbol in a win turns Wild and stays, and nothing else stays;
//   - the board is legal (one scatter per reel at most, no Wild on reel 1, frames on reels 2 to 5);
//   - free spins start, retrigger and end by the scatter counts, and no payout is over the cap.
// Then it runs every named scenario of the template against the set.
//
//   pnpm --filter artubeplate-math run verify

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirSource } from '@artubeplate/core/node';
import type { RoundInfo } from '@artubeplate/core';
import { interpretBook, WILD, SCATTER, type Board, type Cell, type Spin, type SpinModel } from '../../packages/create-artubeplate/template/src/game/model';
import { checkScenarios, predicateOf, scenario } from '../../packages/create-artubeplate/template/src/game/scenarios';
import { REELS, ROWS, IDS, PAYING, PAY10, MIN_RUN, TRAIL, WIN_CAP, BET_CREDIT, BUY_COST, FS_TRIGGER, FS_RETRIGGER, awardFor, retriggerFor, trailStep } from './game';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, process.argv[2] ?? '../../packages/create-artubeplate/template/math');
const PAYS = new Map<string, readonly number[]>(IDS.slice(0, PAYING).map((id, s) => [id, PAY10[s]!]));
const tenths = (x: number): number => Math.round(x * 10);
const key = (c: Cell): string => `${c.reel},${c.row}`;
const same = (a: Board, b: Board): boolean => JSON.stringify(a) === JSON.stringify(b);
const sameCells = (a: Cell[], b: Cell[]): boolean => a.length === b.length && [...a.map(key)].sort().join('|') === [...b.map(key)].sort().join('|');

/** The ways wins of a board, from the paytable: symbol → { count, ways, pay in tenths, cells }. */
function waysWins(board: Board): Map<string, { count: number; ways: number; pay10: number; cells: Cell[] }> {
  const out = new Map<string, { count: number; ways: number; pay10: number; cells: Cell[] }>();
  for (const [symbol, pays] of PAYS) {
    let ways = 1;
    let count = 0;
    const cells: Cell[] = [];
    for (let reel = 0; reel < REELS; reel++) {
      const hits: Cell[] = [];
      board[reel]!.forEach((s, row) => (s === symbol || s === WILD) && hits.push({ reel, row }));
      if (!hits.length) break;
      ways *= hits.length;
      count++;
      cells.push(...hits);
    }
    if (count >= MIN_RUN) out.set(symbol, { count, ways, pay10: pays[count - MIN_RUN]! * ways, cells: cells.filter((c) => c.reel < count) });
  }
  return out;
}

function legalBoard(board: Board, frames: Cell[]): string | null {
  if (board.length !== REELS || board.some((col) => col.length !== ROWS)) return `the board is not ${REELS}x${ROWS}`;
  for (let reel = 0; reel < REELS; reel++) {
    const col = board[reel]!;
    if (col.some((s) => !(IDS as readonly string[]).includes(s))) return `reel ${reel + 1} holds an unknown symbol`;
    if (col.filter((s) => s === SCATTER).length > 1) return `reel ${reel + 1} holds two scatters`;
    if (reel === 0 && col.includes(WILD)) return 'reel 1 holds a Wild';
  }
  for (const f of frames) {
    if (f.reel < 1 || f.reel > 4) return `a frame on reel ${f.reel + 1}`;
    if (!PAYS.has(board[f.reel]![f.row]!)) return `a frame on ${board[f.reel]![f.row]}`;
  }
  return null;
}

/** One spin of the model against the rules. Returns the first thing that is wrong, or null. `sum` collects tenths. */
function checkSpin(spin: Spin, trail: readonly number[], last: boolean, capped: boolean, sum: { tenths: number }): string | null {
  let board = spin.board;
  let frames = spin.frames;
  const bad = legalBoard(board, frames);
  if (bad) return bad;
  for (let i = 0; i < spin.cascades.length; i++) {
    const c = spin.cascades[i]!;
    if (!same(c.board, board) || !sameCells(c.frames, frames)) return `cascade ${i + 1} does not start from the board before it`;
    const step = trailStep(i + 1);
    if (c.index !== i + 1 || c.step !== step || c.multiplier !== trail[step - 1]) return `cascade ${i + 1} is paid at step ${c.step} x${c.multiplier}, expected step ${step} x${trail[step - 1]}`;
    const real = waysWins(board);
    if (real.size !== c.wins.length) return `cascade ${i + 1} lists ${c.wins.length} wins, the board holds ${real.size}`;
    let total = 0;
    const winning = new Map<string, Cell>();
    for (const w of c.wins) {
      const r = real.get(w.symbol);
      if (!r) return `cascade ${i + 1}: ${w.symbol} does not win on that board`;
      if (r.count !== w.count || r.ways !== w.ways) return `cascade ${i + 1}: ${w.symbol} is listed as ${w.count} reels and ${w.ways} ways, the board gives ${r.count} and ${r.ways}`;
      if (tenths(w.win) !== r.pay10 * c.multiplier) return `cascade ${i + 1}: ${w.symbol} pays ${w.win}, the paytable gives ${(r.pay10 * c.multiplier) / 10}`;
      if (!sameCells(w.cells, r.cells)) return `cascade ${i + 1}: the cells of ${w.symbol} are not the board's`;
      total += tenths(w.win);
      for (const cell of r.cells) winning.set(key(cell), cell);
    }
    if (tenths(c.win) !== total) return `cascade ${i + 1}: totalWin ${c.win} is not the sum of its wins`;
    sum.tenths += total;
    const end = capped && last && i === spin.cascades.length - 1;
    if (!c.refilled) {
      if (!end) return `cascade ${i + 1} has no refill and the round did not end there`;
      continue;
    }
    if (end) return 'the round reached the cap and still refilled';
    // What must stay and what must leave.
    const framed = new Set(frames.map(key));
    const mustTurn = [...winning.values()].filter((cell) => framed.has(key(cell)));
    if (!sameCells(c.toWild, mustTurn)) return `cascade ${i + 1}: the framed winning cells are not the cells that turn Wild`;
    if (!sameCells(c.leave, [...winning.values()].filter((cell) => !framed.has(key(cell))))) return `cascade ${i + 1}: the cells that leave are not the unframed winning cells`;
    // The fall, worked out again: survivors keep their order at the bottom, the drops fill the top.
    const turn = new Set(mustTurn.map(key));
    const next: Board = [];
    const nextFrames: Cell[] = [];
    for (let reel = 0; reel < REELS; reel++) {
      const kept: Array<{ s: string; f: boolean }> = [];
      board[reel]!.forEach((s, row) => {
        const k = `${reel},${row}`;
        if (winning.has(k) && !turn.has(k)) return;
        kept.push({ s: turn.has(k) ? WILD : s, f: framed.has(k) && !turn.has(k) });
      });
      const gap = ROWS - kept.length;
      const drops = c.drops.filter((d) => d.reel === reel).sort((a, b) => a.row - b.row);
      if (drops.length !== gap || drops.some((d, row) => d.row !== row)) return `cascade ${i + 1}: reel ${reel + 1} needs ${gap} new symbols, the book drops ${drops.length}`;
      const col = drops.map((d) => d.symbol);
      drops.forEach((d) => d.framed && nextFrames.push({ reel, row: d.row }));
      kept.forEach((k, j) => {
        col.push(k.s);
        if (k.f) nextFrames.push({ reel, row: gap + j });
      });
      next.push(col);
    }
    if (!same(c.after, next) || !sameCells(c.framesAfter, nextFrames)) return `cascade ${i + 1}: the board after the fall is not the one the rules give`;
    for (const f of c.falls) if (board[f.reel]![f.from] !== f.symbol && !(turn.has(`${f.reel},${f.from}`) && f.symbol === WILD)) return `cascade ${i + 1}: a fall moves the wrong symbol`;
    const step2 = trailStep(i + 2);
    if (c.nextMultiplier !== trail[step2 - 1]) return `cascade ${i + 1}: the trail shows x${c.nextMultiplier} after the refill, expected x${trail[step2 - 1]}`;
    board = next;
    frames = nextFrames;
    const bad2 = legalBoard(board, frames);
    if (bad2) return `after cascade ${i + 1}: ${bad2}`;
  }
  if (!same(spin.finalBoard, board)) return 'the final board is not the last board';
  const ended = capped && last;
  if (!ended && waysWins(board).size > 0) return 'a win is left on the final board';
  if (spin.scatters.length !== board.flat().filter((s) => s === SCATTER).length) return 'the scatter count is not the final board\'s';
  return null;
}

function checkRound(mode: string, model: SpinModel, payout10: number): string | null {
  const sum = { tenths: 0 };
  const spins = model.free?.spins ?? [];
  const bad = checkSpin(model.base, TRAIL.base, spins.length === 0, model.capped, sum);
  if (bad) return `opening spin: ${bad}`;
  const scatters = model.base.scatters.length;
  const cappedInBase = model.capped && spins.length === 0;
  if (mode === 'buyfs' && (model.base.cascades.length > 0 || scatters < FS_TRIGGER)) return 'a bought round must open on 4 or more scatters and no win';
  if (!cappedInBase && scatters >= FS_TRIGGER !== !!model.free) return `${scatters} scatters and free spins ${model.free ? 'started' : 'did not start'}`;
  if (model.free) {
    const f = model.free;
    if (f.count !== scatters || f.totalSpins !== awardFor(scatters)) return `free spins start with ${f.totalSpins} spins for ${f.count} scatters, expected ${awardFor(scatters)} for ${scatters}`;
    if (!sameCells(f.cells, model.base.scatters)) return 'the scatters that start free spins are not the board\'s';
    let total = f.totalSpins;
    for (let i = 0; i < spins.length; i++) {
      const spin = spins[i]!;
      const last = i === spins.length - 1;
      const b = checkSpin(spin, TRAIL.free, last, model.capped, sum);
      if (b) return `free spin ${i + 1}: ${b}`;
      const n = spin.scatters.length;
      const add = model.capped && last ? 0 : retriggerFor(n);
      if ((spin.retrigger?.add ?? 0) !== add) return `free spin ${i + 1}: ${n} scatters add ${spin.retrigger?.add ?? 0} spins, expected ${add}`;
      if (spin.retrigger && (spin.retrigger.count !== n || n < FS_RETRIGGER || !sameCells(spin.retrigger.cells, spin.scatters))) return `free spin ${i + 1}: the retrigger's scatters are not the board's`;
      total += add;
      if (spin.spinsTotal !== total || spin.spinsLeft !== total - (i + 1)) return `free spin ${i + 1}: the counter reads ${spin.spinsLeft} of ${spin.spinsTotal}, expected ${total - (i + 1)} of ${total}`;
    }
    if (!model.capped && spins.length !== total) return `${spins.length} free spins played, ${total} awarded`;
    if (spins.length > total) return `${spins.length} free spins played, ${total} awarded`;
  }
  const cap10 = WIN_CAP * 10;
  if (payout10 > cap10) return `the row pays ${payout10 / 10}x, over the ${WIN_CAP}x cap`;
  if (model.capped) {
    if (payout10 !== cap10 || sum.tenths < cap10 || model.capAmount !== WIN_CAP) return `a capped round must pay ${WIN_CAP}x and list wins that reach it (the row pays ${payout10 / 10}x, the wins add up to ${sum.tenths / 10}x)`;
  } else if (sum.tenths !== payout10) return `the wins add up to ${sum.tenths / 10}x, the row pays ${payout10 / 10}x`;
  return null;
}

const info = (mode: string, multiplier: number): RoundInfo => {
  const price = mode === 'buyfs' ? BUY_COST : 1;
  return { roundId: 'verify', mode, modeType: mode === 'buyfs' ? 'BuyFeature' : 'None', bet: 1, priceMultiplier: price, stake: price, multiplier, totalWin: multiplier, maxWinReached: false, freeRound: false };
};

const source = dirSource(dir);
const manifest = JSON.parse(await source.text('index.json')) as { settings: { gameModes: Array<{ name: string; cost: number }> }; modes: Array<{ name: string; events: string; weights: string }> };
let failed = 0;
/** The set as the mock server holds it: per mode, each row's payout in credits and its book line. */
const table = new Map<string, { payouts: number[]; lines: string[] }>();
for (const mode of manifest.modes) {
  const payouts: number[] = [];
  const weights: number[] = [];
  for await (const line of source.lines(mode.weights)) {
    const [, weight, multiplier] = line.split(',');
    weights.push(Number(weight));
    payouts.push(Number(multiplier));
  }
  // What the table gives a player, from the weights the platform draws by.
  const price = (manifest.settings.gameModes.find((m) => m.name === mode.name)?.cost ?? BET_CREDIT) / BET_CREDIT;
  const featureWins: Array<[win: number, weight: number]> = [];
  let row = 0;
  let bad = 0;
  let cascades = 0;
  let spins = 0;
  let turned = 0;
  // The framed-to-Wild scenario is a walk of its own in a string: hold it to the model's answer.
  const walk = predicateOf(scenario('framedToWild', 'base').where.replace(/^.*?&& (?=\(\(\) =>)/, ''));
  const lines: string[] = [];
  table.set(mode.name, { payouts, lines });
  for await (const line of source.lines(mode.events)) {
    lines.push(line);
    const credits = payouts[row]!;
    const book = JSON.parse(line) as { payoutMultiplier?: number };
    const model = interpretBook(book, info(mode.name, credits / BET_CREDIT));
    let problem = credits % (BET_CREDIT / 10) !== 0 ? `the row pays ${credits} credits, not a multiple of ${BET_CREDIT / 10}` : book.payoutMultiplier !== credits ? `payoutMultiplier ${book.payoutMultiplier} is not the row's ${credits}` : checkRound(mode.name, model, credits / (BET_CREDIT / 10));
    const all = [model.base, ...(model.free?.spins ?? [])];
    spins += all.length;
    for (const s of all) cascades += s.cascades.length;
    // A Wild that came from a frame and then won: by the model, and by the scenario's own walk.
    let wildWon = false;
    for (const s of all) {
      let from: Cell[] = [];
      for (const c of s.cascades) {
        if (c.wins.some((w) => w.cells.some((cell) => from.some((t) => t.reel === cell.reel && t.row === cell.row)))) wildWon = true;
        // Where the turned Wilds stand on the next board: the new ones and the survivors, after the fall.
        const moved = (cell: Cell): Cell | null => {
          if (c.leave.some((l) => l.reel === cell.reel && l.row === cell.row)) return null;
          const fall = c.falls.find((f) => f.reel === cell.reel && f.from === cell.row);
          return fall ? { reel: cell.reel, row: fall.to } : cell;
        };
        from = [...from, ...c.toWild].map(moved).filter((x): x is Cell => x !== null);
      }
    }
    if (wildWon) turned++;
    if (model.free) featureWins.push([model.free.win, weights[row]!]);
    if (!problem && walk(credits, line) !== wildWon) problem = `the framedToWild scenario says ${!wildWon}, the model says ${wildWon}`;
    if (problem) {
      if (bad < 5) console.error(`[verify] ${mode.name} row ${row}: ${problem}`);
      bad++;
    }
    row++;
  }
  if (row !== payouts.length) {
    console.error(`[verify] ${mode.name}: ${payouts.length} rows and ${row} books`);
    bad++;
  }
  failed += bad;
  console.log(`[verify] ${mode.name}: ${row} books, ${spins} spins, ${cascades} paying cascades, ${turned} books where a turned Wild wins: ${bad ? `${bad} FAILED` : 'all agree with their rows'}`);

  let total = 0, paid = 0, paidSq = 0, hit = 0, overPrice = 0, top = 0, topWeight = 0;
  payouts.forEach((credits, i) => {
    const w = weights[i]!;
    const x = credits / BET_CREDIT;
    total += w;
    paid += w * x;
    paidSq += w * x * x;
    if (x > 0) hit += w;
    if (x >= price) overPrice += w;
    if (x > top) { top = x; topWeight = 0; }
    if (x === top) topWeight += w;
  });
  const mean = paid / total;
  featureWins.sort((a, b) => a[0] - b[0]);
  const featureWeight = featureWins.reduce((s, [, w]) => s + w, 0);
  let seen = 0, median = 0, under10 = 0, featureOverPrice = 0, featureSum = 0;
  for (const [win, w] of featureWins) {
    if (seen < featureWeight / 2 && seen + w >= featureWeight / 2) median = win;
    seen += w;
    featureSum += win * w;
    if (win < 10) under10 += w;
    if (win >= BUY_COST) featureOverPrice += w;
  }
  const share = (v: number, d = 1): string => `${(v * 100).toFixed(d)}%`;
  console.log(
    `[verify] ${mode.name}: RTP ${share(mean / price, 3)}, hit ${share(hit / total)}, pays the price or more ${share(overPrice / total)}, SD ${(Math.sqrt(paidSq / total - mean * mean) / price).toFixed(1)} x the price, top ${top}x 1 in ${Math.round(total / topWeight).toLocaleString('en-US')}` +
      `\n[verify] ${mode.name}: free spins 1 in ${(total / featureWeight).toFixed(1)}, mean ${(featureSum / featureWeight).toFixed(1)}x, median ${median}x, under 10x ${share(under10 / featureWeight)}, ${BUY_COST}x or more ${share(featureOverPrice / featureWeight)} (${featureWins.length} books)`,
  );
}

// ── the named scenarios ──────────────────────────────────────────────────────
const rowsWhere = async (mode: string, pred: (mult: number, book: string) => boolean): Promise<number[]> => {
  const m = table.get(mode);
  const out: number[] = [];
  m?.lines.forEach((line, row) => pred(m.payouts[row]!, line) && out.push(row));
  return out;
};
const check = await checkScenarios(rowsWhere);
for (const c of check.counts) console.log(`[verify] scenario ${c.scenario.mode}/${c.scenario.name}: ${c.rows.length} rows${c.rows.length ? ` (first ${c.rows[0]})` : '  MISSING'}`);
if (!check.ok) failed += check.missing.length;

if (failed) {
  console.error(`[verify] FAILED: ${failed} problems`);
  process.exit(1);
}
console.log('[verify] every book replays to its row and every scenario has a round.');
