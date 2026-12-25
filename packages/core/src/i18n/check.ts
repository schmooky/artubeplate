// For every language a game claims, the texts that would still read in English: a key of the
// kit, of the game's own English or of the math's config with no text in that language. Artube's
// TRC rows 48 and 67 turn on it: a language is supported only when the whole game speaks it.
// Pure: the static check (`artubeplate trc check`), the test bridge and the unit tests call it.

import { createCopy, EN, KIT_LANGUAGES, loadKitMessages, primaryLanguage, type Messages } from './index';
import { mathTexts } from './math';

export interface LanguageGapsInput {
  /** The languages the game claims (`GameConfig.languages`). Default: the kit's 18. */
  languages?: readonly string[];
  /** The game's own texts per language, every language it has: `messages` and what `loadMessages` gives. */
  messages?: Record<string, Record<string, string> | undefined>;
  /** The math's `settings.config`: the texts it writes in English need a translation each. */
  config?: unknown;
  /** Names and descriptions the game's own config gives its modes (`GameConfig.modes`). */
  modes?: Record<string, { name?: string; description?: string; volatility?: string; confirm?: string } | undefined>;
  /** The kit's texts per language. Use {@link loadKitLanguages}. */
  kit: Record<string, Messages | undefined>;
}

export interface LanguageGap {
  language: string;
  /** The keys with no text in the language, in the order the English has them. */
  keys: string[];
  /** The language has no text at all: the game would show English for it. */
  empty: boolean;
}

/** The kit's texts for each of `languages` the kit ships. */
export async function loadKitLanguages(languages: readonly string[] = KIT_LANGUAGES): Promise<Record<string, Messages>> {
  const out: Record<string, Messages> = {};
  for (const language of languages) {
    const code = primaryLanguage(language);
    const messages = await loadKitMessages(code);
    if (messages) out[code] = messages;
  }
  return out;
}

/** The claimed languages that fall back to English somewhere, each with the keys. Empty when none does. */
export function languageGaps(input: LanguageGapsInput): LanguageGap[] {
  const messages = input.messages ?? {};
  const english = [EN, messages.en];
  const math = mathTexts(input.config, input.modes);
  const required = [...new Set([...Object.keys(EN), ...Object.keys(messages.en ?? {})])];
  const gaps: LanguageGap[] = [];
  for (const language of new Set((input.languages ?? KIT_LANGUAGES).map(primaryLanguage))) {
    if (language === 'en') continue;
    const kit = input.kit[language];
    const game = messages[language];
    const empty = !kit && !Object.keys(game ?? {}).length;
    const copy = createCopy(language, english, [kit, game]);
    const keys = [...required.filter((key) => !copy.has(key)), ...Object.entries(math).filter(([key, text]) => copy.lacks(key, text)).map(([key]) => key)];
    if (keys.length) gaps.push({ language, keys, empty });
  }
  return gaps;
}

/** The gaps as one sentence a studio can act on, or null when there are none. */
export function languageGapsNote(gaps: readonly LanguageGap[], shown = 6): string | null {
  if (!gaps.length) return null;
  const parts = gaps.map((g) => (g.empty ? `${g.language}: no texts at all` : `${g.language}: ${g.keys.slice(0, shown).join(', ')}${g.keys.length > shown ? ` and ${g.keys.length - shown} more` : ''}`));
  return `these texts are English in a language the game claims (${parts.join('; ')}): translate the keys in GameConfig.messages, or take the language out of GameConfig.languages`;
}
