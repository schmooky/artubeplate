// The canvas menu wired to the HUD: the same switches, the same content, the same button.
//
// `mountSilkMenu(stage, hud)` builds the sections the HTML menu shows today from the HUD's own
// model and binds every row to the control the HTML row drives, so nothing is stored twice:
//
//   SETTINGS   the rows of the fly-up menu (`ui.chrome.menu`): sound and music (the two sliders,
//              switched between zero and their last level exactly as the HTML rows do), each
//              speed (one switch per scope when the menu is set to expand them), the spacebar
//              option, a game's own toggles and actions, the history entry, the operator's rows
//              (lobby, deposit, real money, support); then any control blocks of
//              `spec.menu.settings`.
//   PAYTABLE   `spec.menu.paytable`, translated block by block (from-spec.ts).
//   RULES      `spec.menu.rules`, or `spec.rules`.
//
// It opens when the HUD's main menu panel opens (the DOM button and the Silk-painted one both
// end there) and when the game info panel opens, and it closes those panels when it closes.
//
// What it replaces is hidden by a small stylesheet scoped to an attribute this function sets on
// the HUD's root and removes on unmount: the fly-up menu (`#MainMenu`) and the game info window
// (`#GameInfoWindow`). Everything else stays HTML and keeps working: the bet history window,
// dialogs and notices, the buy sheet, the autoplay picker. Opening any of those closes the canvas
// menu first. Not calling this function leaves the HUD exactly as it was.
//
// One thing in the HUD works against a canvas menu and is handled here: its "tap outside closes
// the menu" listener sees every tap on the canvas as outside. Such a close of the panel is told
// apart from a real one (a tap is in flight) and does not close the canvas menu.

import { auditRules, type OpenUI } from '@open-slot-ui/core';
import { blocksFromSpec, factVars, type SpecContext } from './from-spec';
import { keyboardless, type HudChannel } from './keyboard';
import { createSilkMenu, type SilkMenu, type SilkMenuOptions, type SilkMenuStage } from './menu';
import type { MenuBlock, MenuIcon, MenuReadable, MenuSection, MenuValue } from './model';
import { parseHexColor, type MenuThemeInput } from './theme';

/** What the binding reads from open-slot-ui's model. The real `OpenUI` is one. */
export type SilkMenuUi = Pick<
  OpenUI,
  | 'mainMenuPanel'
  | 'settingsPanel'
  | 'historyPanel'
  | 'noticePanel'
  | 'autoplayPanel'
  | 'musicSlider'
  | 'sfxSlider'
  | 'speeds'
  | 'turbo'
  | 'spacebar'
  | 'chrome'
  | 'spec'
  | 'facts'
  | 'gameInfo'
  | 'locale'
  | 'theme'
  | 'bus'
  | 't'
  | 'control'
>;

/** The mounted HUD, as far as the menu needs it: open-slot-ui's `DomHud` is one. */
export interface SilkMenuHud {
  readonly ui: SilkMenuUi;
  readonly root: HTMLElement;
}

export interface MountSilkMenuOptions extends Omit<SilkMenuOptions, 'sections' | 'title'> {
  /** The header's title. Default the game's name. */
  title?: string;
  /** Change the default sections: add your own, drop one, reorder. Called again after a language change. */
  sections?: (defaults: MenuSection[], ui: SilkMenuUi) => readonly MenuSection[];
  /** Also replace the game info window (paytable and rules become tabs). Default true. */
  info?: boolean;
  /** A picture for a paytable symbol that names one but carries no icon. */
  symbolImage?: SpecContext['symbolImage'];
  /** Take the colours and the font from the HUD's theme. Default true; `theme` still wins token by token. */
  hudTheme?: boolean;
  /**
   * Show what the rules audit finds (a missing RTP, max win or feature description) as warnings at
   * the top of the rules tab, as the HTML info window does. Default false; the game turns it on
   * when it plays on the mock, so a build for Artube never shows it.
   */
  audit?: boolean;
  /**
   * The layout the HUD was forced to (`mountDomHud({ channel })`), if any. It decides whether
   * SPACEBAR TO SPIN is offered, by the HTML menu's own rule (./keyboard): never on `'mobile'`,
   * always on `'desktop'`, and with neither the device is asked (a finger for a pointer and no
   * hover: no row). `createArtubeGame` passes what was asked for (`?channel=`); a portrait only
   * game forces the touch bar and still asks the device here.
   */
  channel?: HudChannel;
}

