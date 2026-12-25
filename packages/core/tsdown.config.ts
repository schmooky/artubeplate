import { defineConfig } from 'tsdown';

// @artubeplate/core ships one entry per public subpath: ESM only (the games are all ESM/Vite)
// plus rolled-up .d.ts. tsdown externalizes every dependency + peerDependency, so nothing here
// bundles the peers: the game supplies @open-slot-ui, @artube/loader, zvuk, and pixi.js
// for the `scenes`, `ui`, `fx` and `motion` entries (motion also inlines its
// motion-style.json). The kit's tweener is one shared chunk, so every entry plays on one clock.
//
// Three entries are Node-only and never reach a browser bundle: `vite` (the plugin that serves
// math/ to the mock RGS in dev), `node` (read/write/convert artifact folders) and `cli` (the
// `artubeplate` bin). They share the isomorphic `math` code with the browser mock.
export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      rgs: 'src/rgs/index.ts',
      math: 'src/math/index.ts',
      audio: 'src/audio/index.ts',
      rules: 'src/rules/index.ts',
      scenes: 'src/scenes/index.ts',
      ui: 'src/ui/index.ts',
      fx: 'src/fx/index.ts',
      motion: 'src/motion/index.ts',
      assets: 'src/assets/index.ts',
      testing: 'src/testing/index.ts',
      dev: 'src/dev/index.ts',
      'dev-isles': 'src/dev/isles.ts',
      hud: 'src/hud/index.ts',
      spine: 'src/spine/index.ts',
      pixi: 'src/pixi/stage.ts',
      silk: 'src/silk/cards.ts',
      analyze: 'src/analyze/index.ts',
      menu: 'src/menu/index.ts',
      loader: 'src/loader/index.ts',
      theme: 'src/theme/index.ts',
    },
    format: ['esm'],
    platform: 'browser',
    dts: true,
    sourcemap: true,
    clean: true,
  },
  {
    // `testing-playwright` is `@artubeplate/core/testing/playwright`: the fixtures, the driver and
    // the conformance suites, run by Playwright in Node (it imports the game's `@playwright/test`).
    entry: { vite: 'src/vite.ts', node: 'src/node/index.ts', cli: 'src/cli/index.ts', 'testing-playwright': 'src/testing/playwright/index.ts' },
    format: ['esm'],
    platform: 'node',
    // Plain `.js` like the browser entries (the package is `type: module`), so the exports map
    // and the bin point at one naming scheme.
    fixedExtension: false,
    external: [/^node:/, 'vite', '@playwright/test'],
    dts: true,
    sourcemap: true,
    clean: false,
    // Both builds write into dist/, and tsdown names a shared chunk after the modules in it: a
    // chunk of the same modules gets the same name in both, with different export names, and the
    // build that writes last breaks the other ("artubeBookReader is not a function"). The Node
    // build's chunks carry a prefix, so the two never meet.
    outputOptions: (options) => {
      const names = options.chunkFileNames;
      return { ...options, chunkFileNames: (chunk) => `node-${typeof names === 'function' ? names(chunk) : (names ?? '[name]-[hash].js')}` };
    },
  },
]);
