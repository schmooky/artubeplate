// What the announcer stories share: something to announce over (a backdrop and a board of
// symbols, so a veil has a game to dim) and an AnnouncerStage whose hooks write to the log.

import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { GameStage } from '@artubeplate/core/pixi';
import { SmartViewport } from '@artubeplate/core/scenes';
import { AnnouncerStage, drawBackdrop, drawPanel, type AnnouncerStageOptions, type BackdropName } from '@artubeplate/core/ui';
import { GEMS, gemCanvas } from './demo-art';

export interface AnnounceKit {
  /** The kit's announcer stage, on top of the stand-in game. */
  announcer: AnnouncerStage;
  /** The stand-in game's board (in case a story wants to point at it). */
  board: Container;
  money(amount: number): string;
  destroy(): void;
}

export const money = (n: number): string => `€${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function announceKit(stage: GameStage, log: (text: string) => void, options: AnnouncerStageOptions = {}, look: BackdropName = 'emerald'): AnnounceKit {
  const backdrop = new Graphics();
  const board = new Container();
  const plate = new Graphics();
  drawPanel(plate, -30, -30, 5 * 170 + 60, 3 * 170 + 60, 'box');
  board.addChild(plate);
  const textures = GEMS.map(([shape, color]) => Texture.from(gemCanvas(shape, color)));
  for (let reel = 0; reel < 5; reel++) {
    for (let row = 0; row < 3; row++) {
      const s = new Sprite(textures[(reel * 3 + row * 2) % textures.length]!);
      s.anchor.set(0.5);
      s.width = s.height = 140;
      s.position.set(reel * 170 + 85, row * 170 + 85);
      board.addChild(s);
    }
  }
  // The room the announcers are fitted into: the story's stage.
  const viewport = new SmartViewport(() => ({ x: 0, y: 0, width: stage.width, height: stage.height }));
  const announcer = new AnnouncerStage({
    viewport,
    onShow: (a) => log(`onShow: ${a.name ?? 'announcement'}`),
    onTier: (index, name) => log(`onTier: ${index} "${name}"`),
    onSettled: (_a, skipped) => log(`onSettled${skipped ? ' (skipped onto the end state)' : ''}`),
    onHide: () => log('onHide'),
    ...options,
  });
  stage.app.stage.addChild(backdrop, board, announcer);
  const fit = (): void => {
    drawBackdrop(backdrop, stage.width, stage.height, look);
    const s = Math.min((stage.width * 0.86) / 910, (stage.height * 0.8) / 570);
    board.scale.set(s);
    board.position.set((stage.width - 850 * s) / 2, (stage.height - 510 * s) / 2);
    viewport.refresh();
  };
  const off = stage.onResize(fit);
  fit();
  return {
    announcer,
    board,
    money,
    destroy() {
      off();
      announcer.destroy();
      for (const t of textures) t.destroy(true);
    },
  };
}
