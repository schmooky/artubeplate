// The analysis report: plain JSON data (no typed arrays, no Maps, no NaN: a number that does not
// exist is null). `renderReportHtml` and the CLI summary are views over it, and a saved
// `report.json` is a valid `baseline` for the next version of the game.
//
// All amounts are in stakes: multiples of the base bet. The price of a round (`price`) is in
// stakes too, so a 100× buy has price 100. Shares are 0..1.

import type { ArtubeReaderOptions, BookReader } from './reader';
import type { TrcCheck } from '../math/trc';

export const REPORT_VERSION = 3;
/** Saved reports this version still reads as a `baseline`. */
export const BASELINE_VERSIONS: readonly number[] = [2, 3];

export type Severity = 'error' | 'warn' | 'info';

/** One finding. `error`: the math or the data is wrong. `warn`: a headline number is outside its healthy range, a test fails, or a limit you set is missed. `info`: worth a look, not a problem by itself. */
export interface Issue {
  id: string;
  severity: Severity;
  /** The mode it is about. Empty: the whole game (a finding of the coverage checklist). */
  mode: string;
  /** The number that shows the problem. */
  metric: string;
  value: number | string | null;
  /** The threshold, the target, or the test game's value (a reference, not a norm). */
  expected?: string;
  message: string;
  /** The change the series suggests to test. */
  knob: string;
  /** What the player feels because of it, or misses, in a few words: "The round is decided and still plays." */
  feel?: string;
  /** The one part of the game the finding is about, so a report can mark it: a stage, a chain, a mechanic, a round type, a win tier, a session type. */
  where?: { kind: 'stage' | 'chain' | 'mechanic' | 'pair' | 'cluster' | 'tier' | 'archetype' | 'step'; name: string };
}

/** A law of the series used as a test of the calculation. */
export interface Check {
  id: string;
  name: string;
  /** `exact`: holds to rounding. `statistical`: holds within the error of a finite set of books or sessions. `structural`: a property of the clusters. */
  kind: 'exact' | 'statistical' | 'structural';
  /** null: the test does not apply to this mode. */
  pass: boolean | null;
  /** How far the calculation is from the law, in `unit`. */
  residual: number | null;
  tolerance: number | null;
  /** Standard error of the residual, where the test has the error of a simulation. */
  error: number | null;
  unit: string;
  /** What was compared, with the numbers. */
  detail: string;
  /** What a failure shows (the series' wording). */
  failureMeans: string;
}

export interface WinTier {
  label: string;
  /** Lower limit, × the price of the round, inclusive. */
  from: number;
  /** Upper limit, exclusive. null: no upper limit. */
  to: number | null;
  /** Share of rounds. */
  rounds: number;
  /** Share of the RTP. */
  rtp: number;
}

/** Level 0: the payout only. */
export interface PayoutMetrics {
  /** Mean payout ÷ price. */
  rtp: number;
  declaredRtp: number;
  /** Mean payout of a round in stakes: the belief before the round starts. */
  meanPayout: number;
  /** Variance of the payout, squared stakes: the budget of variance. */
  variance: number;
  /** SD of the payout ÷ price. */
  volatility: number;
  /** Rounds to simulate before a measured RTP is within `rtpError` of the true RTP in 95% of runs. */
  convergenceRounds: number;
  rtpError: number;
  hitRate: number;
  realWinRate: number;
  /** Loss disguised as a win: pays above 0 and below the price. */
  ldwRate: number;
  /** Share of the RTP those rounds pay. */
  ldwMoney: number;
  tiers: WinTier[];
  /** 0..1: near 0 when one tier pays almost all the RTP. null when no round pays. */
  tierEntropy: number | null;
  /** Share of the RTP from wins of `x` × price or more, and how often such a win comes. */
  tail: Array<{ x: number; share: number; probability: number }>;
  /** The RTP of a player who gets no win of 100 × price or more. */
  rtpWithoutTail: number;
  /** Largest payout, stakes, and its probability. */
  maxWin: number;
  maxWinProbability: number;
  /** `settings.config.maxWin`, stakes. null: the config states none. */
  winCap: number | null;
  booksAtCap: number;
  booksAboveCap: number;
  /** Rounds between two real wins (geometric, from the real-win rate). null: no real win exists. */
  drySpell: { median: number | null; p90: number | null; p99: number | null; mean: number | null };
}

