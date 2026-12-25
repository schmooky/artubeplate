// Which graphics a test browser renders with.
//
// Headless Chromium draws WebGL in software unless it is told otherwise. A game on pixi then takes
// many times longer to its first idle (measured on the showcase: 11 to 19 s in software, 1.5 to 3 s
// on a real GPU) with single gaps of several seconds between frames, and every timing a test reads
// is the software renderer's, not the game's. So the tests ask for the machine's GPU where there is
// one and fall back to software where there is not; the run says which it got.
//
// This file imports nothing, so a playwright.config.ts can import it by path.

/**
 * Chromium launch arguments for a test run: the ANGLE backend of this platform's GPU, with the
 * software renderer left available as the fallback. `ARTUBEPLATE_GPU=software` (or `mode`) forces
 * software, to reproduce what a machine with no GPU sees.
 *
 *   use: { launchOptions: { args: gpuArgs() } }
 */
export function gpuArgs(mode: string | undefined = process.env.ARTUBEPLATE_GPU): string[] {
  if (mode === 'software' || mode === '0' || mode === 'off') return ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  // Metal on macOS, Direct3D 11 on Windows, the system's OpenGL elsewhere. Chromium falls back to
  // SwiftShader by itself when the backend cannot start; `--enable-unsafe-swiftshader` keeps that
  // fallback allowed for WebGL.
  const backend = process.platform === 'darwin' ? 'metal' : process.platform === 'win32' ? 'd3d11' : 'gl';
  return [`--use-angle=${backend}`, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
}

/** Whether a WebGL renderer string (`UNMASKED_RENDERER_WEBGL`) names a software renderer. */
export function isSoftwareRenderer(renderer: string | null | undefined): boolean {
  return !renderer || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
}
