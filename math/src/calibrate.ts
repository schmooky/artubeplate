// What the tuned numbers give, measured: run the model and print the figures the targets are set
// in (RTP and where it comes from, hit rate, how often free spins start, what they pay, the tail).
// Tune reels.ts or the paytable in game.ts, run this, repeat; then `generate` writes the set.
//
//   pnpm --filter artubeplate-math calibrate
//   ROUNDS=20000000 BUYS=2000000 pnpm --filter artubeplate-math calibrate

import { mulberry32, BUY_COST, WIN_CAP10 } from './game';
import { reelsOf, TUNE, type Tune } from './reels';
import { resolveRound } from './resolve';

export interface Measured {
  rounds: number;
  rtp: number;
  baseRtp: number;
  freeRtp: number;
  hit: number;
  payBet: number;
  featureEvery: number;
  featureMean: number;
  nearMiss: number;
  sd: number;
  max: number;
  caps: number;
  chain3: number;
  trailTop: number;
  converted: number;
}

export function measure(mode: 'base' | 'buyfs', rounds: number, tune: Tune = TUNE, seed = 0xc0ffee): Measured {
  const reels = reelsOf(tune);
  const rng = mulberry32(seed);
  const cost10 = mode === 'buyfs' ? BUY_COST * 10 : 10;
  let sum = 0, sumSq = 0, base = 0, free = 0, hit = 0, payBet = 0, features = 0, near = 0, max = 0, caps = 0, chain3 = 0, top = 0, conv = 0;
  for (let i = 0; i < rounds; i++) {
    const r = resolveRound(mode, reels, rng);
    sum += r.win10;
    sumSq += r.win10 * r.win10;
    base += r.baseWin10;
    free += r.freeWin10;
    if (r.win10 > 0) hit++;
    if (r.win10 >= cost10) payBet++;
    if (r.feature) features++;
    else if (r.scatters === 3) near++;
    if (r.win10 > max) max = r.win10;
    if (r.win10 >= WIN_CAP10) caps++;
    if (r.baseCascades >= 3) chain3++;
    if (r.maxCascades >= 4) top++;
    if (r.converted) conv++;
  }
  const mean = sum / rounds;
  return {
    rounds,
    rtp: mean / cost10,
    baseRtp: base / rounds / cost10,
    freeRtp: free / rounds / cost10,
    hit: hit / rounds,
    payBet: payBet / rounds,
    featureEvery: features ? rounds / features : Infinity,
    featureMean: features ? free / features / 10 : 0,
    nearMiss: near / rounds,
    sd: Math.sqrt(sumSq / rounds - mean * mean) / cost10,
    max: max / 10,
    caps,
    chain3: chain3 / rounds,
    trailTop: top / rounds,
    converted: conv / rounds,
  };
}

const pct = (v: number, d = 2): string => `${(v * 100).toFixed(d)}%`;

export function print(mode: string, m: Measured): void {
  console.log(
    `${mode.padEnd(6)} ${m.rounds.toLocaleString('en-US')} rounds: RTP ${pct(m.rtp)} (opening spin ${pct(m.baseRtp)}, free spins ${pct(m.freeRtp)})` +
      `\n       hit ${pct(m.hit, 1)}, pays the price or more ${pct(m.payBet, 1)}, sd ${m.sd.toFixed(1)}x the price, top ${m.max.toLocaleString('en-US')}x, at the cap ${m.caps}` +
      `\n       free spins 1 in ${m.featureEvery.toFixed(0)}, mean ${m.featureMean.toFixed(1)}x, 3 scatters without a trigger ${pct(m.nearMiss, 1)}` +
      `\n       3+ cascades ${pct(m.chain3, 1)}, trail top ${pct(m.trailTop, 2)}, a frame turned Wild ${pct(m.converted, 1)}`,
  );
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^.*\//, ''))) {
  const t0 = Date.now();
  print('base', measure('base', Number(process.env.ROUNDS ?? 3_000_000)));
  print('buyfs', measure('buyfs', Number(process.env.BUYS ?? 300_000)));
  console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
