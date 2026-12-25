// @artubeplate/core: the batteries-included Artube RGS game core.
//
//   createArtubeGame({ config, interpretBook, mountView, phases })  → a whole compliant game
//
// The building blocks are exported too (and at their subpaths): /rgs (transport + mock),
// /math (the artifact rules), /rules (the slot client contract + rules builder), /audio, /testing,
// /vite (the dev plugin) and /node (the math tooling behind the `artubeplate` CLI).
export * from './rgs/index';
export * from './engine/index';
export * from './stores/index';
export * from './currency/index';
export * from './game/index';
export { artubeplateSkinCss } from './skin/index';
// The languages: docs/LANGUAGES.md
export { KIT_LANGUAGES, EN, ENGLISH, createCopy, loadCopy, loadKitMessages, kitMessages, currentCopy, setCurrentCopy, copyFor, primaryLanguage, say, sayDefault, upper, type Copy, type Dictionary, type KitLanguage, type LoadCopyOptions, type MessageKey, type Messages, type MessageVars } from './i18n/index';
export { mathKey, mathTexts } from './i18n/math';
export { languageGaps, languageGapsNote, loadKitLanguages, type LanguageGap, type LanguageGapsInput } from './i18n/check';
// The studio theme: docs/THEME.md. The compiler is at /theme.
export { activeTheme, setActiveTheme } from './theme/active';
export type { CompiledTheme, StudioTheme, ThemeIssue } from './theme/types';