/** Level 1: the events in the round. */
export interface EventMetrics {
  reader: string;
  facts: string[];
  /** Books the reader could not read (they count as rounds with one step). */
  unreadableBooks: number;
  featureBooks: number;
  teaseBooks: number;
  triggerRate: number;
  /** Rounds until the feature, for half of the players and for 9 in 10. null: the rate is 0 or 1. */
  waitMedian: number | null;
  waitP90: number | null;
  /** Share of the RTP the feature pays. */
  featureShare: number | null;
  /** RTP with no feature wins. */
  baseRtp: number;
  meanFeatureWin: number | null;
  medianFeatureWin: number | null;
  meanToMedian: number | null;
  /** Features that pay less than `dudThreshold` stakes. */
  dudRate: number | null;
  dudThreshold: number;
  /** Features that pay less than the mean feature. */
  belowMeanRate: number | null;
  /** Mean base-game loss before one trigger, stakes. */
  waitCost: number | null;
  /** Features that pay the wait cost back. */
  refund: number | null;
  /** Feature wins ÷ the same wins at multiplier 1. null: the books state no multipliers. */
  effectiveMultiplier: number | null;
  /** Mean time of the money in a feature: near 0 the first free spin, 1 the last. */
  payoutCentroid: number | null;
  meanFreeSpins: number | null;
  retriggerRate: number | null;
  /** Mean feature win by the spins the feature announced, and the elasticity between them. */
  lengths: Array<{ spins: number; share: number; meanWin: number; books: number }>;
  /** d log(feature value) ÷ d log(free spins), estimated from `lengths`. The series measures it on the game model. */
  lengthElasticity: number | null;
  teaseRate: number;
  /** P(feature | tease). */
  conversion: number | null;
  /** Teases that pay less than the price, as a share of all rounds, and of the teases. */
  blankTeaseRate: number;
  blankTeaseShare: number | null;
  /** The tease budget: rate × conversion against the feature rate. They are equal when every feature start is first a tease. */
  teaseProduct: number | null;
  /** After each step: how often the tease is on, the chance of the feature then, and 4 × p × (1 − p). */
  teaseMoments: Array<{ step: string; rate: number; chance: number; uncertainty: number }>;
  meanTeaseReels: number | null;
  /** Books whose events do not add up to the payout of their row. */
  unexplainedBooks: number;
  featureWithoutSpins: number;
  /** Mean duration of a round under the timing model, seconds. */
  meanSeconds: number;
}

export interface StepNews {
  step: string;
  group: string;
  /** Share of rounds that have this step. */
  rounds: number;
  /** Mean news of the step over the rounds that have it (the mean prediction error). */
  meanNews: number;
  /** Mean size of the news over the rounds that have it. */
  meanSize: number;
  /** Mean squared news over ALL rounds, squared stakes: what the step releases. */
  variance: number;
  /** Its share of all the variance the steps release. */
  share: number;
}

/** Level 2: belief. */
export interface BeliefMetrics {
  /** Belief before the round starts: RTP × price. */
  startValue: number;
  /** Belief groups (distinct fact keys). */
  groups: number;
  /** Books a group needs before its mean is trusted, and the weighted share of step visits in smaller groups. */
  minGroupBooks: number;
  smallGroupShare: number;
  travel: number;
  letdown: number;
  delight: number;
  /** Σ delight ÷ Σ letdown in the rounds with a tease. null: no tease, or no letdown. */
  tingle: number | null;
  blankTeaseRate: number;
  /** Var(payout), squared stakes. */
  budget: number;
  /** Mean of the sum of the squared news, squared stakes. Law 2: equal to the budget. */
  released: number;
  steps: StepNews[];
  /** The same, added up by chart row (reel stops one by one, "Result", "Respins", "Feature"). */
  byGroup: Array<{ group: string; variance: number; share: number }>;
  /** Share of the variance released inside the feature. */
  featureVarianceShare: number;
  goodNews: number;
  badNews: number;
  stepsUp: number;
  stepsDown: number;
  meanStepUp: number | null;
  meanStepDown: number | null;
  /** Mean step up ÷ mean step down. */
  form: number | null;
  /** Largest news ÷ travel, weighted by travel. 1: the rounds have one step. */
  largestStepShare: number | null;
  /** Share of rounds where one step carries all the news. */
  oneStepRounds: number;
  thrillPerMinute: number;
  lossPerMinute: number;
  /** Travel for each stake the game keeps. null: the RTP is 100% or more. */
  thrillPerStakeLost: number | null;
}

