// The game's NATURAL numbers for each mode, before the generator pins the RTP: what the reels
// and the feature pay by themselves. Balance the game here first, so the pin moves the weights
// by a few percent and no more (the generator refuses a pin above ×1.25).
//
//   pnpm --filter artubeplate-math calibrate                 # 200k rounds for base and luckybet, 40k for buyfs
//   ROUNDS=500000 pnpm --filter artubeplate-math calibrate
//
// The levers, in the order to use them:
//   1. `DEFAULT_TUNE.fsWild` (resolve.ts): the wild density of the free spins. It sets what a
//      feature is worth, and so the natural RTP of the purchase (aim a little above 96.2%).
//   2. The scatter weights of `BASE_DISTS` (game.ts): how often the feature starts in the base
//      game. Base part + feature frequency × mean feature round = the natural RTP.
//   3. The scatter weights of `LUCKY_DISTS`: the same for the ante, against its 1.25× price. An
//      ante is worth its price when "bets for one feature" is lower than in the base game.
import { mulberry32, WIN_CAP } from './game';
import { resolveRound, type Mode } from './resolve';

const N = Number(process.env.ROUNDS ?? 200_000);
const TAIL = [1000, 2000, 3000, 4000];

for (const [name, cost, rounds] of [['base', 1, N], ['luckybet', 1.25, N], ['buyfs', 100, Math.ceil(N / 5)]] as Array<[Mode, number, number]>) {
  const rng = mulberry32(0x9e3779b9 ^ name.length ^ (name.charCodeAt(0) << 8));
  let sum = 0, features = 0, featureSum = 0, hits = 0, real = 0, max = 0, atCap = 0;
  const tail = TAIL.map(() => 0);
  for (let i = 0; i < rounds; i++) {
    const r = resolveRound(name, rng);
    sum += r.win;
    if (r.win > max) max = r.win;
    if (r.win >= WIN_CAP) atCap++;
    if (r.win > 0) hits++;
    if (r.win >= cost) real++;
    TAIL.forEach((x, k) => { if (r.win >= x) tail[k]!++; });
    if (r.events.some((e) => e.type === 'featureStart')) { features++; featureSum += r.win; }
  }
  const every = rounds / Math.max(1, features);
  console.log(
    `${name.padEnd(8)} natural RTP ${((sum / rounds / cost) * 100).toFixed(2)}%   feature 1 in ${every.toFixed(1)} (${(every * cost).toFixed(1)} bets for one)   mean feature round ${(featureSum / Math.max(1, features)).toFixed(1)}×   ` +
      `feature share ${((featureSum / sum) * 100).toFixed(1)}%   hit ${((hits / rounds) * 100).toFixed(1)}%   pays its price ${((real / rounds) * 100).toFixed(1)}%   max ${max.toFixed(0)}× (${atCap} at the cap)   ` +
      TAIL.map((x, k) => `≥${x}×: ${tail[k]}`).join(', '),
  );
}
