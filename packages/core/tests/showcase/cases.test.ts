// The case picker: representative rounds of a math folder, by mode, feature and win tier.
import { beforeAll, describe, expect, it } from 'vitest';
import type { LoadedArtifact } from '../../src/math/artifact';
import { caseFacts, findCase, pickCases, type TestCase } from '../../src/testing/cases';
import { loadTemplateMath } from '../helpers';

let math: LoadedArtifact;
let cases: TestCase[];
beforeAll(async () => {
  math = await loadTemplateMath();
  cases = await pickCases(math);
});

describe('pickCases on the showcase math', () => {
  it('picks a no win, a small win, a big win, a bonus and the largest win of each spin mode', () => {
    for (const mode of ['base', 'luckybet']) {
      const own = cases.filter((c) => c.mode === mode);
      expect(own.map((c) => c.tier), mode).toEqual(['no-win', 'small', 'big', 'bonus', 'max']);
      expect(own.find((c) => c.tier === 'no-win')!.payout).toBe(0);
      expect(own.find((c) => c.tier === 'big')!.payout).toBeGreaterThanOrEqual(15);
      expect(own.find((c) => c.tier === 'bonus')).toMatchObject({ feature: true });
      const max = own.find((c) => c.tier === 'max')!;
      expect(max.payout).toBe(Math.max(...math.modes.get(mode)!.multipliers) / math.betCredit);
    }
  });

  it('a bought feature has a bonus, a bonus that pays under its price, and its largest win', () => {
    const buy = cases.filter((c) => c.mode === 'buyfs');
    expect(buy.map((c) => c.tier)).toEqual(['bonus', 'dead-bonus', 'max']);
    expect(buy.every((c) => c.modeType === 'Purchase' && c.cost === 100 && c.feature)).toBe(true);
    expect(buy.find((c) => c.tier === 'dead-bonus')!.payout).toBeLessThan(100);
  });

  it('every case says what the math says: the row, its payout, its chance, its events', () => {
    for (const c of cases) {
      const mode = math.modes.get(c.mode)!;
      expect(c.id).toBe(`${c.mode}:${c.row}`);
      expect(c.payout).toBeCloseTo(mode.multipliers[c.row]! / math.betCredit, 9);
      expect(c.probability).toBeGreaterThan(0);
      expect(c.probability).toBeLessThanOrEqual(1);
      expect(c.events.length).toBeGreaterThan(0);
      expect(c.label).toContain(c.mode);
      if (c.feature) expect(c.freeSpins).toBeGreaterThan(0);
    }
    // the showcase math never retriggers: no case is invented for it
    expect(cases.some((c) => c.tags.includes('retrigger'))).toBe(false);
  });

  it('picks the same cases every time, and only the modes asked for', async () => {
    expect(await pickCases(math)).toEqual(cases);
    expect((await pickCases(math, { modes: ['buyfs'] })).map((c) => c.mode)).toEqual(['buyfs', 'buyfs', 'buyfs']);
    // what counts as big is the game's to say
    const own = await pickCases(math, { modes: ['base'], bigWinX: 3 });
    expect(own.find((c) => c.tier === 'big')!.payout).toBeGreaterThanOrEqual(3);
    expect(own.find((c) => c.tier === 'small')!.payout).toBeLessThan(3);
  });
});

describe('findCase', () => {
  it('by id, by a word, by book id, by what the round has', async () => {
    expect((await findCase(math, 'base:12'))!.row).toBe(12);
    expect((await findCase(math, 'max'))!.id).toBe('base:283');
    expect((await findCase(math, 'buyfs:max'))!.id).toBe('buyfs:270');
    expect((await findCase(math, 'buyfs:bonus'))!.mode).toBe('buyfs');
    expect((await findCase(math, { mode: 'base', bookId: 144 }))!.row).toBe(144);
    const between = (await findCase(math, { mode: 'base', minX: 2, maxX: 3, feature: false }))!;
    expect(between.payout).toBeGreaterThanOrEqual(2);
    expect(between.payout).toBeLessThanOrEqual(3);
    expect(between.feature).toBe(false);
    expect((await findCase(math, { mode: 'base', event: 'featureStart' }))!.feature).toBe(true);
    // your own test on the parsed book
    const own = (await findCase(math, { mode: 'base', where: (book, payout) => payout > 40 && JSON.stringify(book).includes('featureStart') }))!;
    expect(own.payout).toBeGreaterThan(40);
    expect(own.feature).toBe(true);
  });

  it('null for a round the math does not have; an error for a mode it does not have', async () => {
    expect(await findCase(math, { mode: 'base', minX: 1e9 })).toBeNull();
    expect(await findCase(math, 'base:retrigger')).toBeNull();
    await expect(findCase(math, 'nope:1')).rejects.toThrow(/no mode "nope"/);
  });

  it('caseFacts is what the timeline carries: small, plain data', () => {
    const c = cases.find((x) => x.tier === 'bonus')!;
    const facts = caseFacts(c);
    expect(facts).toMatchObject({ id: c.id, mode: c.mode, row: c.row, payout: c.payout, feature: true, freeSpins: c.freeSpins });
    expect(JSON.parse(JSON.stringify(facts))).toEqual(facts);
    expect('events' in facts).toBe(false);
  });
});
