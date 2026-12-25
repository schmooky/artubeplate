// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLoader, createGameLoader, studioScreens, type LoaderScreen } from '../src/game/loader';
import { createStudioSplash } from '../src/game/splash';
import { SPLASH_ID } from '../src/game/splash-markup';

const screen = (name: string, log: string[], extra: Partial<LoaderScreen & { from: number }> = {}): LoaderScreen & { from?: number } => ({
  show: () => log.push(`${name}:show`),
  setProgress: (p) => log.push(`${name}:${Math.round(p * 100)}`),
  hide: () => {
    log.push(`${name}:hide`);
  },
  ...extra,
});

describe('the chain of loading screens', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('three screens in a row, each shown under the one that leaves', () => {
    const log: string[] = [];
    const loader = new GameLoader([
      { screen: screen('artube', log), from: 0 },
      { screen: screen('logo', log), from: 0.2 },
      { screen: screen('rules', log), from: 0.6 },
    ]);
    loader.setProgress(0.1);
    loader.setProgress(0.4);
    loader.setProgress(0.8);
    expect(log).toEqual(['artube:show', 'artube:50', 'logo:show', 'artube:100', 'artube:hide', 'logo:50', 'rules:show', 'logo:100', 'logo:hide', 'rules:50']);
  });

  it('add() joins a screen while the boot runs: it takes over now, the earlier one leaves over it', () => {
    const log: string[] = [];
    const loader = new GameLoader([{ screen: screen('artube', log), from: 0 }]);
    loader.setProgress(0.7);
    expect(loader.progress).toBe(0.7);
    loader.add(screen('canvas', log));
    expect(log).toEqual(['artube:show', 'artube:70', 'canvas:show', 'artube:100', 'artube:hide', 'canvas:0']);
    loader.setProgress(0.85);
    expect(log.at(-1)).toBe('canvas:50');
  });

  it('add() with a point ahead waits for it, and the screen before fills up to it', () => {
    const log: string[] = [];
    const loader = new GameLoader([{ screen: screen('artube', log), from: 0 }]);
    loader.setProgress(0.4);
    loader.add(screen('canvas', log, { from: 0.8 }));
    expect(log).toEqual(['artube:show', 'artube:40', 'artube:50']);
    loader.setProgress(0.8);
    expect(log.slice(3)).toEqual(['canvas:show', 'artube:100', 'artube:hide', 'canvas:0']);
  });

  it('add() with a point already passed means now; after done() it does nothing', async () => {
    const log: string[] = [];
    const loader = new GameLoader([{ screen: screen('a', log), from: 0 }]);
    loader.setProgress(0.5);
    loader.add(screen('b', log), 0.2);
    expect(log).toContain('b:show');
    const done = loader.done();
    await vi.advanceTimersByTimeAsync(300);
    await done;
    loader.add(screen('c', log));
    expect(log).not.toContain('c:show');
    expect(log.filter((l) => l.endsWith(':hide'))).toEqual(['a:hide', 'b:hide']);
  });

  it('done() leaves through the screen that was added last', async () => {
    const log: string[] = [];
    const loader = new GameLoader(null);
    loader.setProgress(0.7);
    loader.add(screen('canvas', log, { minMs: 0, revealAfterMs: 400 }));
    let finished = false;
    void loader.done().then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(300);
    expect(log).toContain('canvas:hide');
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(finished).toBe(true);
  });

  it('loader.studio is one screen or a list', () => {
    const one = screen('a', []);
    expect(studioScreens(undefined)).toEqual([]);
    expect(studioScreens({ studio: false })).toEqual([]);
    expect(studioScreens({ studio: one })).toEqual([one]);
    expect(studioScreens({ studio: [one, { title: 'T' }] })).toHaveLength(2);
  });

  it('createGameLoader takes a list: screens of the game and built-in splashes, in order', async () => {
    const log: string[] = [];
    const loader = await createGameLoader({ artube: false, studio: [screen('logo', log), { title: 'Rules', from: 0.5 }] });
    expect(log).toEqual(['logo:show']);
    expect(document.querySelectorAll('.ap-splash')).toHaveLength(0);
    loader.setProgress(0.5);
    expect(document.querySelectorAll('.ap-splash.is-on')).toHaveLength(1);
    expect(log).toContain('logo:hide');
    loader.remove();
    expect(document.querySelectorAll('.ap-splash')).toHaveLength(0);
  });

  it('screens with no `from` share what is left at even steps', async () => {
    const log: string[] = [];
    const loader = await createGameLoader({ artube: false, studio: [screen('a', log), screen('b', log)] });
    loader.setProgress(0.49);
    expect(log).not.toContain('b:show');
    loader.setProgress(0.5);
    expect(log).toContain('b:show');
  });

  it('only the first splash of a list takes over the screen index.html holds', async () => {
    document.body.innerHTML = `<div id="${SPLASH_ID}" class="ap-splash is-on"><div class="ap-splash__center"></div></div>`;
    const loader = await createGameLoader({ artube: false, studio: [{ title: 'One' }, { title: 'Two', from: 0.5 }] });
    expect(document.querySelectorAll('.ap-splash')).toHaveLength(1);
    loader.setProgress(0.6);
    expect(document.querySelectorAll('.ap-splash')).toHaveLength(2);
    expect(document.querySelectorAll(`#${SPLASH_ID}`)).toHaveLength(1);
    loader.remove();
  });
});

describe('slides on the DOM splash', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });
  const on = (): string | null | undefined => document.querySelector('.ap-splash__slide.is-on b')?.textContent;

  it('shows one slide at a time, the next on the timer and on a press', () => {
    const splash = createStudioSplash({ title: 'S', slides: [{ title: 'One', text: 'first' }, { title: 'Two', picture: '/two.webp' }], slideMs: 1000 });
    splash.show();
    expect(document.querySelectorAll('.ap-splash__slide')).toHaveLength(2);
    expect(document.querySelectorAll('.ap-splash__pips > i')).toHaveLength(2);
    expect(on()).toBe('One');
    vi.advanceTimersByTime(1000);
    expect(on()).toBe('Two');
    document.querySelector<HTMLElement>('.ap-splash__slides')!.click();
    expect(on()).toBe('One');
    expect(document.querySelector('.ap-splash__pips > i.is-on')).toBe(document.querySelector('.ap-splash__pips > i'));
    splash.remove?.();
  });

  it('slideMs false: a press only. One slide has no marks', () => {
    const splash = createStudioSplash({ slides: [{ title: 'One' }, { title: 'Two' }], slideMs: false });
    splash.show();
    vi.advanceTimersByTime(60_000);
    expect(on()).toBe('One');
    splash.remove?.();
    const single = createStudioSplash({ slides: [{ title: 'Only' }] });
    single.show();
    expect(document.querySelector('.ap-splash__pips')).toBeNull();
    single.remove?.();
  });

  it('the slides sit over the bar', () => {
    const splash = createStudioSplash({ title: 'S', slides: [{ title: 'One' }, { title: 'Two' }] });
    splash.show();
    const names = [...document.querySelector('.ap-splash__center')!.children].map((el) => el.className.split(' ')[0]);
    expect(names).toEqual(['ap-splash__title', 'ap-splash__slides', 'ap-splash__pips', 'ap-splash__bar']);
    splash.remove?.();
  });
});
