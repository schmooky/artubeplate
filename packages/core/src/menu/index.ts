// `@artubeplate/core/menu`: the game's menu on its own canvas, drawn with pixi-silk.
//
// Settings, paytable and rules as a full-screen panel (phone) or a sheet (desktop) on the kit's
// stage, with pixi-silk's text engine under it: rich text, right-to-left scripts, shaping. The
// game behind it is frozen into one picture while it is open, and a hidden HTML dialog mirrors
// it for screen readers and keyboards. See docs/MENU.md.
//
//   mountSilkMenu(stage, hud)      the menu bound to the HUD: its switches, its content, its button
//   createSilkMenu(stage, options) the menu alone, fed with sections of your own
//   freezeGame(stage, options)     the freeze alone, for any modal
//
// Its own entry so that a game on the HTML menu ships none of it. It imports pixi.js and
// pixi-silk; of open-slot-ui only types.

export { createSilkMenu, type SilkMenu, type SilkMenuOptions, type SilkMenuStage } from './menu';
export { mountSilkMenu, silkMenuCss, MENU_ATTR, MENU_OPEN_ATTR, type MountedSilkMenu, type MountSilkMenuOptions, type SilkMenuHud, type SilkMenuUi } from './bind';
export { keyboardless, KEYBOARDLESS_QUERY, type HudChannel } from './keyboard';
export { freezeGame, prefersReducedMotion, type FreezeHandle, type FreezeOptions, type FreezeStage } from './freeze';

export {
  bindingOf,
  blockText,
  controlId,
  controlsOf,
  flagOf,
  hasMarkup,
  menuDir,
  menuValue,
  plainText,
  resolveDir,
  rich,
  strongDir,
  type ActionBlock,
  type CalloutBlock,
  type ChoiceBlock,
  type CustomBlock,
  type DividerBlock,
  type GroupBlock,
  type HeadingBlock,
  type ImageBlock,
  type ListBlock,
  type MenuAlign,
  type MenuBinding,
  type MenuBlock,
  type MenuChoiceOption,
  type MenuControlBlock,
  type MenuCustomContext,
  type MenuDir,
  type MenuDirOption,
  type MenuFlag,
  type MenuGlyph,
  type MenuGlyphPath,
  type MenuIcon,
  type MenuIconPainter,
  type MenuImageSource,
  type MenuReadable,
  type MenuSection,
  type MenuSignalLike,
  type MenuSpan,
  type MenuTableRow,
  type MenuText,
  type MenuValue,
  type ParagraphBlock,
  type SliderBlock,
  type SpacerBlock,
  type TableBlock,
  type ToggleBlock,
} from './model';

export { DEFAULT_MENU_THEME, mixColor, parseHexColor, resolveMenuTheme, type MenuTheme, type MenuThemeInput } from './theme';
export { MENU_GLYPHS, drawMenuIcon } from './icons';
export { blocksFromSpec, factVars, modeStats, specText, type SpecContext } from './from-spec';

// The pieces, for a skin that wants the default look inside its own, and for tests.
export { paintPanel, paintSlider, paintToggle, paintText, createSilkMeasure, type ChromeState, type ControlState, type MenuSkin, type PartState } from './paint';
export {
  chunkInView,
  chunkPage,
  fitLine,
  hitPage,
  isPhone,
  layoutFrame,
  layoutPage,
  layoutTabs,
  sliderAt,
  type ControlBox,
  type DrawOp,
  type FrameInput,
  type MenuFrame,
  type MenuHit,
  type MenuInsets,
  type MenuMeasure,
  type MenuMode,
  type MenuNav,
  type MenuPage,
  type MenuRect,
  type PageChunk,
  type PageInput,
  type TabBox,
  type TextSpec,
} from './layout';
export { layoutRich, type RichLayout, type RichRun } from './richtext';
export { MenuScroller, rubberBand } from './scroll';
export { createMenuA11y, type MenuA11y, type MenuA11yEvents, type MenuA11yOptions, type MenuFocus } from './a11y';
export { createMenuView, type MenuInput, type MenuScene, type MenuViewLike, type MenuViewOptions } from './view';
