// @vitest-environment jsdom
//
// The test bridge: the JSON surface a Playwright test or an agent drives the game through
// (docs/TESTING.md). Everything it returns is plain data; everything it takes is a name and data.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LoadedArtifact } from '../../src/math/artifact';
import { BRIDGE_GLOBAL, BRIDGE_VERSION, MOCK_METHODS, type TestBridge } from '../../src/testing/kit';
import { createScenario, type Scenario } from '../../src/testing/scenario';
import { roundsOf } from '../../src/testing/timeline';
import { loadTemplateMath } from '../helpers';
import { showcase } from './showcase-headless';

let math: LoadedArtifact;
let s: Scenario | null = null;
beforeAll(async () => {
  math = await loadTemplateMath();
});
afterEach(() => {
  s?.dispose();
  s = null;
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  localStorage.clear();
  sessionStorage.clear();
});
const boot = async (): Promise<Scenario> => (s = await createScenario({ game: showcase().game, math }));
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('the bridge', () => {
  it('is on window under one name, with a version, and is the same object the kit holds', async () => {
    const scenario = await boot();
    const onWindow = (window as unknown as Record<string, TestBridge>)[BRIDGE_GLOBAL];
    expect(BRIDGE_GLOBAL).toBe('__ARTUBEPLATE__');
    expect(onWindow).toBe(scenario.bridge);
    expect(onWindow!.version).toBe(BRIDGE_VERSION);
    expect(Object.keys(onWindow!).sort()).toEqual(['act', 'audit', 'cases', 'controls', 'force', 'mark', 'menu', 'mock', 'play', 'probe', 'rows', 'scenarios', 'state', 'timeline', 'version']);
    scenario.dispose();
    s = null;
    expect((window as unknown as Record<string, unknown>)[BRIDGE_GLOBAL]).toBeUndefined();
  });

  it('state() is plain data with what a test needs to know', async () => {
    const { bridge } = await boot();
    const state = bridge.state();
    expect(json(state)).toEqual(state);
    expect(state).toMatchObject({
      version: 1,
      ready: true,
      covered: false,
      phase: 'idle',
      idle: true,
      round: 0,
      inRound: false,
      spin: 'idle',
      balance: 1000,
      bet: 1,
      lastWin: 0,
      currency: 'EUR',
      mode: null,
      autoplay: { active: false, remaining: 0 },
      freeRounds: { active: false, remaining: null },
      feature: false,
      speed: 0,
      notices: [],
      dialog: null,
      menuOpen: false,
      panels: [],
      waiting: null,
      step: null,
      error: null,
      transport: 'mock',
      case: null,
    });
    expect(state.bets[state.betIndex]).toBe(state.bet);
    expect(state.modes.map((m) => [m.id, m.type])).toEqual(expect.arrayContaining([['base', 'None'], ['luckybet', 'LuckyBet'], ['buyfs', 'BuyFeature']]));
    expect(state.settings).toMatchObject({ muted: expect.any(Boolean) });
    expect(state.locales).toContain('en');
    expect(state.seq).toBe(bridge.timeline().events.at(-1)!.seq);
  });

  it('controls() lists the bar\'s controls and readouts by a stable id, each with where it is and whether it answers', async () => {
    const { bridge } = await boot();
    const controls = bridge.controls();
    expect(json(controls)).toEqual(controls);
    const ids = controls.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['spin', 'autoplay', 'menu', 'bet+', 'bet-', 'buy', 'balance', 'bet', 'win']));
    const byId = Object.fromEntries(controls.map((c) => [c.id, c]));
    // jsdom lays nothing out: a control with no size is not visible, and so it answers no press
    expect(byId.spin).toMatchObject({ source: 'hud', visible: false, enabled: false, label: expect.any(String) });
    expect(byId.balance!.text).toBe('€1,000.00');
    expect(byId.bet!.text).toBe('€1.00');
    for (const c of controls) expect(c.rect === null || ['x', 'y', 'width', 'height'].every((k) => typeof c.rect![k as 'x'] === 'number'), c.id).toBe(true);
  });

  it('a game with its own controls registers them under the same ids, and the bridge uses them', async () => {
    const scenario = await boot();
    let pressed = 0;
    const off = scenario.kit.controls.register('spin', { label: 'DEAL', rect: () => ({ x: 10, y: 20, width: 80, height: 40 }), enabled: () => true, act: () => void pressed++ });
    scenario.kit.controls.register('balance', { text: () => '1 000 coins' });
    const controls = Object.fromEntries(scenario.bridge.controls().map((c) => [c.id, c]));
    expect(controls.spin).toMatchObject({ source: 'game', label: 'DEAL', rect: { x: 10, y: 20, width: 80, height: 40 }, visible: true, enabled: true });
    expect(controls.balance).toMatchObject({ source: 'game', text: '1 000 coins' });
    off();
    expect(scenario.bridge.controls().find((c) => c.id === 'spin')!.source).toBe('hud');
    expect(pressed).toBe(0);
  });

  it('act() takes an action by name and says whether the game took it, and why not', async () => {
    const scenario = await boot();
    const { bridge } = scenario;
    expect(bridge.act('stop')).toEqual({ ok: false, reason: 'no round is in play' });
    expect(bridge.act('buy')).toEqual({ ok: false, reason: 'buy needs { id }' });
    expect(bridge.act('buy', { id: 'nope' })).toEqual({ ok: false, reason: 'the session has no mode "nope"' });
    expect(bridge.act('setBet', { index: 999 }).ok).toBe(false);
    expect(bridge.act('fly')).toMatchObject({ ok: false, reason: expect.stringContaining('fly') });
    expect(bridge.act('spin')).toEqual({ ok: true });
    expect(bridge.act('spin')).toMatchObject({ ok: false, reason: expect.stringContaining('a round is in play') });
    await scenario.idle();
    // every press is on the timeline, taken or not, with who made it
    const inputs = bridge.timeline().events.filter((e) => e.type === 'input');
    expect(inputs.map((e) => [e.action, e.accepted, e.via])).toEqual(expect.arrayContaining([['spin', true, 'bridge'], ['spin', false, 'bridge'], ['stop', false, 'bridge']]));
  });

  it('settings are read and set as data', async () => {
    const scenario = await boot();
    const before = scenario.bridge.state().settings!;
    expect(scenario.bridge.act('setSetting', { muted: !before.muted, spacebar: false })).toEqual({ ok: true });
    await scenario.advance(0);
    expect(scenario.bridge.state().settings).toMatchObject({ muted: !before.muted, spacebar: false });
    expect(scenario.bridge.act('setSetting', {})).toMatchObject({ ok: false });
    expect(scenario.bridge.act('setTurbo', { level: 2 })).toEqual({ ok: true });
    await scenario.advance(0);
    expect(scenario.bridge.state().speed).toBe(2);
  });

  it('cases(), rows(), force() and play(): rounds straight from the math', async () => {
    const scenario = await boot();
    const { bridge } = scenario;
    const cases = await bridge.cases();
    expect(json(cases)).toEqual(cases);
    expect(cases.map((c) => c.id)).toEqual(expect.arrayContaining(['base:0', 'base:5', 'buyfs:81']));
    expect(await bridge.rows('base', { maxX: 0 })).toEqual([0]); // the one losing row of the table
    expect(await bridge.rows('base', { minX: 1, maxX: 5, limit: 3 })).toHaveLength(3);
    expect((await bridge.rows('base', { has: ['featureStart'], limit: 1 }))[0]).toEqual(expect.any(Number));

    const forced = await bridge.force('base:5');
    expect(forced).toMatchObject({ ok: true, case: { id: 'base:5', payout: 0.3 } });
    expect(bridge.state()).toMatchObject({ idle: true, case: { id: 'base:5' } }); // nothing started
    expect(bridge.act('spin').ok).toBe(true);
    await scenario.idle();
    expect(bridge.state().lastWin).toBeCloseTo(0.3, 6);

    expect(await bridge.force('base:99999999')).toMatchObject({ ok: false });
    const played = await bridge.play('max');
    expect(played).toMatchObject({ ok: true, case: { id: 'base:283' } });
    expect(bridge.state().inRound).toBe(true);
  });

  it('timeline() and audit(): what happened, and whether it was right', async () => {
    const scenario = await boot();
    const { bridge } = scenario;
    await scenario.play('base:0');
    const at = bridge.state().seq;
    await scenario.play('base:5');
    const all = bridge.timeline();
    expect(json(all)).toEqual(all);
    expect(roundsOf(all)).toHaveLength(2);
    expect(roundsOf(bridge.timeline({ since: at }))).toHaveLength(1);
    expect(bridge.timeline({ round: 1 }).events.every((e) => e.round === 1)).toBe(true);
    const audit = bridge.audit();
    expect(json(audit)).toEqual(audit);
    expect(audit).toMatchObject({ ok: true, rounds: 2, failed: [] });
    bridge.mark('reviewed', { by: 'a test' });
    expect(bridge.timeline().events.at(-1)).toMatchObject({ type: 'mark', name: 'reviewed', data: { by: 'a test' } });
    bridge.timeline({ clear: true });
    expect(bridge.timeline().events).toEqual([]);
  });

  it('mock(): the mock RGS\'s script by name, and nothing else of it', async () => {
    const scenario = await boot();
    const { bridge } = scenario;
    expect(MOCK_METHODS).toContain('forceRow');
    bridge.mock('setBalance', 12.5);
    expect(scenario.rgs.math()).toBeTruthy();
    expect(() => bridge.mock('math')).toThrow(/not one of forceRow, failNext/);
    expect(() => bridge.mock('constructor')).toThrow(/not one of forceRow, failNext/);
  });

  it('probe(): counts a soak can compare', async () => {
    const { bridge } = await boot();
    const probe = bridge.probe();
    expect(json(probe)).toEqual(probe);
    expect(probe.domNodes).toBeGreaterThan(10);
    expect(probe.events).toBeGreaterThan(0);
    expect(probe.displayObjects).toBeNull(); // no stage in a headless game
  });

  it('menu() is null for a game without the kit\'s canvas menu', async () => {
    const { bridge } = await boot();
    expect(bridge.menu()).toBeNull();
    expect(bridge.act('menu', { id: 'spacebar', value: false })).toMatchObject({ ok: false });
  });
});