/** How a stage, a chain or a mechanic feels: who gets the value that is still to come. */
export type Feel =
  /** A few rounds take most of it, most rounds get little. */
  | 'explosive'
  /** Most rounds get a fair part of it. */
  | 'reliable'
  /** Between the two. */
  | 'swingy'
  /** Nothing can change any more. */
  | 'decided';

/**
 * One stage of a round (a step label: "Reel 3", "Result", "Free spin 2", "Cascade 4") seen from
 * the player's seat at that moment. All numbers are over the rounds that reach the stage.
 */
export interface StageProspect {
  stage: string;
  /** The chain this stage is a link of ("Free spin", "Cascade"), and which link. null: not part of a chain. */
  chain: string | null;
  link: number | null;
  mechanic: string;
  /** Share of rounds that reach the stage. */
  reach: number;
  /** Chance that the chain goes on to its next link from here. null: not a chain. */
  next: number | null;
  /** Mean money the round has paid when the stage is over, stakes: what cannot be lost any more. */
  banked: number;
  /** Mean of what the round still pays after the stage, stakes. */
  hope: number;
  /** SD of what is still to come, given what is on screen, as a multiple of `hope`. 0: decided. null: no hope left. */
  spread: number | null;
  /** Chance that nothing more is paid. */
  blank: number;
  /** Chance that the rest pays at least half of `hope`. High: the stage keeps its promise. */
  delivers: number;
  /** Share of `hope` that the best 10% of the rounds here take. High: explosive. null: no hope left. */
  topShare: number | null;
  /** 99th percentile of what is still to come, stakes: the win the player can still dream of. */
  dream: number;
  /** Largest payout of a round that passes here, as a multiple of the price. */
  ceiling: number;
  /** Share of the visits where the result is still open (the facts on screen leave more than one outcome). */
  open: number;
  /** How much of the remaining variance the facts on screen already explain, 0..1. null: nothing remains. */
  foresight: number | null;
  /** Mean size of the news the stage brings, stakes. */
  news: number;
  feel: Feel;
  /** Mean share of the steps of the round that are still to come when the stage is over, 0..1. 0: the stage is always the last step. */
  remaining?: number;
}

/** One link of a chain. */
export interface ChainLink {
  link: number;
  /** Share of rounds that reach this link. */
  reach: number;
  /** Chance of one more link from here. null: the last link seen. */
  next: number | null;
  /** Mean of what the round still pays after this link, stakes, over the rounds that reach it. */
  hope: number;
  /** Mean money of this link alone, stakes. */
  pays: number;
  /** Mean size of the news of this link, stakes. */
  news: number;
  /** Belief after this link as a multiple of belief before it, over the rounds that go on. null: last link, or belief before is 0. */
  lift: number | null;
}

/** A run of numbered stages: free spins, cascades, respins, picks. */
export interface ChainProspect {
  name: string;
  mechanic: string;
  /** Share of rounds with at least one link. */
  rounds: number;
  /** Links played, over the rounds that have the chain. */
  meanLinks: number;
  medianLinks: number;
  p90Links: number;
  links: ChainLink[];
  /** Where the news of the chain sits: 0 the first link, 1 the last. null: one link. */
  newsCentre: number | null;
  /** Where its money sits, the same scale. */
  moneyCentre: number | null;
  /** Share of the chain's news that its last link brings, over the chains with 2 or more links. */
  lastLinkNews: number | null;
  /** The size of the news from the first third of the links to the last third. */
  trend: 'rising' | 'flat' | 'falling';
  feel: Feel;
}

/** One mechanic of the game as a channel: how much time, money and news goes through its stages. */
export interface ChannelProspect {
  mechanic: string;
  /** Share of rounds with at least one stage of the mechanic. */
  rounds: number;
  /** Shares of all the stages played, all the money paid and all the variance released. Each adds up to 1 over the channels. */
  time: number;
  money: number;
  news: number;
  /** Money of the channel in a round that has it: mean, stakes, and SD as a multiple of the mean. */
  meanPays: number;
  spread: number | null;
  /** Rounds that have the channel and get nothing from it. */
  blank: number;
  /** Share of the channel's money that its best 10% of rounds take. */
  topShare: number | null;
  /**
   * What the channel does for the game. `floor`: pays often and evenly. `ceiling`: carries the
   * big wins. `both`. `pace`: brings news (teases, counters) and no money. `dead`: takes time and
   * brings neither.
   */
  role: 'floor' | 'ceiling' | 'both' | 'pace' | 'dead';
  feel: Feel;
}