export type MountedSilkMenu = SilkMenu & { unmount(): void };

/** The attribute on the HUD's root that scopes the stylesheet, and the one set while the menu is open. */
export const MENU_ATTR = 'data-menu';
export const MENU_OPEN_ATTR = 'data-menu-open';
const STYLE_ID = 'artubeplate-silk-menu';

/** The stylesheet that hides what the canvas menu replaces, and the HUD itself while the menu is over it. */
export function silkMenuCss(rootId: string, info: boolean): string {
  const root = `${rootId ? `#${rootId}` : ''}[${MENU_ATTR}="silk"]`;
  const replaced = [`${root} #MainMenu`, ...(info ? [`${root} #GameInfoWindow`] : [])].join(',\n');
  return [
    `${replaced} { display: none !important; }`,
    // While the canvas menu is up the HUD must neither show through it nor take a tap meant for
    // it. Opacity, not visibility: the HUD's boxes keep their place for whoever measures them.
    `${root}[${MENU_OPEN_ATTR}] { opacity: 0 !important; pointer-events: none !important; }`,
    `${root}[${MENU_OPEN_ATTR}] * { pointer-events: none !important; }`,
  ].join('\n');
}

const GLYPH_BY_KIND: Readonly<Record<string, MenuIcon>> = { history: 'history', info: 'info', lobby: 'home', support: 'support', deposit: 'wallet', realMoney: 'wallet', spacebar: 'spacebar' };
const EVENT_BY_KIND: Readonly<Record<string, string>> = { realMoney: 'real-money', deposit: 'deposit', lobby: 'lobby', support: 'support' };

interface PanelLike {
  readonly isOpen: boolean;
  closePanel(): void;
  readonly state: { subscribe(fn: () => void): () => void };
}

/** Calls `fn` when a panel opens or closes, and only then. */
function watchPanel(panel: PanelLike, fn: (open: boolean) => void): () => void {
  let was = panel.isOpen;
  return panel.state.subscribe(() => {
    const now = panel.isOpen;
    if (now === was) return;
    was = now;
    fn(now);
  });
}

