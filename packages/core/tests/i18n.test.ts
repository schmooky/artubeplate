// The kit's languages: every file says what the English says, the words a session gets, and the
// check that keeps a claimed language whole (Artube TRC rows 48 and 67).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LABEL_KEYS, LOCALE_LABELS } from '@open-slot-ui/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { BAR_COPY } from '../src/game/spec';
import { copyFor, createCopy, EN, KIT_LANGUAGES, kitHas, loadCopy, primaryLanguage, shownLanguage, type Messages } from '../src/i18n';
import { languageGaps, languageGapsNote, loadKitLanguages } from '../src/i18n/check';
import { mathKey, mathTexts } from '../src/i18n/math';
import { ARTUBE_DISCLAIMERS, buildSlotRules } from '../src/rules';

const TEMPLATE = join(__dirname, '../../create-artubeplate/template');
const LOCALES = join(TEMPLATE, 'src/locales');
const OTHERS = KIT_LANGUAGES.filter((l) => l !== 'en');
/** The nine the kit adds to the bar library's 18: eight of India and Urdu. */
const ADDED = ['bn', 'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa', 'ur'];
const NO_CASE = new Set(['zh', 'ja', 'ko', 'ar', 'hi', ...ADDED]);
/** The block each of these writes in: a text of the language has letters of it. */
const SCRIPT: Record<string, RegExp> = {
  hi: /[\u0900-\u097f]/, mr: /[\u0900-\u097f]/, bn: /[\u0980-\u09ff]/, pa: /[\u0a00-\u0a7f]/, gu: /[\u0a80-\u0aff]/,
  ta: /[\u0b80-\u0bff]/, te: /[\u0c00-\u0c7f]/, kn: /[\u0c80-\u0cff]/, ml: /[\u0d00-\u0d7f]/, ur: /[\u0600-\u06ff]/, ar: /[\u0600-\u06ff]/,
};

const placeholders = (text: string): string[] => [...text.matchAll(/\{\{[\w.-]+\}\}/g)].map((m) => m[0]).sort();
/** A text with nothing to translate in it: placeholders, digits, signs and names every language keeps. */
const KEPT = /\b(OK|RTP|Wild|Scatter|Turbo|Super|Bonus|Demo|Jackpot|Max|Min|Auto|Autoplay|Stop|Start|Menu|Total|Normal|Original|Volume|Info|Spin|Spins|Standard|Extra|Minimum|Maximum|Multiplier|Combo|Retrigger|Respin|Cascades?|Ladder|Letter [A-Z]|x)\b/gi;
/** Words a language writes as English does: checked by hand, each one a word of that language. */
const SAME: Record<string, string[]> = {
  de: ['intro.features', 'name.wilds', 'support_uc'],
  es: ['name.scatters', 'name.wilds', 'openui.error', 'rules.general'],
  fr: ['date', 'name.scatters', 'name.wilds', 'net', 'rules.term.promotions', 'session'],
  id: ['deposit_uc'],
  it: ['home'],
  nl: ['frc.later', 'home', 'intro.features', 'name.scatters', 'name.wilds', 'support_uc'],
  pt: ['name.scatters', 'name.wilds'],
  tr: ['net'],
};
const bare = (text: string): string => text.replace(/\{\{[\w.-]+\}\}/g, '').replace(KEPT, '').replace(/[\d\s\p{P}\p{S}]/gu, '');
/** The checks every language file passes, the kit's and the game's alike. */
function problems(code: string, english: Messages, own: Messages): string[] {
  const out: string[] = [];
  for (const key of Object.keys(english)) if (!(key in own)) out.push(`${code}: ${key} is missing`);
  for (const key of Object.keys(own)) if (!(key in english)) out.push(`${code}: ${key} is not an English key`);
  for (const [key, text] of Object.entries(own)) {
    const en = english[key];
    if (en === undefined) continue;
    if (!text.trim()) out.push(`${code}: ${key} is empty`);
    if (placeholders(text).join() !== placeholders(en).join()) out.push(`${code}: ${key} has other placeholders than the English`);
    if (text === en && bare(en).length > 0 && !SAME[code]?.includes(key)) out.push(`${code}: ${key} reads as the English "${en}"`);
    if (/[\u00b7\u2022\u25cf\u30fb\u2014\u2013]/.test(text)) out.push(`${code}: ${key} has a dot glyph or a dash`);
    if (NO_CASE.has(code) && en === en.toUpperCase() && /[A-Z]{3}/.test(en) && /[a-z]{4}/.test(text)) out.push(`${code}: ${key} has Latin words left in it`);
    // A sentence of a language with its own script has letters of that script, and is written composed.
    if (SCRIPT[code] && /\p{L}{4}/u.test(bare(en)) && bare(text).length > 0 && !SCRIPT[code]!.test(text)) out.push(`${code}: ${key} has no letter of its script`);
    if (text !== text.normalize('NFC')) out.push(`${code}: ${key} is not NFC`);
  }
  return out;
}

