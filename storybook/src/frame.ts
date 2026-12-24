// A story's own page (`frame.html#/<id>`). The shell shows it in an iframe sized to the viewport
// the reader picked; opened alone in a tab it is the story full screen (handy on a real phone).
//
// Why a page and not a box in the shell: the kit lays a game out from the WINDOW. The HUD reads
// `window.innerWidth` for its channel and orientation, its skin uses `position: fixed`, `100vw`
// and height media queries, and SmartContainers follow the window by default. In a page of its
// own all of that means the story's viewport. It also gives every story a clean slate: its own
// clock and tweens, its own listeners, its own WebGL context, gone when the story is left.

import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';
import { clock, tweens } from '@artubeplate/core/motion';
import { createStage } from '@artubeplate/core/pixi';
import type { GameStage } from '@artubeplate/core/pixi';
import { ensureFonts } from '@artubeplate/core/ui';
import { BRIDGE_KEY, storyKey, type ControlValue, type FrameBridge, type Story } from './story';

const loaders = import.meta.glob<{ default: Story }>('./stories/**/*.story.ts');
const byKey = new Map(Object.entries(loaders).map(([path, load]) => [storyKey(path), load]));

const host = document.getElementById('story')!;
const key = decodeURIComponent(location.hash.replace(/^#\/?/, '').split('?')[0] ?? '');

function bridgeFromShell(): FrameBridge | null {
  try {
    const frame = window.frameElement as (HTMLElement & { [BRIDGE_KEY]?: FrameBridge }) | null;
    return frame?.[BRIDGE_KEY] ?? null;
  } catch {
    return null; // another origin embeds the page: it runs alone
  }
}

function showError(text: string): void {
  const pre = document.createElement('pre');
  pre.className = 'sb-error';
  pre.textContent = text;
  host.append(pre);
}

async function run(): Promise<void> {
  const load = byKey.get(key);
  if (!load) {
    showError(key ? `No story "${key}".\nThere are:\n${[...byKey.keys()].sort().join('\n')}` : `Open a story: frame.html#/<id>\n\n${[...byKey.keys()].sort().join('\n')}`);
    return;
  }
  const story = (await load()).default;
  document.title = `${story.title} (artubeplate story)`;
  if (story.background) document.body.style.background = story.background;

  const shell = bridgeFromShell();
  const listeners: Array<(name: string, value: ControlValue) => void> = [];
  const bridge: FrameBridge = shell ?? {
    values: Object.fromEntries(Object.entries(story.controls ?? {}).map(([name, c]) => [name, c.type === 'action' ? 0 : c.value])),
    onControl: (fn) => void listeners.push(fn),
    log: (text) => console.info(`[story] ${text}`),
    mounted: (error) => error && console.error(`[story] ${error}`),
  };

  let stage: GameStage | null = null;
  let disposed = false;
  const cleanups: Array<() => void> = [];
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    for (const c of cleanups.splice(0).reverse()) {
      try {
        c();
      } catch (e) {
        console.warn('[story] clean-up failed', e);
      }
    }
    try {
      stage?.destroy();
    } catch (e) {
      console.warn('[story] the stage did not destroy cleanly', e);
    }
    stage = null;
  };
  bridge.dispose = dispose;
  window.addEventListener('pagehide', dispose);

  // A handle for the console and for scripts: the story, its stage, and whatever it adds (`game`).
  const handle: Record<string, unknown> = { story, host, clock, tweens };
  // Opened alone there is no controls panel: the console (or a test) changes a control with
  // `__STORY__.control('name', value)` and presses an action with `__STORY__.control('name')`.
  handle.control = (name: string, value?: ControlValue): void => {
    if (shell) return;
    if (value !== undefined) bridge.values[name] = value;
    for (const fn of listeners) fn(name, bridge.values[name] ?? 0);
  };
  // For a script driving a tab the browser has throttled (a background tab gets no animation
  // frames): run the stage's ticker once by hand (it drives the kit's clock), and draw. A hidden
  // tab's steps come far apart and the clock plays a late frame short, so the rest of the gap is
  // played here: the animations keep real time however rarely the script steps.
  let stepped = 0;
  handle.step = (): void => {
    const app = ((handle.stage ?? (handle.game as { stage?: GameStage | null } | undefined)?.stage) as GameStage | null | undefined)?.app;
    const before = clock.time;
    const now = performance.now();
    app?.ticker.update(now);
    const gap = stepped ? now - stepped : 0;
    stepped = now;
    const owed = gap - (clock.time - before) * 1000;
    if (document.hidden && owed > 0) clock.tick(owed);
    app?.render();
  };
  Object.assign(window as unknown as Record<string, unknown>, { __STORY__: handle });

  try {
    // Canvas text is rasterized once: with the font not in yet it is measured in a fallback and
    // comes out cut. A game waits for its fonts before it builds a scene; so does every story.
    await ensureFonts(['600 1em Montserrat', '800 1em Montserrat', '900 1em Montserrat']);
    const off = await story.mount({
      host,
      pixi: async (options) => {
        stage ??= await createStage(host, options);
        handle.stage = stage;
        return stage;
      },
      values: bridge.values,
      onControl: (fn) => bridge.onControl(fn as (name: string, value: ControlValue) => void),
      log: (text) => bridge.log(text),
      mathUrl: new URL('./math/', document.baseURI).href,
      expose: (name, value) => void (handle[name] = value),
    });
    if (typeof off === 'function') cleanups.push(off);
    // The story was left while it was mounting: take it down again.
    if (disposed) {
      disposed = false;
      dispose();
    }
    bridge.mounted();
  } catch (e) {
    console.error(`[story] "${story.id}" failed to mount`, e);
    const text = e instanceof Error ? (e.stack ?? e.message) : String(e);
    showError(`This story failed to mount:\n${text}`);
    bridge.mounted(e instanceof Error ? e.message : String(e));
  }
}

// Opened alone, another story is another page: nothing of the last one may stay behind.
window.addEventListener('hashchange', () => location.reload());
void run();
