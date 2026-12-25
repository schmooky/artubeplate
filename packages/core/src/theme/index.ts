// @artubeplate/core/theme: the studio theme. One file (`artubeplate.theme.json`) holds the
// colours by role, the font, the shape and a few motion numbers. `compileTheme` turns it into one
// part per consumer of the kit, and `createArtubeGame({ theme })` lays those under what the game
// set itself. docs/THEME.md
//
// The compiler here is pure and runs in a browser. Reading the file and the font files is Node's:
// `compileThemeFile` of `@artubeplate/core/node`, which the Vite plugin and the CLI call.

export * from './types';
export * from './compile';
export * from './active';
export { applyThemeVars, layOver, themeWithFont, themedConfig, themedLoader, themedMenu, themedPaint } from './apply';
