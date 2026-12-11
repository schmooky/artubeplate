import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameLoader, type LoaderScreen } from '../src/game/loader';
import { splashHtml, splashVars } from '../src/game/splash-markup';
import { studioSplash } from '../src/vite';

const screen = (name: string, log: string[], extra: Partial<LoaderScreen> = {}): LoaderScreen => ({
  show: () => log.push(`${name}:show`),
  setProgress: (p) => log.push(`${name}:${Math.round(p * 100)}`),
  hide: () => {
    log.push(`${name}:hide`);
  },
  ...extra,
});

describe('the loading screens', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs with no screen at all', async () => {
    const loader = new GameLoader(null);
    loader.setProgress(0.5);
    const done = loader.done();
    await vi.advanceTimersByTimeAsync(300);
    await done;
    await loader.gone;
  });

  it('drives a bare Artube controller in percent, never backwards', () => {
    const calls: Array<string | number> = [];
    const loader = new GameLoader({ showLoader: () => calls.push('show'), updateProgress: (v) => calls.push(v), hideLoader: () => calls.push('hide') });
    loader.setProgress(0.3);
    loader.setProgress(0.2);
    loader.setProgress(0.6);
    expect(calls).toEqual(['show', 30, 60]);
  });

  it('gives each screen its own stretch of the boot, 0 to 1', () => {
    const log: string[] = [];
    const loader = new GameLoader([
      { screen: screen('artube', log), from: 0 },
      { screen: screen('studio', log), from: 0.6 },
    ]);
    loader.setProgress(0.3);
    loader.setProgress(0.8);
    loader.setProgress(1);
    expect(log).toEqual(['artube:show', 'artube:50', 'studio:show', 'artube:100', 'artube:hide', 'studio:50', 'studio:100']);
  });

  it('shows the next screen before the earlier one leaves', () => {
    const log: string[] = [];
    const loader = new GameLoader([
      { screen: screen('a', log), from: 0 },
      { screen: screen('b', log), from: 0.5 },
    ]);
    loader.setProgress(0.5);
    expect(log.indexOf('b:show')).toBeLessThan(log.indexOf('a:hide'));
  });

  it('a screen from 1 is a beat after loading: it holds for its least time', async () => {
    const log: string[] = [];
    const loader = new GameLoader([
      { screen: screen('artube', log), from: 0 },
      { screen: screen('logo', log, { minMs: 1200 }), from: 1 },
    ]);
    loader.setProgress(0.9);
    let finished = false;
    void loader.done().then(() => (finished = true));
    await vi.advanceTimersByTimeAsync(300);
    expect(log).toContain('logo:show');
    expect(log).not.toContain('logo:hide');
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(log).toContain('logo:hide');
    expect(finished).toBe(true);
  });

  it('done resolves as the last screen starts to leave, or once what is under it shows', async () => {
    const log: string[] = [];
    let gone: () => void = () => {};
    const slow = screen('s', log, { hide: () => new Promise<void>((r) => (gone = r)), revealAfterMs: 500 });
    const loader = new GameLoader([{ screen: slow, from: 0 }]);
    let finished = false;
    let left = false;
    void loader.done().then(() => (finished = true));
    void loader.gone.then(() => (left = true));
    await vi.advanceTimersByTimeAsync(300);
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(finished).toBe(true);
    expect(left).toBe(false);
    gone();
    await vi.advanceTimersByTimeAsync(0);
    expect(left).toBe(true);
  });

  it('remove takes the screen off at once and is final', async () => {
    const log: string[] = [];
    const loader = new GameLoader([{ screen: screen('a', log, { remove: () => log.push('a:remove') }), from: 0 }]);
    loader.remove();
    await loader.gone;
    await loader.done();
    expect(log).toEqual(['a:show', 'a:remove']);
  });
});

describe('the studio splash markup', () => {
  it('writes a logo, a bar and a caption, escaped', () => {
    const html = splashHtml({ logo: '/studio.svg?a=1&b=2', title: 'Cat "Nine"', caption: '<loading>' }, { visible: true });
    expect(html).toContain('id="ap-splash"');
    expect(html).toContain('class="ap-splash is-on"');
    expect(html).toContain('src="/studio.svg?a=1&amp;b=2"');
    expect(html).toContain('alt="Cat &quot;Nine&quot;"');
    expect(html).toContain('&lt;loading&gt;');
    expect(html).toContain('ap-splash__bar');
    expect(html).not.toContain('ap-splash__bg');
  });

  it('a background brings the blurred picture and its veil; no bar when turned off', () => {
    const html = splashHtml({ title: 'T', background: '/bg.webp', bar: false });
    expect(html).toContain('ap-splash__bg');
    expect(html).toContain('ap-splash__veil');
    expect(html).toContain('/bg.webp');
    expect(html).toContain('ap-splash__title');
    expect(html).not.toContain('ap-splash__bar');
    expect(html).not.toContain('is-on');
  });

  it('turns the look into custom properties, clamped', () => {
    const vars = Object.fromEntries(splashVars({ blur: -4, dim: 3, exitMs: 400, accent: '#f80', bar: { width: 300, radius: 0 } }));
    expect(vars['--ap-splash-blur']).toBe('0px');
    expect(vars['--ap-splash-dim']).toBe('1');
    expect(vars['--ap-splash-exit']).toBe('400ms');
    expect(vars['--ap-splash-accent']).toBe('#f80');
    expect(vars['--ap-splash-bar-w']).toBe('300px');
    expect(vars['--ap-splash-bar-r']).toBe('0px');
  });
});

describe('studioSplash() for vite', () => {
  it('writes the style into the head and the screen first in the body, already shown', () => {
    const plugin = studioSplash({ title: 'Nine Lives', background: '/bg.webp' });
    const hook = plugin.transformIndexHtml as { order: string; handler: (html: string) => string };
    expect(hook.order).toBe('pre');
    const out = hook.handler('<html><head><title>x</title></head><body class="a"><div id="app"></div></body></html>');
    expect(out).toMatch(/<style id="artubeplate-splash">[\s\S]*<\/style><\/head>/);
    expect(out).toMatch(/<body class="a"><div id="ap-splash" class="ap-splash is-on"/);
    expect(out.indexOf('ap-splash__bg')).toBeLessThan(out.indexOf('id="app"'));
  });
});
