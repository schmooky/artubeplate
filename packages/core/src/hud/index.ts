// `@artubeplate/core/hud`: the bar painted with pixi-silk. `createArtubeGame` mounts it by
// default when the kit owns the Pixi stage; a game reaches for this entry to theme it, to put a
// custom painter or a Spine skin on a control, or to mount it on a stage of its own.
// A bar of the game's own (`bar: 'own'`): the blocks, their layout, and what turns the stock bar
// off (docs/LAYOUT.md).

export * from './css';
export * from './icons';
export * from './mirror';
export * from './paint';
export * from './silk-hud';
export * from './bridge';
export * from './bar-buttons';
export * from './blocks';
export * from './block-layout';
export * from './own-bar';
export type { HudButtonSkin, HudButtonState } from '../spine/types';
