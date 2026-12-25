// @artubeplate/core/scenes: screens and the moves between them, for pixi v8.
//
//   const director = new SceneDirector(app, { speed: () => turbo.speed });
//   director.foreground.addChild(logo);                       // persistent, above every scene
//   director.add(new IntroScene({ cards, extras, logo })).add(new GameScene());
//   await director.go('intro');
//   await intro.done;
//   await director.go('game', { transition: morph() });      // intro.outro, then game.intro
//   await director.play(shader('dissolve'), () => theme('bonus'));
//   await director.play(dim({ alpha: 0.85 }), () => theme('base'));
//
// Scenes are pixi Containers: extend `SceneContainer`, lay out in a design frame, and write the
// choreography in `intro(tl)` / `outro(tl)` with the helpers (`popIn`, `dropIn`, `fadeIn`,
// `fadeOut`, `scaleIn`). Objects that must read the same on every screen (announcers, the win
// box, the logo, the board) go in a `SmartContainer`: per-orientation layout data, design units.
// Controls keep out of a notch with `safeArea()` (./safe-area).
export * from './types';
export * from './smart';
export * from './safe-area';
export * from './SmartContainer';
export * from './SceneContainer';
export * from './director';
export * from './transitions';
export * from './shaders';
export * from './transition-moves';
export * from './transition-cover';
export * from './transition-flat';
export { buildMessage, fitMessage, messageHold, messageTokens, type BuiltMessage, type TransitionInline, type TransitionInlineSource, type TransitionMessage } from './transition-message';
export * from './transition-registry';
export * from './intro';
export * from './intro-card';
export * from './intro-layout';
export * from './intro-motion';
export * from './screens';
export * from './sticker';
export * from './hud-area';
export * from './slam';