/** Two mechanics in the same rounds. */
export interface MechanicPair {
  a: string;
  b: string;
  /** Share of rounds with both. */
  together: number;
  /** Correlation of the money of the two, over the rounds with both. null: too few rounds. */
  correlation: number | null;
  /** 2 × Cov(a, b) as a share of the variance of the payout. */
  varianceShare: number;
  /** `stack`: they pay in the same rounds (explosive). `add`: independent. `trade`: one pays when the other does not (even). */
  verdict: 'stack' | 'add' | 'trade';
}

/** How the variance of a round comes out, stage by stage. */
export interface RevealCurve {
  /** "All rounds", "Feature rounds". */
  rounds: string;
  points: Array<{ stage: string; mechanic: string; share: number; released: number }>;
  /** Stages that would release the same variance in equal parts: 1 ÷ Σ share². */
  effectiveSteps: number;
  /** `effectiveSteps` ÷ the stages that release anything. 1: equal steps. Near 0: one jump. */
  evenness: number;
}

/** The prospect: what the player can still expect at each stage, and how the mechanics share the work. */
export interface ProspectMetrics {
  stages: StageProspect[];
  chains: ChainProspect[];
  channels: ChannelProspect[];
  pairs: MechanicPair[];
  reveal: RevealCurve[];
  /** Share of the stages played after the result was already decided. */
  deadSteps: number;
  /** Share of the stages played with belief at 2 or more times its start value and the result still open: time spent hoping. */
  hopeTime: number;
  /** Share of the stages played while a win of 100 times the price or more is still possible. */
  dreamTime: number;
  /** In feature rounds: the part of the round that is over when the 100 times win stops being possible (median, 0..1). null: it never is, or always is. */
  dreamCloses: number | null;
  /** The feature as the player meets it. null: the mode has none. */
  feature: {
    /** 10th percentile, median and 90th percentile of the feature win, stakes. */
    p10: number;
    median: number;
    p90: number;
    /** Share of the feature's money that the best 10% of features take. */
    topShare: number;
    /** Features that pay at least half of the mean feature. */
    delivers: number;
    feel: Feel;
  } | null;
}

export interface ClusterRow {
  /** Heuristic name from the members of the cluster. Read the numbers, not the name. */
  name: string;
  books: number;
  /** Shares of the rounds, the time, the money and the news. Each column adds up to 1. */
  rounds: number;
  time: number;
  money: number;
  news: number;
  meanPayout: number;
  /** news ÷ time. Below 0.5: the cluster lacks engagement. */
  newsPerTime: number | null;
  newsPerMoney: number | null;
  lacksEngagement: boolean;
  /** Shares of the cluster's own rounds. */
  featureRounds: number;
  teaseRounds: number;
  ldwRounds: number;
  /** Shares of all letdown and all delight. */
  letdown: number;
  delight: number;
  /** Centre in the scaled space (SDs from the mean round). */
  centre: number[];
  /** Weighted means of the 8 numbers, unscaled. */
  means: number[];
}

export interface RuleRow {
  id: string;
  /** The test on one book, in words. */
  rule: string;
  books: number;
  /** Share of rounds and share of money of the failing books. */
  rounds: number;
  money: number;
  /** Where the failing rounds are: share of them in each cluster, largest first. */
  clusters: Array<{ cluster: string; share: number }>;
}

export interface FarBook {
  /** Row in the weights table (0-based): `books.at(row)` is the book to read. */
  row: number;
  cluster: string;
  /** Distance to its centre in the scaled space. */
  distance: number;
  payout: number;
  /** The 8 numbers, unscaled. */
  values: number[];
  feature: boolean;
  /** Rules this book fails. */
  rules: string[];
}

