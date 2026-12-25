// The rules describe, by themselves, every extra the game has switched on, and none that is off.
// Artube TRC ("Checklist #2") row 45, "Additional Functionality": whatever the checklist does not
// cover (extra buttons, modes, custom features) is described in the game rules and works as
// described there. `buildSlotRules` writes the Controls from `RulesExtras`; `rulesExtrasFor` reads
// them off the spec the HUD is mounted with, so the rules cannot describe a control that is not
// there.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BlockSpec } from '@open-slot-ui/core';
import { buildSlotRules, KIT_RULES_EXTRAS, type RulesExtras, type SlotConfig } from '../src/rules';
import { buildSpec, buyCardsFor, rulesExtrasFor } from '../src/game/spec';
import { resolveGameConfig, type GameConfig, type RulesKit } from '../src/game/config';
import { MockRgs } from '../src/rgs/MockRgs';
import type { GameModeInfo, SessionResponse } from '../src/rgs/protocol';
import { KEYBOARDLESS_QUERY } from '../src/menu/keyboard';
import { loadTemplateMath } from './helpers';

const slot: SlotConfig = {
  schema: 'artubeplate/slot@1',
  title: 'Test',
  board: { reels: 5, rows: 3 },
  symbols: [{ id: 'A', name: 'Ace', kind: 'high' }],
  pays: { unit: 'totalBet', lines: 1, table: { A: { '3': 1, '4': 5, '5': 20 } } },
  paylines: [[1, 1, 1, 1, 1]],
  maxWin: 5000,
};
const BASE: GameModeInfo = { id: 'base', type: 'None', rtp: 96, priceMultiplier: 1 };
const BUY: GameModeInfo = { id: 'buy', type: 'BuyFeature', rtp: 96, priceMultiplier: 100 };
const BOOST: GameModeInfo = { id: 'boost', type: 'LuckyBet', rtp: 96, priceMultiplier: 1.25 };

const build = (extras?: RulesExtras, modes: GameModeInfo[] = [BASE, BUY, BOOST]): BlockSpec[] => buildSlotRules({ slot, modes, title: 'Test', ...(extras ? { extras } : {}) }).rules ?? [];
/** The Controls of the rules, by term. */
const controls = (extras?: RulesExtras, modes?: GameModeInfo[]): Record<string, string> => {
  const block = build(extras, modes).find((b) => b.id === 'r-controls') as { items?: Array<{ term: string; text: string }> } | undefined;
  return Object.fromEntries((block?.items ?? []).map((i) => [i.term, i.text]));
};
/** Every word of the Controls, one string. */
const said = (extras?: RulesExtras, modes?: GameModeInfo[]): string => Object.entries(controls(extras, modes)).flat().join(' ');
/** Every extra on. */
const ALL: RulesExtras = { ...KIT_RULES_EXTRAS, autoplay: { counts: [10, 25], lossLimits: [5, 20], winLimits: [10, 50], requireLimits: true, stopOnAnyWin: true }, bonusSkip: true, gamification: true, lobby: true, history: true, fullscreen: true };

