// The texts a math config writes in English (`settings.config`, schema `artubeplate/slot@1`), each
// under a stable key. A game translates them in `GameConfig.messages` without touching the math:
//
//   symbols[].name               math.symbol.<id>
//   modes.<id>.name              math.mode.<id>.name
//   modes.<id>.description       math.mode.<id>.description
//   GameConfig.modes.<id>        the same two keys, and math.mode.<id>.volatility, math.mode.<id>.confirm
//   texts.<topic>                math.text.<topic>          about, wild, scatter, freeSpins, respin
//   features[i].title, .text     math.feature.<id>.title, math.feature.<id>.text   (<id>, or the place from 1)
//   bonus.name                   math.bonus.name
//   bonus.rules[i]               math.bonus.rule.<i + 1>
//   intro.subtitle               math.intro.subtitle
//   intro.slides[i].title, .text math.intro.<i + 1>.title, math.intro.<i + 1>.text
//
// The title is a name and is never translated. `{{title}}` in a text stays in the translation.

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

export const mathKey = {
  symbol: (id: string): string => `math.symbol.${id}`,
  modeName: (id: string): string => `math.mode.${id}.name`,
  modeDescription: (id: string): string => `math.mode.${id}.description`,
  modeVolatility: (id: string): string => `math.mode.${id}.volatility`,
  modeConfirm: (id: string): string => `math.mode.${id}.confirm`,
  text: (topic: string): string => `math.text.${topic}`,
  /** `id` is the feature's `id`, or its place in the list from 1. */
  featureTitle: (id: string | number): string => `math.feature.${id}.title`,
  featureText: (id: string | number): string => `math.feature.${id}.text`,
  bonusName: 'math.bonus.name',
  bonusRule: (n: number): string => `math.bonus.rule.${n}`,
  introSubtitle: 'math.intro.subtitle',
  introTitle: (n: number): string => `math.intro.${n}.title`,
  introText: (n: number): string => `math.intro.${n}.text`,
} as const;

/** The name a feature's keys carry: its `id`, else its place in the list from 1. */
export const featureId = (feature: { id?: unknown } | null | undefined, index: number): string | number => (feature && typeof feature.id === 'string' && feature.id ? feature.id : index + 1);

/**
 * Every text of a math config that reaches the screen, by its key. `modes` adds the names and
 * descriptions a game's own config gives its modes (`GameConfig.modes`), under the same keys.
 */
export function mathTexts(config: unknown, modes?: Record<string, { name?: string; description?: string; volatility?: string; confirm?: string } | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (key: string, value: unknown): void => {
    if (text(value)) out[key] = value;
  };
  if (isRec(config)) {
    if (Array.isArray(config.symbols)) for (const s of config.symbols) if (isRec(s) && typeof s.id === 'string') put(mathKey.symbol(s.id), s.name);
    if (isRec(config.modes)) {
      for (const [id, m] of Object.entries(config.modes)) {
        if (!isRec(m)) continue;
        put(mathKey.modeName(id), m.name);
        put(mathKey.modeDescription(id), m.description);
      }
    }
    if (isRec(config.texts)) for (const [topic, value] of Object.entries(config.texts)) put(mathKey.text(topic), value);
    if (Array.isArray(config.features)) {
      config.features.forEach((f, i) => {
        if (!isRec(f) || !text(f.title) || !text(f.text)) return;
        put(mathKey.featureTitle(featureId(f, i)), f.title);
        put(mathKey.featureText(featureId(f, i)), f.text);
      });
    }
    if (isRec(config.bonus)) {
      put(mathKey.bonusName, config.bonus.name);
      if (Array.isArray(config.bonus.rules)) config.bonus.rules.forEach((r, i) => put(mathKey.bonusRule(i + 1), r));
    }
    if (isRec(config.intro)) {
      put(mathKey.introSubtitle, config.intro.subtitle);
      if (Array.isArray(config.intro.slides)) {
        config.intro.slides.slice(0, 3).forEach((s, i) => {
          if (!isRec(s)) return;
          put(mathKey.introTitle(i + 1), s.title);
          put(mathKey.introText(i + 1), s.text);
        });
      }
    }
  }
  for (const [id, m] of Object.entries(modes ?? {})) {
    put(mathKey.modeName(id), m?.name);
    put(mathKey.modeDescription(id), m?.description);
    put(mathKey.modeVolatility(id), m?.volatility);
    put(mathKey.modeConfirm(id), m?.confirm);
  }
  return out;
}