let kit: Record<string, Messages>;
beforeAll(async () => {
  kit = await loadKitLanguages();
});

describe("the kit's languages", () => {
  it('are the 18 the bar library names and nine more, 27, and the disclaimer has each', () => {
    expect(KIT_LANGUAGES).toHaveLength(27);
    expect([...KIT_LANGUAGES].sort()).toEqual([...Object.keys(LOCALE_LABELS), ...ADDED].sort());
    expect([...KIT_LANGUAGES].sort()).toEqual(Object.keys(ARTUBE_DISCLAIMERS).sort());
    for (const code of KIT_LANGUAGES) expect(kitHas(code), code).toBe(true);
    expect(Object.keys(kit).sort()).toEqual([...KIT_LANGUAGES].sort());
  });

  it('English has a text for every label of the bar', () => {
    for (const key of Object.keys(LABEL_KEYS)) expect(({ ...BAR_COPY, ...EN } as Messages)[key], key).toBeTruthy();
  });

  it.each(OTHERS)('%s has the English keys, the same placeholders, no empty text and nothing left in English', (code) => {
    expect(problems(code, EN, kit[code]!)).toEqual([]);
  });

  it('a language without capitals keeps its text as written; a Latin one keeps the English look', () => {
    expect(createCopy('tr', [EN], [kit.tr]).upper('giriş')).toBe('GİRİŞ');
    expect(createCopy('de', [EN], [kit.de]).upper('Einsatz')).toBe('EINSATZ');
    for (const code of NO_CASE) expect(createCopy(code, [EN], [kit[code]]).upper(kit[code]!.win_uc!), code).toBe(kit[code]!.win_uc);
  });
});

describe("the example game's languages", () => {
  const read = (code: string): Messages => JSON.parse(readFileSync(join(LOCALES, `${code}.json`), 'utf8')) as Messages;
  const config = (JSON.parse(readFileSync(join(TEMPLATE, 'math/index.json'), 'utf8')) as { settings: { config: unknown } }).settings.config;
  const english = { ...read('en'), ...mathTexts(config) };

  it('has a file for each of the 27', () => {
    expect(readdirSync(LOCALES).map((f) => f.replace('.json', '')).sort()).toEqual([...KIT_LANGUAGES].sort());
  });

  it("the math's config gives its texts under stable keys", () => {
    const keys = Object.keys(mathTexts(config));
    expect(keys).toContain(mathKey.symbol('H1'));
    expect(keys).toContain(mathKey.modeName('buyfs'));
    expect(keys).toContain(mathKey.featureTitle('cascade'));
    expect(keys.every((k) => k.startsWith('math.'))).toBe(true);
    expect(Object.keys(read('en')).every((k) => k.startsWith('game.'))).toBe(true);
  });

  it.each(OTHERS)('%s has every text of the game and of its math, with the same placeholders', (code) => {
    expect(problems(code, english, read(code))).toEqual([]);
  });

  it('no claimed language falls back to English anywhere', () => {
    const messages = Object.fromEntries(KIT_LANGUAGES.map((code) => [code, read(code)]));
    expect(languageGaps({ messages, config, kit })).toEqual([]);
  });
});

