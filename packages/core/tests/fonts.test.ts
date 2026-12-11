import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureFonts } from '../src/ui/fonts';

const fakeDocument = (load: (font: string, text?: string) => Promise<unknown>): void => {
  vi.stubGlobal('document', { fonts: { load } });
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ensureFonts', () => {
  it('asks for each font once, with no sample text by default', async () => {
    const calls: unknown[][] = [];
    fakeDocument((...args) => (calls.push(args), Promise.resolve([])));
    await ensureFonts(['800 1em Montserrat', '900 1em Montserrat']);
    expect(calls).toEqual([['800 1em Montserrat'], ['900 1em Montserrat']]);
  });

  it('hands the sample text to the browser, so the subsets that cover it load', async () => {
    const calls: unknown[][] = [];
    fakeDocument((...args) => (calls.push(args), Promise.resolve([])));
    await ensureFonts(['800 1em Montserrat'], { text: 'zł ₽ Я' });
    expect(calls).toEqual([['800 1em Montserrat', 'zł ₽ Я']]);
  });

  it('gives up after the timeout, as a number or as an option', async () => {
    vi.useFakeTimers();
    fakeDocument(() => new Promise(() => {}));
    let done = 0;
    void ensureFonts(['800 1em Missing'], 50).then(() => done++);
    void ensureFonts(['800 1em Missing'], { timeoutMs: 80 }).then(() => done++);
    await vi.advanceTimersByTimeAsync(60);
    expect(done).toBe(1);
    await vi.advanceTimersByTimeAsync(30);
    expect(done).toBe(2);
  });

  it('never rejects when a font fails to load', async () => {
    fakeDocument(() => Promise.reject(new Error('no such font')));
    await expect(ensureFonts(['800 1em Missing'])).resolves.toBeUndefined();
  });

  it('does nothing where there is no document', async () => {
    await expect(ensureFonts(['800 1em Montserrat'])).resolves.toBeUndefined();
  });
});
