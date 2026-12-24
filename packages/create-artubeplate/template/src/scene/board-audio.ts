// The board's sounds, played as the reels move: the spin bed, a thunk per reel, a chime when a
// scatter lands, the tension bed under a tease, a thud as a refill lands. The cues are the files
// in raw-assets/audio{m}/ (the folder is the bus).

import type { ReelSet } from 'pixi-reels';
import type { AudioLoop, AudioPort } from '@artubeplate/core';

export function wireBoardAudio(reels: ReelSet, audio: AudioPort | null, scatterId: string): void {
  if (!audio) return;
  let spinLoop: AudioLoop | null = null;
  let teaseLoop: AudioLoop | null = null;
  let lastStop = 0;
  let lastDrop = 0;
  reels.events.on('spin:start', () => {
    // A refill is a spin to the engine too: only the reel spin gets the bed.
    if (reels.spinMode !== 'standard') return;
    spinLoop?.stop({ fade: 0.05 });
    spinLoop = audio.loop?.('spin-loop', { bus: 'reels', volume: 0.5, fadeIn: 0.08 }) ?? null;
  });
  const quiet = (): void => {
    spinLoop?.stop({ fade: 0.12 });
    spinLoop = null;
    teaseLoop?.stop({ fade: 0.2 });
    teaseLoop = null;
  };
  reels.events.on('spin:allLanded', quiet);
  reels.events.on('spin:aborted', quiet);
  reels.events.on('anticipation:reel', () => {
    teaseLoop ??= audio.loop?.('anticipation', { bus: 'anticipation', fadeIn: 0.15 }) ?? null;
  });
  reels.events.on('spin:reelLanded', (_reel: number, symbols: string[]) => {
    if (reels.spinMode !== 'standard') return;
    // A slam lands every reel in one tick: one thunk, not six stacked.
    const now = performance.now();
    if (now - lastStop > 45) audio.play('reel-stop', { bus: 'reels' });
    lastStop = now;
    if (symbols.includes(scatterId)) audio.play('scatter', { bus: 'symbols' });
  });
  reels.events.on('cascade:dropIn:end', () => {
    const now = performance.now();
    if (now - lastDrop > 60) audio.play('reel-stop', { bus: 'reels', volume: 0.55, pitch: 1.25 });
    lastDrop = now;
  });
}
