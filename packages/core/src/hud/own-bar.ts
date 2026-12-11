// A bar of the game's own. With `bar: 'own'` (createArtubeGame) the stock bar is not drawn and
// takes no taps; the game builds its own from the blocks (./blocks, ./block-layout).
//
// What goes: the bar's look and its pointer input. Every part of `#UiWrapper` is made invisible
// (`filter: opacity(0)`) and click-through (`pointer-events: none`, down the whole subtree), so a
// tap on the canvas reaches the game's own buttons wherever the stock ones would have been.
//
// What stays, on purpose:
//   - the bar is still mounted and laid out, so its buttons keep their names (aria-label) and
//     their place in the accessibility tree: a screen reader still reads and presses them;
//   - the HUD's keys still work (Space spins, the arrows step the bet, Escape closes);
//   - its panels still open and take input: the autoplay sheet (`#AutoplayNav`), the HTML menu
//     (`#MainMenu`), the buy sheet, the dialogs, anything marked `data-silk-keep`;
//   - the strip at the top (`#CoreOverlay`: clock, RTP, max win, session timer) is not the bar.
// Not `display: none` and not `visibility: hidden`: both would take the controls out of the
// accessibility tree.

/** The attribute on the HUD root while the game draws its own bar: `data-bar="own"`. */
export const OWN_BAR_ATTR = 'data-bar';
/** What each part of the stock bar is marked with: `hide`, or `chain` for a parent of a kept panel. */
export const OWN_BAR_MARK = 'data-own-bar';
/** The stock bar's root inside the HUD. */
export const STOCK_BAR = '#UiWrapper';
/** What stays visible and live inside the stock bar: its panels. */
export const STOCK_BAR_KEEP: readonly string[] = ['#MainMenu', '#AutoplayNav', '[data-silk-keep]'];
/** What the Silk HUD should still paint with a bar of the game's own: the strip at the top. */
export const OWN_BAR_SILK_ROOTS: readonly string[] = ['#CoreOverlay'];

const STYLE_ID = 'artubeplate-own-bar';

/** The stylesheet: the marked parts unseen and click-through, without leaving layout or the accessibility tree. */
export const OWN_BAR_CSS = `
[${OWN_BAR_ATTR}="own"] [${OWN_BAR_MARK}="hide"] { filter: opacity(0) !important; }
[${OWN_BAR_ATTR}="own"] [${OWN_BAR_MARK}="hide"], [${OWN_BAR_ATTR}="own"] [${OWN_BAR_MARK}="hide"] * { pointer-events: none !important; }
[${OWN_BAR_ATTR}="own"] [${OWN_BAR_MARK}="chain"] { pointer-events: none !important; background-color: transparent !important; background-image: none !important; border-color: transparent !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
`;

/** The HUD as far as this module uses it. */
export interface OwnBarHud {
  readonly root: HTMLElement;
  /** When given, a tap on the autoplay sheet's dim backdrop (phones) closes it. */
  readonly ui?: {
    readonly autoplayPanel: { readonly isOpen: boolean; closePanel(): void };
    readonly autoplay: { readonly isActive: boolean; cancelPicker(): void };
  };
}

/**
 * Marks the stock bar's parts: a subtree that holds nothing kept is hidden whole; a parent of a
 * kept panel ("chain") only loses its own paint, and its other children are hidden. Returns what
 * it marked.
 */
export function markStockBar(top: HTMLElement, keep: readonly string[] = STOCK_BAR_KEEP): Set<HTMLElement> {
  const marked = new Set<HTMLElement>();
  const keeps = keep.length ? [...top.querySelectorAll<HTMLElement>(keep.join(','))] : [];
  const chain = new Set<HTMLElement>();
  for (const k of keeps) {
    for (let p = k.parentElement; p && top.contains(p); p = p.parentElement) chain.add(p);
  }
  if (!chain.size) {
    top.setAttribute(OWN_BAR_MARK, 'hide');
    marked.add(top);
    return marked;
  }
  for (const c of chain) {
    c.setAttribute(OWN_BAR_MARK, 'chain');
    marked.add(c);
    for (const child of Array.from(c.children)) {
      if (!(child instanceof HTMLElement) || chain.has(child) || keeps.includes(child)) continue;
      child.setAttribute(OWN_BAR_MARK, 'hide');
      marked.add(child);
    }
  }
  return marked;
}

/**
 * Turns the stock bar's look and pointer input off and keeps it for the keyboard and screen
 * readers (see the top of this file). `createArtubeGame({ bar: 'own' })` calls it; a game that
 * mounts its own HUD calls it itself. Returns the undo.
 */
export function hideStockBar(hud: OwnBarHud, keep: readonly string[] = STOCK_BAR_KEEP): () => void {
  const root = hud.root;
  const doc = root.ownerDocument;
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = OWN_BAR_CSS;
    doc.head.appendChild(style);
  }
  root.setAttribute(OWN_BAR_ATTR, 'own');

  let marked = new Set<HTMLElement>();
  const mark = (): void => {
    const top = root.querySelector<HTMLElement>(STOCK_BAR);
    const next = top ? markStockBar(top, keep) : new Set<HTMLElement>();
    for (const el of marked) if (!next.has(el)) el.removeAttribute(OWN_BAR_MARK);
    marked = next;
  };
  mark();
  // Parts the binding adds later (a row, a panel) are marked too. Only the tree is watched: the
  // marks themselves are attributes and never set this off again.
  let queued = false;
  const mo =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver(() => {
          if (queued) return;
          queued = true;
          queueMicrotask(() => {
            queued = false;
            mark();
          });
        });
  const top = root.querySelector(STOCK_BAR);
  if (mo && top) mo.observe(top, { childList: true, subtree: true });

  // On a phone the autoplay sheet covers the screen and the stock autoplay button that closed it
  // is gone: a tap on its dim backdrop closes it, as a tap on the menu's scrim does.
  // Only a tap that began on the backdrop: the click a phone sends after the tap that opened the
  // sheet lands on it too, and must not close it again.
  const nav = root.querySelector<HTMLElement>('#AutoplayNav');
  const ui = hud.ui;
  let downOnNav = false;
  const onDown = (e: Event): void => void (downOnNav = e.target === nav);
  const onNav = (e: Event): void => {
    const began = downOnNav;
    downOnNav = false;
    if (!ui || !began || e.target !== nav || root.dataset.channel !== 'mobile') return;
    if (ui.autoplayPanel.isOpen && !ui.autoplay.isActive) {
      ui.autoplayPanel.closePanel();
      ui.autoplay.cancelPicker();
    }
  };
  nav?.addEventListener('pointerdown', onDown);
  nav?.addEventListener('click', onNav);

  return () => {
    mo?.disconnect();
    nav?.removeEventListener('pointerdown', onDown);
    nav?.removeEventListener('click', onNav);
    for (const el of marked) el.removeAttribute(OWN_BAR_MARK);
    marked.clear();
    root.removeAttribute(OWN_BAR_ATTR);
  };
}
