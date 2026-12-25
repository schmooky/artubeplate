// Artube's technical requirements checklist ("Checklist #2", 68 rows), as data.
//
// Every row is here with how the kit checks it, so a report always has 68 rows and none is
// silently absent:
//
//   audit     a rule of the timeline audit (./audit), on rounds played anywhere
//   headless  a vitest case on the scenario runner (./scenario)
//   browser   a check of the Playwright suites (`@artubeplate/core/testing/playwright`); the rules
//             and the paytable are read there too, as the game shows them
//   static    a check of the project's files or math (`artubeplate trc check`)
//   manual    a person looks; `how` says at what
//
// `what` is the kit's own one-line reading of the row; the wording that binds is Artube's sheet.
// `trcReport` joins the manifest with whatever results a run has and gives each row one status.

import type { AuditReport } from './audit';

export type TrcSeverity = 'Critical' | 'Major' | 'Minor';
export type TrcVerifyKind = 'audit' | 'headless' | 'browser' | 'static' | 'manual';

export interface TrcVerify {
  kind: TrcVerifyKind;
  /** The audit rule id, the check id, or for `manual` the instruction. */
  ref: string;
}

export interface TrcRow {
  n: number;
  section: string;
  severity: TrcSeverity;
  /** Artube's name for the check. */
  check: string;
  /** What must hold, in one line. */
  what: string;
  verify: TrcVerify[];
}

const a = (ref: string): TrcVerify => ({ kind: 'audit', ref });
const h = (ref: string): TrcVerify => ({ kind: 'headless', ref });
const b = (ref: string): TrcVerify => ({ kind: 'browser', ref });
const s = (ref: string): TrcVerify => ({ kind: 'static', ref });
const m = (ref: string): TrcVerify => ({ kind: 'manual', ref });

const row = (n: number, section: string, severity: TrcSeverity, check: string, what: string, ...verify: TrcVerify[]): TrcRow => ({ n, section, severity, check, what, verify });

