// Dev isles: the dev tools on screen, as pixi-silk islands that grow out of the canvas's edges.
//
//   stats   (left edge)   frames per second, CPU time per render, draw calls per frame, and
//                         any other live count the game hands in (the HUD's repaints).
//   cheats  (right edge)  the cheat catalogue of `./tools`, one mode and one group at a time
//                         (wins, events, the game's own, network trouble). A tap on a row forces
//                         that outcome on the mock RGS and starts the round, or arms it for the
//                         next round when one is running; the island closes so the round shows.
//
// Both rest as a lip on the edge and open on a tap or a drag; ` (the key under Esc) opens and
// closes the cheats. They draw on the stage's overlay layer, above the HUD, and redraw only
// while they move or a number changes. The module holds no mock code: it shows what it is given,
// so the stats isle may be mounted on a real launch too (`?stats=1`).

import { Container, type Application } from 'pixi.js';
import { signal, watch, type ReadSignal, type Signal } from 'pixi-silk/signal';
import { Island, IslandMenu, IslandMeter, createRenderStats, fpsTone, type IslandEdge, type IslandMenuItem, type RenderStats } from 'pixi-silk/ui/island';
import { oddsLabel, type Cheat, type CheatCatalog } from './cheats';
import type { DevTools } from './tools';
import { guardSilkGlyphs } from '../silk/glyph-guard';

/** A live count for the stats isle. */
export interface DevMeter {
  title: string;
  value: ReadSignal<number> | ReadSignal<number | null>;
  format?: (value: number) => string;
}

export interface DevIslesOptions {
  /** The stats isle. Default true. */
  stats?: boolean | { edge?: IslandEdge; align?: number; meters?: DevMeter[] };
  /** The cheats isle (needs the dev tools: the mock RGS). Default true. */
  cheats?: boolean | { edge?: IslandEdge; align?: number; width?: number };
  /** The key that opens and closes the cheats (`KeyboardEvent.code`). Default `Backquote`; `false` for none. */
  key?: string | false;
  /** Colour of the switches and the lit rows. Default the HUD's green. */
  accent?: number;
  /** Told what a cheat did, in a few words (the game shows it on the HUD's message line). */
  notify?: (text: string) => void;
}

export interface DevIsles {
  readonly stats: Island | null;
  readonly cheats: Island | null;
  /** The render stats behind the stats isle (read them in a test, or feed your own meter). */
  readonly renderStats: RenderStats | null;
  destroy(): void;
}

const ROW = 36;
const PAD = 14;
const GROUPS = ['Wins', 'Events', 'Game', 'Network'] as const;
type Group = (typeof GROUPS)[number];
const GROUP_OF: Record<Cheat['group'], Group> = { win: 'Wins', event: 'Events', custom: 'Game' };

function statsIsle(app: Application, opts: Exclude<DevIslesOptions['stats'], boolean | undefined>): { island: Island; stats: RenderStats } {
  const stats = createRenderStats(app);
  const meters = [
    new IslandMeter({ title: 'FPS', value: stats.fps, tone: fpsTone }),
    new IslandMeter({ title: 'MS', value: stats.frameMs, format: (v) => v.toFixed(1) }),
    new IslandMeter({ title: 'DRAWS', value: stats.drawCalls }),
    ...(opts.meters ?? []).map((m) => new IslandMeter({ title: m.title, value: m.value, ...(m.format ? { format: m.format } : {}) })),
  ];
  const island = new Island({
    viewport: app,
    edge: opts.edge ?? 'left',
    align: opts.align ?? 0.3,
    items: meters,
    gap: 10,
    padding: PAD,
    hintEvery: 0,
    ticker: app.ticker,
  });
  island.label = 'artubeplate:stats-isle';
  return { island, stats };
}