/** The round audit: the books as clusters, the rules, the far books. */
export interface RoundAudit {
  columns: string[];
  requestedK: number;
  k: number;
  /** Weighted mean squared distance to the centre, e-means. */
  J: number;
  allJ: number[];
  /** The same for Lloyd k-means on the same data. `lloydSampled`: Lloyd was fitted on a sample and scored on all books. */
  lloydJ: number | null;
  lloydPasses: number | null;
  lloydSampled: boolean;
  silhouette: number | null;
  starts: number;
  passes: number;
  batchSize: number | null;
  revived: number;
  keptSmall: number;
  clusters: ClusterRow[];
  /** The clusters that lack engagement, added up. */
  deadTime: { time: number; news: number; rounds: number; clusters: string[] };
  /** Share of the feature rounds that sit in clusters made mostly of feature rounds. null: no features, or only features. */
  featurePurity: number | null;
  rules: RuleRow[];
  far: { count: number; featureShare: number; retriggerShare: number; holdsMaxPayout: boolean; books: FarBook[] };
  /** Not more than 1/m of the rounds are farther than √(m × J) from their centre. */
  markov: Array<{ m: number; limit: number; share: number }>;
}

export interface FeelNumber {
  name: string;
  unit: string;
  mean: number;
  p10: number;
  median: number;
  p90: number;
}

export interface Archetype {
  /** Heuristic name from the centre. */
  name: string;
  share: number;
  /** Mean time in play, minutes; mean net result, stakes; mean number of features. */
  minutes: number;
  net: number;
  features: number;
  /** The centre in SDs from the mean session, one value for each of the 12 numbers. */
  centre: number[];
}

/** Level 3: sessions. */
export interface SessionMetrics {
  sessions: number;
  bankroll: number;
  minutes: number;
  meanRounds: number;
  meanMinutes: number;
  meanNet: number;
  /** Total loss ÷ total minutes, and the formula 60 × price × (1 − RTP) ÷ mean seconds of a round. */
  lossPerMinute: number;
  lossPerMinuteFormula: number;
  /** Median minutes until the bankroll first is half or less. null: more than half of the sessions never get there. */
  halfLife: number | null;
  /** Share of sessions in play when the clock ends. */
  lasting: number;
  /** Share still in play at minute 0, 1, 2 … */
  survival: number[];
  peakEnd: number;
  /** Share of sessions that end without one feature. Missing in a report made before version 3. */
  noFeature?: number;
  feel: FeelNumber[];
  archetypes: {
    k: number;
    /** Mean silhouette and J for each k tried. */
    byK: Array<{ k: number; silhouette: number | null; J: number }>;
    J: number;
    lloydJ: number | null;
    silhouette: number | null;
    list: Archetype[];
  } | null;
}

/** What a later version is compared with: the transform of each column, its mean and SD, and the centres. */
export interface KeptModel {
  columns: string[];
  /** Columns that pass through the logarithm before scaling. */
  log: boolean[];
  mean: number[];
  sd: number[];
  centres: number[][];
  names: string[];
}

export interface ModeComparison {
  /** Headline numbers of the baseline and of this version. */
  metrics: Array<{ id: string; label: string; unit: 'share' | 'stakes' | 'number'; before: number | null; after: number | null }>;
  /** Shares of the baseline's round types: before, then after. */
  rounds: Array<{ name: string; rounds: [number, number]; time: [number, number]; money: [number, number]; news: [number, number] }> | null;
  /** Shares of the baseline's session archetypes: before, then after. */
  archetypes: Array<{ name: string; share: [number, number] }> | null;
  notes: string[];
}

export interface ModeReport {
  name: string;
  type: string;
  /** `settings.gameModes[].volatility` of the manifest. null: it states none. Missing in a report made before version 3. */
  declaredVolatility?: string | null;
  /** Price of a round, stakes. */
  price: number;
  /** Books (rows), and what they are worth as equally weighted rounds (Kish). */
  books: number;
  effectiveBooks: number;
  /** The highest level the books permit: 0 payout, 1 events, 2 belief, 3 sessions. */
  level: 0 | 1 | 2 | 3;
  notes: string[];
  payout: PayoutMetrics;
  events: EventMetrics | null;
  belief: BeliefMetrics | null;
  /** What comes next at each stage, the chains and the mechanics. null below level 2. */
  prospect: ProspectMetrics | null;
  audit: RoundAudit | null;
  sessions: SessionMetrics | null;
  checks: Check[];
  comparison: ModeComparison | null;
  /** The scale and the centres of this version. Keep them: audit the next version with them. */
  model: { rounds: KeptModel | null; sessions: KeptModel | null };
}

