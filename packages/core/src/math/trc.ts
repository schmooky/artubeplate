// The rows of Artube's Technical Requirements Checklist (TRC, "Checklist #2", 68 rows) that a
// math folder can prove by itself, as checks with stable ids. `validateArtifact` runs them after
// the Hub's upload checks, `math analyze` shows them in its coverage checklist, and a test kit
// reads them by id.
//
//   rtp-range      row 68        the RTP of every mode is inside 95% to 98% and matches the declared value
//   feature-buy    row 39        every bonus feature in the books has its own purchase mode
//   rules-inputs   rows 43, 44   settings.config carries what the paytable and the rules must show
//
// The Hub's upload rules are not here: they stay the `issues` of the validation. A set can pass
// the upload and fail a row of the TRC (an RTP of 94% that matches its declared 94%).

import { LIMITS, type ArtubeManifest, type ManifestModeType } from './types';
import { round2, rtpPasses } from './weights';

export type TrcStatus = 'pass' | 'warn' | 'fail' | 'skip';

export const TRC_CHECK_IDS = ['rtp-range', 'feature-buy', 'rules-inputs'] as const;
export type TrcCheckId = (typeof TRC_CHECK_IDS)[number];

/** One thing a check looked at, with its own verdict. */
export interface TrcItem {
  /** A mode name (`rtp-range`), a feature id or `mode:<name>` (`feature-buy`), an input of the rules (`rules-inputs`). */
  id: string;
  status: TrcStatus;
  reason: string;
}

export interface TrcCheck {
  id: TrcCheckId;
  /** The rows of the checklist it covers, by their number (the "#" column). */
  rows: number[];
  label: string;
  /** The worst status of its items. `skip`: the row does not apply to this game, or could not be checked. */
  status: TrcStatus;
  /** One line. */
  reason: string;
  items: TrcItem[];
}

export const TRC_LIMITS = Object.freeze({
  /** Row 68: the allowed RTP, percent, both ends included, compared at 0.01 points as the Hub shows it. */
  rtpMin: 95,
  rtpMax: 98,
  /** Declared against computed RTP, points. Above this the check warns; above `LIMITS.rtpTolerance` the Hub rejects the set. */
  rtpDrift: 0.1,
});

/**
 * The mechanics of a book that are bonus features: a round of its own that the player enters, and
 * so must be able to buy (row 39). Every other mechanic (a cascade, a respin, a collect) is part
 * of a spin. `feature` is a feature the reader sees start with no step of the four named ones.
 */
export const TRC_BONUS_FEATURES: Readonly<Record<string, string>> = Object.freeze({
  freeSpins: 'Free spins',
  holdAndWin: 'Hold and win',
  pick: 'Pick bonus',
  wheel: 'Wheel bonus',
  feature: 'The feature',
});

/** What the books of one mode show about bonus features. */
export interface ModeFeatures {
  mode: string;
  type: ManifestModeType;
  /** Price of a round, × the base bet. */
  price: number;
  /** Books of the mode, and how many of them the reader understood. */
  books: number;
  read: number;
  /** Bonus feature id to the share of the mode's rounds, by weight, that enter it first. A feature that only starts inside another one is not listed. */
  entries: Record<string, number>;
  /** A book of the mode plays free spins, as an entry or inside another feature. */
  freeSpins: boolean;
  /** A book of the mode retriggers its free spins. */
  retriggers: boolean;
}

const RANK: Record<TrcStatus, number> = { skip: 0, pass: 1, warn: 2, fail: 3 };
const worst = (items: TrcItem[]): TrcStatus => items.reduce<TrcStatus>((a, i) => (RANK[i.status] > RANK[a] ? i.status : a), 'skip');
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const pct = (v: number): string => `${+v.toFixed(2)}%`;
const times = (v: number): string => `${(+v.toFixed(4)).toLocaleString('en-US')}×`;
const quoted = (list: string[]): string => list.map((n) => `"${n}"`).join(', ');
const RANGE = `${TRC_LIMITS.rtpMin}% to ${TRC_LIMITS.rtpMax}%`;

/**
 * Row 68 for one mode. `range`: the computed or the declared RTP is outside 95% to 98%.
 * `mismatch`: they are more than 0.5 points apart (the Hub's own rule). `drift`: more than 0.1.
 */
