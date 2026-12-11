// The encoder in front of the clustering: "take the logarithm of the amounts, then scale each
// number by its spread, so each number has the same weight" (Ludomancy Parts 10 and 11). The
// transform, the mean and the SD of each column are the SCALE. It is kept with the centres, and a
// later version of the game is encoded with the same scale before it is assigned to them.
//
// Choices the series leaves open:
// - The logarithm is log(1 + x), and −log(1 + |x|) for a negative amount (a net result), so 0
//   stays 0 and the sign is kept.
// - Each column is centred as well as scaled. Centring does not change a distance; it makes a
//   centre read as "SDs from the mean round".
// - Mean and SD are weighted by the row weights. A column that never varies gets SD 1, so it
//   adds nothing to a distance instead of dividing by zero.

import type { KeptModel } from './types';

export interface Scale {
  log: boolean[];
  mean: number[];
  sd: number[];
}

const signedLog = (v: number): number => (v >= 0 ? Math.log1p(v) : -Math.log1p(-v));

/** Mean and SD of each column after the logarithm, weighted. */
export function fitScale(raw: Float64Array, dim: number, log: boolean[], weights?: ArrayLike<number>): Scale {
  const n = dim > 0 ? raw.length / dim : 0;
  const mean = new Array<number>(dim).fill(0);
  const sq = new Array<number>(dim).fill(0);
  let W = 0;
  for (let i = 0; i < n; i++) {
    const wi = weights ? weights[i]! : 1;
    W += wi;
    for (let j = 0; j < dim; j++) {
      const v = log[j] ? signedLog(raw[i * dim + j]!) : raw[i * dim + j]!;
      mean[j]! += wi * v;
      sq[j]! += wi * v * v;
    }
  }
  const sd = new Array<number>(dim).fill(1);
  for (let j = 0; j < dim; j++) {
    mean[j] = W > 0 ? mean[j]! / W : 0;
    const variance = W > 0 ? sq[j]! / W - mean[j]! * mean[j]! : 0;
    // Relative to the size of the values, so rounding noise on a constant column is not a spread.
    sd[j] = variance > 1e-18 * Math.max(1, mean[j]! * mean[j]!) ? Math.sqrt(variance) : 1;
  }
  return { log: [...log], mean, sd };
}

/** The scaled copy of `raw`: (f(x) − mean) ÷ SD for each column. */
export function applyScale(raw: Float64Array, dim: number, scale: Scale): Float64Array {
  const out = new Float64Array(raw.length);
  const n = dim > 0 ? raw.length / dim : 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < dim; j++) {
      const v = scale.log[j] ? signedLog(raw[i * dim + j]!) : raw[i * dim + j]!;
      out[i * dim + j] = (v - scale.mean[j]!) / scale.sd[j]!;
    }
  }
  return out;
}

export function keptModel(columns: string[], scale: Scale, centres: number[][], names: string[]): KeptModel {
  return { columns: [...columns], log: [...scale.log], mean: [...scale.mean], sd: [...scale.sd], centres: centres.map((c) => [...c]), names: [...names] };
}

/** True when a kept model can take rows of these columns. */
export function modelFits(model: KeptModel | null | undefined, columns: string[]): model is KeptModel {
  return (
    !!model &&
    Array.isArray(model.columns) &&
    model.columns.length === columns.length &&
    model.columns.every((c, i) => c === columns[i]) &&
    Array.isArray(model.centres) &&
    model.centres.length > 0 &&
    model.centres.every((c) => Array.isArray(c) && c.length === columns.length)
  );
}

/** Make repeated names distinct: "Line win" twice becomes "Line win (≈ 1.5×)" and "Line win (≈ 2.1×)". */
export function distinctNames(names: string[], hint: (i: number) => string): string[] {
  const count = new Map<string, number>();
  for (const nm of names) count.set(nm, (count.get(nm) ?? 0) + 1);
  const out = names.map((nm, i) => ((count.get(nm) ?? 0) > 1 ? `${nm} (${hint(i)})` : nm));
  // Two clusters can still share a hint: letter them.
  const seen = new Map<string, number>();
  const again = new Map<string, number>();
  for (const nm of out) again.set(nm, (again.get(nm) ?? 0) + 1);
  return out.map((nm) => {
    if ((again.get(nm) ?? 0) < 2) return nm;
    const k = seen.get(nm) ?? 0;
    seen.set(nm, k + 1);
    return `${nm} ${String.fromCharCode(65 + (k % 26))}`;
  });
}
