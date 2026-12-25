// Types of the virtual modules the artubeplate Vite plugin serves. Reference this file from the
// game's `src/vite-env.d.ts`:
//
//   /// <reference types="@artubeplate/core/client" />

/** The studio theme, compiled from `artubeplate.theme.json`: pass it to `createArtubeGame({ theme })`. */
declare module 'artubeplate:theme' {
  import type { CompiledTheme } from '@artubeplate/core/theme';
  const theme: CompiledTheme;
  export default theme;
}
