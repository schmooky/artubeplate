// What a story is. One file per story in `src/stories/<group>/<name>.story.ts`, default-exporting
// a `Story` whose id is `<group>/<name>` (the file's own path): the shell finds them all
// (`import.meta.glob`), lists them by group, and shows the one in the URL (`#/<id>`).
//
//   export default story({
//     id: 'announcers/big-win',           // the URL
//     order: 2,                           // the place inside its group (optional)
//     group: 'Announcers',
//     title: 'Tiered big win',
//     summary: 'BIG → MEGA → EPIC with a count-up.',
//     docs: `## When to use it …`,          // Markdown, shown under the canvas
//     source: 'packages/core/src/ui/announcer.ts',
//     controls: { amount: { type: 'number', value: 250 }, veil: { type: 'boolean', value: true } },
//     async mount(ctx) {
//       const { app } = await ctx.pixi();    // the kit's own stage, sized to the story's viewport
//       …
//       return () => {};                     // clean up what the stage does not own
//     },
//   });
//
// A story runs in a PAGE OF ITS OWN (`frame.html`, an iframe in the shell): the viewport picker
// sizes that page, so inside a story `window.innerWidth`, `position: fixed`, `100vw` and media
// queries all mean the story's viewport, as they do in a game on a phone. The kit needs that:
// the HUD lays itself out from the window, not from a box.

import type { GameStage, PixiOptions } from '@artubeplate/core/pixi';

export type Control =
  | { type: 'boolean'; value: boolean; label?: string }
  | { type: 'number'; value: number; min?: number; max?: number; step?: number; label?: string }
  | { type: 'text'; value: string; label?: string }
  | { type: 'select'; value: string; options: readonly string[]; label?: string }
  | { type: 'color'; value: string; label?: string }
  /** A button: `onControl` fires with its name each time it is pressed (the value counts presses). */
  | { type: 'action'; value?: number; label?: string };

export type ControlValue = boolean | number | string;

export type ViewportId = 'fill' | 'desktop' | 'portrait' | 'landscape';

export interface StoryContext<C extends Record<string, Control> = Record<string, Control>> {
  /** The story's box: it fills the story's page (`position: fixed; inset: 0`). Fill it. */
  host: HTMLElement;
  /** The kit's Pixi stage in `host` (made on first call, destroyed with the story). */
  pixi(options?: PixiOptions): Promise<GameStage>;
  /** Current values of the story's controls. */
  values: { [K in keyof C]: ControlValue };
  /** Called when a control changes (or an `action` is pressed), with its name and the new value. */
  onControl(fn: (name: keyof C & string, value: ControlValue) => void): void;
  /** A line in the story's log panel (what happened, what a callback got). */
  log(text: string): void;
  /** The showcase math folder's URL (`index.json`, the books): for stories that need a mock RGS. */
  mathUrl: string;
  /** Put something on the story's console handle: `__STORY__.<name>` in the story's window (a `game`, say). */
  expose(name: string, value: unknown): void;
}

export interface Story<C extends Record<string, Control> = Record<string, Control>> {
  /** `<group-slug>/<name>`, the same as the file's path under `stories/`: the URL (`#/<id>`). */
  id: string;
  group: string;
  /** The place inside its group: lower first. Stories without one come after, by id. */
  order?: number;
  title: string;
  /** One line under the title. */
  summary: string;
  /** Markdown: what it is for, how to use it, the options that matter, a code sample. */
  docs: string;
  /** Repo path of the code the story shows. */
  source?: string;
  controls?: C;
  /** Background of the story's page. Default the shell's dark. */
  background?: string;
  /** The viewport the story opens in until the reader picks one. Default `fill`; a story with a HUD says `desktop`. */
  viewport?: ViewportId;
  mount(ctx: StoryContext<C>): void | (() => void) | Promise<void | (() => void)>;
}

/** Identity with inference: `export default story({ … })` types `ctx.values` from `controls`. */
export function story<C extends Record<string, Control>>(s: Story<C>): Story<C> {
  return s;
}

/** The order of the groups in the sidebar; a group not listed here comes after them, by name. */
export const GROUP_ORDER = ['Start here', 'Loader', 'HUD', 'Announcers', 'Transitions', 'Intro', 'Scenes', 'UI', 'Fonts', 'Assets', 'Spine', 'Effects', 'Menu', 'Dev tools', 'Math'];

/**
 * What the shell hands the story's page: the shell sets it on the iframe element before the page
 * loads, the page reads it from `window.frameElement`. A story opened alone (`frame.html#/<id>`
 * in a tab) has none and makes do: the controls keep their defaults, the log goes to the console.
 */
export interface FrameBridge {
  values: Record<string, ControlValue>;
  onControl(fn: (name: string, value: ControlValue) => void): void;
  log(text: string): void;
  /** The story is mounted (`error`: it could not be). */
  mounted(error?: string): void;
  /** Set by the page: take the story down (the shell calls it before it drops the iframe). */
  dispose?: () => void;
}

export const BRIDGE_KEY = '__sbBridge';

/** `./stories/hud/silk-hud.story.ts` → `hud/silk-hud`: a story's key is its file's path. */
export function storyKey(path: string): string {
  return path.replace(/^.*\/stories\//, '').replace(/\.story\.ts$/, '');
}
