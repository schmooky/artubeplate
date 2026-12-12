// The storybook's shell: a sidebar of stories by group, and for the story in the URL its title,
// its canvas in a viewport you can resize (desktop, phone upright, phone sideways), its controls,
// a log, and its docs. No framework: the stories are the content, the shell stays out of the way.
//
// The story itself runs in a page of its own (`frame.html`, see ./frame.ts) inside an iframe that
// has the viewport's size: the kit lays a game out from the window, so a story needs a window.
// The shell hands that page a bridge (the controls' values, the log) on the iframe element.

import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/montserrat/900.css';
import './shell.css';
import { marked } from 'marked';
import { BRIDGE_KEY, GROUP_ORDER, storyKey, type Control, type ControlValue, type FrameBridge, type Story, type ViewportId } from './story';

const modules = import.meta.glob<{ default: Story }>('./stories/**/*.story.ts', { eager: true });
/** A story's key is its file's path (`hud/silk-hud`): what its page is asked for. Its id should say the same. */
const keys = new Map<Story, string>();
const stories = Object.entries(modules)
  .flatMap(([path, m]) => {
    const s = m.default;
    if (!s || typeof s.mount !== 'function') return [];
    keys.set(s, storyKey(path));
    if (s.id !== storyKey(path)) console.warn(`[storybook] ${path}: the story's id is "${s.id}"; name it "${storyKey(path)}", after its file`);
    return [s];
  })
  .sort((a, b) => (a.order ?? 1000) - (b.order ?? 1000) || a.id.localeCompare(b.id));

const groupRank = (g: string): number => {
  const i = GROUP_ORDER.indexOf(g);
  return i < 0 ? GROUP_ORDER.length : i;
};
const groups = [...new Set(stories.map((s) => s.group))].sort((a, b) => groupRank(a) - groupRank(b) || a.localeCompare(b));

const VIEWPORTS: Record<ViewportId, { label: string; width: number | null; height: number | null }> = {
  fill: { label: 'Fill', width: null, height: null },
  desktop: { label: 'Desktop 1280×720', width: 1280, height: 720 },
  portrait: { label: 'Phone 390×844', width: 390, height: 844 },
  landscape: { label: 'Phone 844×390', width: 844, height: 390 },
};
const isViewport = (v: string | null | undefined): v is ViewportId => !!v && v in VIEWPORTS;

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
};

const app = document.getElementById('app')!;
const sidebar = h('nav', 'sb-sidebar');
sidebar.id = 'sb-stories';
sidebar.setAttribute('aria-label', 'Stories');
const main = h('main', 'sb-main');

// The brand goes home to the landing; the site is landing, docs/ and storybook/.
const HOME = 'https://artubeplate.schmooky.dev/';
const BRAND = '<span class="sb-mark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span><strong>artubeplate</strong><span>storybook</span>';

// ── the bar on a phone: the brand and a button that slides the stories in ─────
const topbar = h('header', 'sb-topbar');
const topBrand = h('a', 'sb-brand');
topBrand.href = HOME;
topBrand.innerHTML = BRAND;
const navButton = h('button', 'sb-button sb-nav-toggle', 'Stories');
navButton.type = 'button';
navButton.setAttribute('aria-controls', sidebar.id);
navButton.setAttribute('aria-expanded', 'false');
const scrim = h('div', 'sb-scrim');
const setNav = (open: boolean): void => {
  app.classList.toggle('is-nav-open', open);
  navButton.setAttribute('aria-expanded', String(open));
};
navButton.addEventListener('click', () => setNav(!app.classList.contains('is-nav-open')));
scrim.addEventListener('click', () => setNav(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && app.classList.contains('is-nav-open')) setNav(false);
});
topbar.append(topBrand, navButton);
app.append(topbar, sidebar, scrim, main);

// ── sidebar ──────────────────────────────────────────────────────────────────
const brand = h('a', 'sb-brand');
brand.href = HOME;
brand.title = 'artubeplate home';
brand.innerHTML = BRAND;
const filter = h('input', 'sb-filter');
filter.type = 'search';
filter.placeholder = 'Filter stories';
filter.setAttribute('aria-label', 'Filter stories');
const list = h('div', 'sb-list');
sidebar.append(brand, filter, list);