/** `pass`, `warn`, `fail`, or `skip`: it does not apply here, or it could not be measured. */
export type Status = 'pass' | 'warn' | 'fail' | 'skip';

/** What a mode is to the player: the healthy ranges differ. `base`: one stake a round. `ante`: a dearer round with a better chance. `buy`: the feature, bought. */
export type ModeKind = 'base' | 'ante' | 'buy';

/** One headline number in one mode. */
export interface CoreValue {
  mode: string;
  kind: ModeKind;
  /** null: the number does not exist in this mode. */
  value: number | null;
  /** The value as a reader expects it: "96.2%", "1 in 161", "39.9×". */
  text: string;
  status: Status;
  /** One line with the numbers behind the status. */
  note: string;
  /** The id of the finding this value makes, when it is outside the built-in range. */
  finding?: string;
}

/** One of the headline numbers, with its explanation: the report shows the four lines where it shows the number. */
export interface CoreNumber {
  id: string;
  label: string;
  /** The question it answers. */
  question: string;
  /** What it means, in one sentence. */
  means: string;
  /** The healthy range for this kind of game, and why. */
  healthy: string;
  /** What the player feels when it is off. */
  feels: string;
  /** The lever in the math that moves it. */
  lever: string;
  /** The healthy range in a few words, for a table: "25% to 60%". */
  range: string;
  values: CoreValue[];
}

/** One line of the coverage checklist: a part of a complete analysis, checked by the tool itself. */
export interface CoverageItem {
  id: string;
  label: string;
  status: Status;
  /** One line: what was checked, with the numbers. */
  reason: string;
}

/** One thing to fix: the same finding in several modes is one entry. */
export interface Fix {
  /** The id of the finding (or of the group of findings) behind it. */
  id: string;
  severity: 'error' | 'warn';
  /** The modes it is found in. Empty: the whole game. */
  modes: string[];
  wrong: string;
  feels: string;
  change: string;
}

/** The first screen of a report: the verdict, what to fix, the headline numbers, the coverage checklist. */
export interface Overview {
  verdict: {
    /** `fail`: the math or the data is wrong. `warn`: valid, with things to fix. `pass`: nothing to fix. */
    status: 'fail' | 'warn' | 'pass';
    title: string;
    summary: string;
    /** What each mode feels like, in a few words taken from its headline numbers. */
    profile: Array<{ mode: string; kind: ModeKind; text: string }>;
  };
  fixes: Fix[];
  core: CoreNumber[];
  coverage: CoverageItem[];
}

/** The result of `math validate` on the same folder: the Hub's upload checks, and the rows of Artube's TRC it can prove. */
export interface ContractResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** The TRC rows (`rtp-range`, `feature-buy`, `rules-inputs`) as the validator found them. Missing: those coverage lines are skipped. */
  trc?: TrcCheck[];
}

export interface AnalysisReport {
  /** `REPORT_VERSION` for a report of this version of the tool. A saved report of an older version is still a baseline (`BASELINE_VERSIONS`). */
  version: number;
  generator: string;
  /** `settings.config.title`. */
  title: string | null;
  betCredit: number;
  /** The settings the numbers were made with. */
  settings: {
    seed: number;
    k: number;
    sessions: number;
    bankroll: number;
    sessionMinutes: number;
    /** `cascade` is missing in a report made before cascades had a time. */
    timing: Required<Omit<TimingModel, 'cascade'>> & Pick<TimingModel, 'cascade'>;
    reader: string;
    facts: string[];
    tiers: number[];
    dudThreshold: number;
    minGroupBooks: number;
    /** The limits the feel rules used: the defaults with `AnalyzeOptions.feel` over them. Missing in a report made before the feel rules. */
    feel?: Required<NonNullable<AnalyzeOptions['feel']>>;
  };
  modes: ModeReport[];
  issues: Issue[];
  /** The verdict, what to fix, the headline numbers and the coverage checklist. Missing in a report made before version 3: the views then build it from the modes. */
  overview?: Overview;
  /** Every mode the manifest declares, analysed or not. Missing in a report made before version 3. */
  manifestModes?: string[];
  /** What the numbers do not measure. The series asks every report to repeat this. */
  limits: string[];
}

