// @artubeplate/core/analyze: the math analyzer. Is a math set sound, what will it feel like, and
// what should change. It reads a loaded artifact (weights + books) and answers with one verdict,
// a list of things to fix, nine headline numbers that each explain themselves, and a coverage
// checklist (docs/ANALYZER.md). Behind them it measures the payout, the events, belief, the
// round stage by stage, the types of round and the sessions, with the method of the Ludomancy
// series. The library has no DOM and no Node API: it runs in a browser, a worker or Node.
// `artubeplate math analyze <dir>` is the command-line shell over it.

export { analyzeMath, LIMITS, DEFAULT_SESSIONS } from './analyze';
export { renderReportHtml } from './html';
export { renderSummary, hasIssueAtLeast, type SummaryPaint, type SummaryOptions } from './summary';
export { buildIssues, baseMode, feelOfIssue, FEEL } from './issues';
// The first screen: the headline numbers, the coverage checklist, the verdict and what to fix.
export { coreNumbers, coreSpec, modeKind, volatilityClass, costOfFeature, worstStatus, CORE_IDS, CORE_RANGES, VOLATILITY_CLASSES, type CoreId } from './core';
export { coverageOf, coverageComplete, contractFrom, COVERAGE_IDS, type CoverageId, type CoverageInput } from './coverage';
export { buildOverview, overviewOf, fixesOf } from './overview';
export { feelIssues, feelLimits, feelOf, FEEL_LIMITS, FEEL_RULES, type FeelLimits } from './feel';
export { HEADLINE, ONE_PAGE, headline, headlineSpec, formatValue, type HeadlineSpec } from './headline';

// The clustering, usable on any table of numbers.
export { emeans, lloyd, silhouette, silhouettes, selectK, kmeansPlusPlus, assignToCentres, defaultBatchSize, toMatrix } from './cluster';
export type { ClusterResult, ClusterOptions, EmeansOptions, LloydOptions, SilhouetteOptions, Matrix, Points } from './cluster';
export { fitScale, applyScale, type Scale } from './encode';

// The book reader seam: the one place that knows what a game's events mean.
export { artubeBookReader, defineBookReader, readerSettings, readerOptionsFromJson, eventsOf, bucket, DEFAULT_STEP_EVENTS } from './reader';
export type { BookReader, BookReading, BookStep, BookInfo, RoundFacts, ArtubeReaderOptions, StepEventSpec } from './reader';

// The levels, for a caller that wants one of them without the whole report.
export { payoutMetrics, drySpell, tierEntropy, DEFAULT_TIERS, type PayoutInput } from './level0';
export { buildTable, rowWeights, rowPayouts, defaultMechanic, DEFAULT_TIMING, type BookTable } from './table';
export { eventMetrics, elasticity } from './level1';
export { beliefPass, type BeliefRows, type BeliefOptions } from './belief';
export { prospectPass, chainLink, MAX_LINKS, DREAM_AT, type ProspectOptions } from './prospect';
export { roundAudit, encodeRounds, ROUND_COLUMNS, ROUND_LOG } from './audit';
export { sessionMetrics, simulateSessions, FEEL_COLUMNS, FEEL_UNITS, FEEL_LOG, type SessionRun } from './sessions';
export { compareMode } from './compare';
export { createRng, deriveSeed, LogHistogram } from './stats';

export { REPORT_VERSION, BASELINE_VERSIONS } from './types';
export type {
  AnalysisReport,
  AnalyzeOptions,
  ModeReport,
  Issue,
  Severity,
  Check,
  PayoutMetrics,
  WinTier,
  EventMetrics,
  BeliefMetrics,
  StepNews,
  ProspectMetrics,
  StageProspect,
  ChainProspect,
  ChainLink,
  ChannelProspect,
  MechanicPair,
  RevealCurve,
  Feel,
  RoundAudit,
  ClusterRow,
  RuleRow,
  FarBook,
  SessionMetrics,
  FeelNumber,
  Archetype,
  KeptModel,
  ModeComparison,
  TimingModel,
  Target,
  Status,
  ModeKind,
  CoreNumber,
  CoreValue,
  CoverageItem,
  Fix,
  Overview,
  ContractResult,
} from './types';
