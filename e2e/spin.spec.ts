import { test, expect, type GameDriver } from '@artubeplate/core/testing/playwright';
import { SHOWCASE, boot, forceLosses, notices, spins } from './helpers';

test.use({ artube: { url: SHOWCASE } });

// A spin the server does not answer (the user, after Artube QA on DEV: "if we get a server not
// responding on the spin we need to handle it correctly"). Artube's rule: never send the spin
// again; block input, reconnect, read `session`, show what it says. The game shows a spinner after
// 5 s and gives up after 20 s; here the mock shortens both (slowMs 1 s, timeoutMs 3 s).

async function ready(game: GameDriver): Promise<number> {
  await boot(game);
  await expect(game.page.locator('#loader')).toHaveCount(0, { timeout: 15_000 });
  // a losing round, so the balance says exactly what the spin cost
  await forceLosses(game, 1);
  return (await game.state()).seq;
}

test('no answer, the round played on the server: a spinner, then reconnecting, then the round from `session`; never sent twice', async ({ game, page }) => {
  const since = await ready(game);
  await game.mock('simulateNoAnswer', { played: true, slowMs: 1000, timeoutMs: 3000 });
  await game.click('spin');
  // `session` has the round the answer never brought: the player may watch it; the balance is the server's
  await expect(page.locator('.Dialog__title')).toHaveText('Your last round', { timeout: 20_000 });
  expect(await notices(game, since)).toEqual(['busy:Waiting for the server…', 'busy:Reconnecting…', 'card:Your last round']);
  expect((await game.answer('Skip')).ok).toBe(true);
  const s = await game.waitIdle();
  expect(s.balance).toBe(999); // the stake of 1, the losing round, as the server has it
  expect(await spins(game, since)).toBe(1);
  expect((await game.spin()).ok).toBe(true); // the game plays on
  await game.waitIdle();
});

test('no answer, nothing played: a spinner, then reconnecting; the stake is back, as `session` says', async ({ game, page }) => {
  const since = await ready(game);
  await game.mock('simulateNoAnswer', { played: false, slowMs: 1000, timeoutMs: 3000 });
  await game.click('spin');
  await expect.poll(() => notices(game, since), { timeout: 20_000 }).toEqual(['busy:Waiting for the server…', 'busy:Reconnecting…']);
  await expect(page.locator('#DialogWindow')).toBeHidden({ timeout: 15_000 });
  const s = await game.waitIdle();
  expect(s.balance).toBe(1000);
});

test('a late answer during autoplay: the spinner while it waits, gone when it lands, and the run plays on', async ({ game, page }) => {
  const since = await ready(game);
  await forceLosses(game, 6);
  await game.mock('simulateSlowAnswer', 3000, { slowMs: 1000 });
  await page.locator('#AutoplayBtn').click();
  await page.locator('#AutoplayNavList li', { hasText: /^10$/ }).click();
  await expect.poll(() => notices(game, since), { timeout: 15_000 }).toEqual(['busy:Waiting for the server…']);
  await expect(page.locator('#DialogWindow')).toBeHidden({ timeout: 15_000 });
  // the round that was late settles, and the run goes on to the next ones
  await expect.poll(async () => (await game.state()).autoplay.remaining, { timeout: 30_000 }).toBeLessThanOrEqual(7);
  expect((await game.state()).autoplay.active).toBe(true);
  expect((await game.stopAutoplay()).ok).toBe(true);
  const s = await game.waitIdle();
  expect(s.balance).toBeLessThan(1000);
});