describe('the Controls of the rules describe what is switched on (TRC row 45)', () => {
  it('describes the kit defaults when no extras are given: hold to spin, the speeds, autoplay, the bar buttons', () => {
    const c = controls();
    expect(c.SPIN).toContain('Hold the spin button down');
    expect(c.TURBO).toContain('SUPER TURBO');
    expect(c.TURBO).toContain('bolt button on the bar');
    expect(c.TURBO).toContain('one switch for the base game and one for the bonus');
    expect(c.SOUND).toContain('speaker button on the bar');
    expect(c.AUTOPLAY).toContain('stop square with the rounds left');
    expect(c['BUY BONUS']).toContain('100× the bet');
    expect(c['BUY BONUS']).toContain('1.25× the bet');
    expect(c.SPACEBAR).toBeDefined();
    // Off by default: these are not there to describe.
    expect(c.PROMOTIONS).toBeUndefined();
    expect(c.SKIP).toBeUndefined();
    expect(c.MENU).not.toContain('HOME');
  });

  it('the slam stop: said only where the spin button stops the reels', () => {
    expect(controls().SPIN).toContain('it reads STOP');
    const off = controls({ slamStop: false });
    expect(off.SPIN).not.toMatch(/STOP|land them/);
    expect(off.SPACEBAR).not.toContain('stops the reels');
    expect(off.AUTOPLAY).not.toContain('hurries');
  });

  it('hold to spin: said only when the spin button does it', () => {
    expect(said({ holdToSpin: true })).toContain('Hold the spin button down');
    expect(said({ holdToSpin: false })).not.toMatch(/hold/i);
  });

  it('the speeds: each one that exists is named, and none where turbo is off', () => {
    const none = said({ speeds: [] });
    expect(none).not.toMatch(/turbo/i);
    expect(none).not.toContain('bolt');
    expect(controls({ speeds: [] }).TURBO).toBeUndefined();

    const one = controls({ speeds: ['Turbo'] });
    expect(one.TURBO).toContain('TURBO shortens the spins');
    expect(one.TURBO).toContain('(off, TURBO, off)');
    expect(Object.values(one).join(' ')).not.toContain('SUPER');

    expect(controls({ speeds: ['Turbo', 'Super turbo'] }).TURBO).toContain('(off, TURBO, SUPER TURBO, off)');
    expect(said()).toContain('Only one speed is on at a time');
  });

  it('the bonus speed switch: said only when each speed has one', () => {
    expect(said({ bonusSpeed: true })).toContain('for the bonus');
    const off = controls({ bonusSpeed: false });
    expect(off.TURBO).not.toContain('bonus');
    expect(off.MENU).not.toContain('bonus');
  });

  it('a speed change counts from the next round (TRC row 56), in every version of the text', () => {
    for (const extras of [{}, { turboButton: false }, { bonusSpeed: false }, { speeds: ['Turbo'] }]) expect(controls(extras).TURBO).toContain('A change applies from the next round');
  });

  it('autoplay: its run lengths and the limits the panel offers, as configured', () => {
    const a = controls({ autoplay: { counts: [10, 25, 50], lossLimits: [5, 20], winLimits: [10, 75] } }).AUTOPLAY!;
    expect(a).toContain('choose 10, 25 or 50 rounds');
    expect(a).toContain('LOSS LIMIT, when the run has lost 5 or 20 times the bet');
    expect(a).toContain('SINGLE WIN LIMIT, when one round wins 10 or 75 times the bet');
    expect(a).toContain('STOP ON SPECIAL FEATURE WIN');
    expect(a).toContain('press it to end the run');
    // Not offered unless the game asks for them.
    expect(a).not.toContain('STOP ON ANY WIN');
    expect(a).not.toContain('must be set before a run');
  });

  it('autoplay: the optional stops are said only when on', () => {
    expect(controls({ autoplay: { stopOnAnyWin: true } }).AUTOPLAY).toContain('STOP ON ANY WIN');
    expect(controls({ autoplay: { requireLimits: true } }).AUTOPLAY).toContain('A loss limit and a single win limit must be set before a run can start');
    const plain = controls({ autoplay: { advanced: false, requireLimits: true, stopOnAnyWin: true } }).AUTOPLAY!;
    expect(plain).not.toContain('ADVANCED');
    expect(plain).not.toContain('LIMIT');
    expect(plain).not.toContain('must be set');
  });

  it('no autoplay: not a word about it', () => {
    const c = controls({ autoplay: false });
    expect(c.AUTOPLAY).toBeUndefined();
    expect(Object.values(c).join(' ')).not.toMatch(/autoplay/i);
  });

  it('the buy menu: only for a game that has something to buy, and only when the buy button is on', () => {
    expect(controls({}, [BASE])['BUY BONUS']).toBeUndefined();
    expect(controls({ buyMenu: false })['BUY BONUS']).toBeUndefined();
    expect(said({ buyMenu: false })).not.toContain('coin');
    expect(controls({ buyMenu: true }, [BASE, BUY])['BUY BONUS']).toContain('Buy is bought for 100× the bet');
  });

  it('the sound: the bar button and the menu switches, each only when there', () => {
    expect(controls({ soundButton: true, sound: true, music: true }).SOUND).toBe('The speaker button on the bar switches all sound off and on; SOUND in the menu is the same switch. MUSIC in the menu switches the music alone.');
    const menuOnly = controls({ soundButton: false });
    expect(menuOnly.SOUND).toContain('SOUND in the menu switches all sound off and on');
    expect(menuOnly.SOUND).not.toContain('speaker');
    const barOnly = controls({ sound: false, music: false });
    expect(barOnly.SOUND).toBe('The speaker button on the bar switches all sound off and on.');
    expect(barOnly.MENU).not.toMatch(/SOUND|MUSIC/);
    expect(controls({ soundButton: false, sound: false, music: false }).SOUND).toBeUndefined();
  });

  it('the turbo bar button: said only when the bar has one', () => {
    expect(said({ turboButton: true })).toContain('bolt button on the bar');
    const off = controls({ turboButton: false });
    expect(off.TURBO).toBeDefined();
    expect(off.TURBO).not.toContain('bolt');
  });

  it('the spacebar: neither the control nor the how-to step where it is off', () => {
    const steps = (extras?: RulesExtras): string => JSON.stringify(build(extras).find((b) => b.id === 'r-how'));
    expect(steps()).toContain('or the spacebar on a computer');
    expect(controls({ spacebar: false }).SPACEBAR).toBeUndefined();
    expect(said({ spacebar: false })).not.toMatch(/spacebar/i);
    expect(steps({ spacebar: false })).not.toMatch(/spacebar/i);
  });

  it('the promotions widget, the bonus skip and HOME: said only when on', () => {
    expect(controls({ gamification: true }).PROMOTIONS).toContain('tournaments and prize drops');
    expect(said({ gamification: false })).not.toMatch(/promotion|tournament/i);
    expect(controls({ bonusSkip: true }).SKIP).toContain('a tap on the game hurries the animation');
    expect(controls({ bonusSkip: true, spacebar: false }).SKIP).not.toMatch(/spacebar/i);
    expect(controls({ lobby: true }).MENU).toContain('HOME, back to the lobby');
  });

  it('round history and the fullscreen switch: off in the kit, described when a game turns them on', () => {
    expect(said()).not.toMatch(/history|fullscreen/i);
    expect(controls({ history: true }).MENU).toContain('HISTORY, your past rounds');
    expect(controls({ fullscreen: true }).FULLSCREEN).toContain('whole screen');
  });

  it('writes plain text: no em dash, no empty item, whatever is on', () => {
    for (const extras of [undefined, ALL, { speeds: [], autoplay: false as const, sound: false, music: false, soundButton: false, spacebar: false, buyMenu: false, holdToSpin: false }]) {
      const c = controls(extras);
      for (const [term, text] of Object.entries(c)) {
        expect(term.trim()).not.toBe('');
        expect(text.trim()).not.toBe('');
        expect(text).not.toMatch(/[—–]/);
        expect(text).not.toMatch(/undefined|\s{2,}|\.\./);
      }
    }
  });
});

