import { describe, it, expect } from 'vitest';
import type { BlockSpec } from '@open-slot-ui/core';
import { buildSlotRules, rulesGaps, type SlotConfig } from '../src/rules';
import type { GameModeInfo } from '../src/rgs/protocol';

const money = (x: number): string => `$${x.toFixed(2)}`;

const slot = (over: Partial<SlotConfig> = {}): SlotConfig => ({
  board: { reels: 6, rows: 5 },
  symbols: [
    { id: 'H1', kind: 'high', name: 'Ampersand' },
    { id: 'W', kind: 'wild', name: 'Wild' },
    { id: 'S', kind: 'scatter', name: 'Scatter' },
  ],
  pays: { unit: 'totalBet', ways: 15625, table: { H1: { 3: 0.5, 4: 1, 5: 2, 6: 5 } } },
  scatter: { symbol: 'S', freeSpins: { 4: 10, 5: 12 } },
  maxWin: 5000,
  ...over,
});

const modes: GameModeInfo[] = [
  { id: 'base', rtp: 96.2, volatility: 'High', priceMultiplier: 1, type: 'None' },
  { id: 'buyfs', rtp: 96.2, volatility: 'Very High', priceMultiplier: 75, type: 'BuyFeature' },
];
const build = (s: SlotConfig): BlockSpec[] => buildSlotRules({ slot: s, modes, title: 'Test', money }).rules ?? [];
const ids = (rules: BlockSpec[]): string[] => rules.map((b) => b.id ?? '');
const byId = (rules: BlockSpec[], id: string): BlockSpec | undefined => rules.find((b) => b.id === id);

describe("the math config's own feature sections", () => {
  const features = [
    { id: 'cascade', title: 'Cascades', text: 'Winning symbols leave and new ones drop in.' },
    { title: 'Framed symbols in {{title}}', text: 'A framed symbol that wins turns Wild in {{title}}.', symbol: 'W' },
  ];

  it('adds a heading and a paragraph per feature, in order', () => {
    const rules = build(slot({ features }));
    expect(byId(rules, 'r-feature-cascade-h')).toMatchObject({ kind: 'heading', text: 'Cascades' });
    expect(byId(rules, 'r-feature-cascade')).toMatchObject({ kind: 'text', text: 'Winning symbols leave and new ones drop in.' });
    expect(ids(rules).indexOf('r-feature-cascade')).toBeLessThan(ids(rules).indexOf('r-feature-2'));
  });

  it("shows a feature's symbol beside its text and fills in the title", () => {
    const rules = build(slot({ features }));
    expect(byId(rules, 'r-feature-2-h')).toMatchObject({ kind: 'heading', text: 'Framed symbols in Test' });
    const media = byId(rules, 'r-feature-2') as Extract<BlockSpec, { kind: 'media' }>;
    expect(media.kind).toBe('media');
    expect(media.text).toBe('A framed symbol that wins turns Wild in Test.');
    expect(media.src).toMatch(/^data:image\/svg\+xml/);
  });

  it('puts them after the paytable and before the free spins and the modes', () => {
    const order = ids(build(slot({ features })));
    expect(order.indexOf('pt-symbols')).toBeLessThan(order.indexOf('r-feature-cascade-h'));
    expect(order.indexOf('r-feature-2')).toBeLessThan(order.indexOf('r-fs-h'));
    expect(order.indexOf('r-feature-2')).toBeLessThan(order.indexOf('r-mode-buyfs-h'));
  });

  it('skips an entry with no title or no text, and a config with none changes nothing', () => {
    const rules = build(slot({ features: [{ title: '', text: 'x' }, { title: 'x', text: ' ' }] }));
    expect(ids(rules).some((id) => id.startsWith('r-feature-'))).toBe(false);
    expect(build(slot({ features: [] }))).toEqual(build(slot()));
  });
});

describe('a retrigger that depends on the scatters', () => {
  const fs = (rules: BlockSpec[]): string => (byId(rules, 'r-fs') as Extract<BlockSpec, { kind: 'text' }>).text;

  it('is listed count by count', () => {
    expect(fs(build(slot({ freeSpins: { retriggers: { 3: 5, 4: 7 } } })))).toBe(
      '4 scatters award 10 free spins; 5 scatters award 12 free spins. Free spins can be retriggered: 3 scatters add 5 free spins; 4 scatters add 7 free spins.',
    );
  });

  it('wins over the flat figure, which still stands alone', () => {
    expect(fs(build(slot({ freeSpins: { retrigger: 5, retriggers: { 3: 5, 4: 7 } } })))).not.toContain('each time');
    expect(fs(build(slot({ freeSpins: { retrigger: 5 } })))).toContain('can be retriggered (+5 spins each time)');
    expect(fs(build(slot({ freeSpins: {} })))).toContain('cannot be retriggered');
  });
});

describe('a ways game with a buy leaves the rules no gap', () => {
  it('reports none with a paytable, a cap, an RTP, a trigger and money', () => {
    expect(rulesGaps({ slot: slot({ freeSpins: { retriggers: { 3: 5 } } }), modes, money })).toEqual([]);
  });
});
