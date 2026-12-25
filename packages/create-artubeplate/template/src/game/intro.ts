// The intro screen for this session: up to three feature cards built from the math's
// `settings.config` (its `intro.slides`), in the kit's `plate` look: dark square rects with a hard
// stroke, in the game's colours and face, the symbols as the board draws them.
//
// It is the game's to switch off: `INTRO = false` below, `intro.show: false` in the math's config,
// or `?intro=0` in the URL. No cards: no intro either. `?intro=1` shows it even after the player
// ticked "Don't show again". The words on the page are translated in `config.messages`:
// intro_tap, intro_click and intro_dont_show. The guide is docs/INTRO.md.

import type { ViewContext } from '@artubeplate/core';
import { readRuntime } from '@artubeplate/core/rgs';
import { buildIntroSlides, type SlotConfig } from '@artubeplate/core/rules';
import { IntroScene, type IntroSceneOptions } from '@artubeplate/core/scenes';
import { FONT, INK } from '../theme';
import { themedSlot } from '../ui/tiles';

/** The page's look, or `false` for no intro screen at all. */
export const INTRO: Pick<IntroSceneOptions, 'theme' | 'layout' | 'entrance' | 'exit'> | false = {
  theme: {
    look: 'plate',
    accent: INK.lime,
    // The page covers the game: the board's own rules would cross the cards.
    scrim: 1,
    fonts: { family: FONT.stack },
    colors: { back: [INK.bed, INK.bed], frame: INK.rule, title: INK.paper, text: INK.paper, highlight: INK.lime },
  },
  entrance: 'rise',
};

/** A line of the page in the session's language, from `config.messages` (English, else the default). */
function says(ctx: ViewContext, key: string): string | undefined {
  const messages = ctx.config.messages;
  if (!messages) return undefined;
  return messages[readRuntime().language]?.[key] ?? messages.en?.[key];
}

/** The intro for this session, or null for none (the game then opens on the reels). */
export function introFor(slot: SlotConfig, ctx: ViewContext): Omit<IntroSceneOptions, 'logo'> | null {
  const param = new URLSearchParams(window.location.search).get('intro');
  if (!INTRO || param === '0' || slot.intro?.show === false) return null;
  const key = `artubeplate.intro.hidden.${ctx.config.title}`;
  if (param !== '1' && IntroScene.dismissed(key)) return null;
  const modes = ctx.session.gameSettings.gameModes;
  const names = Object.fromEntries(Object.entries(ctx.config.modes ?? {}).flatMap(([id, m]) => (m?.name ? [[id, m.name]] : [])));
  const cards = buildIntroSlides({ slot: themedSlot(slot), modes, title: ctx.config.title, names });
  if (!cards.length) return null;
  const tap = says(ctx, 'intro_tap');
  const click = says(ctx, 'intro_click');
  const dontShow = says(ctx, 'intro_dont_show');
  const theme = INTRO.theme && typeof INTRO.theme === 'object' ? INTRO.theme : {};
  return {
    ...INTRO,
    cards,
    theme: tap || click ? { ...theme, prompt: { ...theme.prompt, ...(tap ? { tap } : {}), ...(click ? { click } : {}) } } : theme,
    ...(slot.intro?.subtitle ? { subtitle: slot.intro.subtitle } : {}),
    dontShowAgain: { key, ...(dontShow ? { label: dontShow } : {}) },
  };
}