/** Seconds of a round: the session model of the series (Part 9). Replace with the values of your game. */
export interface TimingModel {
  /** One spin. Default 2.5. */
  spin?: number;
  /** One respin. Default 2.5. */
  respin?: number;
  /** The start of a feature. Default 6. */
  featureStart?: number;
  /** One free spin. Default 2.5. */
  freeSpin?: number;
  /** One cascade refill: a step of the mechanic `cascade`, in the base game or in a free spin. Default 1.5 (this tool's own value: the series times no cascade). */
  cascade?: number;
}

/** A limit on one number (the ids are in `docs/ANALYZER.md`). A value outside it is a `warn`. A limit on a headline number replaces its built-in healthy range. */
export interface Target {
  min?: number;
  max?: number;
}

export interface AnalyzeOptions extends ArtubeReaderOptions {
  /** Modes to analyze. Default: all. */
  modes?: string[];
  /** Round clusters. Default 10, clamped to the data. */
  k?: number;
  /** Sessions to simulate for each mode. Default 10,000 (the series uses 30,000). 0: no session level. */
  sessions?: number;
  /** Seed of every random draw. Default 1. */
  seed?: number;
  /** A reader for a game with other events. Default: `artubeBookReader(settings.config, options)`. */
  reader?: BookReader;
  timing?: TimingModel;
  /** Bankroll of a session, stakes. Default 100. */
  bankroll?: number;
  /** Clock of a session, minutes. Default 30. */
  sessionMinutes?: number;
  /** Archetype counts to try. Default [3, 7]. */
  archetypeK?: [number, number];
  /** Lower limits of the win tiers, × price. Default [1, 2, 5, 20, 100, 1000]. */
  tiers?: number[];
  /** A feature that pays less than this many stakes is a dud. Default 10. */
  dudThreshold?: number;
  /** Accepted RTP error of the convergence length. Default 0.01. */
  rtpError?: number;
  /** Books a belief group needs before the report trusts its mean. Default 20. */
  minGroupBooks?: number;
  /**
   * Pass limits of the two belief laws. The series gives none ("print the error with the result").
   * `law1`: largest mean news of a step, as a share of the start value (default 0.02).
   * `law2`: |released − Var(X)| ÷ Var(X) (default 0.05).
   */
  lawTolerance?: { law1?: number; law2?: number };
  /** Clustering: starts (default 5 for rounds, 10 for sessions), passes (2), batch size, first step. */
  cluster?: { starts?: number; sessionStarts?: number; passes?: number; batchSize?: number; step?: number; near?: number; minShare?: number; silhouetteSample?: number; lloydMaxRows?: number };
  /** Far books to list (the count is always 0.1% of the books, at least 1). Default 20. */
  farBooksListed?: number;
  /** Your own limits on the headline numbers: the series' "a target is a set of limits on these numbers". Key: `<metric>` for every mode or `<mode>.<metric>`. */
  targets?: Record<string, Target>;
  /** The report of the previous version (or the artifact's own earlier report): its centres and scale are kept, and the new books are assigned to them. */
  baseline?: AnalysisReport;
  /** The result of `validateArtifact` on the same set, for the first line of the coverage checklist. The CLI fills it. Without it that line is skipped. */
  contract?: ContractResult;
  /**
   * Limits of the feel rules (see `docs/guides/FEEL.md`). Defaults in brackets.
   * `explosiveTopShare` [0.6] and `reliableDelivers` [0.6] sort a stage, a chain or a mechanic;
   * `deadSteps` [0.15], `oneJump` [0.7], `evenness` [0.35], `cliff` [0.6], `chainNextLow` [0.1],
   * `chainNextHigh` [0.97], `spoiler` [0.9], `hopeTime` [0.01] and `dreamCloses` [0.4] are the
   * values past which a rule reports.
   */
  feel?: Partial<Record<'explosiveTopShare' | 'reliableDelivers' | 'deadSteps' | 'oneJump' | 'evenness' | 'cliff' | 'chainNextLow' | 'chainNextHigh' | 'spoiler' | 'hopeTime' | 'dreamCloses', number>>;
  /** Progress lines for a long run. */
  onProgress?: (message: string) => void;
}
