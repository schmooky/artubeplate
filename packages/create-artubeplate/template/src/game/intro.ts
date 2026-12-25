// The intro screen for this session: up to three feature cards built from the math's
// `settings.config` (its `intro.slides`), in the kit's `plate` look: dark square rects with a hard
// stroke, in the game's colours and face, the symbols as the board draws them.
//
// It is the game's to switch off: `INTRO = false` below, `intro.show: false` in the math's config,
// or `?intro=0` in the URL. No cards: no intro either. `?intro=1` shows it even after the player
// ticked "Don't show again". The words on the page are translated in `config.messages`:
// intro_tap, intro_click and intro_dont_show. The guide is docs/INTRO.md.

import type { ViewContext } from '@artubeplate/core';
import { buildIntroSlides, type SlotConfig } from '@artubeplate/core/rules';
import { IntroScene, type IntroSceneOptions } from '@artubeplate/core/scenes';
import { FONT, INK } from '../theme';
import { themedSlot } from '../ui/tiles';
import { WORDS } from '../words';

/** The page's look, or `false` for no intro screen at all. */
export const INTRO: Pick<IntroSceneOptions, 'theme' | 'layout' | 'entrance' | 'exit'> | false = {
  theme: {
    look: 'plate',
    accent: INK.lime,
    // The page covers the game: the board's own rules would cross the cards.
    scrim: 1,
    fonts: { family: WORDS },
    colors: { back: [INK.bed, INK.bed], frame: INK.rule, title: INK.paper, text: INK.paper, highlight: INK.lime },
  },
  entrance: 'rise',
};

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
  const theme = INTRO.theme && typeof INTRO.theme === 'object' ? INTRO.theme : {};
  return {
    ...INTRO,
    cards,
    // The prompt and the checkbox are the kit's words, in the session's language (`intro_tap`,
    // `intro_click`, `intro_dont_show`: override them in the locale files).
    theme,
    ...(slot.intro?.subtitle ? { subtitle: slot.intro.subtitle } : {}),
    dontShowAgain: { key },
  };
}