/** The 68 rows of Artube's checklist #2. */
export const TRC: ReadonlyArray<TrcRow> = Object.freeze([
  row(1, 'PreChecks', 'Critical', 'Game Name Verification', 'The title is not used by another game and holds no trademark the studio has no right to.', m('Search the title; check any brand name in it against the rights you hold.')),
  row(2, 'PreChecks', 'Critical', 'IP / Brand Restrictions Check', 'No brand or restricted content is smuggled in through look-alike spellings.', m('Read the title, the symbols and the texts for distorted brand names.')),
  row(3, 'PreChecks', 'Critical', 'Asset Content Verification', 'No image is offensive, discriminatory, religiously sensitive, pornographic or extremist.', m('Look through every image the game ships.')),
  row(4, 'PreChecks', 'Critical', 'Duplicate / Similar Game Detection', 'The game is not a copy of an existing game with small changes.', m('Compare with the games already on the platform.')),
  row(5, 'Game Thumbnail', 'Critical', 'Game Thumbnail Assets', 'Three thumbnails ship: 301x180 PNG or JPEG up to 50 KB with its PSD, 400x535 PNG or JPEG up to 100 KB with its PSD, and 56x56 PNG.', s('thumbnails')),
  row(6, 'Game Thumbnail', 'Critical', 'Game Title on Thumbnail', 'Every thumbnail shows the game title exactly as it is officially written.', m('Open each thumbnail and read the title on it.')),
  row(7, 'Auto Play', 'Critical', 'Start', 'Choosing a number of spins starts an autoplay run.', b('autoplay.start'), h('autoplay')),
  row(8, 'Auto Play', 'Critical', 'Counter', 'The control that stops the run shows how many spins are left.', b('autoplay.counter')),
  row(9, 'Auto Play', 'Critical', 'Manual Stop', 'Pressing stop ends the run.', b('autoplay.stop'), h('autoplay')),
  row(10, 'Auto Play', 'Critical', 'Low Balance Stop', 'When the next bet is more than the balance the run stops and says insufficient funds.', b('autoplay.low-balance'), h('autoplay.low-balance')),
  row(11, 'Bet', 'Critical', 'Bet Display', 'The bet field shows the selected bet.', b('bet.display')),
  row(12, 'Bet', 'Critical', 'Bet Change via Buttons', 'The player can change the bet with plus and minus or by picking from the offered bets.', b('bet.change')),
  row(13, 'Bet', 'Major', 'Min / Max Bet Limits', 'At the smallest and largest bet the bet cannot move further.', b('bet.limits')),
  row(14, 'Bet', 'Critical', 'Bet Change During Spin', 'The bet cannot be changed while a spin is in play.', a('input.locked-states'), b('lock.in-round'), h('lock')),
  row(15, 'Bet', 'Major', 'Currency Code Display', 'The balance shows a currency code or a currency symbol.', b('money.currency')),
  row(16, 'Environment', 'Critical', 'Cross-platform Check', 'The game works on Safari iOS, Chrome Android and Chrome desktop, and shows no desktop-only control on a phone.', b('environment.mobile'), m('Play a round on a real iPhone (Safari) and a real Android phone (Chrome).')),
  row(17, 'Environment', 'Critical', 'iFrame Support', 'The game opens and plays inside an iframe.', b('environment.iframe')),
  row(18, 'Environment', 'Critical', 'Demo Mode', 'A demo session starts and plays, and says DEMO.', b('environment.demo')),
  row(19, 'Errors', 'Critical', 'Insufficient Funds', 'With a balance below the bet no spin starts, nothing is deducted, nothing is sent, and the game says insufficient funds.', b('errors.insufficient-funds'), h('errors.insufficient-funds')),
  row(20, 'Errors', 'Critical', 'Connection Loss During Spin', 'A connection lost during a spin shows a message, and the balance is the server\'s once it is back.', b('session.outage-in-spin'), h('session.no-answer')),
  row(21, 'Errors', 'Critical', 'Connection Loss During Autoplay', 'A connection lost during autoplay cancels the run: it does not go on after the reconnect.', b('session.outage-in-autoplay'), h('session.outage-in-autoplay')),
  row(22, 'Errors', 'Critical', 'Server 5xx Error Handling', 'On a server error the game does not crash, tells the player, and deducts nothing that was not confirmed.', b('errors.server-500'), h('errors.server-500')),
  row(23, 'Errors', 'Critical', 'Game Loading Stability', 'The game loads on the first attempt with no reload, no reconnect and no console error.', b('load.clean'), a('load.first-attempt'), a('load.no-long-delay')),
  row(24, 'FRC', 'Critical', 'FRC Acceptance', 'A new session offers the free round campaign; accepting it puts the game in campaign mode.', b('frc.accept'), h('frc')),
  row(25, 'FRC', 'Major', 'FRC Decline', 'After declining, normal spins work and the offer does not return in this session.', b('frc.decline'), h('frc.decline')),
  row(26, 'FRC', 'Critical', 'FRC Auto-play', 'Campaign rounds play by themselves, with no press of the spin button.', a('autoplay.never-waits'), b('frc.accept'), h('frc')),
  row(27, 'FRC', 'Critical', 'FRC Counter', 'The counter equals the campaign rounds that are left.', a('frc.counter'), h('frc')),
  row(28, 'FRC', 'Minor', 'FRC Turbo Mode', 'Turbo can be used during a campaign.', h('frc.turbo'), b('frc.accept')),
  row(29, 'FRC', 'Major', 'FRC Total Win', 'When the campaign is over a window shows its total win.', h('frc'), b('frc.accept')),
  row(30, 'FRC', 'Critical', 'Refresh During FRC', 'A reload during a campaign changes no result already played; the counter and the total stay right.', h('refresh.campaign'), m('On a real session: reload during a campaign and compare the counter and the total with the operator back office.')),
  row(31, 'FRC + FS', 'Critical', 'FRC + FS Conflict', 'Free spins won inside a campaign play first; then the campaign goes on.', h('frc.free-spins-first')),
  row(32, 'FS', 'Critical', 'FS Announcer', 'Free spins open with an announcer that says how many.', a('fs.announcer')),
  row(33, 'FS', 'Critical', 'FS Counter', 'During free spins the remaining count is shown.', a('fs.counter')),
  row(34, 'FS', 'Major', 'FS Total Win Announcer', 'Free spins end with an announcer that shows the total win.', a('fs.total-win')),
  row(35, 'FS', 'Critical', 'FS Retrigger', 'More free spins won during free spins raise the counter and show an announcer.', a('fs.retrigger')),
  row(36, 'FS', 'Critical', 'FS Bet Lock', 'While free spins play, the bet stays what it was when they were won: no control moves it.', a('input.locked-states'), h('lock.in-feature')),
  row(37, 'FS', 'Critical', 'Refresh During FS', 'A reload during free spins keeps their progress and the counter right.', h('refresh.free-spins'), m('On a real session: reload during free spins and check the round is offered again from its start with the same result.')),
  row(38, 'Bonus Buy', 'Critical', 'Bonus Buy', 'The buy button has an active and an inactive state, is active when a purchase is possible, and opens the list of bonuses.', b('buy.button')),
  row(39, 'Bonus Buy', 'Critical', 'Bonus Feature Purchase', 'Every bonus feature of the game can be bought, each through its own option.', s('buy-options')),
  row(40, 'Loader', 'Critical', 'Artube Loader Logo', 'The Artube logo is on the loader, whole and in place, and comes before any studio logo.', a('loader.artube-logo'), m('Watch the loader once: the Artube logo is whole, centred and first.')),
  row(41, 'Loader', 'Minor', 'Studio Loader Logo', 'A studio logo on the loader is sharp, undistorted and in place.', m('Watch the studio screen once, on a phone and on a desktop.')),
  row(42, 'Menu', 'Critical', 'Menu Button Availability', 'The menu button is there.', b('menu.button')),
  row(43, 'Menu', 'Critical', 'Paytable', 'The paytable shows the right payouts, game information, examples of winning lines, and money in the session currency.', b('rules.paytable'), m('Open the paytable and compare three symbols with the math.')),
  row(44, 'Menu', 'Critical', 'Game Rules', 'The rules give the rules, the winning combinations, the modes and their costs, the maximum multiplier, the RTP, and how free spins start and retrigger.', b('rules.content')),
  row(45, 'Menu', 'Critical', 'Additional Functionality', 'Anything the checklist does not cover (extra buttons, modes, history, custom features) is described in the rules and works as described.', m('List every control and feature the game has; find each in the rules.')),
  row(46, 'Menu', 'Major', 'Spacebar to Spin', 'The spacebar setting works, and is not offered on a phone.', b('menu.spacebar'), b('environment.mobile')),
  row(47, 'Menu', 'Major', 'Settings Persistence', 'Sound, spacebar to spin and the speed mode are kept across a reload.', b('settings.persist')),
  row(48, 'Menu', 'Critical', 'Disclaimer Availability', 'The rules carry the malfunction disclaimer, in every language the game supports.', b('rules.disclaimer'), s('languages')),
  row(49, 'Performance', 'Minor', 'Long Session Stability', 'After 200 or more autoplay spins the frame rate has not dropped.', h('soak'), b('soak'), a('frames.no-stall')),
  row(50, 'Responsive', 'Critical', 'Pinch-to-zoom', 'On a phone pinch to zoom is off, or does not break the layout.', b('responsive.pinch')),
  row(51, 'Responsive', 'Critical', 'Orientation Change', 'Turning the phone during a spin or a win animation leaves a working, well laid out game.', b('responsive.rotate'), h('resize-matrix')),
  row(52, 'Sound', 'Critical', 'Sound Toggle', 'Sound can be switched on and off on the interface and in the settings.', b('sound.toggle')),
  row(53, 'Sound', 'Minor', 'Sound Playback', 'Sounds play on a spin, a win and at the start and end of free spins.', a('sound.plays'), m('Play a winning round and a bonus with the sound on.')),
  row(54, 'Speed Mode', 'Minor', 'Speed Mode Toggle', 'A speed button is there, and the reels are visibly faster with it on.', b('speed.toggle')),
  row(55, 'Speed Mode', 'Minor', 'Speed Mode State Indication', 'The speed button looks different when it is on.', b('speed.indication')),
  row(56, 'Speed Mode', 'Major', 'Speed Mode Toggle During Spin', 'A speed switched during a spin leaves that spin at its speed; the next ones use the new one.', h('speed.during-spin')),
  row(57, 'Speed Mode', 'Minor', 'Speed Mode Persistence', 'The speed mode is kept across a reload.', b('settings.persist')),
  row(58, 'Spin', 'Critical', 'Spin / Bet Button State', 'The spin button starts a round; the bet leaves the balance during the round.', a('balance.debits-stake'), b('spin.round')),
  row(59, 'Spin', 'Critical', 'Balance Display', 'The balance is the player\'s real balance at login, after a bet and after a win.', a('balance.never-above-wallet'), a('money.settles-to-server'), b('spin.round')),
  row(60, 'Spin', 'Critical', 'Balance and win rounding down', 'Balance and win are rounded down to the currency\'s minimal unit, never above the real value, and the win shown is the round\'s win.', h('money.rounding'), a('balance.never-above-wallet'), a('money.settles-to-server'), b('money.rounding')),
  row(61, 'Spin', 'Critical', 'UI Lock During Active Game', 'During a round and during free spins nothing that changes the bet or the round can be used: spin only fast forwards, autoplay only stops; menu and rules may open.', a('input.locked-states'), b('lock.in-round'), h('lock')),
  row(62, 'Spin', 'Critical', 'Multiple Click Protection', 'Fast repeated presses of spin send one request and deduct the bet once.', a('spin.never-twice'), b('spin.rapid-presses'), h('spin.rapid-presses')),
  row(63, 'Spin', 'Critical', 'Double Spin Prevention', 'Pressing spin again during a spin starts no second spin.', a('spin.never-twice'), b('spin.rapid-presses'), h('spin.rapid-presses')),
  row(64, 'Spin', 'Critical', 'Refresh During Spin', 'After a reload during a spin the balance is the spin\'s result.', h('refresh.spin'), m('On a real session: reload while the reels spin; the balance after the reload includes the round.')),
  row(65, 'State Recovery', 'Critical', 'Session Synchronization', 'After a disconnection the game reads its state again: balance, bonuses in play, free rounds.', h('session.reconnect'), b('session.reconnect')),
  row(66, 'Win', 'Minor', 'Win Details', 'A win shows what won (the line) and how much.', a('win.details'), m('Play a line win: the line and its amount are both shown.')),
  row(67, 'Language Support', 'Critical', 'Default English Language Support', 'English is there; an unsupported language falls back to English without breaking anything.', b('language.fallback'), s('languages')),
  row(68, 'Math', 'Critical', 'RTP Within Allowed Range (95-98%)', 'Every mode\'s RTP is within 95 to 98 percent and equals the declared value.', s('math.rtp')),
]);

