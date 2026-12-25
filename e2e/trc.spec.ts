import { conformance, test } from '@artubeplate/core/testing/playwright';
import { SHOWCASE } from './helpers';

// The kit's conformance suites on the showcase: money, session and reconnect, autoplay, skips,
// the menu and the rules, a phone, and at the end the 68 rows of Artube's checklist with what
// this run found for each (test-results/trc/report.txt). The file is named so that it runs last:
// the report then also has the timeline audits of every other spec.
//
// The headless rows come from the showcase played without a browser: run
// `pnpm --filter @artubeplate/core exec vitest run tests/showcase/artube-press.test.ts` first.
//
// `known` is for rows the game does not meet yet, each with where it is being fixed: a check
// listed there is expected to fail, and the day it passes this run says so. None today.

test.use({ artube: { url: SHOWCASE } });

conformance({
  root: 'packages/create-artubeplate/template',
  headless: 'packages/core/node_modules/.artubeplate/trc-headless.json',
});
