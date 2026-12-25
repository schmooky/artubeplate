import { defineConfig, devices } from '@playwright/test';

// End-to-end tests of the showcase game on the local mock RGS (which plays the template's real
// math folder). They drive the real HUD and the real round loop: no backend needed.
// `E2E_PORT` moves the dev server, so two checkouts (git worktrees) can run their tests at once:
// with one port, the second run would reuse the first one's server and test the wrong code.
const PORT = Number(process.env.E2E_PORT) || 5311;
// Headless Chromium on macOS draws in software unless it is told to use the GPU: the game then
// takes 11 to 19 s to boot and the tests time out.
const GPU = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];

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
    launchOptions: { args: GPU },
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command: `pnpm --filter artubeplate-showcase exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
