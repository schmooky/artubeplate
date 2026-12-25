// Says what draws WebGL in the test browser, and fails when it is a software renderer.
// The browser tests read timings: in software the game runs many times slower, a run takes hours
// and the timing checks fail. CI runs this first, so a machine with no GPU stops in seconds.
//   node tools/gpu-check.mjs            fails on software
//   node tools/gpu-check.mjs --report   only prints
import { chromium } from '@playwright/test';
import { gpuArgs, isSoftwareRenderer } from '../packages/core/src/testing/playwright/gpu.ts';

const browser = await chromium.launch({ args: gpuArgs() });
const page = await browser.newPage();
const renderer = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
});
await browser.close();

const software = isSoftwareRenderer(renderer);
console.log(`WebGL renderer: ${renderer ?? 'none'} (${software ? 'software' : 'GPU'})`);
if (software && !process.argv.includes('--report')) {
  console.error('The browser tests need a GPU. On this machine they would take hours and fail on timing.');
  process.exit(1);
}
