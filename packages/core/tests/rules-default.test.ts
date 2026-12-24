// The rules the core writes when the game gives none. Artube TRC ("Checklist #2") rows 43 (the
// paytable shows symbol payouts, examples and the currency) and 44 (the rules show the game
// modes and costs, the maximum multiplier, the RTP and what triggers or retriggers free spins):
// the path that meets both is the default, and in development the core says, with the row, what
// it could not write. A game that gives its own rules keeps full control.
import { beforeAll, describe, expect, it } from 'vitest';
import type { BlockSpec, MenuSpec } from '@open-slot-ui/core';
import { rulesGaps, rulesGapsMessage, type SlotConfig } from '../src/rules';
import { buildSpec, buyCardsFor } from '../src/game/spec';
import { resolveGameConfig, type GameConfig } from '../src/game/config';
import { MockRgs } from '../src/rgs/MockRgs';
import type { SessionResponse } from '../src/rgs/protocol';
import { loadTemplateMath } from './helpers';

let session: SessionResponse;
beforeAll(async () => {
  session = await new MockRgs({ math: await loadTemplateMath(), latency: 0, seed: 3 }).session();
});

interface Built {
  rules: BlockSpec[];
  text: string;
  warnings: string[];
  block: (id: string) => string;
}
/** The spec for a config, the session's math config changed by `math`, and what the core warned. */
function built(config: Partial<GameConfig> = {}, math?: (slot: SlotConfig) => unknown, change?: (s: SessionResponse) => SessionResponse, language = 'en'): Built {
  let s: SessionResponse = math ? { ...session, gameSettings: { ...session.gameSettings, config: math(structuredClone(session.gameSettings.config) as SlotConfig) } } : session;
  if (change) s = change(s);
  const full = resolveGameConfig({ title: 'Whisker Pharaoh', ...config }, s);
  const warnings: string[] = [];
  const spec = buildSpec({ session: s, config: full, language, cards: buyCardsFor(s, full), warn: (m) => warnings.push(m) });
  const rules = (spec.menu as MenuSpec | undefined)?.rules ?? [];
  return { rules, text: JSON.stringify(rules), warnings, block: (id) => JSON.stringify(rules.find((b) => b.id === id) ?? null) };
}

describe('with no rules of its own, the core writes them (TRC rows 43 and 44)', () => {
  it('the paytable has the payouts, an example in the session currency and the winning lines', () => {
    const r = built();
    expect(r.block('pt-symbols')).not.toBe('null');
    expect(r.block('pt-example')).toMatch(/Example, at a bet of €\d/);
    expect(r.block('pt-example')).toMatch(/: €\d/);
    expect(r.block('pt-lines')).not.toBe('null');
    expect(r.block('pt-example-grid')).not.toBe('null');
  });

  it('the rules have the modes and their costs, the maximum multiplier, the RTP and the free spins trigger', () => {
    const r = built();
    expect(r.block('glance')).toContain('5,000× the bet');
    expect(r.block('r-stats-base')).toContain('RTP');
    expect(r.block('r-stats-base')).toContain('5,000× the bet');
    // A mode's own section takes its price from the HUD's facts, live with the session.
    expect(r.block('r-mode-buyfs')).toContain('{{price.buyfs}} the bet');
    expect(r.block('r-mode-luckybet')).not.toBe('null');
    expect(r.block('r-stats-buyfs')).toContain('100× the bet');
    expect(r.block('r-stats-luckybet')).toContain('1.25× the bet');
    expect(r.block('r-fs')).toContain('3 scatters award 8 free spins');
    expect(r.block('r-fs')).toContain('retriggered');
    expect(r.block('r-controls')).toContain('AUTOPLAY');
    expect(r.block('r-legal')).toContain('Malfunction voids all pays and plays');
  });

  it('says nothing in the console when nothing is missing', () => {
    expect(built().warnings).toEqual([]);
  });

  it("the modes wear the game's own names", () => {
    expect(built({ modes: { buyfs: { name: 'Paw Parade' } } }).block('r-mode-buyfs-h')).toContain('Paw Parade');
  });

  it('writes the disclaimer in the language of the session, for a game that has that language (row 48)', () => {
    const german = { messages: { de: { 'game.title': 'Schnurrhaar-Pharao' } } };
    expect(built(german, undefined, undefined, 'de').block('r-legal')).toContain('Eine Fehlfunktion macht alle Gewinne und Spiele ungültig');
    expect(built(german, undefined, undefined, 'de-AT').block('r-legal')).toContain('Eine Fehlfunktion macht');
    // Another language of the same game, one it has no messages for.
    expect(built(german, undefined, undefined, 'fr').block('r-legal')).toContain('Malfunction voids all pays and plays');
  });

  it('keeps to English where English is all the game has (row 67)', () => {
    expect(built({}, undefined, undefined, 'de').block('r-legal')).toContain('Malfunction voids all pays and plays');
    expect(built({ messages: { de: {} } }, undefined, undefined, 'de').block('r-legal')).toContain('Malfunction voids all pays and plays');
    expect(built({}, undefined, undefined, 'xx').block('r-legal')).toContain('Malfunction voids all pays and plays');
  });

  it('a language the game has and the kit has no disclaimer for falls back to English', () => {
    expect(built({ messages: { sv: { a: 'b' } } }, undefined, undefined, 'sv').block('r-legal')).toContain('Malfunction voids all pays and plays');
  });
});

