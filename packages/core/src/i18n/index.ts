// The languages a game on the kit speaks, and the words of each.
//
// English (./en.ts) is in every build. Each other language is a file of its own behind a dynamic
// import: a session downloads its own language and nothing else, an English session none at all.
//
//   const copy = await loadCopy({ language: 'de-AT', messages: config.messages });
//   copy.t('connection.lost.title')          // "Verbindung verloren"
//
// What a text is made of, lowest first: the bar library's English, the kit's file for the
// language, the game's own `messages[language]`. A key the language lacks reads in English.
//
// A language is shown only when the game claims it (`GameConfig.languages`, default all 27) and
// has words for it: Artube's TRC wants the disclaimer translated in each language a game supports
// (row 48) and English where English is the only one (row 67), so a game never ends its rules in
// a language the rest of it does not speak. docs/LANGUAGES.md

import { directionOf, type TextDir } from '../ui/direction';
import { EN } from './en';

export { EN, type Dictionary, type MessageKey } from './en';

/** The texts of one language, by key. */
export type Messages = Readonly<Record<string, string>>;
/** The values a text's `{{placeholders}}` take. */
export type MessageVars = Readonly<Record<string, string | number>>;

/**
 * The languages the kit ships, by ISO 639-1 code: the bar library's own 18, then eight more of
 * India (Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi in Gurmukhi) and Urdu.
 */
export const KIT_LANGUAGES = ['en', 'es', 'pt', 'de', 'fr', 'ru', 'tr', 'zh', 'ja', 'ar', 'pl', 'ko', 'hi', 'id', 'vi', 'fi', 'it', 'nl', 'bn', 'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa', 'ur'] as const;
export type KitLanguage = (typeof KIT_LANGUAGES)[number];

type Loaded = { default: Messages };
/** One dynamic import a language: the bundler makes each a chunk of its own. */
const LOADERS: Readonly<Record<string, () => Promise<Loaded>>> = {
  es: () => import('./es'),
  pt: () => import('./pt'),
  de: () => import('./de'),
  fr: () => import('./fr'),
  ru: () => import('./ru'),
  tr: () => import('./tr'),
  zh: () => import('./zh'),
  ja: () => import('./ja'),
  ar: () => import('./ar'),
  pl: () => import('./pl'),
  ko: () => import('./ko'),
  hi: () => import('./hi'),
  id: () => import('./id'),
  vi: () => import('./vi'),
  fi: () => import('./fi'),
  it: () => import('./it'),
  nl: () => import('./nl'),
  bn: () => import('./bn'),
  ta: () => import('./ta'),
  te: () => import('./te'),
  mr: () => import('./mr'),
  gu: () => import('./gu'),
  kn: () => import('./kn'),
  ml: () => import('./ml'),
  pa: () => import('./pa'),
  ur: () => import('./ur'),
};

const loaded = new Map<string, Messages>([['en', EN]]);

/** `pt-BR`, `PT_br` and `pt` are all `pt`. An empty code is `en`. */
export function primaryLanguage(code: string | null | undefined): string {
  return (code ?? '').trim().toLowerCase().split(/[-_]/)[0] || 'en';
}

/** Whether the kit ships `language`. */
export function kitHas(language: string): boolean {
  const code = primaryLanguage(language);
  return code === 'en' || code in LOADERS;
}

/** The kit's texts for a language: downloaded on the first call, kept after. Null for a language the kit does not ship. */
export async function loadKitMessages(language: string): Promise<Messages | null> {
  const code = primaryLanguage(language);
  const have = loaded.get(code);
  if (have) return have;
  const load = LOADERS[code];
  if (!load) return null;
  const messages = (await load()).default;
  loaded.set(code, messages);
  return messages;
}

/** The kit's texts for a language if they are in memory (English always is). */
export function kitMessages(language: string): Messages | undefined {
  return loaded.get(primaryLanguage(language));
}

/** `{{name}}` in a text replaced from `vars`. A placeholder with no value stays as written: the bar fills its own later. */
export function fill(template: string, vars?: MessageVars): string {
  if (!vars) return template;
  return template.replace(/\{\{([\w.-]+)\}\}/g, (whole, name: string) => (vars[name] === undefined ? whole : String(vars[name])));
}

/**
 * The language a session is shown in: its own when the game claims it (`languages`, default the
 * kit's 27) and either the kit or the game's `messages` has words for it. Otherwise English, the
 * disclaimer included.
 */
