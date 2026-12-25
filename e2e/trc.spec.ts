import { conformance, test } from '@artubeplate/core/testing/playwright';
import { SHOWCASE } from './helpers';

// The kit's conformance suites on the showcase: money, session and reconnect, autoplay, skips,
// the menu and the rules, a phone, and at the end the 68 rows of Artube's checklist with what
// this run found for each (test-results/trc/report.txt). The file is named so that it runs last:
// the report then also has the timeline audits of every other spec.
//
// `known` are rows the kit does not meet yet, each with where it is being fixed. Their checks are
// expected to fail: the day one passes, this run says so and the line goes.

test.use({ artube: { url: SHOWCASE } });

conformance({
  root: 'packages/create-artubeplate/template',
  headless: 'packages/core/node_modules/.artubeplate/trc-headless.json',
  known: {
    5: 'the template ships no 56x56 PNG thumbnail yet (v4/trc-fixes)',
    16: 'the canvas menu offers SPACEBAR TO SPIN on a phone (menu/bind.ts; v4/trc-fixes)',
    46: 'the canvas menu offers SPACEBAR TO SPIN on a phone (menu/bind.ts; v4/trc-fixes)',
    52: 'the default bar has no sound button, only a row in the menu (v4/trc-fixes)',
    54: 'the default bar has no speed button, only rows in the menu (v4/trc-fixes)',
    55: 'the default bar has no speed button, only rows in the menu (v4/trc-fixes)',
  },
});
