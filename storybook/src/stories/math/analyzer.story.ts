import { analyzeMath, renderReportHtml, renderSummary, type AnalysisReport } from '@artubeplate/core/analyze';
import { loadArtifact } from '@artubeplate/core/math';
import { story } from '../../story';

export default story({
  id: 'math/analyzer',
  order: 1,
  group: 'Math',
  title: 'The math analyzer',
  summary: 'One command on a math folder: a verdict, what to fix, nine headline numbers that each explain themselves, and a coverage checklist. Run on the showcase math.',
  source: 'packages/core/src/analyze/analyze.ts',
  background: '#050603',
  controls: {
    run: { type: 'action', label: 'Run the analysis' },
    sessions: { type: 'number', value: 2000, min: 0, max: 30000, step: 500, label: 'sessions (0 skips them)' },
    k: { type: 'number', value: 10, min: 2, max: 16, step: 1, label: 'k: kinds of round' },
    seed: { type: 'number', value: 1, min: 1, max: 9999, step: 1, label: 'seed' },
    base: { type: 'boolean', value: false, label: 'The base mode only' },
  },
  docs: `
## What it is

\`math validate\` says whether the platform accepts a math folder. **\`math analyze\` says whether
the game is sound, what it feels like, and what to change**, on one screen:

1. **The verdict**: Sound, Valid needs work, or Not sound, with one line on each mode.
2. **What to fix**: each problem once, with what the player feels and the change to try.
3. **Nine headline numbers**: RTP, money from the feature, hit rate, real win rate, volatility,
   top win, feature frequency, typical feature, sessions that last. Each card says what the
   number means, what is healthy and why, what the player feels when it is off, and the lever.
4. **Coverage**: ten lines the tool fills in itself, so "analysed completely" is a list you can
   see is done.
5. **Details**: every other measurement, folded.

**The stage shows the real report**: the showcase math (served at \`/math/\`) goes through
\`analyzeMath\` in this page, and \`renderReportHtml(report)\` fills the frame. The log has the
terminal summary. The library uses no DOM and no Node API, so it runs here, in a worker, or in
Node.

## How to use it

In a game made from the template:

\`\`\`
artubeplate math analyze math                       # writes math-analysis/report.html and report.json
artubeplate math analyze math --verbose             # every explanation in the terminal
artubeplate math analyze math --baseline ../v1/math # what changed since the last version
artubeplate math analyze math --fail-on error       # for CI: a non-zero exit on an error
\`\`\`

As a library:

\`\`\`ts
import { analyzeMath, renderReportHtml, renderSummary } from '@artubeplate/core/analyze';
import { loadArtifactDir } from '@artubeplate/core/node';      // loadArtifact(url) in a browser

const report = await analyzeMath(await loadArtifactDir('math'), {
  sessions: 30_000,
  targets: { hitRate: { min: 0.25, max: 0.4 } },   // your own healthy range replaces the built-in one
});
report.overview.verdict;    // { status, title, summary, profile }
report.overview.core;       // the nine numbers, each with means, healthy, feels, lever
report.overview.coverage;   // the ten lines, each with pass, warn or fail and a reason
console.log(renderSummary(report));
await writeFile('report.html', renderReportHtml(report));
\`\`\`

| Option | Default | |
| --- | --- | --- |
| \`modes\` | all | Modes to analyze. |
| \`sessions\` | 10,000 | Sessions simulated for each mode; 0 skips them. |
| \`seed\` | 1 | Same seed, same folder: the same report, byte for byte. |
| \`bankroll\`, \`sessionMinutes\` | 100, 30 | The session that is simulated. |
| \`targets\` | none | Your own healthy ranges. |
| \`contract\` | none | The result of \`validateArtifact\`, for the first coverage line. The command passes it. |
| \`reader\` | the Artube book reader | The one place that knows what a game's events mean. |

## Gotchas

- **The healthy ranges are this tool's own**, for a slot with one main feature. A game that is
  meant to sit outside one sets its own with \`targets\`.
- A **small set** (a few hundred books) gives exact payout numbers and a sketch of the rest. The
  coverage line "Enough books to trust the step by step numbers" says so.
- A non-slot game, or a slot with unusual events, needs **its own reader**
  (\`defineBookReader\`). The default looks for scatters, a feature trigger and free spins.
- Times come from a timing model (2.5 s a spin, 6 s a feature start). Pass your game's real
  timing, or read the session numbers as relative.
- One million books take about 8 s in Node. In a browser tab, run it in a worker.
- This page does not run \`math validate\`, so the first coverage line is skipped here. The
  command runs it for you.
`,
  async mount(ctx) {
    const frame = document.createElement('iframe');
    frame.title = 'Math analysis report';
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#050603';
    const status = document.createElement('div');
    status.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;font:600 16px Montserrat,system-ui,sans-serif;color:#f3f6e8;text-align:center;padding:24px';
    ctx.host.append(frame, status);

    const artifact = loadArtifact(ctx.mathUrl);
    let token = 0;
    let report: AnalysisReport | null = null;
    ctx.expose('report', () => report);

    const run = async (): Promise<void> => {
      const mine = ++token;
      const v = ctx.values;
      status.style.display = 'grid';
      status.textContent = 'Loading the showcase math…';
      try {
        const art = await artifact;
        if (mine !== token) return;
        const modes = v.base ? [art.gameModes[0]!.id] : undefined;
        status.textContent = 'Analyzing…';
        const began = performance.now();
        const next = await analyzeMath(art, {
          sessions: Number(v.sessions),
          k: Number(v.k),
          seed: Number(v.seed),
          ...(modes ? { modes } : {}),
          onProgress: (line) => {
            if (mine === token) status.textContent = `Analyzing… ${line}`;
          },
        });
        if (mine !== token) return;
        report = next;
        const ms = performance.now() - began;
        frame.srcdoc = renderReportHtml(next);
        status.style.display = 'none';
        ctx.log(`analyzeMath: ${next.modes.length} mode(s), ${next.overview?.verdict.title ?? 'no verdict'}, ${(ms / 1000).toFixed(2)} s in this tab`);
        for (const line of renderSummary(next).split('\n')) if (line.trim()) ctx.log(line);
      } catch (e) {
        if (mine !== token) return;
        status.textContent = `The analysis failed: ${e instanceof Error ? e.message : String(e)}`;
        ctx.log(status.textContent);
      }
    };
    void run();
    ctx.onControl((name) => {
      if (name === 'run') void run();
    });
    return () => {
      token++;
      frame.remove();
      status.remove();
    };
  },
});
