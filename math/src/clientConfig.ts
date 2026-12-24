// `settings.config` for Press Run: the part of the manifest the platform never reads and hands to
// the client verbatim as `gameSettings.config` (schema `artubeplate/slot@1`, docs/MATH_CONTRACT.md).
// The client builds its board, its tiles, the paytable and the whole rules window from it. Every
// number below comes from the tables the simulator pays with (game.ts), so the rules a player
// reads cannot drift from the math that pays them.

import { REELS, ROWS, MAX_WAYS, IDS, PAYING, PAY10, MIN_RUN, TRAIL, WIN_CAP, BUY_COST, AWARDS, RETRIGGERS, FS_TRIGGER, FS_RETRIGGER, FS_EXTRA, type Sym } from './game';
import { TUNE } from './reels';

type Kind = 'high' | 'low' | 'wild' | 'scatter';
const SYMBOLS: Array<{ id: Sym; name: string; kind: Kind; label: string; color: string }> = [
  { id: 'H1', name: 'Ampersand', kind: 'high', label: '&', color: '#c8321f' },
  { id: 'H2', name: 'Section', kind: 'high', label: '§', color: '#1f5fbf' },
  { id: 'H3', name: 'Pilcrow', kind: 'high', label: '¶', color: '#17795a' },
  { id: 'H4', name: 'Dagger', kind: 'high', label: '†', color: '#a8780a' },
  { id: 'L1', name: 'Type R', kind: 'low', label: 'R', color: '#3d4654' },
  { id: 'L2', name: 'Type N', kind: 'low', label: 'N', color: '#4a4038' },
  { id: 'L3', name: 'Type E', kind: 'low', label: 'E', color: '#36454f' },
  { id: 'L4', name: 'Type T', kind: 'low', label: 'T', color: '#4b3f4f' },
  { id: 'L5', name: 'Type A', kind: 'low', label: 'A', color: '#3f4a3c' },
  { id: 'W', name: 'Wild', kind: 'wild', label: 'W', color: '#f2f0e6' },
  { id: 'S', name: 'Scatter', kind: 'scatter', label: '★', color: '#14161a' },
];

// The paytable: the pay of ONE way, x the total bet, by reels in the run.
const table: Record<string, Record<string, number>> = {};
for (let s = 0; s < PAYING; s++) table[IDS[s]!] = Object.fromEntries(PAY10[s]!.map((tenths, i) => [String(MIN_RUN + i), tenths / 10]));

const reelList = (reels: number[]): string => (reels.length > 1 && reels.every((r, i) => i === 0 || r === reels[i - 1]! + 1) ? `${reels[0]! + 1} to ${reels[reels.length - 1]! + 1}` : reels.map((r) => r + 1).join(', '));
const trailText = (trail: readonly number[]): string => `${trail.slice(0, -1).map((m) => `x${m}`).join(', ')}, then x${trail[trail.length - 1]} for every cascade after`;
const ways = MAX_WAYS.toLocaleString('en-US');
const wildReels = TUNE.base.frame.map((f, reel) => (reel > 0 && (TUNE.base.wild > 0 || TUNE.free.wild > 0 || f > 0) ? reel : -1)).filter((r) => r >= 0);
const frameReels = TUNE.base.frame.map((f, reel) => (f > 0 ? reel : -1)).filter((r) => r >= 0);
const awards = Object.entries(AWARDS).map(([count, spins]) => `${count} give ${spins}`).join(', ');
const retriggers = Object.entries(RETRIGGERS).map(([count, spins]) => `${count} add ${spins}`).join(', ');

