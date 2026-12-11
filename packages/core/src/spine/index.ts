// @artubeplate/core/spine: Spine skeletons in a game, on pixi-marrow (pixi v8).
//
//   const spine = await loadSpine({ skeleton: 'spin.skel', atlas: 'spin.atlas', ticker: app.ticker });
//   const spin = new SpineButton(spine, {
//     size: { width: 220, height: 220 },
//     hitArea: 'circle',
//     states: { idle: 'idle', hover: 'hover', pressed: 'pressed', 'stop.idle': 'stop_idle' },
//     transitions: { '*>pressed': 'press_down', 'play.*>stop.*': 'play_to_stop' },
//     onPress: () => game.spin(),
//   });
//   spin.mode = 'stop';                       // the other face of the same skeleton
//   const skin = spineButtonSkin(spin);       // or hand it to the HUD, which then owns the input
//
// pixi-marrow is an optional peer, and this is the only entry that imports it: a game without
// Spine never loads the runtime. See docs/SPINE.md for how to export a button skeleton.
export * from './types';
export * from './button';
export * from './hud-skin';
export * from './load';