export function rtpRangeOf(declared: number, actual: number): { status: TrcStatus; code: 'range' | 'mismatch' | 'drift' | 'ok'; reason: string } {
  const d = round2(declared);
  const a = round2(actual);
  const side = (v: number): string | null => (v < TRC_LIMITS.rtpMin ? 'below' : v > TRC_LIMITS.rtpMax ? 'above' : null);
  if (side(a)) return { status: 'fail', code: 'range', reason: `The weights pay ${pct(a)}, ${side(a)} Artube's ${RANGE}${side(d) ? '' : ` (declared: ${pct(d)})`}.` };
  if (side(d)) return { status: 'fail', code: 'range', reason: `The manifest declares ${pct(d)}, ${side(d)} Artube's ${RANGE} (the weights pay ${pct(a)}).` };
  const gap = Math.abs(d - a);
  if (!rtpPasses(declared, actual)) return { status: 'fail', code: 'mismatch', reason: `Declares ${pct(d)} and the weights pay ${pct(a)}: more than ${LIMITS.rtpTolerance} points apart, the Hub rejects the set.` };
  if (gap > TRC_LIMITS.rtpDrift + 1e-9)
    return { status: 'warn', code: 'drift', reason: `Declares ${pct(d)} and the weights pay ${pct(a)}, ${gap.toFixed(2)} points apart. The Hub accepts up to ${LIMITS.rtpTolerance}; players read the declared figure.` };
  return { status: 'pass', code: 'ok', reason: gap < 0.005 ? `${pct(a)}, equal to the declared value.` : `${pct(a)} against a declared ${pct(d)}.` };
}

/** Row 68: the RTP of every mode, computed exactly from its weights, is inside 95% to 98% and matches the declared value. */
export function trcRtpRange(modes: Array<{ name: string; declaredRtp: number; actualRtp: number }>): TrcCheck {
  const head = { id: 'rtp-range' as const, rows: [68], label: `RTP inside ${RANGE} and as declared` };
  if (!modes.length) return { ...head, status: 'skip', reason: 'No mode could be read, so no RTP was computed.', items: [] };
  const items = modes.map((m): TrcItem => {
    const r = rtpRangeOf(m.declaredRtp, m.actualRtp);
    return { id: m.name, status: r.status, reason: r.reason };
  });
  const status = worst(items);
  const reason =
    status === 'pass'
      ? `${modes.map((m) => `${m.name} ${pct(round2(m.actualRtp))}`).join(', ')}: inside ${RANGE}, and within ${TRC_LIMITS.rtpDrift} points of the declared RTP.`
      : items
          .filter((i) => i.status === status)
          .map((i) => `${i.id}: ${i.reason}`)
          .join(' ');
  return { ...head, status, reason, items };
}

/**
 * Row 39: every bonus feature the books start has its own purchase mode. A mode of type
 * `Purchase` sells the feature that more than half of its rounds enter first, so one mode sells
 * one feature. `null`: the books were not read.
 */
export function trcFeatureBuy(modes: ModeFeatures[] | null): TrcCheck {
  const head = { id: 'feature-buy' as const, rows: [39], label: 'Every bonus feature has its own purchase mode' };
  if (!modes) return { ...head, status: 'skip', reason: 'The books were not read (--no-books-check), so no feature was looked for.', items: [] };
  if (!modes.some((m) => m.read > 0))
    return { ...head, status: 'skip', reason: 'The books carry no events the reader understands, so no feature can be seen. Describe the events of the game with --reader.', items: [] };
  const known = Object.keys(TRC_BONUS_FEATURES);
  const found = [...new Set(modes.flatMap((m) => Object.keys(m.entries).filter((f) => m.entries[f]! > 0)))].sort((a, b) => (known.indexOf(a) + 1 || 99) - (known.indexOf(b) + 1 || 99));
  const buys = modes.filter((m) => m.type === 'Purchase');
  const sells = (m: ModeFeatures, f: string): boolean => (m.entries[f] ?? 0) > 0.5;
  const items = found.map((f): TrcItem => {
    const name = TRC_BONUS_FEATURES[f] ?? f;
    const sellers = buys.filter((m) => sells(m, f));
    if (sellers.length) return { id: f, status: 'pass', reason: `${name}: bought with ${sellers.map((m) => `"${m.mode}" at ${times(m.price)} the bet`).join(', ')}.` };
    const where = modes.filter((m) => m.type !== 'Purchase' && m.entries[f]! > 0).map((m) => m.mode);
    return { id: f, status: 'fail', reason: `${name}: ${where.length ? `in the books of ${quoted(where)}, and ` : ''}no mode of type Purchase starts it in more than half of its rounds.` };
  });
  for (const m of buys)
    if (m.read > 0 && !found.some((f) => sells(m, f)))
      items.push({ id: `mode:${m.mode}`, status: 'warn', reason: `"${m.mode}" is of type Purchase, and most of its rounds start no bonus feature the reader sees.` });
  if (!items.length)
    return { ...head, status: 'skip', reason: 'No book starts a bonus feature (free spins, hold and win, a pick or a wheel), so there is nothing to buy. If the game has one, describe its events with --reader.', items };
  const status = worst(items);
  return { ...head, status, reason: items.filter((i) => i.status === status).map((i) => i.reason).join(' '), items };
}

