// The intro screen for this session: up to three feature cards built from the math's
// `settings.config` (its `intro.slides`, or cards derived from the wild, the free spins and the
// session's buy/boost modes), plus a volatility strip from the base mode.
//
// It is the game's to switch off: `INTRO = false` below, `intro.show: false` in the math's config,
// or `?intro=0` in the URL. No cards: no intro either. `?intro=1` shows it even after the player
// ticked "Don't show again".
//
// What is on a card is fixed (a picture, a caption, a text); how the page looks and moves is
// this game's, in INTRO:
//
//   theme      'framed' (the default) | 'glass' | 'minimal', or { look, accent, colors, fonts… }
//   card       { back, width, height, image, title, body }: a texture, a nine-slice, a silk shape
//   cardClass  your own `class extends IntroCard`, for a card drawn your way
//   layout     'row' | 'carousel' | 'column' | 'fan' | 'grid' | your own function
//   entrance   'spin' | 'rise' | 'drop' | 'deal' | 'flip' | 'fade' | 'none' | your own function
//
// The words on the page are translated in `config.messages`: intro_tap, intro_click and
// intro_dont_show. The guide is docs/INTRO.md.

import { Assets, Container, Graphics } from 'pixi.js';
import type { ViewContext } from '@artubeplate/core';
import { readRuntime } from '@artubeplate/core/rgs';
import { buildIntroSlides, type SlotConfig } from '@artubeplate/core/rules';
import { IntroScene, type IntroSceneOptions } from '@artubeplate/core/scenes';
import { label } from '@artubeplate/core/ui';

/** The page's look, or `false` for no intro screen at all. */
export const INTRO: Pick<IntroSceneOptions, 'theme' | 'card' | 'cardClass' | 'layout' | 'entrance' | 'exit'> | false = {
  // The default look in the showcase's gold: a metal frame, the symbol breaking out over its top.
  theme: { look: 'framed', accent: 0xf2c14e },
  // Dealt in from the right, one after another; the extras, the logo and the prompt keep their beat.
  entrance: 'deal',
};

const LEVELS = ['Very Low', 'Low', 'Medium', 'High', 'Very High'];

/** A line of the page in the session's language, from `config.messages` (English, else the default). */
function says(ctx: ViewContext, key: string): string | undefined {
  const messages = ctx.config.messages;
  if (!messages) return undefined;
  return messages[readRuntime().language]?.[key] ?? messages.en?.[key];
}

/** "VOLATILITY" and five pips, lit in the accent up to the mode's level. */
export function volatilityStrip(volatility: string | undefined, accent = 0xffffff): Container | null {
  const level = LEVELS.findIndex((l) => l.toLowerCase() === (volatility ?? '').toLowerCase()) + 1;
  if (level <= 0) return null;
  const strip = new Container({ label: 'volatility' });
  const caption = label('caption', 'Volatility', { fontSize: 26, fill: 0xffffff });
  caption.anchor.set(0, 0.5);
  const pips = new Graphics();
  for (let i = 0; i < 5; i++) {
    pips.roundRect(i * 44, -15, 32, 30, 8).fill({ color: i < level ? accent : 0x1b1a22 });
    if (i >= level) pips.roundRect(i * 44, -15, 32, 30, 8).stroke({ color: accent, alpha: 0.3, width: 2 });
  }
  const w = caption.width + 36 + 5 * 44 - 12;
  caption.position.set(-w / 2, 0);
  pips.position.set(-w / 2 + caption.width + 36, 0);
  strip.addChild(caption, pips);
  return strip;
}

/** The intro for this session, or null for none (the game then opens on the reels). */
export function introFor(slot: SlotConfig, ctx: ViewContext): Omit<IntroSceneOptions, 'logo'> | null {
  const param = new URLSearchParams(window.location.search).get('intro');
  if (!INTRO || param === '0' || slot.intro?.show === false) return null;
  const key = `artubeplate.intro.hidden.${ctx.config.title}`;
  if (param !== '1' && IntroScene.dismissed(key)) return null;
  const modes = ctx.session.gameSettings.gameModes;
  const names = Object.fromEntries(Object.entries(ctx.config.modes ?? {}).flatMap(([id, m]) => (m?.name ? [[id, m.name]] : [])));
  // A card shows a symbol's art: its `sym-<id>` frame from the raw-assets spritesheet when loaded
  // (Assets resolves the alias), else the config's image or the code-drawn tile.
  const art = { ...slot, symbols: slot.symbols.map((s) => (Assets.cache.has(`sym-${s.id}`) ? { ...s, image: `sym-${s.id}` } : s)) };
  const cards = buildIntroSlides({ slot: art, modes, title: ctx.config.title, names });
  if (!cards.length) return null;
  const look = INTRO.theme;
  const accent = (typeof look === 'object' ? look.accent : undefined) ?? 0xf2c14e;
  const strip = volatilityStrip((modes.find((m) => m.type === 'None') ?? modes[0])?.volatility, accent);
  const tap = says(ctx, 'intro_tap');
  const click = says(ctx, 'intro_click');
  const dontShow = says(ctx, 'intro_dont_show');
  const theme = typeof look === 'object' ? look : { look: look ?? 'framed' };
  return {
    ...INTRO,
    cards,
    theme: tap || click ? { ...theme, prompt: { ...theme.prompt, ...(tap ? { tap } : {}), ...(click ? { click } : {}) } } : theme,
    ...(strip ? { extras: [strip] } : {}),
    ...(slot.intro?.subtitle ? { subtitle: slot.intro.subtitle } : {}),
    dontShowAgain: { key, ...(dontShow ? { label: dontShow } : {}) },
  };
}
