// The cheat catalogue: named outcomes built from a math folder, for the dev panel and for tests.
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCheats, eventTypesOf, findCheat, oddsLabel, parseCheatId, pickCheatRow, winCheats, type CheatCatalog } from '../src/dev/cheats';
import type { LoadedArtifact } from '../src/math/artifact';
import { loadArtifactDir } from '../src/node';
import { artifact, onDisk, TEMPLATE_MATH } from './helpers';

const book = (id: number, x: number, events: string[]): string =>
  JSON.stringify({ id, payoutMultiplier: x, events: [{ type: 'reveal' }, ...events.map((type) => ({ type })), { type: 'finalWin' }] });

// id, weight, multiplier (credits; betCredit 100 → ×0, ×0.5, ×2, ×30, ×30, ×5000)
const ROWS: Array<[number, number, number]> = [
  [0, 700, 0],
  [1, 200, 50],
  [2, 80, 200],
  [3, 10, 3000],
  [4, 9, 3000],
  [5, 1, 500000],
];
const BOOKS = [book(0, 0, []), book(1, 50, []), book(2, 200, ['winInfo']), book(3, 3000, ['winInfo', 'featureStart']), book(4, 3000, ['winInfo']), book(5, 500000, ['winInfo', 'featureStart', 'retrigger'])];

let art: LoadedArtifact;
beforeAll(async () => {
  art = await loadArtifactDir(onDisk(artifact([{ name: 'base', cost: 100, rtp: 96, rows: ROWS, books: BOOKS }])));
});

describe('win tiers, from the weights alone', () => {
  it('files every row under one tier, and the top payout under Max win as well', () => {
    const cheats = winCheats(art.modes.get('base')!, art.betCredit);
    const rows = Object.fromEntries(cheats.map((c) => [c.id, c.rows]));
    expect(rows).toEqual({
      'base:win:none': [0],
      'base:win:below': [1],
      'base:win:x1': [2],
      'base:win:x20': [3, 4],
      'base:win:x1000': [5],
      'base:win:max': [5],
    });
    // A tier with no rows (5× to 20×, 100× to 1000×) is not offered.
    expect(cheats.find((c) => c.id === 'base:win:x5')).toBeUndefined();
  });

  it('says how often a real round is one, and what it pays', () => {
    const big = winCheats(art.modes.get('base')!, art.betCredit).find((c) => c.id === 'base:win:x20')!;
    expect(big.probability).toBeCloseTo(19 / 1000, 12);
    expect([big.minX, big.maxX]).toEqual([30, 30]);
    expect(big.label).toBe('Big win 20× to 100×');
    expect(oddsLabel(big.probability)).toBe('1 in 52.6');
    expect(oddsLabel(0.7)).toBe('70 %');
    expect(oddsLabel(1 / 1000)).toBe('1 in 1,000');
    expect(oddsLabel(0)).toBe('never');
  });

  it('takes the game\'s own tier bounds', () => {
    const ids = winCheats(art.modes.get('base')!, art.betCredit, [10, 4000]).map((c) => c.id);
    expect(ids).toEqual(['base:win:none', 'base:win:below', 'base:win:x10', 'base:win:x4000', 'base:win:max']);
  });
});

describe('events and custom cheats, from the books', () => {
  let cat: CheatCatalog;
  beforeAll(async () => {
    cat = await buildCheats(art, 'base', {
      custom: [
        { id: 'bonus-no-retrigger', label: 'Bonus without a retrigger', where: (b) => eventTypesOf(b).includes('featureStart') && !eventTypesOf(b).includes('retrigger') },
        { id: 'other-mode', label: 'Not for base', modes: ['buy'], where: () => true },
        { id: 'throws', label: 'Throws', where: () => { throw new Error('unexpected book'); } },
      ],
    });
  });

  it('names the events only some rounds have', () => {
    const events = Object.fromEntries(cat.cheats.filter((c) => c.group === 'event').map((c) => [c.id, c.rows]));
    expect(events).toEqual({ 'base:event:retrigger': [5], 'base:event:featureStart': [3, 5], 'base:event:winInfo': [2, 3, 4, 5] });
    // reveal and finalWin are in every book: they name nothing.
    expect(cat.partial).toBe(false);
  });

  it('runs the game\'s predicates, for their modes only, and survives one that throws', () => {
    const custom = cat.cheats.filter((c) => c.group === 'custom');
    expect(custom.map((c) => [c.id, c.rows])).toEqual([['base:custom:bonus-no-retrigger', [3]]]);
  });

  it('samples a mode bigger than maxRows and says so', async () => {
    const sampled = await buildCheats(art, 'base', { maxRows: 3 });
    expect(sampled.partial).toBe(true);
    // Win tiers never sample: they need no books.
    expect(sampled.cheats.find((c) => c.id === 'base:win:max')!.rows).toEqual([5]);
  });

  it('finds a cheat by a full or a short id', () => {
    expect(findCheat([cat], 'base:win:max')!.rows).toEqual([5]);
    expect(findCheat([cat], 'win:max', 'base')!.rows).toEqual([5]);
    expect(findCheat([cat], 'featureStart', 'base')!.id).toBe('base:event:featureStart');
    expect(findCheat([cat], 'buy:win:max')).toBeNull();
    expect(parseCheatId('base:event:a:b')).toEqual({ mode: 'base', group: 'event', key: 'a:b' });
  });

  it('picks a row: uniform, weighted as the platform draws, or a fixed end', () => {
    const mode = art.modes.get('base')!;
    const big = findCheat([cat], 'base:win:x20')!;
    expect(pickCheatRow(big, mode, 'first')).toBe(3);
    expect(pickCheatRow(big, mode, 'last')).toBe(4);
    expect(pickCheatRow(big, mode, 'random', () => 0.99)).toBe(4);
    // weights 10 and 9: a draw at 0.5 of 19 (9.5) is still row 3, at 0.6 (11.4) row 4.
    expect(pickCheatRow(big, mode, 'weighted', () => 0.5)).toBe(3);
    expect(pickCheatRow(big, mode, 'weighted', () => 0.6)).toBe(4);
  });
});

describe('the showcase math', () => {
  it('offers a bonus, a max win and a dead spin in the base mode', async () => {
    const showcase = await loadArtifactDir(TEMPLATE_MATH);
    const cat = await buildCheats(showcase, 'base');
    const ids = cat.cheats.map((c) => c.id);
    expect(ids).toContain('base:win:none');
    expect(ids).toContain('base:win:max');
    expect(ids).toContain('base:event:featureStart');
    for (const c of cat.cheats) expect(c.rows.length).toBeGreaterThan(0);
  });
});
