#!/usr/bin/env node
// Does every book pay what its weights row pays?
//
//   node check-books.mjs [math-dir] [--limit <n>]
//
// Run it from the game repository (it imports @artubeplate/core/node from there). It reads the
// set and writes nothing. For each mode it adds up the money in each book's events, compares
// the sum with the row's multiplier (÷ betCredit, capped at settings.config.maxWin), prints the
// first disagreements and the count of each event type, and exits 1 when a book disagrees.
//
// The platform never opens a book, so nothing else checks this.

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Which events pay, and how to read the amount (× the base bet) from one. Add your own paying
// events here: for example  coinCollect: (e) => e.win ?? 0
const PAYING = {
  winInfo: (e) => (Array.isArray(e.wins) && e.wins.length ? e.wins.reduce((s, w) => s + (Number(w.win) || 0), 0) : Number(e.totalWin) || 0),
  scatterWin: (e) => Number(e.win) || 0,
};

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const limit = Number(flag('--limit') ?? 10);
const dir = resolve(args[0] ?? 'math');

// Resolve the kit from the folder the command runs in, not from where this script is installed.
const require = createRequire(pathToFileURL(resolve(process.cwd(), 'package.json')));
let core;
try {
  core = await import(process.env.ARTUBEPLATE_NODE_ENTRY ? pathToFileURL(resolve(process.env.ARTUBEPLATE_NODE_ENTRY)).href : pathToFileURL(require.resolve('@artubeplate/core/node')).href);
} catch {
  console.error('Cannot load @artubeplate/core/node. Run this from the game repository, after npm install.');
  process.exit(2);
}

const art = await core.loadArtifactDir(dir);
const cap = Number(art.manifest.settings.config?.maxWin) || Infinity; // × the base bet
let bad = 0;

for (const [name, mode] of art.modes) {
  await mode.books.load();
  const types = new Map();
  let modeBad = 0;
  for (let row = 0; row < mode.books.length; row++) {
    let book;
    try {
      book = JSON.parse(mode.books.at(row));
    } catch {
      if (modeBad++ < limit) console.log(`${name} row ${row}: not JSON`);
      continue;
    }
    const events = Array.isArray(book) ? book : (book?.events ?? book?.state ?? []);
    let sum = 0;
    for (const e of events) {
      if (!e || typeof e !== 'object') continue;
      types.set(e.type, (types.get(e.type) ?? 0) + 1);
      const pay = PAYING[e.type];
      if (pay) sum += pay(e);
    }
    const paid = mode.multipliers[row] / art.betCredit; // × the base bet
    // Stake math-sdk books write wins × 100: the same test the template's interpretBook uses.
    if (sum > 0 && paid > 0 && sum / paid > 20) sum /= 100;
    const expected = Math.min(sum, cap);
    // Half a credit of tolerance: amounts in books are decimals, the row is an integer of credits.
    if (Math.abs(expected - paid) > 0.5 / art.betCredit + 1e-9) {
      if (modeBad++ < limit) console.log(`${name} row ${row}: events pay ${+sum.toFixed(6)}×, the row pays ${paid}×`);
    }
  }
  bad += modeBad;
  const list = [...types].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(', ');
  console.log(`${name}: ${mode.books.length} books, ${modeBad} disagree. Events: ${list || 'none'}`);
}

console.log(bad ? `${bad} book(s) do not pay what their row pays.` : 'Every book pays what its row pays.');
process.exitCode = bad ? 1 : 0;
