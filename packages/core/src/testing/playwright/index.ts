// @artubeplate/core/testing/playwright: Playwright fixtures, a game driver and conformance suites
// for a game on the kit, whatever its UI (docs/TESTING.md).
//
//   import { conformance, test } from '@artubeplate/core/testing/playwright';
//   test.use({ artube: { url: '/?intro=0' } });
//   conformance({ root: '.' });
//
// Node only: it imports `@playwright/test`, which the game installs.

export { test, expect, driverFor, recordCheck, recordAudit, recordLoad, trcDir, type ArtubeTestOptions } from './fixtures';
export { GameDriver, BRIDGE, type GameDriverOptions, type GameLoad, type OpenOptions, type FinishOptions, type PageProblem, type PlayedRound, type StateTest, type EventTest } from './driver';
export { runReview, type ReviewOptions, type ReviewResult } from './review';
export { renderReview, lanesSvg, verdict, type ReviewCase, type ReviewData } from '../node/review-page';
export { conformance, moneySuite, sessionSuite, autoplaySuite, skipsSuite, menuSuite, responsiveSuite, trcSuite, buildTrcReport, formatEnvironment, amountIn, type ConformanceOptions, type RunEnvironment } from './suites';
export { gpuArgs, isSoftwareRenderer } from './gpu';
export { staticChecks, pictureSize, THUMBNAILS, type StaticCheckOptions } from '../node/static';
export { TRC, trcReport, formatTrc, trcKey, type TrcReport, type TrcReportRow, type TrcRow, type TrcStatus } from '../trc';
export { auditTimeline, formatAudit, mergeAudits, assertAudit, DEFAULT_RULES, DEFAULT_LIMITS, type AuditReport } from '../audit';
export { roundsOf, formatTimeline, type Timeline, type TimelineEvent, type RoundView } from '../timeline';
export type { TestCase, CaseSelector, CaseTag, CaseScenario } from '../cases';
export type { BridgeState, BridgeControl, BridgeResult, BridgeAction, BridgeMenuSection, BridgeProbe } from '../kit';