describe('the language a session is shown in', () => {
  it("is the session's own when the kit has it, whatever the region or the case", () => {
    expect(primaryLanguage('pt-BR')).toBe('pt');
    expect(shownLanguage('de')).toBe('de');
    expect(shownLanguage('PT-br')).toBe('pt');
    expect(shownLanguage('zh_CN')).toBe('zh');
    expect(shownLanguage('en-GB')).toBe('en');
    for (const code of ['hi-IN', 'hi_IN', 'HI', ' hi ']) expect(shownLanguage(code), code).toBe('hi');
    for (const code of ADDED) expect(shownLanguage(`${code.toUpperCase()}-IN`), code).toBe(code);
  });

  it('is English for a language nobody has words for, and the game can bring its own', () => {
    expect(shownLanguage('sv')).toBe('en');
    expect(shownLanguage('sv', { sv: {} }, ['en', 'sv'])).toBe('en');
    expect(shownLanguage('sv', { sv: { balance_uc: 'SALDO' } }, ['en', 'sv'])).toBe('sv');
    expect(shownLanguage('sv', { sv: { balance_uc: 'SALDO' } })).toBe('en');
  });

  it('`languages` narrows it: a session outside the list gets English', () => {
    expect(shownLanguage('de', {}, ['en'])).toBe('en');
    expect(shownLanguage('de', {}, ['en', 'de'])).toBe('de');
    expect(shownLanguage('fr', {}, ['en', 'de'])).toBe('en');
    expect(shownLanguage('de', { de: { balance_uc: 'KONTO' } }, ['en'])).toBe('en');
  });
});

describe('the words of a session', () => {
  it('are laid lowest first: the bar, the kit, the game', async () => {
    const copy = await loadCopy({ language: 'de', bar: { only_bar: 'Bar', win_uc: 'BAR WIN' }, messages: { en: { 'game.x': 'Mine' }, de: { total_win_uc: 'TREFFER' } } });
    expect(copy.language).toBe('de');
    expect(copy.t('only_bar')).toBe('Bar');
    expect(copy.t('win_uc')).toBe(kit.de!.win_uc);
    expect(copy.t('total_win_uc')).toBe('TREFFER');
    expect(copy.t('game.x')).toBe('Mine');
    expect(copy.has('game.x')).toBe(false);
    expect(copy.t('no.such.key')).toBe('no.such.key');
  });

  it('fill their placeholders and leave an unknown one as written', async () => {
    const copy = await loadCopy({ language: 'en', messages: { en: { a: '{{n}} of {{m}}' } } });
    expect(copy.t('a', { n: 2 })).toBe('2 of {{m}}');
  });

  it("take the game's lazily loaded file, as a module or as a plain object", async () => {
    const asModule = await loadCopy({ language: 'ru', loadMessages: async () => ({ default: { 'game.x': 'Моё' } }) });
    expect(asModule.t('game.x')).toBe('Моё');
    const plain = await loadCopy({ language: 'ru', loadMessages: () => ({ 'game.x': 'Моё' }) });
    expect(plain.t('game.x')).toBe('Моё');
    expect(plain.dir).toBe('ltr');
    expect((await loadCopy({ language: 'ar' })).dir).toBe('rtl');
    expect((await loadCopy({ language: 'ur' })).dir).toBe('rtl');
    expect((await loadCopy({ language: 'ta' })).dir).toBe('ltr');
  });

  it('are English, whole, outside the claimed list or when a file fails to load', async () => {
    const outside = await loadCopy({ language: 'de', languages: ['en'], messages: { de: { win_uc: 'TREFFER' } } });
    expect(outside.language).toBe('en');
    expect(outside.t('win_uc')).toBe(EN.win_uc);
    const failed = await loadCopy({ language: 'de', loadMessages: () => Promise.reject(new Error('offline')) });
    expect(failed.language).toBe('en');
  });

  it('an unknown code and one outside the claimed list are English everywhere: words, direction, rules, disclaimer', async () => {
    const legal = (copy: Awaited<ReturnType<typeof loadCopy>>): string => ((buildSlotRules({ slot: null, modes: [], title: 'T', copy }).rules ?? []).at(-1) as { text?: string }).text ?? '';
    for (const copy of [await loadCopy({ language: 'xx' }), await loadCopy({ language: 'ur', languages: ['en', 'hi'] }), await loadCopy({ language: 'ta-IN', languages: ['en'] })]) {
      expect(copy.language).toBe('en');
      expect(copy.dir).toBe('ltr');
      expect(copy.t('win_uc')).toBe(EN.win_uc);
      expect(legal(copy)).toBe(ARTUBE_DISCLAIMERS.en);
    }
    const hindi = await loadCopy({ language: 'hi_IN', languages: ['en', 'hi'] });
    expect(hindi.language).toBe('hi');
    expect(legal(hindi)).toBe(ARTUBE_DISCLAIMERS.hi);
    const urdu = await loadCopy({ language: 'UR-pk' });
    expect(urdu.language).toBe('ur');
    expect(urdu.dir).toBe('rtl');
    expect(legal(urdu)).toBe(ARTUBE_DISCLAIMERS.ur);
  });

  it('the rules follow: built in the language, they end in its disclaimer', () => {
    const legal = (language: string, copy = copyFor(language)): string => ((buildSlotRules({ slot: null, modes: [], title: 'T', copy }).rules ?? []).at(-1) as { text?: string }).text ?? '';
    expect(legal('ja')).toBe(ARTUBE_DISCLAIMERS.ja);
    expect(legal('sv')).toBe(ARTUBE_DISCLAIMERS.en);
    const titles = (language: string): string[] => (buildSlotRules({ slot: null, modes: [], title: 'T', copy: copyFor(language) }).rules ?? []).map((b) => (b as { title?: string; text?: string }).title ?? (b as { text?: string }).text ?? '');
    expect(titles('de')).not.toEqual(titles('en'));
  });
});

