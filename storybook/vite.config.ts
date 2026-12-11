import { defineConfig, type Plugin } from 'vite';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The storybook runs the kit from SOURCE: `@artubeplate/core/<entry>` resolves to
// packages/core/src, so a change to the core shows here at once, with no build of its dist.
const CORE = resolve(__dirname, '../packages/core/src');
const MATH = resolve(__dirname, '../packages/create-artubeplate/template/math');

/** The showcase game's math folder at `/storybook/math/` (next to the story page), in dev and in
 *  the build: the stories that need a mock RGS (the cheats, the analyzer's numbers) play the same
 *  books the showcase ships with. */
function showcaseMath(): Plugin {
  const files = (): string[] => (existsSync(MATH) ? readdirSync(MATH).filter((f) => /\.(json|zst)$/.test(f)) : []);
  return {
    name: 'artubeplate-storybook:math',
    configureServer(server) {
      server.middlewares.use('/storybook/math', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0]!.replace(/^\//, ''));
        if (!files().includes(name)) return next();
        res.setHeader('Content-Type', name.endsWith('.json') ? 'application/json' : 'application/octet-stream');
        res.end(readFileSync(join(MATH, name)));
      });
    },
    generateBundle() {
      for (const name of files()) this.emitFile({ type: 'asset', fileName: `storybook/math/${name}`, source: readFileSync(join(MATH, name)) });
    },
  };
}

export default defineConfig({
  // Served from any folder of any static host (GitHub Pages serves it under /artubeplate/).
  base: './',
  plugins: [showcaseMath()],
  define: { __ARTUBEPLATE_MOCK__: 'true' },
  resolve: {
    alias: [
      { find: /^@artubeplate\/core$/, replacement: join(CORE, 'index.ts') },
      { find: /^@artubeplate\/core\/dev\/isles$/, replacement: join(CORE, 'dev/isles.ts') },
      { find: /^@artubeplate\/core\/pixi$/, replacement: join(CORE, 'pixi/stage.ts') },
      { find: /^@artubeplate\/core\/silk$/, replacement: join(CORE, 'silk/cards.ts') },
      { find: /^@artubeplate\/core\/([a-z-]+)$/, replacement: join(CORE, '$1/index.ts') },
    ],
    dedupe: ['pixi.js', 'gsap', 'pixi-silk', 'pixi-marrow', '@open-slot-ui/core', '@open-slot-ui/dom'],
  },
  server: { port: 5320, strictPort: true, fs: { allow: [resolve(__dirname, '..')] } },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    // The site: the landing page at the root, the storybook's shell under storybook/, the page a
    // story runs in next to it (an iframe of the shell, see src/frame.ts), and frame.html at the
    // root, which sends a link from before the move to its new place.
    rolldownOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        storybook: resolve(__dirname, 'storybook/index.html'),
        frame: resolve(__dirname, 'storybook/frame.html'),
        'old-frame': resolve(__dirname, 'frame.html'),
      },
    },
  },
});
