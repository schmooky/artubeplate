// Dev tools: what a developer can ask of a game that runs on the mock RGS.
//
// `createArtubeGame` builds one of these for a mock launch (`game.dev`) and never for a real one:
// a build for Artube carries no mock and no math, so there is nothing to cheat with. Two things
// live here, both headless (the pixi-silk isles in `./isles` are only a view over them):
//
//   cheats   named outcomes from the game's own math (`./cheats`): pressing one forces a book
//            row of that kind on the mock and plays the round the way the player would start it
//            (SPIN for the base game, the buy for a bought feature, the boost switched on first
//            for a lucky bet). The server's answer is the real book, so what is on screen is
//            exactly what the platform would send for that outcome.
//   network  the mock's scripted trouble (an error id, a slow or missing answer, an outage, a
//            session the platform closes) as a list of labelled actions.

import type { MockRgs } from '../rgs/MockRgs';
import { buildCheats, findCheat, pickCheatRow, type Cheat, type CheatCatalog, type CheatOptions, type CheatPick } from './cheats';

/** What the dev tools need from the running game. */
export interface DevHooks {
  /** The session's modes, as the RGS sent them. */
  modes(): Array<{ id: string; type: 'None' | 'LuckyBet' | 'BuyFeature' }>;
  /** The mode a plain SPIN plays right now (the base mode, or the lucky bet that is on). */
  activeMode(): string;
  /** The game is between rounds and may start one. */
  idle(): boolean;
  /** Start a round as SPIN does. */
  spin(): boolean;
  /** Buy a feature as the buy sheet does. */
  buy(mode: string): boolean;
  /** Switch a lucky bet on (`mode`) or off (`null`), as the buy sheet's BOOST does. */
  boost(mode: string | null): void;
}

export interface DevToolsOptions extends CheatOptions {
  /** Which of a cheat's rows a press takes. Default `random`. */
  pick?: CheatPick;
  /** Draws for `pick` (tests pass a seeded one). Default `Math.random`. */
  rng?: () => number;
}

/** One scripted piece of trouble. */
export interface NetworkCheat {
  id: string;
  label: string;
  /** What the player will see, in a few words. */
  hint: string;
  /** True when the session cannot go on afterwards (a reload is the way back). */
  terminal?: boolean;
  run(): void;
}

/** What the last cheat pressed did. */
export interface CheatRun {
  cheat: Cheat;
  row: number;
  /** False when the round could not start (the game was mid-round): the row stays armed. */
  started: boolean;
}

export interface DevTools {
  /** The mock itself, for anything not listed here (`forceRow`, `setBalance`, `rowsWhere`…). */
  readonly mock: MockRgs;
  /** Every mode's cheats. Built on first use (it reads the books), then kept. */
  cheats(): Promise<CheatCatalog[]>;
  /** A cheat by id: `base:win:max`, or `win:max` for the base mode. */
  find(id: string): Promise<Cheat | null>;
  /** The next round of the cheat's mode lands on one of its rows. Nothing is started. */
  arm(cheat: string | Cheat, pick?: CheatPick): Promise<CheatRun | null>;
  /** Arm the cheat and start its round now, the way the player would. */
  play(cheat: string | Cheat, pick?: CheatPick): Promise<CheatRun | null>;
  /** The mock's scripted trouble. */
  readonly network: NetworkCheat[];
  /** The last cheat armed or played. */
  readonly last: CheatRun | null;
  /** Hear about every cheat armed or played (the isles show it). */
  onRun(fn: (run: CheatRun) => void): () => void;
}