export type TrcStatus = 'pass' | 'fail' | 'known' | 'waived' | 'manual' | 'not-run';

/** One check's outcome, keyed by `<kind>:<ref>` (`browser:spin.rapid-presses`, `static:thumbnails`). */
export interface TrcCheckResult {
  status: 'pass' | 'fail' | 'skipped';
  /** What was seen, or why it was skipped. */
  note?: string;
}

export interface TrcReportRow extends TrcRow {
  status: TrcStatus;
  /** Each way of checking the row, with what it found in this run. */
  checks: Array<TrcVerify & { status: 'pass' | 'fail' | 'waived' | 'skipped' | 'manual' | 'not-run'; note?: string }>;
  /** Why a waived or known row is accepted. */
  reason?: string;
}

export interface TrcReport {
  rows: TrcReportRow[];
  counts: Record<TrcStatus, number>;
  /** No row failed. Known failures, waived rows, manual rows and rows not run do not count. */
  ok: boolean;
}

export interface TrcReportInput {
  /** The timeline audit of the rounds played. */
  audit?: AuditReport | null;
  /** Results of the other checks, keyed by `<kind>:<ref>`. */
  checks?: Record<string, TrcCheckResult>;
  /** Rows this game does not have to meet, by number, each with the reason. */
  waive?: Record<number, string>;
  /** Rows known to fail for now, by number, each with the reason (who fixes it, where). */
  known?: Record<number, string>;
}