describe('what the core cannot write, it says out loud with the row', () => {
  it('no maximum multiplier anywhere: row 44', () => {
    const r = built({}, (slot) => ({ ...slot, maxWin: undefined }));
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain("DO NOT MEET ARTUBE'S TRC");
    expect(r.warnings[0]).toContain('TRC row 44: the rules state no maximum multiplier');
    expect(r.warnings[0]).toContain('WHISKER PHARAOH');
  });

  it("the game's own maxWinX stands in for the math's, in the rules and for the check", () => {
    const r = built({ maxWinX: 2500 }, (slot) => ({ ...slot, maxWin: undefined }));
    expect(r.warnings).toEqual([]);
    expect(r.block('glance')).toContain('2,500× the bet');
    expect(r.block('r-stats-base')).toContain('2,500× the bet');
  });

  it('no RTP in the session: row 44', () => {
    const r = built({}, undefined, (s) => ({ ...s, gameSettings: { ...s.gameSettings, gameModes: s.gameSettings.gameModes.map((m) => ({ ...m, rtp: 0 })) } }));
    expect(r.warnings.join('\n')).toContain('TRC row 44: the rules state no RTP');
  });

  it('free spins with nothing that says what triggers them: row 44', () => {
    const r = built({}, (slot) => ({ ...slot, scatter: { symbol: 'S' }, texts: { ...slot.texts, freeSpins: '' } }));
    expect(r.warnings.join('\n')).toContain('TRC row 44: the game has free spins and the rules do not say what triggers or retriggers them');
    expect(r.block('r-fs')).toBe('null');
  });

  it("free spins whose trigger is in the math's own words are written, and nothing is missing", () => {
    const r = built({}, (slot) => ({ ...slot, scatter: { symbol: 'S' }, texts: { ...slot.texts, freeSpins: 'Three keys open 10 free spins. Three more add 5.' } }));
    expect(r.warnings).toEqual([]);
    expect(r.block('r-fs')).toContain('Three keys open 10 free spins');
  });

  it('a game that says it has no free spins is not asked for a trigger', () => {
    const r = built({ freeSpins: false }, (slot) => ({ ...slot, scatter: { symbol: 'S' }, texts: { ...slot.texts, freeSpins: '' } }));
    expect(r.warnings).toEqual([]);
  });

  it('a game that says it has free spins is asked for one, whatever the math config holds', () => {
    const r = built({ freeSpins: { count: 10 } }, (slot) => ({ ...slot, scatter: undefined, freeSpins: undefined, texts: { ...slot.texts, freeSpins: '' } }));
    expect(r.warnings.join('\n')).toContain('TRC row 44: the game has free spins');
  });

  it('no paytable in the math config: row 43', () => {
    const r = built({}, (slot) => ({ ...slot, pays: undefined }));
    expect(r.warnings.join('\n')).toContain('TRC row 43: the paytable has no symbol payouts');
  });

  it('no slot config at all: row 43, and the rules are still written without it', () => {
    const r = built({}, () => undefined);
    expect(r.warnings.join('\n')).toContain("TRC row 43: the math's settings.config is not a slot config");
    expect(r.warnings.join('\n')).toContain('TRC row 44: the rules state no maximum multiplier');
    expect(r.block('r-controls')).toContain('SPIN');
    expect(r.block('r-legal')).toContain('Malfunction voids');
  });

  it('stays quiet where no one listens (a deployed build passes no warn)', () => {
    const config = resolveGameConfig({ title: 'T' }, session);
    expect(() => buildSpec({ session, config, language: 'en', cards: [] })).not.toThrow();
  });
});

describe('a game with its own rules keeps full control', () => {
  const own: BlockSpec[] = [{ kind: 'heading', id: 'mine', text: 'My rules' }];

  it('blocks are shown as given, and nothing is checked', () => {
    const r = built({ rules: own }, (slot) => ({ ...slot, maxWin: undefined }));
    expect(r.rules).toEqual(own);
    expect(r.warnings).toEqual([]);
  });

  it('a function of the session is shown as it answers', () => {
    const r = built({ rules: () => ({ rules: own }) }, (slot) => ({ ...slot, maxWin: undefined }));
    expect(r.rules).toEqual(own);
    expect(r.warnings).toEqual([]);
  });

  it('an empty list is its own rules too: the core does not fill it in', () => {
    const r = built({ rules: [] });
    expect(r.rules).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('a menu in config.spec is left as written', () => {
    const r = built({ spec: { menu: { rules: own } } });
    expect(r.rules).toEqual(own);
    expect(r.warnings).toEqual([]);
  });
});

describe('rulesGaps', () => {
  const slot: SlotConfig = { board: { reels: 5, rows: 3 }, symbols: [{ id: 'A' }], pays: { table: { A: { '3': 1 } } }, maxWin: 100 };
  const modes = [{ id: 'base', type: 'None' as const, rtp: 96, priceMultiplier: 1 }];
  const money = (x: number): string => `€${x}`;

  it('is empty when the rules will have every piece', () => {
    expect(rulesGaps({ slot, modes, money })).toEqual([]);
  });

  it('asks for the example in money (row 43), which only the caller can give', () => {
    expect(rulesGaps({ slot, modes })).toEqual([expect.objectContaining({ row: 43, message: expect.stringContaining('no example in money') })]);
  });

  it('names each gap with its row, in one message', () => {
    const gaps = rulesGaps({ slot: { ...slot, maxWin: 0, freeSpins: { retrigger: 2 } }, modes: [], money });
    expect(gaps.map((g) => g.row)).toEqual([44, 44, 44]);
    const message = rulesGapsMessage(gaps, 'Gym');
    expect(message.split('\n')).toHaveLength(5);
    expect(message).toContain('OF GYM');
    expect(message).not.toMatch(/[—–]/);
  });
});