/**
 * Rows 43 and 44: `settings.config` carries what the kit's rules builder
 * (`@artubeplate/core/rules`) needs to print symbol payouts, a winning line, the modes and their
 * costs, the maximum multiplier, the RTP, and how free spins start and retrigger. A missing input
 * is a warning that names the field. `seen`: what the books show; null when they were not read.
 */
export function trcRulesInputs(manifest: ArtubeManifest, seen: { freeSpins: boolean; retriggers: boolean } | null): TrcCheck {
  const head = { id: 'rules-inputs' as const, rows: [43, 44], label: 'The paytable and the rules have their inputs' };
  const c = isRec(manifest.settings.config) ? manifest.settings.config : null;
  const ids = c && Array.isArray(c.symbols) ? c.symbols.filter((s): s is Record<string, unknown> => isRec(s) && typeof s.id === 'string').map((s) => s.id as string) : [];
  const board = c && isRec(c.board) && Number.isInteger(c.board.reels) && Number.isInteger(c.board.rows) ? { reels: c.board.reels as number, rows: c.board.rows as number } : null;
  const pays = c && isRec(c.pays) ? c.pays : null;
  const table = pays && isRec(pays.table) ? pays.table : {};
  const items: TrcItem[] = [];

  // Symbol payouts: the paytable lists each symbol of `symbols` that `pays.table` pays for.
  const paying = ids.filter((id) => isRec(table[id]) && Object.keys(table[id] as object).length > 0);
  const strangers = Object.keys(table).filter((k) => !ids.includes(k));
  if (!c) items.push({ id: 'symbol-payouts', status: 'warn', reason: 'settings.config is missing: the rules have no symbol, no paytable and no board to show.' });
  else if (!ids.length) items.push({ id: 'symbol-payouts', status: 'warn', reason: 'settings.config.symbols is missing: the paytable has no symbol to show.' });
  else if (!paying.length) items.push({ id: 'symbol-payouts', status: 'warn', reason: 'settings.config.pays.table is missing, or pays for no symbol of settings.config.symbols: the rules print no paytable.' });
  else if (strangers.length) items.push({ id: 'symbol-payouts', status: 'warn', reason: `settings.config.pays.table pays for ${quoted(strangers)}, not in settings.config.symbols: the paytable leaves ${strangers.length === 1 ? 'it' : 'them'} out.` });
  else items.push({ id: 'symbol-payouts', status: 'pass', reason: `${paying.length} of ${ids.length} symbols pay (settings.config.pays.table).` });

  // A winning line: paylines the rules draw with an example, or the ways, anywhere or cluster wording.
  const lines = c && Array.isArray(c.paylines) ? c.paylines : [];
  const tiers = (v: unknown): boolean => isRec(v) && Array.isArray(v.tiers) && v.tiers.length > 0;
  if (lines.length) {
    const misfit = board ? lines.filter((l) => !Array.isArray(l) || l.length !== board.reels || !l.every((row) => Number.isInteger(row) && row >= 0 && row < board.rows)).length : 0;
    if (misfit) items.push({ id: 'winning-lines', status: 'warn', reason: `${misfit} of the ${lines.length} settings.config.paylines do not fit the board of ${board!.reels} reels and ${board!.rows} rows.` });
    else items.push({ id: 'winning-lines', status: 'pass', reason: `${lines.length} paylines: the rules draw them with a winning example.` });
  } else if (pays && typeof pays.ways === 'number' && Number.isInteger(pays.ways) && pays.ways > 0) items.push({ id: 'winning-lines', status: 'pass', reason: `${pays.ways.toLocaleString('en-US')} ways (settings.config.pays.ways).` });
  else if (pays && tiers(pays.anywhere)) items.push({ id: 'winning-lines', status: 'pass', reason: 'Pays anywhere, by count (settings.config.pays.anywhere).' });
  else if (pays && tiers(pays.cluster)) items.push({ id: 'winning-lines', status: 'pass', reason: 'Pays in clusters (settings.config.pays.cluster).' });
  else items.push({ id: 'winning-lines', status: 'warn', reason: 'settings.config has no paylines, pays.ways, pays.anywhere or pays.cluster: the rules cannot show how a win is formed.' });

  // The modes and their costs come from the manifest itself; the config only names them.
  const modes = manifest.settings.gameModes;
  const unknown = c && isRec(c.modes) ? Object.keys(c.modes).filter((k) => !modes.some((m) => m.name === k)) : [];
  const costs = modes.map((m) => `${m.name} ${times(m.cost / manifest.settings.betCredit)}`).join(', ');
  if (unknown.length) items.push({ id: 'modes-costs', status: 'warn', reason: `settings.config.modes names ${quoted(unknown)}, which ${unknown.length === 1 ? 'is no mode' : 'are no modes'} of the manifest: ${unknown.length === 1 ? 'its' : 'their'} name and description are never shown.` });
  else items.push({ id: 'modes-costs', status: 'pass', reason: `${costs} the bet (settings.gameModes).` });

  const cap = c ? c.maxWin : undefined;
  if (typeof cap === 'number' && Number.isFinite(cap) && cap > 0) items.push({ id: 'max-win', status: 'pass', reason: `${times(cap)} the bet (settings.config.maxWin).` });
  else items.push({ id: 'max-win', status: 'warn', reason: 'settings.config.maxWin is missing: the rules state no maximum multiplier.' });

  items.push({ id: 'rtp', status: 'pass', reason: `${modes.map((m) => `${m.name} ${pct(m.rtp)}`).join(', ')} (settings.gameModes).` });

  // Free spins: the trigger is `scatter.freeSpins` (count of scatters to spins), the retrigger `freeSpins.retrigger`.
  const scatter = c && isRec(c.scatter) ? c.scatter : null;
  const awards = scatter && isRec(scatter.freeSpins) ? Object.entries(scatter.freeSpins).filter(([, n]) => typeof n === 'number' && n > 0) : [];
  const retrigger = c && isRec(c.freeSpins) && typeof c.freeSpins.retrigger === 'number' && c.freeSpins.retrigger > 0 ? c.freeSpins.retrigger : 0;
  if (!awards.length && !seen?.freeSpins) items.push({ id: 'free-spins', status: 'skip', reason: seen ? 'No free spins in the books or in settings.config: the row does not apply.' : 'settings.config declares no free spins.' });
  else if (!awards.length) items.push({ id: 'free-spins', status: 'warn', reason: 'The books play free spins and settings.config.scatter.freeSpins is missing: the rules print no trigger condition, unless the game passes its own featureRules.' });
  else if (typeof scatter!.symbol !== 'string' || !ids.includes(scatter!.symbol)) items.push({ id: 'free-spins', status: 'warn', reason: 'settings.config.scatter.symbol is not one of settings.config.symbols: the rules cannot show which symbol starts the free spins.' });
  else if (seen?.retriggers && !retrigger) items.push({ id: 'free-spins', status: 'warn', reason: 'The books retrigger free spins and settings.config.freeSpins.retrigger is missing: the rules will say they cannot be retriggered.' });
  else
    items.push({
      id: 'free-spins',
      status: 'pass',
      reason: `${awards.map(([count, n]) => `${count} scatters award ${n as number}`).join(', ')} free spins; ${retrigger ? `a retrigger adds ${retrigger}` : 'no retrigger declared, so the rules say there is none'} (settings.config.scatter.freeSpins, freeSpins.retrigger).`,
    });

  const status = worst(items);
  const missing = items.filter((i) => i.status === 'warn');
  const reason = missing.length
    ? missing.map((i) => i.reason).join(' ')
    : `settings.config and the manifest carry the symbol payouts, the winning lines, the modes and their costs, the max win, the RTP${items.some((i) => i.id === 'free-spins' && i.status === 'pass') ? ' and the free spins conditions' : ''}.`;
  return { ...head, status, reason, items };
}

/** True when a check of the list fails: Artube's review would send the game back. */
export function trcFailed(checks: TrcCheck[] | undefined): boolean {
  return !!checks?.some((c) => c.status === 'fail');
}

/** One check of a validation by its id. */
export function trcCheck(checks: TrcCheck[] | undefined, id: TrcCheckId): TrcCheck | undefined {
  return checks?.find((c) => c.id === id);
}
