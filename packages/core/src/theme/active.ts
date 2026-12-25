// The theme the running game was given (`createArtubeGame({ theme })`). The parts of the kit a
// game makes itself (the intro, the announcers, the loading screen on the canvas) read their
// defaults from here, so they follow the theme without being handed it. Null until a game sets
// one: every default is then the kit's own.

import type { CompiledTheme } from './types';

let current: CompiledTheme | null = null;

/** Make `theme` the default look of everything made afterwards, or null for the kit's own. */
export function setActiveTheme(theme: CompiledTheme | null): void {
  current = theme;
}

export function activeTheme(): CompiledTheme | null {
  return current;
}
