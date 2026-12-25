// The game's own words. English is ./locales/en.json; every other language is a file beside it,
// downloaded only by a session in that language. The same files translate the texts the math's
// config writes, under their `math.*` keys (docs/LANGUAGES.md in the kit).

/// <reference types="vite/client" />
import { readRuntime, say, shownLanguage } from '@artubeplate/core';
import claimed from './languages.json';
import en from './locales/en.json';
import { FONT } from './theme';

/**
 * The languages the game speaks: the codes in ./languages.json. A language belongs there once
 * ./locales translates every text, the math's `math.*` keys included. A game scaffolded on a math
 * of its own starts with English: translate that math's keys in a language's file, then add its
 * code. `artubeplate trc check` reads the same list and names any key still in English.
 */
export const LANGUAGES: readonly string[] = claimed;

/** The game's English, in every build. */
export const ENGLISH: Record<string, string> = en;

const files = import.meta.glob<{ default: Record<string, string> }>(['./locales/*.json', '!./locales/en.json']);

/** The game's texts for a language, or nothing where it has no file. */
export const loadMessages = (language: string): Promise<{ default: Record<string, string> }> | undefined => files[`./locales/${language}.json`]?.();

/** The language this session is shown in. */
export const LANGUAGE = shownLanguage(readRuntime().language, {}, LANGUAGES);

// The game's face has Latin and Latin Extended. A script it lacks whole (Cyrillic, Chinese,
// Arabic, Devanagari) falls back to the system's face letter by letter, behind the face's own
// digits. Vietnamese is the one language where a word would be half in each: all system there.
const HALF_COVERED = new Set(['vi']);

/** The font stack for words: the bar, the menu and the captions on the canvas. */
export const WORDS: string = HALF_COVERED.has(LANGUAGE) ? 'system-ui, sans-serif' : FONT.stack;

/** A caption of the game by key, in the session's language: `t('game.freeSpins')`. */
export const t = say;