export function shownLanguage(language: string, messages: Record<string, Record<string, string>> = {}, languages?: readonly string[]): string {
  const code = language.trim().toLowerCase();
  const primary = primaryLanguage(code);
  if (primary === 'en') return 'en';
  if (!(languages ?? KIT_LANGUAGES).some((l) => primaryLanguage(l) === primary)) return 'en';
  const own = (key: string): boolean => Object.keys(messages[key] ?? {}).length > 0;
  return kitHas(primary) || own(code) || own(primary) ? primary : 'en';
}

/** Names a math config often gives in English, and the kit's key for each: they need no translation by the game. */
const COMMON_NAMES: Readonly<Record<string, string>> = {
  wild: 'name.wild',
  scatter: 'name.scatter',
  'free spins': 'name.freeSpins',
  'base game': 'name.baseGame',
  'bonus game': 'name.bonusGame',
  bonus: 'name.bonus',
  respin: 'name.respin',
};

/** Scripts that set one sentence after another with no space. */
const NO_SPACE = new Set(['zh', 'ja']);

/** The words of one game in one language. */
export interface Copy {
  /** The language these words are in: the session's when the game speaks it, else `en`. */
  readonly language: string;
  readonly dir: TextDir;
  /** Every text of the language over the English ones: what the bar is given as its dictionary. */
  readonly messages: Messages;
  /** The English texts alone. */
  readonly english: Messages;
  /** The text under `key` with `{{placeholders}}` filled. English where the language lacks the key; the key itself where no one has it. */
  t(key: string, vars?: MessageVars): string;
  /** The language has this key itself (for English: the key exists). */
  has(key: string): boolean;
  /**
   * A text the math's config (or the game's) wrote in English, under its stable key: the game's
   * translation when `messages` has the key, the kit's word for a common name (Wild, Free spins),
   * else `english` as written.
   */
  text(key: string, english: string, vars?: MessageVars): string;
  /** Whether {@link text} would give `english` back for want of a translation. */
  lacks(key: string, english: string): boolean;
  /** Capitals the way the language writes them (Turkish İ); nothing for a script with no case. */
  upper(text: string): string;
  /** Sentences one after another: a space between them, none in Chinese and Japanese. */
  join(sentences: ReadonlyArray<string | false | null | undefined>): string;
  /** "a, b or c". */
  or(items: readonly string[]): string;
  /** "a, b and c". */
  and(items: readonly string[]): string;
}

/**
 * The words for `language` from layers, lowest first. `english` are the English layers (the bar's,
 * the kit's, the game's `messages.en`); `own` the language's (the kit's file, the game's
 * `messages[language]`). With no `own` the copy is English.
 */
export function createCopy(language: string, english: ReadonlyArray<Messages | undefined>, own: ReadonlyArray<Messages | undefined> = []): Copy {
  const code = primaryLanguage(language);
  const en: Record<string, string> = Object.assign({}, ...english.filter(Boolean));
  const mine: Record<string, string> = code === 'en' ? en : Object.assign({}, ...own.filter(Boolean));
  const messages: Record<string, string> = code === 'en' ? en : { ...en, ...mine };
  const t = (key: string, vars?: MessageVars): string => fill(messages[key] ?? key, vars);
  const has = (key: string): boolean => typeof mine[key] === 'string' && mine[key] !== '';
  const common = (english_: string): string | undefined => {
    const key = COMMON_NAMES[english_.trim().toLowerCase()];
    return key && has(key) ? mine[key] : undefined;
  };
  const list = (items: readonly string[], last: string): string => (items.length < 2 ? (items[0] ?? '') : t(last, { head: items.slice(0, -1).join(t('list.sep')), last: items[items.length - 1]! }));
  return {
    language: code,
    dir: directionOf(code),
    messages,
    english: en,
    t,
    has,
    text(key, english_, vars) {
      if (has(key)) return fill(mine[key]!, vars);
      return fill((code === 'en' ? undefined : common(english_)) ?? en[key] ?? english_, vars);
    },
    lacks: (key, english_) => code !== 'en' && !has(key) && common(english_) === undefined,
    upper: (text) => text.toLocaleUpperCase(code),
    join: (sentences) => sentences.filter((s): s is string => !!s).join(NO_SPACE.has(code) ? '' : ' '),
    or: (items) => list(items, 'list.or'),
    and: (items) => list(items, 'list.and'),
  };
}

/** The kit's English, with no game over it. */
export const ENGLISH: Copy = createCopy('en', [EN]);