export function mountSilkMenu(stage: SilkMenuStage, hud: SilkMenuHud, options: MountSilkMenuOptions = {}): MountedSilkMenu {
  const { ui, root } = hud;
  const { sections: customize, info = true, symbolImage, hudTheme = true, title, audit = false, channel, ...rest } = options;
  const disposers: Array<() => void> = [];
  // SPACEBAR TO SPIN is a desktop option: no row on a touch device (Artube TRC, as the HTML menu).
  const noKeyboard = keyboardless(channel);

  // ── values bound to the HUD's controls ──────────────────────────────────
  /** A volume slider as a switch: off is zero, on is the level it had (the HTML rows' rule). */
  const audioSwitch = (slider: SilkMenuUi['sfxSlider'], fallback: number, allowed?: () => boolean): MenuValue<boolean> => {
    let last = fallback;
    return {
      get: () => slider.value.get() > 0,
      set(on) {
        if (allowed && !allowed()) return;
        const now = slider.value.get();
        if (on === now > 0) return;
        if (now > 0) last = now;
        slider.setNormalized(on ? last || fallback : 0);
      },
      subscribe: (fn) => slider.value.subscribe((v) => fn(v > 0)),
    };
  };
  const soundOn = (): boolean => ui.sfxSlider.value.get() > 0;
  const sound = audioSwitch(ui.sfxSlider, 0.5);
  // Music follows the sound switch: with sound off its row is dead, as in the HTML menu.
  const music = audioSwitch(ui.musicSlider, 0.7, soundOn);
  const musicEnabled: MenuReadable<boolean> = { get: soundOn, subscribe: (fn) => ui.sfxSlider.value.subscribe((v) => fn(v > 0)) };

  const syncTurbo = (): void => {
    const want = ui.speeds.some((s) => s.isOn);
    if (ui.turbo.isOn !== want) ui.turbo.toggle();
  };
  type Toggle = SilkMenuUi['spacebar'];
  const toggleValue = (control: Toggle, after?: () => void): MenuValue<boolean> => ({
    get: () => control.isOn,
    set(on) {
      if (control.isOn === on) return;
      control.toggle();
      after?.();
    },
    subscribe: (fn) => control.state.subscribe(() => fn(control.isOn)),
  });
  const isToggle = (control: unknown): control is Toggle =>
    typeof control === 'object' && control !== null && typeof (control as { toggle?: unknown }).toggle === 'function' && typeof (control as { isOn?: unknown }).isOn === 'boolean';

  // ── sections ─────────────────────────────────────────────────────────────
  const translate = (text: string): string => ui.t(text, factVars(ui.facts.get(), { 'game.name': ui.gameInfo.name ?? '', 'game.version': ui.gameInfo.version ?? '' }));
  /** A word of the kit by its key; the English where the HUD's dictionary has no such key (a HUD mounted without the kit's). */
  const word = (key: string, english: string): string => {
    const said = ui.t(key);
    return said === key ? translate(english) : said;
  };

  const navigate = (href: string, target: string): void => {
    if (typeof window === 'undefined') return;
    if (target === '_self') window.location.assign(href);
    else window.open(href, '_blank', 'noopener,noreferrer');
  };

  const settingsBlocks = (): MenuBlock[] => {
    const out: MenuBlock[] = [];
    const expand = ui.chrome.speedRow === 'expand';
    for (const row of ui.chrome.menu) {
      const label = translate(row.label);
      switch (row.kind) {
        case 'sound':
          out.push({ type: 'toggle', id: 'sound', label, icon: { on: 'sound', off: 'sound-off' }, value: sound });
          break;
        case 'music':
          out.push({ type: 'toggle', id: 'music', label, icon: { on: 'music', off: 'music-off' }, value: music, enabled: musicEnabled });
          break;
        case 'speed': {
          const speed = ui.speeds.find((s) => s.id === (row.speed ?? row.id));
          if (!speed) break;
          const icon: MenuIcon = /super/i.test(`${speed.id} ${speed.icon}`) ? 'super-turbo' : 'turbo';
          if (expand && speed.scopes.length > 0) {
            // The HTML row opens to one switch per scope; here each scope is a row of its own.
            for (const scope of speed.scopes) {
              out.push({ type: 'toggle', id: `${speed.id}-${scope}`, label, hint: word(scope === 'base' ? 'name.baseGame' : 'name.bonusGame', scope === 'base' ? 'Base game' : 'Bonus game'), icon, value: toggleValue(scope === 'base' ? speed.base : speed.bonus, syncTurbo) });
            }
          } else {
            out.push({
              type: 'toggle',
              id: speed.id,
              label,
              icon,
              value: {
                get: () => speed.isOn,
                set(on) {
                  if (speed.isOn === on) return;
                  speed.set(on);
                  syncTurbo();
                },
                subscribe(fn: (value: boolean) => void) {
                  const offBase = speed.base.state.subscribe(() => fn(speed.isOn));
                  const offBonus = speed.bonus.state.subscribe(() => fn(speed.isOn));
                  return () => {
                    offBase();
                    offBonus();
                  };
                },
              },
            });
          }
          break;
        }
        case 'spacebar':
          if (noKeyboard) break;
          out.push({ type: 'toggle', id: 'spacebar', label, icon: 'spacebar', value: toggleValue(ui.spacebar) });
          break;
        case 'toggle': {
          // The HTML menu registers a game's own toggle rows under `menu-<id>`.
          const control = ui.control(`menu-${row.id}`);
          if (isToggle(control)) out.push({ type: 'toggle', id: row.id, label, value: toggleValue(control) });
          break;
        }
        case 'history':
          out.push({ type: 'action', id: 'history', label, icon: 'history', closes: true, onPress: () => ui.historyPanel.openPanel() });
          break;
        case 'info':
          // With the info window replaced its content is in the tabs beside this one.
          if (!info) out.push({ type: 'action', id: 'info', label, icon: 'info', closes: true, onPress: () => ui.settingsPanel.openPanel() });
          break;
        default: {
          const event = EVENT_BY_KIND[row.kind] ?? (row.kind === 'action' ? row.id : undefined);
          if (!event && !row.href) break;
          const glyph = GLYPH_BY_KIND[row.kind];
          out.push({
            type: 'action',
            id: row.id,
            label,
            ...(glyph !== undefined ? { icon: glyph } : row.href ? { icon: 'external' } : {}),
            closes: true,
            onPress: () => {
              if (event) ui.bus.emit('buttonActivated', { id: event });
              if (row.href) navigate(row.href, row.target);
            },
          });
        }
      }
    }
    return out;
  };

  const buildSections = (): readonly MenuSection[] => {
    const spec = ui.spec;
    const menuSpec = spec?.menu;
    const titles = menuSpec?.titles;
    const ctx: SpecContext = { t: translate, facts: ui.facts.get(), control: (id) => ui.control(id), ...(symbolImage ? { symbolImage } : {}) };
    const settings = [...settingsBlocks(), ...blocksFromSpec(menuSpec?.settings, ctx)];
    const about = [ui.gameInfo.name, ui.gameInfo.version ? `v${ui.gameInfo.version}` : ''].filter(Boolean).join(', ');
    if (about) settings.push({ type: 'spacer', size: 8 }, { type: 'paragraph', id: 'about', text: about, tone: 'small' });
    const defaults: MenuSection[] = [];
    if (settings.length) defaults.push({ id: 'settings', title: titles?.settings ? translate(titles.settings) : word('menu.settings', 'Settings'), icon: 'settings', content: settings });
    if (info) {
      const banner: MenuBlock[] = menuSpec?.banner ? [{ type: 'image', id: 'banner', source: menuSpec.banner.src, ...(menuSpec.banner.width ? { width: menuSpec.banner.width } : {}), ...(menuSpec.banner.height ? { height: menuSpec.banner.height } : {}) }] : [];
      const paytable = blocksFromSpec(menuSpec?.paytable, ctx);
      const rules = blocksFromSpec(menuSpec?.rules ?? spec?.rules, ctx);
      if (audit) {
        const issues = auditRules(ctx.facts, menuSpec?.rules ?? spec?.rules, { resolve: (s) => translate(s) });
        rules.unshift(
          ...issues.slice(0, 8).map((issue, i): MenuBlock => ({
            type: 'callout',
            id: `rules-audit-${i}`,
            tone: 'warning',
            ...(i === 0 ? { title: 'Rules incomplete (shown on the mock only)' } : {}),
            text: `${issue.level === 'required' ? 'Required' : 'Recommended'}: ${issue.message}`,
          })),
        );
      }
      if (paytable.length) defaults.push({ id: 'paytable', title: titles?.paytable ? translate(titles.paytable) : word('menu.paytable', 'Paytable'), icon: 'paytable', content: [...banner, ...paytable] });
      if (rules.length) defaults.push({ id: 'rules', title: titles?.rules ? translate(titles.rules) : word('menu.rules', 'Rules'), icon: 'rules', content: paytable.length ? rules : [...banner, ...rules] });
    }
    return customize ? customize(defaults, ui) : defaults;
  };

  /** The HUD's palette and font as menu tokens, under whatever the caller set. */
  const themeOf = (): MenuThemeInput => {
    if (!hudTheme) return rest.theme ?? {};
    const c = ui.theme.color;
    const color: NonNullable<MenuThemeInput['color']> = {};
    const put = (key: keyof typeof color, css: string): void => {
      const value = parseHexColor(css);
      if (value !== null) color[key] = value;
    };
    put('panel', c.menu);
    put('surface', c.surface);
    put('text', c.text);
    put('textDim', c.textDim);
    put('divider', c.textDim);
    put('accent', c.accent);
    put('focus', c.accent);
    put('link', c.accent);
    put('accentText', c.accentText);
    put('danger', c.danger);
    put('knobOn', c.surface);
    const mine = rest.theme ?? {};
    return { font: ui.theme.type.family, ...mine, color: { ...color, ...mine.color } };
  };

  // ── the menu ─────────────────────────────────────────────────────────────
  const hasDom = typeof document !== 'undefined';
  const initial = buildSections();
  let buildIds = new Set(initial.map((s) => s.id));
  const built = createSilkMenu(stage, {
    busy: () => root.dataset['roundBusy'] === 'true',
    ...rest,
    theme: themeOf(),
    title: title ?? ui.gameInfo.name ?? '',
    sections: initial,
    // The dialog lives beside the HUD's root, never inside it: the root is inert while the menu is open.
    a11y: rest.a11y === false ? false : { host: hasDom ? (root.parentElement ?? document.body) : null, inert: [root], labels: { close: word('menu.close', 'Close') }, ...rest.a11y },
  });

  // ── what the canvas menu replaces is hidden; the rest stays HTML ─────────
  let style: HTMLStyleElement | null = null;
  if (hasDom) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = silkMenuCss(root.id, info);
    document.head.append(style);
    root.setAttribute(MENU_ATTR, 'silk');
  }

  // ── the HUD's panels and the menu, in step ───────────────────────────────
  /** True while this function is the one closing a panel: that close is not a request. */
  let own = false;
  /** True while a tap outside the HUD is in flight: the HUD's outside-tap closer may fire on it. */
  let tapOutside = false;
  const closeOwn = (panel: PanelLike): void => {
    if (!panel.isOpen) return;
    own = true;
    try {
      panel.closePanel();
    } finally {
      own = false;
    }
  };
  const firstInfo = (): string | undefined => (['paytable', 'rules'] as const).find((id) => buildIds.has(id));

  disposers.push(
    watchPanel(ui.mainMenuPanel, (open) => {
      if (open) {
        if (!built.open(buildIds.has('settings') ? 'settings' : undefined)) closeOwn(ui.mainMenuPanel);
      } else if (!own && !tapOutside) void built.close();
    }),
    watchPanel(ui.settingsPanel, (open) => {
      if (!info) return;
      if (open) {
        if (!built.open(firstInfo())) closeOwn(ui.settingsPanel);
      } else if (!own) void built.close();
    }),
    // Windows that stay HTML take the screen from the menu when they open.
    watchPanel(ui.historyPanel, (open) => open && void built.close()),
    watchPanel(ui.noticePanel, (open) => open && void built.close()),
    watchPanel(ui.autoplayPanel, (open) => open && void built.close()),
    built.isOpen.subscribe((open) => {
      if (hasDom) root.toggleAttribute(MENU_OPEN_ATTR, open);
      if (open) return;
      closeOwn(ui.mainMenuPanel);
      if (info) closeOwn(ui.settingsPanel);
    }),
  );

  if (hasDom && typeof window !== 'undefined') {
    const onDown = (event: Event): void => {
      if (!built.isOpen.value) return;
      const target = event.target;
      if (target instanceof Node && root.contains(target)) return;
      tapOutside = true;
      // The HUD's own listener runs later in this same dispatch; the flag outlives it by a tick.
      setTimeout(() => (tapOutside = false), 0);
    };
    window.addEventListener('pointerdown', onDown, true);
    disposers.push(() => window.removeEventListener('pointerdown', onDown, true));
  }

  // The content follows the HUD's language and the game's facts.
  const rebuild = (): void => {
    const next = buildSections();
    buildIds = new Set(next.map((s) => s.id));
    built.setSections(next);
  };
  disposers.push(
    ui.locale.subscribe(() => {
      built.configure({ title: title ?? ui.gameInfo.name ?? '' });
      rebuild();
    }),
    ui.facts.subscribe(rebuild),
  );

  return Object.assign(built, {
    unmount(): void {
      for (const dispose of disposers.splice(0)) dispose();
      built.destroy();
      if (hasDom) {
        root.removeAttribute(MENU_ATTR);
        root.removeAttribute(MENU_OPEN_ATTR);
        style?.remove();
        style = null;
      }
    },
  });
}