const TEXTS = {
  about:
    `{{title}} is a ${REELS}x${ROWS} slot with ${ways} ways. A symbol wins when it lands on ${MIN_RUN} or more adjacent reels, starting from reel 1, in any position. ` +
    'Every combination of its positions on those reels is one way, and each way pays the amount in the paytable. Only the longest run of a symbol pays.',
  wild: `The Wild stands in for every paying symbol. It lands on reels ${reelList(wildReels)} and pays nothing by itself. A Wild that takes part in a win leaves the board with it.`,
  scatter: `The Scatter pays nothing by itself. A reel shows at most one, and Scatters stay on the board through the cascades. ${FS_TRIGGER} or more on the board when the cascades stop start the free spins.`,
  cascade: 'The symbols of every win leave the board. The symbols above fall into the gaps and new ones drop in from the top. If that makes a new win it pays too, and this repeats until no win is left.',
  trail:
    `Each cascade of a spin pays at the next step of the multiplier trail: ${trailText(TRAIL.base)}. ` +
    `In the free spins the trail is ${trailText(TRAIL.free)}. The trail starts again at every spin.`,
  frames:
    `A paying symbol on reels ${reelList(frameReels)} can land in a frame. When a framed symbol is part of a win it does not leave: it turns into a Wild where it stands, for the next cascade. ` +
    'The frame is used up by that.',
  freeSpins:
    `${FS_TRIGGER} or more Scatters on the board when the cascades stop start the free spins: ${awards} free spins. ` +
    `In the free spins the multiplier trail is ${TRAIL.free.map((m) => `x${m}`).join(', ')}, framed symbols land more often, and ${FS_RETRIGGER} or more Scatters add spins: ${retriggers}. ` +
    'The free spins play at the bet of the round that won them.',
  buy: `Buy the free spins: the round opens on ${FS_TRIGGER} or more Scatters and the free spins start at once.`,
  maxWin: `A round can pay ${WIN_CAP.toLocaleString('en-US')}x the bet at most. A round that reaches it ends at once, and the free spins left are not played.`,
};

export const CLIENT_CONFIG = {
  schema: 'artubeplate/slot@1',
  title: 'Press Run',
  board: { reels: REELS, rows: ROWS },
  symbols: SYMBOLS,
  pays: { unit: 'totalBet', ways: MAX_WAYS, table },
  wild: { symbol: 'W', reels: wildReels },
  scatter: { symbol: 'S', freeSpins: Object.fromEntries(Object.entries(AWARDS).map(([count, spins]) => [count, spins])) },
  freeSpins: { retrigger: RETRIGGERS[FS_RETRIGGER]!, retriggers: RETRIGGERS },
  // What the schema has no field for: read by the client to draw the trail and the frames, and
  // written out for the rules in `features` below.
  cascade: { trail: { base: [...TRAIL.base], free: [...TRAIL.free] } },
  frames: { reels: frameReels, becomes: 'W' },
  awards: { trigger: FS_TRIGGER, spins: AWARDS, retrigger: FS_RETRIGGER, retriggerSpins: RETRIGGERS, extra: FS_EXTRA },
  features: [
    { id: 'cascade', title: 'Cascades', text: TEXTS.cascade },
    { id: 'trail', title: 'Multiplier trail', text: TEXTS.trail },
    { id: 'frames', title: 'Framed symbols', text: TEXTS.frames },
    { id: 'maxWin', title: 'Maximum win', text: TEXTS.maxWin },
  ],
  bonus: {
    name: 'Free spins',
    rules: [
      `The multiplier trail is ${TRAIL.free.map((m) => `x${m}`).join(', ')}.`,
      'Framed symbols land more often. A framed symbol that wins turns Wild.',
      `${FS_RETRIGGER} or more Scatters add ${RETRIGGERS[FS_RETRIGGER]} free spins, and ${FS_EXTRA} more for each extra Scatter.`,
    ],
  },
  maxWin: WIN_CAP,
  modes: {
    base: { name: 'Base game' },
    buyfs: { name: 'Free Spins', description: TEXTS.buy },
  },
  texts: { about: TEXTS.about, wild: TEXTS.wild, scatter: TEXTS.scatter, freeSpins: TEXTS.freeSpins },
  intro: {
    subtitle: `${ways} ways`,
    slides: [
      { title: 'Cascades', text: `Wins leave, the board refills, and each cascade pays more: ${TRAIL.base.map((m) => `x${m}`).join(', ')}.`, badge: `x${TRAIL.base[TRAIL.base.length - 1]}` },
      { title: 'Frames turn Wild', text: 'A framed symbol that wins stays on the board as a Wild for the next cascade.', symbol: 'W' },
      { title: 'Free spins', text: `${FS_TRIGGER} or more Scatters give ${AWARDS[FS_TRIGGER]} free spins or more, with the trail at ${TRAIL.free.map((m) => `x${m}`).join(', ')}. Buy them for ${BUY_COST}x the bet.`, symbol: 'S' },
    ],
  },
} as const;