/** A check's key in `TrcReportInput.checks`. */
export const trcKey = (kind: TrcVerifyKind, ref: string): string => `${kind}:${ref}`;

/**
 * The checklist with one status a row: `fail` when any of its checks failed, `pass` when one ran
 * and none failed, `manual` when only a person can check it, `not-run` when its checks exist and
 * this run did not run them. `known` and `waived` are failures someone wrote a reason for.
 */
export function trcReport(input: TrcReportInput = {}): TrcReport {
  const auditById = new Map((input.audit?.results ?? []).map((r) => [r.id, r]));
  const rows: TrcReportRow[] = TRC.map((r) => {
    const checks: TrcReportRow['checks'] = r.verify.map((v) => {
      if (v.kind === 'manual') return { ...v, status: 'manual' as const };
      if (v.kind === 'audit') {
        const res = auditById.get(v.ref);
        if (!res) return { ...v, status: 'not-run' as const };
        if (res.status === 'waived') return { ...v, status: 'waived' as const, ...(res.reason ? { note: res.reason } : {}) };
        if (res.status === 'fail') return { ...v, status: 'fail' as const, ...(res.findings[0] ? { note: res.findings[0].message } : {}) };
        if (res.status === 'skipped') return { ...v, status: 'skipped' as const, note: 'no round played had this' };
        return { ...v, status: 'pass' as const, ...(res.status === 'warn' && res.findings[0] ? { note: res.findings[0].message } : {}) };
      }
      const res = input.checks?.[trcKey(v.kind, v.ref)];
      if (!res) return { ...v, status: 'not-run' as const };
      return { ...v, status: res.status, ...(res.note ? { note: res.note } : {}) };
    });
    const failed = checks.some((c) => c.status === 'fail');
    const passed = checks.some((c) => c.status === 'pass');
    const ran = checks.some((c) => c.status === 'pass' || c.status === 'fail' || c.status === 'waived');
    const automatic = checks.some((c) => c.kind !== 'manual');
    let status: TrcStatus;
    let reason: string | undefined;
    if (input.waive?.[r.n] !== undefined) {
      status = 'waived';
      reason = input.waive[r.n];
    } else if (failed) {
      status = input.known?.[r.n] !== undefined ? 'known' : 'fail';
      reason = input.known?.[r.n];
    } else if (checks.some((c) => c.status === 'waived') && !passed) {
      status = 'waived';
      reason = checks.find((c) => c.status === 'waived')?.note;
    } else if (passed) status = 'pass';
    else if (!automatic) status = 'manual';
    else status = ran ? 'pass' : 'not-run';
    return { ...r, status, checks, ...(reason !== undefined ? { reason } : {}) };
  });
  const counts: Record<TrcStatus, number> = { pass: 0, fail: 0, known: 0, waived: 0, manual: 0, 'not-run': 0 };
  for (const r of rows) counts[r.status]++;
  return { rows, counts, ok: counts.fail === 0 };
}