export function createDevTools(mock: MockRgs, hooks: DevHooks, opts: DevToolsOptions = {}): DevTools {
  const rng = opts.rng ?? Math.random;
  const listeners = new Set<(run: CheatRun) => void>();
  let catalogs: Promise<CheatCatalog[]> | null = null;
  let last: CheatRun | null = null;

  const baseMode = (): string => {
    const modes = hooks.modes();
    return (modes.find((m) => m.id === 'base' && m.type === 'None') ?? modes.find((m) => m.type === 'None') ?? modes[0])?.id ?? 'base';
  };

  const cheats = (): Promise<CheatCatalog[]> => {
    catalogs ??= (async () => {
      const art = await mock.math();
      const out: CheatCatalog[] = [];
      // The session's order (base first), then any mode the math has and the session does not list.
      const order = [...new Set([...hooks.modes().map((m) => m.id), ...art.modes.keys()])].filter((id) => art.modes.has(id));
      for (const id of order) out.push(await buildCheats(art, id, opts));
      return out;
    })().catch((e) => {
      catalogs = null; // a failed read is tried again on the next ask
      throw e;
    });
    return catalogs;
  };

  const find = async (id: string): Promise<Cheat | null> => findCheat(await cheats(), id, baseMode());

  const resolve = async (cheat: string | Cheat): Promise<Cheat | null> => (typeof cheat === 'string' ? find(cheat) : cheat);

  const report = (run: CheatRun): CheatRun => {
    last = run;
    for (const fn of [...listeners]) fn(run);
    return run;
  };

  const force = async (cheat: Cheat, pick: CheatPick | undefined): Promise<number | null> => {
    const mode = (await mock.math()).modes.get(cheat.mode);
    if (!mode) return null;
    const row = pickCheatRow(cheat, mode, pick ?? opts.pick ?? 'random', rng);
    mock.forceRow(cheat.mode, row);
    return row;
  };

  const arm = async (id: string | Cheat, pick?: CheatPick): Promise<CheatRun | null> => {
    const cheat = await resolve(id);
    if (!cheat) return null;
    const row = await force(cheat, pick);
    return row === null ? null : report({ cheat, row, started: false });
  };

  const play = async (id: string | Cheat, pick?: CheatPick): Promise<CheatRun | null> => {
    const cheat = await resolve(id);
    if (!cheat) return null;
    // Mid-round nothing can start, and a row armed now would hit some later round by surprise.
    if (!hooks.idle()) return null;
    const type = hooks.modes().find((m) => m.id === cheat.mode)?.type ?? 'None';
    const row = await force(cheat, pick);
    if (row === null) return null;
    let started: boolean;
    if (type === 'BuyFeature') started = hooks.buy(cheat.mode);
    else {
      // SPIN plays whatever mode is on: put the right one on first (a boost, or none).
      const want = type === 'LuckyBet' ? cheat.mode : baseMode();
      if (hooks.activeMode() !== want) hooks.boost(type === 'LuckyBet' ? cheat.mode : null);
      started = hooks.spin();
    }
    return report({ cheat, row, started });
  };

  const network: NetworkCheat[] = [
    { id: 'error-503', label: 'Insufficient funds (503)', hint: 'The next spin is refused: the stake comes back', run: () => void mock.failNext(503) },
    { id: 'error-500', label: 'Server error (500)', hint: 'The next spin fails with a general error', run: () => void mock.failNext(500) },
    { id: 'slow', label: 'Slow answer (8 s)', hint: 'A spinner after 5 s, then the round plays on', run: () => void mock.simulateSlowAnswer(8000) },
    { id: 'no-answer-played', label: 'No answer, round played', hint: 'Spinner, reconnect, then the round from `session`', run: () => void mock.simulateNoAnswer({ played: true }) },
    { id: 'no-answer-void', label: 'No answer, round not played', hint: 'Spinner, reconnect, the stake is back', run: () => void mock.simulateNoAnswer({ played: false }) },
    { id: 'outage', label: 'Connection lost (8 s)', hint: 'Reconnecting… then the game carries on', run: () => void mock.simulateOutage(8000, { at: 'now' }) },
    { id: 'outage-long', label: 'Connection lost (30 s)', hint: 'The reconnect gives up: "Connection lost" with RELOAD', run: () => void mock.simulateOutage(30_000, { at: 'now' }) },
    { id: 'deposit', label: 'Wallet +100', hint: 'A deposit outside the game: the balance follows', run: () => mock.externalBalanceChange(mock.wallet + 100) },
    { id: 'broke', label: 'Wallet to 0', hint: 'The next spin says insufficient funds', run: () => mock.externalBalanceChange(0) },
    { id: 'session-over', label: 'Session ended (501)', hint: 'The next spin ends the session', terminal: true, run: () => void mock.failNext(501) },
    { id: 'closed', label: 'Platform closes the session', hint: '"Session ended" with RELOAD, at once', terminal: true, run: () => mock.closeSession() },
    { id: 'replaced', label: 'Opened in another tab', hint: '"Opened elsewhere": this window stops', terminal: true, run: () => mock.replaceConnection() },
  ];

  return {
    mock,
    cheats,
    find,
    arm,
    play,
    network,
    get last() {
      return last;
    },
    onRun(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}
