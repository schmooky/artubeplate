import { describe, it, expect, beforeAll, vi } from 'vitest';
import { FSM, defaultPhases, InstantTicker, TurboClock, playGuarded, type PhaseContext, type Phase, type GameRound, makeStep } from '../src/engine/index';
import { RootStore } from '../src/stores/index';
import { MockRgs } from '../src/rgs/MockRgs';
import { mockHud } from '../src/testing/index';
import type { LoadedArtifact } from '../src/math/artifact';
import type { RgsTransport } from '../src/rgs/network';
import { loadTemplateMath } from './helpers';

let art: LoadedArtifact;
beforeAll(async () => {
  art = await loadTemplateMath();
});

/** A whole round machine, headless: MockRgs + recording HUD + instant clock. */
async function rig(opts: { network?: RgsTransport; present?: Phase; mock?: ConstructorParameters<typeof MockRgs>[0] } = {}) {
  const network = opts.network ?? new MockRgs({ math: art, latency: 0, seed: 3, ...opts.mock });
  const session = await network.session();
  const stores = new RootStore();
  stores.session.current.set(session);
  stores.frc.campaign.set(session.freeRoundCampaign);
  stores.balance.balance.set(session.balance);
  stores.balance.betIndex.set(3);
  stores.balance.bet.set(session.sessionSettings.allowedBets[3]!);
  const hud = mockHud();
  const recovered: string[] = [];
  const settled: GameRound[] = [];
  const fsm = new FSM<unknown, null, unknown>([...defaultPhases(), ...(opts.present ? [opts.present] : [])]);
  const ctx: PhaseContext<unknown, null, unknown> = {
    config: { title: 't' },
    stores,
    network,
    hud,
    ticker: new InstantTicker(),
    view: null,
    audio: null,
    turbo: new TurboClock(),
    interpretBook: (payload) => payload,
    fsm,
    round: null,
    recover: async (r) => void recovered.push(r),
    afterRound: async (r) => void settled.push(r as GameRound),
    step: makeStep({ endStep() {} }),
  };
  fsm.bind(ctx);
  await fsm.transition('idle');
  return { network: network as MockRgs, stores, hud, fsm, ctx, recovered, settled };
}

describe('the round machine (headless)', () => {
  it('idle → spin → present → settle → idle, money from the server, reported once', async () => {
    const { network, stores, hud, fsm, settled } = await rig({ mock: { balance: 100 } });
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 300))[0]!); // a 3× round
    await fsm.transition('spin');
    expect(fsm.current).toBe('idle');
    expect(stores.balance.balance.get()).toBe(100 - 1 + 3);
    expect(stores.balance.lastWin.get()).toBe(3);
    expect(hud.reportedRounds()).toEqual([{ win: 3, stake: 1 }]);
    expect(hud.states()).toEqual(['idle', 'play', 'winPresentation', 'idle']);
    expect(settled[0]).toMatchObject({ mode: 'base', stake: 1, totalWin: 3, multiplier: 3, freeRound: false });
  });

  it('during Present the bar shows the balance WITHOUT the win (the round is already settled)', async () => {
    let seen = -1;
    const present: Phase = {
      name: 'present',
      async enter(ctx) {
        seen = ctx.stores.balance.balance.get();
        await ctx.fsm.transition('settle');
      },
    };
    const { network, fsm } = await rig({ present, mock: { balance: 100 } });
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 300))[0]!);
    await fsm.transition('spin');
    expect(seen).toBe(99);
  });

  it('a refused spin (503) never happened: the optimistic debit is undone, nothing reported', async () => {
    const { stores, hud, fsm, recovered } = await rig({ mock: { balance: 100, errors: [503] } });
    await fsm.transition('spin');
    expect(stores.balance.balance.get()).toBe(100);
    expect(hud.calls.some((c) => c.m === 'showRgsError' && c.args[0] === 'ERR_IPB')).toBe(true);
    expect(hud.reportedRounds()).toEqual([]);
    expect(recovered).toEqual([]);
  });

  it('a spin with NO answer is not retried and not refunded: it goes to recovery', async () => {
    const base = new MockRgs({ math: art, latency: 0, balance: 100 });
    let spins = 0;
    const flaky: RgsTransport = Object.assign(Object.create(base), {
      spin: async () => {
        spins++;
        throw new Error('Invocation canceled due to the underlying connection being closed.');
      },
      session: () => base.session(),
    });
    const { stores, fsm, recovered } = await rig({ network: flaky });
    await fsm.transition('spin');
    expect(spins).toBe(1);
    expect(recovered).toHaveLength(1);
    expect(stores.balance.balance.get()).toBe(99); // unknown: the boot layer re-reads the session
    expect(fsm.current).toBe('idle');
  });

  it('a free round sends betIndex null, charges nothing, and reports a zero stake', async () => {
    const { network, stores, hud, fsm } = await rig({ mock: { balance: 100, frc: { rounds: 2, bet: 0.5 } } });
    const c = stores.frc.campaign.get()!;
    await network.activateFreeRoundCampaign(c.campaignId);
    stores.frc.activated.set(true);
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 0))[0]!);
    await fsm.transition('spin');
    expect(stores.balance.balance.get()).toBe(100);
    expect(hud.reportedRounds()).toEqual([{ win: 0, stake: 0 }]);
    expect(stores.frc.campaign.get()).toMatchObject({ roundsLeft: 1 });
  });

  it('a capped win shows the blocking max-win notice with the credited amount', async () => {
    const { network, hud, fsm } = await rig({ mock: { platformMaxWin: 2 } });
    network.forceRow('base', (await network.rowsWhere('base', (m) => m >= 1000))[0]!);
    await fsm.transition('spin');
    const n = hud.notices.find((x) => x.title === 'Maximum win reached');
    expect(n?.blocking).toBe(true);
    expect(n?.message).toContain('2.00');
  });

  it('a buy plays its mode once, at bet × priceMultiplier', async () => {
    const { network, stores, fsm, settled } = await rig({ mock: { balance: 1000 } });
    stores.ui.oneShotMode.set('buyfs');
    network.forceRow('buyfs', 0);
    await fsm.transition('spin');
    expect(settled[0]).toMatchObject({ mode: 'buyfs', modeType: 'BuyFeature', stake: 100 });
    expect(stores.ui.nextMode()).toBe('base'); // one-shot consumed
  });
});

