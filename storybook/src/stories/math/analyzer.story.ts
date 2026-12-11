import { analyzeMath, renderReportHtml, renderSummary, type AnalysisReport } from '@artubeplate/core/analyze';
import { loadArtifact } from '@artubeplate/core/math';
import { story } from '../../story';

export default story({
  id: 'math/analyzer',
  order: 1,
  group: 'Math',
  title: 'The math analyzer',
  summary: 'What a math set feels like to a player, step by step: where the money lands, what the screen promises next, the types of round, how long the money lasts. Run here on the showcase math.',
  source: 'packages/core/src/analyze/analyze.ts',
  background: '#0b0e13',
  controls: {
    run: { type: 'action', label: 'Run the analysis' },
    sessions: { type: 'number', value: 2000, min: 0, max: 30000, step: 500, label: 'sessions (0 skips level 3)' },
    k: { type: 'number', value: 10, min: 2, max: 16, step: 1, label: 'k: types of round' },
    seed: { type: 'number', value: 1, min: 1, max: 9999, step: 1, label: 'seed' },
    base: { type: 'boolean', value: false, label: 'The base mode only' },
  },
  docs: `
## What it is

\`math validate\` says whether the platform accepts a math folder. **\`math analyze\` says what the
game in it does to a player**, and for each problem prints the number that shows it and the
knob to try.

It climbs a ladder; each level needs more data than the one before:

| Level | Reads | Gives |
| --- | --- | --- |
| 0, the payout | the weights table | RTP, volatility, win tiers, wins below the price, dry spells |
| 1, the events | the books | trigger rate, the feature's share, teases, duds, the wait |
| 2, belief | the books, step by step | travel, letdown, delight; where the variance is released |
| Round audit | level 2, per book | the types of round (clusters), rules, far books |
| 3, sessions | a simulation | how long the money lasts, the typical sessions (archetypes) |

**The stage shows the real report**: the story loads the showcase game's math
(served at \`/math/\`), runs \`analyzeMath\` in this page and puts \`renderReportHtml(report)\`
in a frame. The log has the console summary. The library has no DOM and no Node API, so it
runs here, in a worker, or in Node.

## How to use it

On the command line, in a game made from the template:

\`\`\`
artubeplate math analyze math                       # writes math-analysis/report.html and report.json
artubeplate math analyze math --mode base --sessions 30000
artubeplate math analyze math --baseline ../v1/math # what changed since the last version
artubeplate math analyze math --fail-on error       # for CI: a non-zero exit on a finding
\`\`\`

As a library:

\`\`\`ts
import { analyzeMath, renderReportHtml, renderSummary } from '@artubeplate/core/analyze';
import { loadArtifactDir } from '@artubeplate/core/node';      // loadArtifact(url) in a browser

const report = await analyzeMath(await loadArtifactDir('math'), {
  sessions: 30_000,
  targets: { ldwRate: { max: 0.3 } },          // your own limits become findings
});
console.log(renderSummary(report));
await writeFile('report.html', renderReportHtml(report));
\`\`\`

| Option | Default | |
| --- | --- | --- |
| \`modes\` | all | Modes to analyze. |
| \`k\` | 10 | Types of round to look for (one per 5 books at most). |
| \`sessions\` | 10,000 | Sessions simulated per mode; 0 skips level 3. |
| \`seed\` | 1 | Same seed, same folder: the same report, byte for byte. |
| \`bankroll\`, \`sessionMinutes\` | 100, 30 | The session that is simulated. |
| \`targets\` | none | Limits of your own. |
| \`reader\` | the Artube book reader | The one place that knows what a game's events mean. |

## Gotchas

- **Findings are prompts, not verdicts.** There are no "healthy" values for most numbers; the
  only built-in thresholds are a few laws of the method and your own targets.
- A **small set** (one book per payout, a few hundred books) supports level 0 fully and the rest
  only partly. The report says which numbers it does not trust.
- A non-slot game, or a slot with unusual events, needs a **reader of its own**
  (\`defineBookReader\`): the default one looks for scatters, a feature trigger and free spins.
- Times (the wait, minutes of play) come from a timing model (2.5 s a spin, 6 s a feature
  start). Give your game's real timing, or read those numbers as relative.
- One million books take about 8 s in Node. In a browser tab, run it in a worker.
`,
  async mount(ctx) {
    const frame = document.createElement('iframe');
    frame.title = 'Math analysis report';
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:#0b0e13';
    const status = document.createElement('div');
    status.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;font:600 16px Montserrat,system-ui,sans-serif;color:#c9d1d9;text-align:center;padding:24px';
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
        ctx.log(`analyzeMath: ${next.modes.length} mode(s), ${next.issues.length} finding(s), ${(ms / 1000).toFixed(2)} s in this tab`);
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