function cheatsIsle(app: Application, dev: DevTools, opts: Exclude<DevIslesOptions['cheats'], boolean | undefined>, accent: number, notify: (text: string) => void): Island {
  const width = opts.width ?? 290;
  const view = new Container({ label: 'cheats' });
  const island = new Island({
    viewport: app,
    edge: opts.edge ?? 'right',
    align: opts.align ?? 0.4,
    sizes: { open: { length: ROW * 3 + PAD * 2, depth: width + PAD * 2 } },
    views: { open: view },
    // A tap on a row must not close it by itself: the row decides (a choice row keeps it open).
    tapToClose: false,
    hintEvery: 0,
    ticker: app.ticker,
  });
  island.label = 'artubeplate:cheats-isle';

  let catalogs: CheatCatalog[] | null = null;
  let failed: string | null = null;
  let menu: IslandMenu | null = null;
  let page = 0;
  const mode: Signal<string> = signal('');
  const group: Signal<string> = signal<string>('Wins');

  const rowsFor = (): Array<{ id: string; label: string; detail: string }> => {
    if (group.value === 'Network') return dev.network.map((n) => ({ id: `net:${n.id}`, label: n.label, detail: n.terminal ? 'ends session' : '' }));
    const cat = catalogs?.find((c) => c.mode === mode.value);
    return (cat?.cheats ?? []).filter((c) => GROUP_OF[c.group] === group.value).map((c) => ({ id: c.id, label: c.label, detail: oddsLabel(c.probability) }));
  };

  const build = (): void => {
    menu?.destroy({ children: true });
    menu = null;
    const items: IslandMenuItem[] = [];
    let title = 'CHEATS, MOCK RGS';
    if (!catalogs) {
      items.push({ id: '@wait', label: failed ?? 'Reading the math…' });
    } else {
      const modes = catalogs.map((c) => c.mode);
      if (!modes.includes(mode.value)) mode.value = modes[0] ?? '';
      // Only the groups this math has something for (a game without custom cheats has no "Game").
      const has = (g: Group): boolean => g === 'Network' || !!catalogs?.some((c) => c.mode === mode.value && c.cheats.some((x) => GROUP_OF[x.group] === g));
      const groups = GROUPS.filter(has);
      if (!groups.includes(group.value as Group)) group.value = groups[0] ?? 'Network';
      if (modes.length > 1) items.push({ id: '@mode', label: 'Mode', type: 'choice', options: modes, value: mode });
      items.push({ id: '@group', label: 'Show', type: 'choice', options: groups, value: group });
      const rows = rowsFor();
      // As many rows as the canvas has room for; the rest turn the last row into a pager.
      const room = Math.max(3, Math.floor((app.screen.height - 150) / ROW) - items.length);
      const pages = Math.max(1, Math.ceil(rows.length / (rows.length > room ? room - 1 : room)));
      const per = pages > 1 ? room - 1 : room;
      page %= pages;
      for (const r of rows.slice(page * per, page * per + per)) items.push({ id: r.id, label: r.label, detail: r.detail });
      if (pages > 1) items.push({ id: '@more', label: 'More…', detail: `${page + 1} / ${pages}` });
      const last = dev.last;
      if (last) title = `LAST ${last.cheat.id}, ROW ${last.row}`;
      const cat = catalogs.find((c) => c.mode === mode.value);
      if (cat?.partial && group.value !== 'Wins' && group.value !== 'Network') title += ', SAMPLED';
    }
    menu = new IslandMenu({ items, title, width, rowHeight: ROW, accent, onSelect, ticker: app.ticker });
    menu.position.set(PAD, PAD);
    view.addChild(menu);
    island.setStateSize('open', { length: menu.boxHeight + PAD * 2, depth: menu.boxWidth + PAD * 2 });
  };

  const run = async (id: string): Promise<void> => {
    const label = rowsFor().find((r) => r.id === id)?.label ?? id;
    try {
      // Mid-round nothing can start: the cheat waits for the next round of its mode instead.
      const done = (await dev.play(id)) ?? (await dev.arm(id));
      notify(!done ? `No such cheat: ${id}` : done.started ? `Cheat: ${label}` : `Next round: ${label}`);
    } catch (e) {
      notify(`Cheat failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    island.close();
    build(); // the title names the last cheat
  };

  function onSelect(id: string): void {
    if (id === '@wait') return;
    if (id === '@mode' || id === '@group') {
      page = 0;
      build();
      return;
    }
    if (id === '@more') {
      page++;
      build();
      return;
    }
    if (id.startsWith('net:')) {
      const net = dev.network.find((n) => `net:${n.id}` === id);
      if (!net) return;
      net.run();
      notify(`${net.label}: ${net.hint}`);
      island.close();
      return;
    }
    void run(id);
  }

  // The catalogue reads every mode's books: only once somebody opens the island.
  let asked = false;
  const unwatch = watch(island.state.name, (name) => {
    if (name !== 'open' || asked) return;
    asked = true;
    dev.cheats().then(
      (c) => {
        catalogs = c;
        build();
      },
      (e) => {
        asked = false;
        failed = `Cannot read the math: ${e instanceof Error ? e.message : String(e)}`;
        build();
      },
    );
  });
  const unresize = (): void => {
    if (catalogs) build();
  };
  app.renderer.on('resize', unresize);
  const destroy = island.destroy.bind(island);
  island.destroy = (options) => {
    unwatch();
    app.renderer.off('resize', unresize);
    destroy(options);
  };
  build();
  return island;
}

/**
 * Mount the dev isles on `layer` (the stage's overlay). `dev` is the game's dev tools, or null
 * where there are none (a real launch): then only the stats isle is made.
 */
export function mountDevIsles(app: Application, layer: Container, dev: DevTools | null, opts: DevIslesOptions = {}): DevIsles {
  // pixi-silk 1.6 leaves shapes without text on a dead atlas texture when the atlas grows.
  const unguard = guardSilkGlyphs(app);
  const accent = opts.accent ?? 0x30d158;
  const notify = opts.notify ?? ((text: string): void => console.info(`[artubeplate] ${text}`));
  const statsOpts = opts.stats === false ? null : typeof opts.stats === 'object' ? opts.stats : {};
  const cheatOpts = opts.cheats === false || !dev ? null : typeof opts.cheats === 'object' ? opts.cheats : {};
  const made = statsOpts ? statsIsle(app, statsOpts) : null;
  const cheats = cheatOpts && dev ? cheatsIsle(app, dev, cheatOpts, accent, notify) : null;
  if (made) layer.addChild(made.island);
  if (cheats) layer.addChild(cheats);

  const key = opts.key === false ? null : (opts.key ?? 'Backquote');
  const onKey = (e: KeyboardEvent): void => {
    if (!cheats || e.code !== key || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    cheats.toggle();
  };
  if (key && cheats && typeof window !== 'undefined') window.addEventListener('keydown', onKey);

  return {
    stats: made?.island ?? null,
    cheats,
    renderStats: made?.stats ?? null,
    destroy() {
      unguard();
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey);
      made?.stats.destroy();
      made?.island.destroy({ children: true });
      cheats?.destroy({ children: true });
    },
  };
}
