// Comparing two versions (Ludomancy Part 11, step 8): "Keep the centres. Audit the next version
// of the game with them." The new books are encoded with the BASELINE's scale and assigned to the
// baseline's centres; the change of the shares is the change of the game. The same is done for
// the session archetypes. Nothing is clustered again here: same code, same centres, same scale.

import { ROUND_COLUMNS, clusterSums } from './audit';
import type { BeliefRows } from './belief';
import { assignToCentres } from './cluster';
import { applyScale, modelFits } from './encode';
import { headline, headlineSpec } from './headline';
import { FEEL_COLUMNS, type SessionRun } from './sessions';
import type { BookTable } from './table';
import type { ModeComparison, ModeReport } from './types';

// The headline numbers (core.ts) and the details that explain a change in one of them.
const COMPARED = ['rtp', 'featureShare', 'hitRate', 'realWinRate', 'volatility', 'maxWin', 'tail100', 'triggerRate', 'medianFeatureWin', 'meanFeatureWin', 'dudRate', 'lasting', 'lossPerMinute', 'travel', 'deadSteps', 'hopeTime'];

export interface CompareInput {
  table: BookTable;
  rows: BeliefRows;
  /** The unscaled 8 numbers of each book. */
  raw: Float64Array;
  sessions: SessionRun | null;
}

export function compareMode(baseline: ModeReport, current: ModeReport, input: CompareInput | null): ModeComparison {
  const notes: string[] = [];
  const before = headline(baseline);
  const after = headline(current);
  const metrics: ModeComparison['metrics'] = [];
  for (const id of COMPARED) {
    const spec = headlineSpec(id)!;
    if (before[id] === undefined && after[id] === undefined) continue;
    metrics.push({ id, label: spec.label, unit: spec.unit === 'share' ? 'share' : spec.unit === 'stakes' ? 'stakes' : 'number', before: before[id] ?? null, after: after[id] ?? null });
  }

  let rounds: ModeComparison['rounds'] = null;
  const kept = baseline.model?.rounds;
  if (input && baseline.audit && modelFits(kept, ROUND_COLUMNS)) {
    const dim = ROUND_COLUMNS.length;
    const z = applyScale(input.raw, dim, kept);
    const a = assignToCentres({ data: z, n: input.table.n, dim }, kept.centres, { weights: input.table.w });
    const { sums, total } = clusterSums(input.table, input.rows, input.raw, a.assignments, kept.centres.length);
    const share = (v: number, all: number): number => (all > 0 ? v / all : 0);
    rounds = kept.centres.map((_c, i) => {
      const old = baseline.audit!.clusters[i];
      const s = sums[i]!;
      return {
        name: kept.names[i] ?? `Type ${i + 1}`,
        rounds: [old?.rounds ?? 0, share(s.w, total.w)],
        time: [old?.time ?? 0, share(s.time, total.time)],
        money: [old?.money ?? 0, share(s.money, total.money)],
        news: [old?.news ?? 0, share(s.news, total.news)],
      };
    });
  } else if (current.audit) notes.push('The baseline holds no round clusters for this mode: the types of round are not compared.');

  let archetypes: ModeComparison['archetypes'] = null;
  const keptSessions = baseline.model?.sessions;
  if (input?.sessions && input.sessions.n > 0 && baseline.sessions?.archetypes && modelFits(keptSessions, FEEL_COLUMNS)) {
    const dim = FEEL_COLUMNS.length;
    const z = applyScale(input.sessions.feel, dim, keptSessions);
    const a = assignToCentres({ data: z, n: input.sessions.n, dim }, keptSessions.centres);
    const n = input.sessions.n;
    archetypes = keptSessions.centres.map((_c, i) => ({ name: keptSessions.names[i] ?? `Archetype ${i + 1}`, share: [baseline.sessions!.archetypes!.list[i]?.share ?? 0, a.counts[i]! / n] }));
    if (baseline.sessions.bankroll !== current.sessions?.bankroll || baseline.sessions.minutes !== current.sessions?.minutes) notes.push('The two versions use a different bankroll or clock: the archetype shares are not comparable.');
  } else if (current.sessions?.archetypes) notes.push('The baseline holds no session archetypes for this mode: they are not compared.');

  if (Math.abs(baseline.payout.rtp - current.payout.rtp) > 0.0005) notes.push('The RTP of the two versions differs. Correct the RTP before you compare: each change moves it.');
  if (Math.abs(baseline.price - current.price) > 1e-9) notes.push('The price of the round differs between the two versions.');
  return { metrics, rounds, archetypes, notes };
}
