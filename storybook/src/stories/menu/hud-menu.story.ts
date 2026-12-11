import { mountSilkMenu, rich, type MountedSilkMenu } from '@artubeplate/core/menu';
import { startMiniGame } from '../../lib/mini-game';
import { story } from '../../story';

export default story({
  id: 'menu/hud-menu',
  order: 2,
  group: 'Menu',
  title: 'The canvas menu on the HUD',
  summary: 'mountSilkMenu binds the canvas menu to the HUD: the ☰ button opens it, its rows drive the HUD’s own sound, speed and spacebar settings.',
  source: 'packages/core/src/menu/bind.ts',
  viewport: 'desktop',
  controls: {
    mounted: { type: 'boolean', value: true, label: 'mountSilkMenu (off: the HUD’s HTML menu)' },
    open: { type: 'action', label: 'Open the menu (what ☰ does)' },
    rules: { type: 'action', label: 'menu.open("rules")' },
    extra: { type: 'boolean', value: true, label: 'sections: add a section of the game’s own' },
    info: { type: 'boolean', value: true, label: 'info: also replace the game info window' },
  },
  docs: `
## What it is

The canvas menu, wired to the HUD in one call. \`mountSilkMenu(stage, hud)\` builds the sections
the HTML menu shows today **from the HUD's own model** and binds every row to the control the
HTML row drives, so nothing is stored twice:

| Section | Comes from |
| --- | --- |
| **Settings** | The rows of the fly-up menu: sound and music, each speed, the spacebar option, the game's own toggles, history, the operator's rows (lobby, deposit, support). |
| **Paytable** | \`spec.menu.paytable\`, block by block. |
| **Rules** | \`spec.menu.rules\`, or the config's \`rules\`. |

It opens when the HUD's menu button is pressed (the DOM one and the Silk-painted one end in the
same place), and when the game info opens. What it replaces (the fly-up menu, the info window)
is hidden by a small stylesheet scoped to the HUD's root and removed on unmount. Everything
else stays as it was: history, dialogs, the buy sheet, the autoplay picker.

Press **☰** in the bar, or the control here. Switch "mountSilkMenu" off to compare with the
HTML menu the HUD ships.

## How to use it

\`\`\`ts
import { createArtubeGame } from '@artubeplate/core';
import { mountSilkMenu, rich } from '@artubeplate/core/menu';

const game = await createArtubeGame({ /* … */ }).start();

const menu = mountSilkMenu(game.stage!, game.hud!, {
  // defaults in, your list out: add, drop, reorder. Called again after a language change.
  sections: (defaults) => [
    ...defaults,
    { id: 'about', title: 'About', content: [{ type: 'paragraph', text: rich('Made by **Your Studio**.') }] },
  ],
  symbolImage: (id) => Texture.from(\`sym-\${id}\`),      // pictures for paytable rows that name a symbol
  onFreeze: (frozen) => (frozen ? view.pauseIdle() : view.resumeIdle()),
});

menu.open('rules');
// when the game goes away
menu.unmount();
\`\`\`

| Option | Default | |
| --- | --- | --- |
| \`sections\` | the three above | A function of the defaults. |
| \`title\` | the game's name | The header. |
| \`info\` | true | Also replace the game info window (paytable and rules become tabs). |
| \`hudTheme\` | true | Colours and font from the HUD's theme; \`theme\` still wins token by token. |
| \`symbolImage\` | none | A picture for a paytable symbol named without an icon. |

Every option of \`createSilkMenu\` (\`mode\`, \`dir\`, \`freeze\`, \`whenBusy\`, \`skin\`…) is accepted
too.

## Gotchas

- It is **opt-in**: not calling it leaves the HUD exactly as it was. \`createArtubeGame\` does
  not mount it for you.
- While a round runs the menu refuses to open, as the HTML menu's button is dead then. The busy
  rule is read from the HUD; pass \`whenBusy: 'defer'\` to open when the round is over instead.
- A row and its HUD control are the same value. Mute in the canvas menu and the HUD's own sound
  state is muted: there is nothing to sync.
- Call \`unmount()\` before the HUD is destroyed: it removes the stylesheet and the attribute on
  the HUD's root. \`destroy()\` alone leaves the HTML menu hidden.
- Opening an HTML panel (history, a dialog) closes the canvas menu first; they never stack.
- The rules a regulator reads are the HUD's \`rules\` content. The canvas menu shows the same
  blocks; do not write a second copy for it.
`,
  async mount(ctx) {
    // The game's rules, as every game writes them in its config: the menu's RULES tab is made of these.
    const mini = await startMiniGame(ctx, {
      config: {
        rules: [
          { kind: 'heading', id: 'how', text: 'How to play' },
          { kind: 'steps', id: 'steps', ordered: true, items: ['Choose your bet.', 'Press the round button.', 'The number is how many bets the round paid.'] },
          { kind: 'text', id: 'fair', text: 'The result of a round is set when it starts. **Malfunction voids all pays and plays.**' },
        ],
      },
    });
    const { game, stage } = mini;
    const hud = game.hud;
    let menu: MountedSilkMenu | null = null;

    const apply = (): void => {
      menu?.unmount();
      menu = null;
      if (!ctx.values.mounted || !hud) return ctx.log('unmounted: the HUD’s own HTML menu is back');
      menu = mountSilkMenu(stage, hud, {
        info: !!ctx.values.info,
        sections: (defaults) => {
          ctx.log(`sections(defaults): ${defaults.map((s) => `${s.id} (${s.content.length} blocks)`).join(', ')}`);
          if (!ctx.values.extra) return defaults;
          return [
            ...defaults,
            {
              id: 'about',
              title: 'About',
              content: [
                { type: 'heading', text: 'About this game' },
                { type: 'paragraph', text: rich('A section the game added. Made with **artubeplate**.') },
                { type: 'action', label: 'Log a line', tone: 'accent', onPress: () => ctx.log('the About section’s button was pressed') },
              ],
            },
          ];
        },
        onOpen: () => ctx.log('onOpen'),
        onClose: () => ctx.log('onClose'),
        onFreeze: (frozen) => ctx.log(`onFreeze(${frozen})`),
      });
      ctx.log('mountSilkMenu(stage, hud): press ☰ in the bar');
    };
    apply();

    ctx.onControl((name) => {
      if (name === 'open') {
        // What the bar's ☰ does: open the HUD's main menu panel. With the canvas menu mounted, that opens it.
        hud?.ui.mainMenuPanel.openPanel();
        return;
      }
      if (name === 'rules') return void (menu ? ctx.log(`menu.open('rules') returned ${menu.open('rules')}`) : ctx.log('not mounted'));
      apply();
    });
    return () => {
      menu?.unmount();
      mini.destroy();
    };
  },
});
