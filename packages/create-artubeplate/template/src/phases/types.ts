// What every stage of a round is handed: the core's phase context, with this game's model and scene.

import type { PhaseContext } from '@artubeplate/core';
import type { SpinModel } from '../game/model';
import type { Scene } from '../scene/Scene';

export type Ctx = PhaseContext<SpinModel, Scene, unknown>;

/** A book amount (in bets) as money on screen. The client multiplies and formats; it never decides. */
export const money = (ctx: Ctx, bets: number): string => ctx.hud.format(bets * (ctx.round?.bet ?? 0));

/**
 * The round's win so far, as money for the counters: the book's amount, and never more than the
 * platform credited for the whole round. In a round cut at a cap the book's last win runs past it.
 */
export const running = (ctx: Ctx, bets: number): number => Math.min(bets * (ctx.round?.bet ?? 0), ctx.round?.totalWin ?? Infinity);

/** Nobody is there to tap: autoplay, an operator's free rounds, a round watched again after a reload. */
export const unattended = (ctx: Ctx): boolean => ctx.turbo.autoplay || !!ctx.round?.replay || !!ctx.round?.freeRound;