describe('a round that throws still ends (playGuarded)', () => {
  // Gates of Gorilla's Gym, 2026-11-20: the bonus threw on its first board and the machine stayed in
  // Present: the bar locked, the game frozen until a reload. The platform had settled the money.
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});

  it('a Present that throws after the spin answered: the round settles, is reported once, and the next spin plays', async () => {
    const present: Phase = {
      name: 'present',
      async enter() {
        throw new Error('the scene cannot show this board');
      },
    };
    const { network, stores, hud, fsm, ctx, settled } = await rig({ present, mock: { balance: 100 } });
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 300))[0]!);
    const err = quiet();
    let failures = 0;
    await playGuarded(fsm, ctx, () => failures++);
    err.mockRestore();
    expect(failures).toBe(1);
    expect(fsm.current).toBe('idle');
    expect(stores.ui.spinning.get()).toBe(false);
    expect(stores.balance.balance.get()).toBe(100 - 1 + 3);
    expect(stores.balance.lastWin.get()).toBe(3);
    expect(hud.reportedRounds()).toEqual([{ win: 3, stake: 1 }]);
    expect(settled).toHaveLength(1);
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 0))[0]!);
    const again = quiet();
    await playGuarded(fsm, ctx);
    again.mockRestore();
    expect(fsm.current).toBe('idle');
    expect(stores.balance.balance.get()).toBe(101);
  });

  it('a Settle that throws (the history call): the machine still comes back to idle with the money landed', async () => {
    const { network, stores, fsm, ctx } = await rig({ mock: { balance: 100 } });
    (ctx as { afterRound: unknown }).afterRound = async () => {
      throw new Error('history is down');
    };
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 300))[0]!);
    const err = quiet();
    await playGuarded(fsm, ctx);
    err.mockRestore();
    expect(fsm.current).toBe('idle');
    expect(stores.ui.spinning.get()).toBe(false);
    expect(stores.balance.balance.get()).toBe(102);
  });

  it('a failure before the spin answered is not settled from an old round: it goes to recovery', async () => {
    const base = new MockRgs({ math: art, latency: 0, balance: 100 });
    const broken: RgsTransport = Object.assign(Object.create(base), {
      spin: async () => ({}) as never, // an answer with nothing in it
      session: () => base.session(),
    });
    const { fsm, ctx, recovered, settled, hud } = await rig({ network: broken });
    const err = quiet();
    await playGuarded(fsm, ctx);
    err.mockRestore();
    expect(recovered).toEqual(['round failed']);
    expect(settled).toEqual([]);
    expect(hud.reportedRounds()).toEqual([]);
    expect(fsm.current).toBe('idle');
  });

  it('a round that plays normally is untouched', async () => {
    const { network, stores, fsm, ctx, recovered } = await rig({ mock: { balance: 100 } });
    network.forceRow('base', (await network.rowsWhere('base', (m) => m === 300))[0]!);
    let failures = 0;
    await playGuarded(fsm, ctx, () => failures++);
    expect(failures).toBe(0);
    expect(recovered).toEqual([]);
    expect(stores.balance.balance.get()).toBe(102);
  });
});

describe('FSM.entered', () => {
  const machine = (log: string[]) => {
    const fsm = new FSM<unknown, null, unknown>([
      { name: 'a', enter: async () => void log.push('a enters') },
      {
        name: 'b',
        enter: async () => {
          log.push('b enters');
          await new Promise((r) => setTimeout(r, 5));
          log.push('b settled');
        },
      },
    ]);
    fsm.bind({} as PhaseContext<unknown, null, unknown>);
    return fsm;
  };

  it('resolves at once for the phase the machine is in', async () => {
    const fsm = machine([]);
    await fsm.transition('a');
    await expect(Promise.race([fsm.entered('a').then(() => 'now'), new Promise((r) => setTimeout(() => r('late'), 0))])).resolves.toBe('now');
  });

  it('resolves in the same task as the step into the phase: before a timer or an input can run', async () => {
    const log: string[] = [];
    const fsm = machine(log);
    await fsm.transition('a');
    void fsm.entered('b').then(() => log.push('waiter'));
    void fsm.entered('b').then(() => log.push('second waiter'));
    setTimeout(() => log.push('next task'), 0);
    await fsm.transition('b');
    expect(log).toEqual(['a enters', 'b enters', 'waiter', 'second waiter', 'next task', 'b settled']);
    // One step answers each waiter once: a later step into the same phase starts clean.
    await fsm.transition('a');
    await fsm.transition('b');
    expect(log.filter((l) => l === 'waiter')).toHaveLength(1);
  });
});