describe('the check of the claimed languages', () => {
  const config = { symbols: [{ id: 'H1', name: 'Crown' }, { id: 'W', name: 'Wild' }], features: [{ id: 'hold', title: 'Hold', text: 'Coins hold their place.' }] };

  it('passes a game with no words of its own: the kit covers it, and a Wild named Wild too', () => {
    expect(languageGaps({ languages: ['en', 'de'], kit })).toEqual([]);
    expect(languageGaps({ languages: ['en', 'de'], kit, config: { symbols: [{ id: 'W', name: 'Wild' }] } })).toEqual([]);
  });

  it("names the keys of the game's English and of the math's text that a language lacks", () => {
    const gaps = languageGaps({ languages: ['en', 'de', 'fr'], kit, config, messages: { en: { 'game.pick': 'PICK' }, de: { 'game.pick': 'WAHL', [mathKey.symbol('H1')]: 'Krone' } } });
    expect(gaps.map((g) => g.language)).toEqual(['de', 'fr']);
    expect(gaps[0]!.keys).toEqual([mathKey.featureTitle('hold'), mathKey.featureText('hold')]);
    expect(gaps[1]!.keys).toEqual(['game.pick', mathKey.symbol('H1'), mathKey.featureTitle('hold'), mathKey.featureText('hold')]);
    const note = languageGapsNote(gaps)!;
    expect(note).toContain('math.feature.hold.title');
    expect(note).toContain('GameConfig.messages');
    expect(note).toContain('GameConfig.languages');
    expect(languageGapsNote([])).toBeNull();
  });

  it('a language neither the kit nor the game has is all gaps', () => {
    const [gap] = languageGaps({ languages: ['sv'], kit });
    expect(gap).toMatchObject({ language: 'sv', empty: true });
    expect(languageGapsNote([gap!])).toContain('sv: no texts at all');
  });

  it('cutting the list is the other way out', () => {
    expect(languageGaps({ languages: ['en'], kit, config, messages: { en: { 'game.pick': 'PICK' } } })).toEqual([]);
  });
});