/** The report as text: one line a row. */
const NOT_RUN: Record<Exclude<TrcVerifyKind, 'manual'>, string> = {
  audit: 'no timeline was audited',
  headless: 'no result (the headless cases did not run, or their results were not given to the report)',
  browser: 'no result (its suite did not run)',
  static: 'no result (the game folder was not given)',
};

export function formatTrc(report: TrcReport): string {
  const mark: Record<TrcStatus, string> = { pass: 'pass   ', fail: 'FAIL   ', known: 'known  ', waived: 'waived ', manual: 'manual ', 'not-run': 'not run' };
  const c = report.counts;
  const lines = [`TRC: ${c.pass} pass, ${c.fail} fail, ${c.known} known, ${c.waived} waived, ${c.manual} manual, ${c['not-run']} not run (68 rows)`];
  for (const r of report.rows) {
    lines.push(`  ${String(r.n).padStart(2)} ${mark[r.status]} ${r.section}: ${r.check}`);
    if (r.reason) lines.push(`       ${r.status}: ${r.reason}`);
    for (const check of r.checks) {
      if (check.status === 'fail') lines.push(`       ${check.kind} ${check.ref}: ${check.note ?? 'failed'}`);
      else if (check.kind === 'manual' && (r.status === 'manual' || r.status === 'not-run')) lines.push(`       by hand: ${check.ref}`);
      // a row that was not run says which check is missing, and why when the check said so
      else if (r.status === 'not-run' && check.kind !== 'manual') lines.push(`       ${check.kind} ${check.ref}: ${check.note ?? NOT_RUN[check.kind]}`);
    }
  }
  return lines.join('\n');
}
