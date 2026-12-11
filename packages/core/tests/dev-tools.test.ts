// The dev tools: a cheat pressed on the mock RGS is a real round of that outcome, started the
// way the player would start it.
import { beforeAll, describe, expect, it } from 'vitest';
import { createDevTools, type DevHooks } from '../src/dev/tools';
import { MockRgs } from '../src/rgs/MockRgs';
import { readRuntime } from '../src/rgs/runtime';
import type { LoadedArtifact } from '../src/math/artifact';
import { loadArtifactDir } from '../src/node';
import { artifact, onDisk } from './helpers';

const book = (id: number, x: number, events: string[]): string =>
  JSON.stringify({ id, payoutMultiplier: x, events: [{ type: 'reveal' }, ...events.map((type) => ({ type })), { type: 'finalWin' }] });

const ROWS: Array<[number, number, number]> = [
  [0, 700, 0],
  [1, 200, 50],
  [2, 90, 200],
  [3, 10, 3000],
];
const BOOKS = [book(0, 0, []), book(1, 50, []), book(2, 200, ['winInfo']), book(3, 3000, ['winInfo', 'featureStart'])];
const BUY_ROWS: Array<[number, number, number]> = [
  [0, 500, 2000],
  [1, 500, 15000],
];
const BUY_BOOKS = [book(0, 2000, ['featureStart']), book(1, 15000, ['featureStart', 'retrigger'])];

let art: LoadedArtifact;
beforeAll(async () => {
  art = await loadArtifactDir(
    onDisk(
      artifact([
        { name: 'base', cost: 100, rtp: 96, rows: ROWS, books: BOOKS },
        { name: 'ante', type: 'LuckyBet', cost: 125, rtp: 96, rows: ROWS, books: BOOKS },
        { name: 'buy', type: 'Purchase', cost: 10000, rtp: 96, rows: BUY_ROWS, books: BUY_BOOKS },
      ]),
    ),
  );
});

/** A game reduced to what the dev tools ask of it. */
function game(): { hooks: DevHooks; log: string[]; state: { idle: boolean; active: string } } {
  const log: string[] = [];
  const state = { idle: true, active: 'base' };
  const hooks: DevHooks = {
    modes: () => [
      { id: 'base', type: 'None' },
      { id: 'ante', type: 'LuckyBet' },
      { id: 'buy', type: 'BuyFeature' },
    ],
    activeMode: () => state.active,
    idle: () => state.idle,
    spin: () => (log.push(`spin:${state.active}`), true),
    buy: (mode) => (log.push(`buy:${mode}`), true),
    boost: (mode) => {
      state.active = mode ?? 'base';
      log.push(`boost:${mode}`);
    },
  };
  return { hooks, log, state };
}

describe('cheats', () => {
  it('lists every mode of the session, base first', async () => {
    const { hooks } = game();
    const dev = createDevTools(new MockRgs({ math: art }), hooks);
    const catalogs = await dev.cheats();
    expect(catalogs.map((c) => c.mode)).toEqual(['base', 'ante', 'buy']);
    expect(await dev.cheats()).toBe(catalogs); // built once
    expect((await dev.find('win:max'))?.id).toBe('base:win:max');
    expect((await dev.find('buy:event:retrigger'))?.rows).toEqual([1]);
    expect(await dev.find('base:win:nothing-like-it')).toBeNull();
  });

  it('a base cheat forces its row and spins', async () => {
    const { hooks, log } = game();
    const mock = new MockRgs({ math: art });
    const dev = createDevTools(mock, hooks);
    const run = await dev.play('base:event:featureStart');
    expect(run).toMatchObject({ row: 3, started: true });
    expect(mock.forced).toEqual([{ mode: 'base', row: 3 }]);
    expect(log).toEqual(['spin:base']);
    expect(dev.last).toBe(run);
  });

  it('the mock then answers with that very book', async () => {
    const { hooks } = game();
    const mock = new MockRgs({ math: art, balance: 1000 });
    const dev = createDevTools(mock, hooks);
    await mock.connect();
    const session = await mock.session();
    await dev.arm('base:win:max');
    const round = await mock.spin({ gameMode: 'base', betIndex: session.sessionSettings.defaultBetIndex });
    expect(JSON.stringify(round)).toContain('featureStart');
    expect(mock.forced).toEqual([]);
  });

  it('a bought feature is bought; a boost is switched on, then spun', async () => {
    const { hooks, log } = game();
    const mock = new MockRgs({ math: art });
    const dev = createDevTools(mock, hooks, { pick: 'last' });
    await dev.play('buy:win:max');
    expect(log).toEqual(['buy:buy']);
    expect(mock.forced).toEqual([{ mode: 'buy', row: 1 }]);
    log.length = 0;
    await dev.play('ante:win:none');
    expect(log).toEqual(['boost:ante', 'spin:ante']);
    // …and a base cheat after it switches the boost off first: SPIN plays the mode that is on.
    log.length = 0;
    await dev.play('base:win:none');
    expect(log).toEqual(['boost:null', 'spin:base']);
  });

  it('mid-round nothing is armed and nothing starts', async () => {
    const { hooks, log, state } = game();
    const mock = new MockRgs({ math: art });
    const dev = createDevTools(mock, hooks);
    state.idle = false;
    expect(await dev.play('base:win:max')).toBeNull();
    expect(mock.forced).toEqual([]);
    expect(log).toEqual([]);
    // `arm` is the deliberate way to set a later round up.
    expect(await dev.arm('base:win:max')).toMatchObject({ row: 3, started: false });
    expect(mock.forced).toEqual([{ mode: 'base', row: 3 }]);
  });

  it('tells its listeners', async () => {
    const { hooks } = game();
    const dev = createDevTools(new MockRgs({ math: art }), hooks);
    const seen: string[] = [];
    const off = dev.onRun((r) => seen.push(r.cheat.id));
    await dev.play('base:win:none');
    off();
    await dev.play('base:win:none');
    expect(seen).toEqual(['base:win:none']);
  });
});

describe('network trouble', () => {
  it('is a list of labelled actions over the mock', async () => {
    const { hooks } = game();
    const mock = new MockRgs({ math: art, balance: 50 });
    const dev = createDevTools(mock, hooks);
    expect(dev.network.every((n) => n.id && n.label && n.hint)).toBe(true);
    expect(new Set(dev.network.map((n) => n.id)).size).toBe(dev.network.length);
    const seen: number[] = [];
    mock.on('balanceChanged', ({ balance }) => seen.push(balance));
    dev.network.find((n) => n.id === 'deposit')!.run();
    expect(mock.wallet).toBe(150);
    expect(seen).toEqual([150]);
    await mock.connect();
    const session = await mock.session();
    dev.network.find((n) => n.id === 'error-503')!.run();
    await expect(mock.spin({ gameMode: 'base', betIndex: session.sessionSettings.defaultBetIndex })).rejects.toMatchObject({ errorId: 503 });
  });
});

describe('?cheat=', () => {
  it('is read from the URL as a list of ids', () => {
    const params: Record<string, string> = { cheat: 'base:win:max, buy:event:retrigger' };
    const rt = readRuntime({ param: (n) => params[n] });
    expect(rt.mockLaunch.cheats).toEqual(['base:win:max', 'buy:event:retrigger']);
    expect(readRuntime({ param: () => undefined }).mockLaunch.cheats).toBeUndefined();
  });
});