function drawList(): void {
  const q = filter.value.trim().toLowerCase();
  const current = currentId();
  list.replaceChildren();
  for (const group of groups) {
    const items = stories.filter((s) => s.group === group && (!q || `${s.title} ${s.summary} ${s.group}`.toLowerCase().includes(q)));
    if (!items.length) continue;
    list.append(h('h2', 'sb-group', group));
    for (const s of items) {
      const a = h('a', `sb-link${s.id === current ? ' is-current' : ''}`, s.title);
      a.href = `#/${s.id}`;
      if (s.id === current) a.setAttribute('aria-current', 'page');
      list.append(a);
    }
  }
}
filter.addEventListener('input', drawList);

// ── the story ────────────────────────────────────────────────────────────────
let unmount: (() => void) | null = null;

function currentId(): string {
  const id = decodeURIComponent(location.hash.replace(/^#\/?/, '').split('?')[0] ?? '');
  return stories.some((s) => s.id === id) ? id : (stories.find((s) => s.id === 'start/welcome') ?? stories[0])?.id ?? '';
}

function controlInput(name: string, c: Control, set: (v: ControlValue) => void): HTMLElement {
  const row = h('label', 'sb-control');
  const caption = h('span', 'sb-control-name', c.label ?? name);
  if (c.type === 'action') {
    const b = h('button', 'sb-button', c.label ?? name);
    b.type = 'button';
    let n = 0;
    b.addEventListener('click', () => set(++n));
    row.classList.add('is-action');
    row.append(b);
    return row;
  }
  row.append(caption);
  if (c.type === 'boolean') {
    const i = h('input');
    i.type = 'checkbox';
    i.checked = c.value;
    i.addEventListener('change', () => set(i.checked));
    row.append(i);
  } else if (c.type === 'select') {
    const s = h('select');
    for (const o of c.options) s.append(new Option(o, o, false, o === c.value));
    s.addEventListener('change', () => set(s.value));
    row.append(s);
  } else {
    const i = h('input');
    i.type = c.type === 'number' ? 'number' : c.type === 'color' ? 'color' : 'text';
    i.value = String(c.value);
    if (c.type === 'number') {
      if (c.min !== undefined) i.min = String(c.min);
      if (c.max !== undefined) i.max = String(c.max);
      if (c.step !== undefined) i.step = String(c.step);
    }
    i.addEventListener('input', () => set(c.type === 'number' ? Number(i.value) : i.value));
    row.append(i);
  }
  return row;
}

/** The story's own page: next to the shell, with the shell's query (so `?cheat=…` reaches the game). */
const frameUrl = (story: Story): string => `${new URL('./frame.html', document.baseURI).href}${location.search}#/${keys.get(story) ?? story.id}`;

async function show(): Promise<void> {
  unmount?.();
  unmount = null;
  drawList();
  const story = stories.find((s) => s.id === currentId());
  main.replaceChildren();
  if (!story) {
    main.append(h('p', 'sb-empty', 'No stories yet. Add a file under storybook/src/stories/.'));
    return;
  }
  document.title = `${story.title} (artubeplate storybook)`;

  const head = h('header', 'sb-head');
  const titles = h('div');
  titles.append(h('p', 'sb-eyebrow', story.group), h('h1', 'sb-title', story.title), h('p', 'sb-summary', story.summary));
  const tools = h('div', 'sb-tools');
  const vp = h('select', 'sb-viewport');
  vp.setAttribute('aria-label', 'Viewport');
  // The reader's pick stays for the session; until there is one, the story says where it opens.
  const picked = sessionStorage.getItem('sb.viewport');
  // On a phone the story fills the frame: a desktop viewport scaled into it would be too small to use.
  const narrow = matchMedia('(max-width: 900px)').matches;
  const current: ViewportId = isViewport(picked) ? picked : narrow ? 'fill' : (story.viewport ?? 'fill');
  for (const [id, v] of Object.entries(VIEWPORTS)) vp.append(new Option(v.label, id, false, id === current));
  const again = h('button', 'sb-button', 'Restart');
  again.type = 'button';
  again.addEventListener('click', () => void show());
  const alone = h('a', 'sb-button', 'Open alone');
  alone.href = frameUrl(story);
  alone.target = '_blank';
  alone.rel = 'noopener';
  alone.title = 'The story on a page of its own: for a real phone, or the browser’s device toolbar';
  tools.append(vp, again, alone);
  head.append(titles, tools);

  const frame = h('div', 'sb-frame');
  const host = h('iframe', 'sb-host');
  host.title = `${story.title}: the story`;
  host.setAttribute('allow', 'autoplay; fullscreen');
  if (story.background) host.style.background = story.background;
  const applyViewport = (): void => {
    const v = VIEWPORTS[isViewport(vp.value) ? vp.value : 'fill'];
    host.style.width = v.width ? `${v.width}px` : '100%';
    host.style.height = v.height ? `${v.height}px` : '100%';
    frame.classList.toggle('is-sized', !!v.width);
    // A sized viewport is scaled down to fit the frame, like a device preview. The page inside
    // keeps its own pixels: it is 390 wide whatever the scale.
    const fit = v.width && v.height ? Math.min(1, (frame.clientWidth - 24) / v.width, (frame.clientHeight - 24) / v.height) : 1;
    host.style.transform = fit < 1 ? `scale(${fit})` : '';
  };
  vp.addEventListener('change', () => {
    sessionStorage.setItem('sb.viewport', vp.value);
    void show();
  });

  const side = h('aside', 'sb-side');
  const controlsBox = h('section', 'sb-panel');
  const logBox = h('section', 'sb-panel sb-log');
  const logList = h('ol');
  logBox.append(h('h2', '', 'Log'), logList);
  const docs = h('article', 'sb-docs');
  docs.innerHTML = await marked.parse(story.docs.trim());
  if (story.source) {
    const src = h('p', 'sb-source');
    src.append('Source: ', h('code', '', story.source));
    docs.append(src);
  }

  const values: Record<string, ControlValue> = {};
  let listeners: Array<(name: string, value: ControlValue) => void> = [];
  const entries = Object.entries(story.controls ?? {});
  if (entries.length) {
    controlsBox.append(h('h2', '', 'Controls'));
    for (const [name, c] of entries) {
      values[name] = c.type === 'action' ? 0 : c.value;
      controlsBox.append(
        controlInput(name, c, (v) => {
          values[name] = v;
          for (const fn of listeners) {
            try {
              fn(name, v);
            } catch (e) {
              console.error(`[storybook] "${story.id}": the control "${name}" threw`, e);
            }
          }
        }),
      );
    }
    side.append(controlsBox);
  }
  side.append(logBox);

  const log = (text: string): void => {
    const li = h('li', '', text);
    logList.prepend(li);
    while (logList.children.length > 60) logList.lastChild?.remove();
  };

  let live = true;
  const bridge: FrameBridge = {
    values,
    onControl: (fn) => void (live && listeners.push(fn)),
    log: (text) => void (live && log(text)),
    mounted: (error) => {
      if (live && error) log(`failed to mount: ${error}`);
    },
  };
  (host as unknown as Record<string, unknown>)[BRIDGE_KEY] = bridge;

  const body = h('div', 'sb-body');
  const left = h('div', 'sb-left');
  frame.append(host);
  left.append(frame, docs);
  body.append(left, side);
  main.append(head, body);
  applyViewport();
  host.src = frameUrl(story);

  const onResize = (): void => applyViewport();
  window.addEventListener('resize', onResize);
  unmount = (): void => {
    live = false;
    listeners = [];
    window.removeEventListener('resize', onResize);
    try {
      bridge.dispose?.();
    } catch (e) {
      console.warn('[storybook] the story did not clean up', e);
    }
    host.remove();
  };
}

window.addEventListener('hashchange', () => {
  setNav(false);
  void show();
});
void show();

// A handle for scripts and screenshots: the stories, a restart, and the window of the story on
// screen (its `__STORY__` holds the story, its stage and what it added, a `game` say).
Object.assign(window as unknown as Record<string, unknown>, {
  __STORYBOOK__: {
    stories: stories.map((s) => ({ id: s.id, group: s.group, title: s.title })),
    show,
    frame: (): Window | null => document.querySelector<HTMLIFrameElement>('iframe.sb-host')?.contentWindow ?? null,
  },
});
