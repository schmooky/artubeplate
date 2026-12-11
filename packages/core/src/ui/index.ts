// @artubeplate/core/ui, in-canvas UI that looks finished out of the box (pixi v8 + GSAP):
// one typography configuration with text ROLES (white, outlined, readable), panels, a backdrop,
// the win box, the line-win label, the big-win banner, the tiered win announcer (BIG → MEGA →
// EPIC, counted up), and web-font loading.
//
//   configureTypography({ fontFamily: 'Montserrat' });
//   await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);
//   const box = new WinBox({ caption: 'Win', format: hud.format });
//   await box.show(12.5);
export * from './typography';
export * from './fonts';
export * from './direction';
export * from './components';
export * from './announcer';
// The announcer stage (veil, show → hold → hide, skip, turbo), the Spine announcer and the
// code-drawn presets (big wins, total win, feature trigger, toasts): see docs/ANNOUNCERS.md.
//
//   const stage = new AnnouncerStage({ viewport: playArea, speed: () => turbo.speed });
//   await stage.announce(tieredBigWin({ amount, x, format }));
//   await stage.announce(spineAnnouncer({ spine, amount: { value: amount, format } }), { veil: true });
export * from './announce-veil';
export * from './announce-tiers';
export * from './announce-stage';
export * from './announce-spine';
export * from './announcers';
