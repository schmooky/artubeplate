// The board's sounds, played as the reels move: the spin bed, a thunk a reel, a chime when a
// scatter lands. The cues are the files in raw-assets/audio{m}/ (the folder is the bus).

import type { ReelSet } from 'pixi-reels';
import type { AudioLoop, AudioPort } from '@artubeplate/core';

export function wireBoardAudio(reels: ReelSet, audio: AudioPort | null, scatterId: string): void {
  if (!audio) return;
  let spinLoop: AudioLoop | null = null;
  let lastStop = 0;
  reels.events.on('spin:start', () => {
    spinLoop?.stop({ fade: 0.05 });
    spinLoop = audio.loop?.('spin-loop', { bus: 'reels', volume: 0.5, fadeIn: 0.08 }) ?? null;
  });
  const quiet = (): void => {
    spinLoop?.stop({ fade: 0.12 });
    spinLoop = null;
  };
  reels.events.on('spin:allLanded', quiet);
  reels.events.on('spin:aborted', quiet);
  reels.events.on('spin:reelLanded', (_reel: number, symbols: string[]) => {
    // A press lands every reel in one tick: one thunk, not five stacked.
    const now = performance.now();
    if (now - lastStop > 45) audio.play('reel-stop', { bus: 'reels' });
    lastStop = now;
    if (scatterId && symbols.includes(scatterId)) audio.play('scatter', { bus: 'symbols' });
  });
}
