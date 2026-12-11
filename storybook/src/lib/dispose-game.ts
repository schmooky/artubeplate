// Take a game down. `game.dispose()` lets go of everything in the right order by itself: what
// draws on the stage (the Silk HUD, the menu, the dev isles) first, the stage last. This stays a
// function so that a story has one place to add its own teardown around it.

import type { ArtubeGame } from '@artubeplate/core';

export function disposeGame(game: ArtubeGame): void {
  game.dispose();
}
