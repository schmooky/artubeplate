import { test, expect } from '@artubeplate/core/testing/playwright';
import { GAME, SHOWCASE, force, row } from './helpers';

test.use({ artube: { url: SHOWCASE } });

// The game speaks the kit's languages with no work of its own (docs/LANGUAGES.md). One language
// of each script, with Tamil for the south of India and Urdu beside Arabic: the bar, the menu
// and the rules are in it, nothing reads in English, and the page logs no error (the fixture fails a load that does).
// LANG_SHOTS=<folder> saves the game, the intro and the open rules of each for a look.

const LANGUAGES = (process.env.LANG_ONLY ?? 'de,ru,ja,ar,hi,ta,ur').split(',');
/** Written right to left. */
const RTL = new Set(['ar', 'ur']);
const SHOTS = process.env.LANG_SHOTS;

test('a session in another language reads in it: the bar, the menu, the rules, the disclaimer', async ({ game, page }) => {
  test.setTimeout(120_000 + LANGUAGES.length * 30_000);
  await game.open({ lang: 'en' });
  const english = await game.menu();
  const bar = await page.locator('#hud').innerText();
  expect(bar).toContain('BALANCE');
  const text = (menu: typeof english): string => (menu ?? []).flatMap((s) => [s.title, ...s.blocks.flatMap((b) => b.text)]).join('\n');
  expect(text(english)).toMatch(/malfunction/i);

  for (const lang of LANGUAGES) {
    await game.open({ lang });
    const s = await game.state();
    expect(s.locale, `${lang}: the language the bar is in`).toBe(lang);
    expect(s.untranslated, `${lang}: texts left in English`).toEqual([]);
    const words = await page.locator('#hud').innerText();
    expect(words, `${lang}: the bar`).not.toContain('BALANCE');
    expect(await page.locator('#hud .ArtubeHud, #hud [lang]').first().getAttribute('lang')).toBe(lang);
    const menu = await game.menu();
    expect((menu ?? []).map((m) => m.title), `${lang}: the menu's tabs`).not.toEqual((english ?? []).map((m) => m.title));
    const rules = text(menu);
    expect(rules, `${lang}: the rules`).not.toMatch(/malfunction|How to play|Paytable|Controls/);
    expect(await page.evaluate(() => document.documentElement.dir || getComputedStyle(document.querySelector('#hud [lang]')!).direction)).toBe(RTL.has(lang) ? 'rtl' : 'ltr');
    if (SHOTS) {
      await page.screenshot({ path: `${SHOTS}/${lang}-game.png` });
      await game.openMenu();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SHOTS}/${lang}-menu.png` });
      // The rules tab of the canvas menu, at its top and a few screens down.
      await page.mouse.click(page.viewportSize()!.width / 2 + (RTL.has(lang) ? -115 : 115), 74);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/${lang}-rules.png` });
      await page.mouse.move(page.viewportSize()!.width / 2, 400);
      await page.mouse.wheel(0, 1500);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/${lang}-rules2.png` });
      await page.mouse.wheel(0, 30000);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/${lang}-rules3.png` });
      await game.closeMenu();
      // The game's own cards: the free spins card, then the counter over the reels.
      await force(game, [await row(game, 'bonus')]);
      await game.spin();
      await page.waitForFunction((card) => (window as any).__GAME__.inspect().overlay === card, GAME.cards.freeSpins, { timeout: 60_000 });
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${SHOTS}/${lang}-card.png` });
      await game.continue();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}/${lang}-spins.png` });
      await game.open({ lang, intro: 1 }, { ready: false } as never).catch(() => null);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${SHOTS}/${lang}-intro.png` });
    }
  }
});