describe('the extras are read off the HUD the game mounts', () => {
  let session: SessionResponse;
  beforeAll(async () => {
    session = await new MockRgs({ math: await loadTemplateMath(), latency: 0, seed: 3 }).session();
  });
  const extrasOf = (over: Partial<GameConfig> = {}, more: RulesExtras = {}): Required<RulesExtras> => {
    const config = resolveGameConfig({ title: 'Whisker Pharaoh', ...over }, session);
    return rulesExtrasFor(buildSpec({ session, config, language: 'en', cards: buyCardsFor(session, config) }), config, more);
  };

  it('a game on the defaults has what the kit turns on', () => {
    const x = extrasOf();
    expect(x.holdToSpin).toBe(true);
    expect(x.speeds).toEqual(['TURBO', 'SUPER TURBO']);
    expect(x.bonusSpeed).toBe(true);
    expect(x.autoplay).toMatchObject({ counts: [10, 25, 50, 100], lossLimits: [5, 20, 50], winLimits: [10, 20, 75], requireLimits: false, stopOnAnyWin: false });
    expect(x).toMatchObject({ buyMenu: true, spacebar: true, sound: true, music: true, soundButton: true, turboButton: true, bonusSkip: false, gamification: false, lobby: false, history: false, fullscreen: false });
  });

  it('follows the HUD features a game turns on: history, fullscreen', () => {
    expect(extrasOf({ hud: { features: { history: true } } }).history).toBe(true);
    expect(extrasOf({ hud: { features: { fullscreen: true } } }).fullscreen).toBe(true);
    expect(extrasOf({ hud: { features: { fullscreen: true } }, jurisdiction: { disabledFullscreen: true } }).fullscreen).toBe(false);
  });

  it('follows the config: the limits, the bar buttons, the bonus skip', () => {
    expect(extrasOf({ autoplay: { lossLimits: [1, 2], winLimits: [3], requireLimits: true, stopOnAnyWin: true } }).autoplay).toMatchObject({ lossLimits: [1, 2], winLimits: [3], requireLimits: true, stopOnAnyWin: true });
    expect(extrasOf({ barButtons: false })).toMatchObject({ soundButton: false, turboButton: false });
    expect(extrasOf({ barButtons: { turbo: false } })).toMatchObject({ soundButton: true, turboButton: false });
    expect(extrasOf({ bonusSkip: true }).bonusSkip).toBe(true);
    expect(extrasOf({ hud: { speedRow: 'toggle' } }).bonusSpeed).toBe(false);
  });

  it('follows the jurisdiction: what it bans is not an extra', () => {
    const turbo = extrasOf({ jurisdiction: { disabledTurbo: true } });
    expect(turbo.speeds).toEqual([]);
    expect(turbo.turboButton).toBe(false);
    expect(extrasOf({ jurisdiction: { disabledAutoplay: true } }).autoplay).toBe(false);
    expect(extrasOf({ jurisdiction: { disabledBuyFeature: true } }).buyMenu).toBe(false);
    expect(extrasOf().slamStop).toBe(true);
    expect(extrasOf({ jurisdiction: { disabledSlamstop: true } }).slamStop).toBe(false);
    const keys = extrasOf({ jurisdiction: { disabledSpacebar: true } });
    expect(keys.spacebar).toBe(false);
    expect(keys.holdToSpin).toBe(false);
  });

  it('takes what only the caller knows: the promotions widget', () => {
    expect(extrasOf({}, { gamification: true }).gamification).toBe(true);
  });

  it("hands a game's own rules the same extras and the language, through the kit", () => {
    let seen: RulesKit | undefined;
    const config: GameConfig = {
      title: 'T',
      barButtons: { sound: false },
      messages: { de: { hello: 'Hallo' } },
      rules: (_session, kit) => {
        seen = kit;
        return [];
      },
    };
    buildSpec({ session, config, language: 'de', cards: [], extras: { gamification: true } });
    expect(seen?.extras).toMatchObject({ soundButton: false, turboButton: true, gamification: true, holdToSpin: true });
    expect(seen?.language).toBe('de');
    // A language the game has no messages for: the game shows English, and the kit says so.
    buildSpec({ session, config, language: 'fr', cards: [] });
    expect(seen?.language).toBe('en');
  });

  it('the rules the core writes say what the config switched off no more', () => {
    const textOf = (over: Partial<GameConfig>): string => {
      const config = resolveGameConfig({ title: 'Whisker Pharaoh', ...over }, session);
      const spec = buildSpec({ session, config, language: 'en', cards: buyCardsFor(session, config) });
      return JSON.stringify((spec.menu?.rules ?? []).find((b) => b.id === 'r-controls'));
    };
    expect(textOf({})).toContain('bolt button on the bar');
    expect(textOf({})).toContain('speaker button on the bar');
    expect(textOf({ barButtons: false })).not.toMatch(/bolt button|speaker button/);
    expect(textOf({ jurisdiction: { disabledTurbo: true } })).not.toMatch(/turbo/i);
    expect(textOf({ jurisdiction: { disabledAutoplay: true } })).not.toMatch(/autoplay/i);
  });

  // Artube TRC row 16, "Cross-platform Check": desktop-specific controls must not be displayed on
  // mobile devices. The rule is the one the menu drops its SPACEBAR TO SPIN row by.
  describe('the spacebar is a desktop control: the rules shown on a touch device leave it out (TRC row 16)', () => {
    afterEach(() => vi.unstubAllGlobals());
    /** A device that answers yes to these media queries and no to the rest. */
    const device = (...yes: string[]): void => {
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: yes.includes(query), media: query, addEventListener() {}, removeEventListener() {} }));
    };
    /** Every block of the rules the core writes, as one string. */
    const rulesOn = (channel?: 'mobile' | 'desktop', over: Partial<GameConfig> = {}): string => {
      const config = resolveGameConfig({ title: 'Whisker Pharaoh', ...over }, session);
      const spec = buildSpec({ session, config, language: 'en', cards: buyCardsFor(session, config), ...(channel ? { channel } : {}) });
      return JSON.stringify(spec.menu?.rules ?? []);
    };
    const THREE = ['"term":"SPACEBAR"', 'SPACEBAR TO SPIN on a computer', '(or the spacebar on a computer)'];

    it('a desktop has all three: the SPACEBAR entry, the option in MENU, the key in How to play', () => {
      device();
      for (const text of [rulesOn(), rulesOn('desktop')]) for (const piece of THREE) expect(text).toContain(piece);
    });

    it('a HUD forced to the touch layout (channel=mobile, a portrait only game) has none of them', () => {
      device();
      const text = rulesOn('mobile');
      expect(text).not.toMatch(/spacebar/i);
      // What is left reads whole, and the rest of the Controls is there.
      expect(text).toContain('Press the spin button to play a round.');
      expect(text).toContain('SOUND and MUSIC switches; TURBO and SUPER TURBO, each with its own switch for the base game and for the bonus; INFO, these rules.');
      for (const term of ['SPIN', 'BET', 'AUTOPLAY', 'SOUND', 'TURBO', 'MENU', 'BALANCE, WIN']) expect(text).toContain(`"term":"${term}"`);
    });

    it('a touch device with no layout forced has none of them', () => {
      device(KEYBOARDLESS_QUERY);
      expect(rulesOn()).not.toMatch(/spacebar/i);
    });

    it('a HUD forced to the desktop layout keeps them, as its menu keeps the row', () => {
      device(KEYBOARDLESS_QUERY);
      for (const piece of THREE) expect(rulesOn('desktop')).toContain(piece);
    });

    it('a coarse pointer that can hover (a laptop with a touch screen) keeps them', () => {
      device('(pointer: coarse)');
      for (const piece of THREE) expect(rulesOn()).toContain(piece);
    });

    it('with no matchMedia at all (a server, a test) they stay', () => {
      vi.stubGlobal('matchMedia', undefined);
      for (const piece of THREE) expect(rulesOn()).toContain(piece);
    });

    it('a bonus that can be hurried says a tap, not the spacebar, on a touch device', () => {
      device(KEYBOARDLESS_QUERY);
      const text = rulesOn(undefined, { bonusSkip: true });
      expect(text).toContain('In a bonus, a tap on the game hurries the animation in play.');
      expect(text).not.toMatch(/spacebar/i);
    });

    it("tells a game's own rules the same: no spacebar among the extras on a touch device", () => {
      const seen: boolean[] = [];
      const config: GameConfig = { title: 'T', rules: (_s, kit) => (seen.push(!!kit.extras.spacebar), []) };
      device();
      buildSpec({ session, config, language: 'en', cards: [] });
      buildSpec({ session, config, language: 'en', cards: [], channel: 'mobile' });
      device(KEYBOARDLESS_QUERY);
      buildSpec({ session, config, language: 'en', cards: [] });
      expect(seen).toEqual([true, false, false]);
      const spec = buildSpec({ session, config: resolveGameConfig({ title: 'T' }, session), language: 'en', cards: [] });
      expect(rulesExtrasFor(spec, { title: 'T' }, {}, 'desktop').spacebar).toBe(true);
      expect(rulesExtrasFor(spec, { title: 'T' }, {}, 'mobile').spacebar).toBe(false);
    });
  });
});
