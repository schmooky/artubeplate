// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { OWN_BAR_MARK, hideStockBar, markStockBar } from '../src/hud/own-bar';
import { measureHudKeepOut } from '../src/scenes/hud-area';

/** The HUD's markup as far as it matters here: the strip, the bar, its panels. */
function mountHud(): HTMLElement {
  document.body.innerHTML = `
    <div id="open-slot-ui" data-channel="mobile">
      <div id="CoreOverlay"><span>12:00</span></div>
      <div id="UiWrapper">
        <div id="ActionPanel"><button id="PlaceBetBtn" aria-label="Spin"></button><button id="AutoplayBtn"></button></div>
        <div id="Panels">
          <div id="AutoplayNav"><button id="StartAutoplayBtn"></button></div>
          <div id="BetArea"><button id="BetAmountIncrease"></button></div>
        </div>
      </div>
    </div>`;
  return document.getElementById('open-slot-ui')!;
}

const mark = (id: string): string | null => document.getElementById(id)!.getAttribute(OWN_BAR_MARK);

afterEach(() => {
  document.body.innerHTML = '';
  document.getElementById('artubeplate-own-bar')?.remove();
});

describe('hideStockBar', () => {
  it('hides every part of the bar but its panels, and leaves the strip alone', () => {
    const root = mountHud();
    const undo = hideStockBar({ root });
    expect(root.getAttribute('data-bar')).toBe('own');
    expect(mark('ActionPanel')).toBe('hide');
    expect(mark('BetArea')).toBe('hide');
    expect(mark('Panels')).toBe('chain');
    expect(mark('UiWrapper')).toBe('chain');
    expect(mark('AutoplayNav')).toBeNull();
    expect(mark('CoreOverlay')).toBeNull();
    // Still in the DOM and in the accessibility tree: no display none, no aria-hidden.
    const spin = document.getElementById('PlaceBetBtn')!;
    expect(spin.isConnected).toBe(true);
    expect(spin.closest('[aria-hidden="true"]')).toBeNull();
    expect(document.getElementById('artubeplate-own-bar')?.textContent).toContain('pointer-events: none');
    undo();
    expect(root.hasAttribute('data-bar')).toBe(false);
    expect(document.querySelector(`[${OWN_BAR_MARK}]`)).toBeNull();
  });

  it('marks what the binding adds later', async () => {
    const root = mountHud();
    const undo = hideStockBar({ root });
    const late = document.createElement('div');
    late.id = 'LateRow';
    document.getElementById('UiWrapper')!.appendChild(late);
    await new Promise((r) => setTimeout(r, 0));
    expect(mark('LateRow')).toBe('hide');
    undo();
  });

  it('hides a bar with nothing kept whole', () => {
    const root = mountHud();
    document.getElementById('Panels')!.remove();
    const marked = markStockBar(document.getElementById('UiWrapper')!);
    expect([...marked].map((e) => e.id)).toEqual(['UiWrapper']);
    expect(root.querySelector('#UiWrapper')!.getAttribute(OWN_BAR_MARK)).toBe('hide');
  });

  it('closes the autoplay sheet on a tap on its backdrop, on a phone', () => {
    const root = mountHud();
    const calls: string[] = [];
    const ui = {
      autoplayPanel: { isOpen: true, closePanel: () => calls.push('close') },
      autoplay: { isActive: false, cancelPicker: () => calls.push('cancel') },
    };
    const undo = hideStockBar({ root, ui });
    const nav = document.getElementById('AutoplayNav')!;
    document.getElementById('StartAutoplayBtn')!.click();
    // The click a phone sends after the tap that opened the sheet: no pointerdown on the backdrop.
    nav.click();
    expect(calls).toEqual([]);
    nav.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    nav.click();
    expect(calls).toEqual(['close', 'cancel']);
    undo();
  });

  it('leaves the whole host to the game: no keep-out for the stock bar', () => {
    const root = mountHud();
    const undo = hideStockBar({ root });
    expect(measureHudKeepOut(document.body)).toEqual([]);
    undo();
  });
});
