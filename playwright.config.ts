import { defineConfig, devices } from '@playwright/test';
import { gpuArgs } from './packages/core/src/testing/playwright/gpu';

// End-to-end tests of the showcase game on the local mock RGS (which plays the template's real
// math folder). They drive the real HUD and the real round loop: no backend needed.
// `E2E_PORT` moves the dev server, so two checkouts (git worktrees) can run their tests at once:
// with one port, the second run would reuse the first one's server and test the wrong code.
const PORT = Number(process.env.E2E_PORT) || 5311;

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    // The machine's GPU where it has one: headless Chromium otherwise draws WebGL in software, and
    // the showcase then takes 11 to 19 s to load instead of 2 (ARTUBEPLATE_GPU=software forces it).
    // The TRC report of a run says which renderer it got.
    launchOptions: { args: gpuArgs() },
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command: `pnpm --filter artubeplate-showcase exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // With E2E_PORT the server must be this run's own: a server someone else left on that port is
    // another checkout, and the tests would run against it. E2E_REUSE=1 says the server on that
    // port is this checkout's (the one you have the game open on): Vite allows one dev server a
    // folder, so a second one cannot start next to it.
    reuseExistingServer: !process.env.E2E_PORT || process.env.E2E_REUSE === '1',
    timeout: 60_000,
  },
});
