import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { createSilkMenu, menuValue, rich, type MenuSection, type SilkMenu } from '@artubeplate/core/menu';
import { drawBackdrop, label } from '@artubeplate/core/ui';
import { GEMS, gemCanvas } from '../../lib/demo-art';
import { story } from '../../story';

const hex = (v: unknown): number => Number.parseInt(String(v).replace('#', ''), 16) || 0;

export default story({
  id: 'menu/canvas-menu',
  order: 1,
  group: 'Menu',
  title: 'The canvas menu: sections as data',
  summary: 'Settings, paytable and rules drawn on the game’s own canvas with pixi-silk: rich text, right-to-left scripts, and the game frozen behind it.',
  source: 'packages/core/src/menu/menu.ts',
  controls: {
    open: { type: 'action', label: 'menu.open()' },
    close: { type: 'action', label: 'menu.close()' },
    language: { type: 'select', value: 'English', options: ['English', 'العربية (right to left)'], label: 'content' },
    mode: { type: 'select', value: 'auto', options: ['auto', 'fullscreen', 'sheet', 'side'], label: 'mode' },
    accent: { type: 'color', value: '#ffc529', label: 'theme.color.accent' },
    blur: { type: 'number', value: 14, min: 0, max: 40, step: 1, label: 'freeze.blur' },
    dim: { type: 'number', value: 0.45, min: 0, max: 1, step: 0.05, label: 'freeze.dim' },
    busy: { type: 'boolean', value: false, label: 'A round is running (busy)' },
    whenBusy: { type: 'select', value: 'refuse', options: ['refuse', 'defer', 'open'], label: 'whenBusy' },
  },
  docs: `
## What it is

The game's menu as part of the game: a panel on the kit's stage, drawn with pixi-silk, in place
of the HTML fly-up. It is **described as data**. A menu is a list of sections; a section is a
list of blocks:

| Block | |
| --- | --- |
| \`heading\`, \`paragraph\`, \`list\`, \`callout\` | Copy. Text takes \`**bold**\`, \`*italic*\` and \`[links](…)\` through \`rich()\`. |
| \`table\` | A paytable: a picture and a label per row, a cell per column. |
| \`image\` | A picture, alone or beside copy. |
| \`toggle\`, \`slider\`, \`choice\`, \`action\` | Controls, **bound to a value**, not to a callback. |
| \`group\`, \`divider\`, \`spacer\`, \`custom\` | Structure, and a block you paint yourself. |

The same description gives three things: the picture, the keyboard path, and a hidden HTML
dialog that a screen reader reads.

While it is open **the game is frozen**: one snapshot, blurred and dimmed, stands in for the
scene, and the game's layers stop rendering. The symbols here turn until you open the menu.

It is full screen on a phone and a centred sheet elsewhere: try the phone viewports.

## How to use it

\`\`\`ts
import { createSilkMenu, menuValue, rich } from '@artubeplate/core/menu';

const sound = menuValue(true);                  // or an open-slot-ui Signal, or a pixi-silk signal
const volume = menuValue(0.8);

const menu = createSilkMenu(stage, {
  title: 'Menu',
  sections: [
    { id: 'settings', title: 'Settings', content: [
      { type: 'toggle', label: 'Sound', value: sound },
      { type: 'slider', label: 'Volume', value: volume, enabled: sound },
    ] },
    { id: 'rules', title: 'Rules', content: [
      { type: 'heading', text: 'How to win' },
      { type: 'paragraph', text: rich('Win up to **5,000×** your bet.') },
      { type: 'table', columns: ['3', '4', '5'], rows: [{ image: Texture.from('sym-H1'), label: 'Diamond', cells: ['2×', '10×', '50×'] }] },
    ] },
  ],
  busy: () => roundIsRunning,                   // refuse to open mid-round (whenBusy: 'refuse' is the default)
  onFreeze: (frozen) => (frozen ? idleLoops.pause() : idleLoops.resume()),
});

menu.open('rules');
await menu.close();
sound.subscribe((on) => audio.mute(!on));
\`\`\`

In a game with the kit's HUD, \`mountSilkMenu(stage, hud)\` builds these sections from the HUD
itself: see the next story.

## Right to left

\`dir: 'auto'\` (the default) reads the content: Arabic or Hebrew text mirrors the whole layout
(tabs, rows, switches, table columns) and is shaped and reordered by pixi-silk's text engine.
Numbers and Latin words inside it keep their own direction. Pick the Arabic content to see it;
a language switch is \`menu.setSections(...)\` plus \`menu.configure({ title })\`.

## Gotchas

- A closed menu costs nothing: no display object, no ticker callback, no listener. Create it at
  boot.
- \`open()\` returns **false** when the busy rule refused or deferred it. Do not assume it opened.
- The freeze stops the game's **rendering**, not its logic. Pause idle loops in \`onFreeze\`; do
  not pause the round's own timers.
- Controls hold no copy of a setting. Bind them to the value the game already has, or two
  places disagree after the first tap.
- It needs the kit's stage (\`createStage\`): pixi-silk's renderer plug-in and the \`modal\` layer.
`,
  async mount(ctx) {
    const stage = await ctx.pixi();
    const backdrop = new Graphics();
    const board = new Container();
    const hint = label('heading', 'The game');
    stage.app.stage.addChildAt(backdrop, 0);
    stage.app.stage.addChildAt(board, 1);
    stage.app.stage.addChildAt(hint, 2);
    const textures = GEMS.map(([shape, color]) => Texture.from(gemCanvas(shape, color)));
    const gems = textures.map((t, i) => {
      const s = new Sprite(t);
      s.anchor.set(0.5);
      s.position.set((i - 2) * 190, 0);
      s.scale.set(0.62);
      board.addChild(s);
      return s;
    });
    let turning = true;
    const turn = (): void => {
      if (turning) for (const [i, g] of gems.entries()) g.rotation += 0.01 * (i % 2 ? -1 : 1);
    };
    stage.app.ticker.add(turn);
    const fit = (): void => {
      drawBackdrop(backdrop, stage.width, stage.height, 'emerald');
      const k = Math.min(1, (stage.width * 0.9) / 960);
      board.scale.set(k);
      board.position.set(stage.width / 2, stage.height / 2);
      hint.position.set(stage.width / 2, stage.height / 2 - 150 * k);
    };
    const off = stage.onResize(fit);
    fit();

    // The settings the controls are bound to: plain values the game owns.
    const sound = menuValue(true);
    const volume = menuValue(0.8);
    const speed = menuValue('normal');
    const offs = [sound.subscribe((v) => ctx.log(`sound → ${v}`)), volume.subscribe((v) => ctx.log(`volume → ${v.toFixed(2)}`)), speed.subscribe((v) => ctx.log(`speed → ${v}`))];

    const paytable = (names: string[]): MenuSection['content'][number] => ({
      type: 'table',
      columns: ['3', '4', '5'],
      rows: names.map((name, i) => ({ image: textures[i]!, label: name, cells: [`${(5 - i) * 1}×`, `${(5 - i) * 5}×`, `${(5 - i) * 20}×`] })),
    });
    const english = (): MenuSection[] => [
      {
        id: 'settings',
        title: 'Settings',
        content: [
          { type: 'toggle', label: 'Sound', hint: 'Effects and music', value: sound },
          { type: 'slider', label: 'Volume', value: volume, enabled: sound },
          { type: 'choice', label: 'Speed', value: speed, options: [{ value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }, { value: 'turbo', label: 'Turbo' }] },
          { type: 'divider' },
          { type: 'action', label: 'Game history', onPress: () => ctx.log('action: Game history'), closes: true },
        ],
      },
      { id: 'paytable', title: 'Paytable', content: [{ type: 'heading', text: 'Symbols' }, paytable(['Diamond', 'Star', 'Heart', 'Emerald', 'Orb']), { type: 'paragraph', tone: 'small', text: 'Pays are multiples of the bet.' }] },
      {
        id: 'rules',
        title: 'Rules',
        content: [
          { type: 'heading', text: 'How to win' },
          { type: 'paragraph', text: rich('Match **three or more** symbols on a line, left to right. Win up to **5,000×** your bet.') },
          { type: 'list', items: ['Wilds substitute for every symbol except the scatter.', 'Three scatters award 10 free spins.', rich('The theoretical return is **96.0%**.')] },
          { type: 'callout', tone: 'warning', title: 'Please note', text: 'Malfunction voids all pays and plays.' },
        ],
      },
    ];
    const arabic = (): MenuSection[] => [
      {
        id: 'settings',
        title: 'الإعدادات',
        content: [
          { type: 'toggle', label: 'الصوت', hint: 'المؤثرات والموسيقى', value: sound },
          { type: 'slider', label: 'مستوى الصوت', value: volume, enabled: sound },
          { type: 'choice', label: 'السرعة', value: speed, options: [{ value: 'normal', label: 'عادي' }, { value: 'fast', label: 'سريع' }, { value: 'turbo', label: 'توربو' }] },
        ],
      },
      { id: 'paytable', title: 'جدول الأرباح', content: [{ type: 'heading', text: 'الرموز' }, paytable(['ماسة', 'نجمة', 'قلب', 'زمردة', 'كرة'])] },
      {
        id: 'rules',
        title: 'القواعد',
        content: [
          { type: 'heading', text: 'كيف تربح' },
          { type: 'paragraph', text: rich('اربح حتى **5,000×** من رهانك في لعبة Storybook Slot.') },
          { type: 'list', items: ['الرموز الجامحة تعوّض عن كل الرموز.', 'ثلاثة رموز مبعثرة تمنح 10 دورات مجانية.'] },
        ],
      },
    ];
    const isArabic = (): boolean => String(ctx.values.language) !== 'English';
    const sections = (): MenuSection[] => (isArabic() ? arabic() : english());

    let menu: SilkMenu | null = null;
    const build = (reopen: boolean): void => {
      const v = ctx.values;
      const section = menu?.section.value;
      menu?.destroy();
      menu = createSilkMenu(stage, {
        title: isArabic() ? 'القائمة' : 'Menu',
        sections: sections(),
        mode: v.mode as 'auto',
        theme: { color: { accent: hex(v.accent) } },
        freeze: { blur: Number(v.blur), dim: Number(v.dim) },
        busy: () => !!ctx.values.busy,
        whenBusy: v.whenBusy as 'refuse',
        onOpen: () => ctx.log('onOpen'),
        onClose: () => ctx.log('onClose'),
        onSection: (id) => ctx.log(`onSection: ${id}`),
        onFreeze: (frozen) => {
          turning = !frozen; // the game's idle motion stops under the menu
          ctx.log(`onFreeze(${frozen})`);
        },
      });
      if (reopen) ctx.log(`menu.open() returned ${menu.open(section)}`);
    };
    build(true);

    ctx.onControl((name) => {
      if (!menu) return;
      if (name === 'open') return ctx.log(`menu.open() returned ${menu.open()}${ctx.values.busy ? ` (busy, whenBusy: '${ctx.values.whenBusy}')` : ''}`);
      if (name === 'close') return void menu.close().then(() => ctx.log('menu.close() resolved: the game is live again'));
      if (name === 'busy') return;
      if (name === 'language') {
        // A language switch: new sections and a new title on the same menu.
        menu.setSections(sections());
        menu.configure({ title: isArabic() ? 'القائمة' : 'Menu' });
        return ctx.log(`setSections(...) + configure({ title }): the direction is now ${isArabic() ? 'rtl' : 'ltr'} (dir: 'auto')`);
      }
      build(menu.isOpen.value);
    });
    return () => {
      off();
      for (const o of offs) o();
      stage.app.ticker.remove(turn);
      menu?.destroy();
      for (const t of textures) t.destroy(true);
    };
  },
});