export interface LoadCopyOptions {
  /** The session's language (`?lng=`). */
  language: string;
  /** The languages the game speaks (`GameConfig.languages`). Default: the kit's 27. */
  languages?: readonly string[];
  /** The game's own texts per language (`GameConfig.messages`). */
  messages?: Record<string, Record<string, string>>;
  /** The game's texts for one language, loaded when a session needs them (`GameConfig.loadMessages`). */
  loadMessages?: (language: string) => Promise<Messages | { default: Messages } | null | undefined> | Messages | null | undefined;
  /** The bar library's English labels: the lowest layer. */
  bar?: Messages;
  /** Texts the game's config gives in English (a counter's caption): they stand in every language until `messages` translates the key. */
  own?: Messages;
}

const moduleDefault = (m: Messages | { default: Messages } | null | undefined): Messages | undefined => {
  if (!m) return undefined;
  const inner = (m as { default?: unknown }).default;
  return inner && typeof inner === 'object' ? (inner as Messages) : (m as Messages);
};

/**
 * The words of a game for a session. The session's language is shown when the game claims it and
 * the kit, the game's `messages` or its `loadMessages` has words for it; the kit's file and the
 * game's own are downloaded and laid over English. A download that fails gives English: a game
 * never shows half a language.
 */
export async function loadCopy(options: LoadCopyOptions): Promise<Copy> {
  const { messages = {}, bar, own } = options;
  const english = [bar, EN, messages.en, own];
  const session = options.language.trim().toLowerCase();
  const code = primaryLanguage(session);
  const claimed = (options.languages ?? KIT_LANGUAGES).some((l) => primaryLanguage(l) === code);
  if (code === 'en' || !claimed) return createCopy('en', english);
  try {
    const [kit, game] = await Promise.all([loadKitMessages(code), Promise.resolve(options.loadMessages?.(code)).then(moduleDefault)]);
    const eager = { ...messages[code], ...(session !== code ? messages[session] : undefined) };
    if (!kit && !game && !Object.keys(eager).length) return createCopy('en', english);
    return createCopy(code, english, [kit ?? undefined, own, game, eager]);
  } catch (e) {
    console.warn(`[artubeplate] the texts for "${code}" could not be loaded: the game shows English`, e);
    return createCopy('en', english);
  }
}

/**
 * The words in memory for `language`, with no download: the running game's when it shows that
 * language, else the kit's own if they were loaded, else English. `buildSlotRules({ language })`
 * reads this, so a game's rules are in the language the game shows.
 */
export function copyFor(language: string | null | undefined): Copy {
  const code = primaryLanguage(language);
  if (code === current.language) return current;
  if (code === 'en') return ENGLISH;
  const kit = loaded.get(code);
  return kit ? createCopy(code, [EN], [kit]) : ENGLISH;
}

let current: Copy = ENGLISH;

/** The words of the running game: `createArtubeGame` sets them once the session's language is known. English before that. */
export function currentCopy(): Copy {
  return current;
}

/** Make `copy` the words every default text of the kit reads (announcer titles, prompts, `label()` capitals). */
export function setCurrentCopy(copy: Copy): void {
  current = copy;
}

/** A text of the running game by key: `say('announce.totalWin')`. */
export function say(key: string, vars?: MessageVars): string {
  return current.t(key, vars);
}

/** `text` in capitals, the way the running game's language writes them. */
export function upper(text: string): string {
  return current.upper(text);
}

/** Scripts whose letters join or stack: spacing them out, as a role's `letterSpacing` does, breaks the words. */
const JOINED =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}]/u;

/** Whether `text` is in a script that must not be letter-spaced. */
export function joinedScript(text: string): boolean {
  return JOINED.test(text);
}

/** The platform's word for a volatility ("medium_high") in `copy`'s language; the word itself with a capital when the kit has none for it. */
export function volatilityWord(copy: Copy, volatility: string): string {
  const key = `vol.${volatility.trim().toLowerCase().replace(/[\s_-]+/g, '_')}`;
  return key in copy.messages ? copy.t(key) : volatility.charAt(0).toUpperCase() + volatility.slice(1).replace(/[_-]+/g, ' ');
}

/** Texts the kit's defaults carry in English (`DEFAULT_WIN_TIERS`), and the key of each. */
const DEFAULT_TEXTS: Readonly<Record<string, string>> = { [EN['win.big']]: 'win.big', [EN['win.mega']]: 'win.mega', [EN['win.epic']]: 'win.epic' };

/** A default English text of the kit ("Big win") in the running game's language; any other text as it is. */
export function sayDefault(text: string): string {
  const key = DEFAULT_TEXTS[text];
  return key ? current.t(key) : text;
}
