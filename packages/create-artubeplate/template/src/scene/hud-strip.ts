// The HUD's top strip: the clock, the game's name and the maximum win, written over the top left
// of the game. The kit's play area ends above the bar but starts at the top of the screen, so the
// layout asks here where the strip's text ends and starts under it.

import type { ScreenRect } from '../layout';

const STRIP = '#open-slot-ui #CoreOverlay';

/** The strip's text as one box in the host's CSS pixels, or null when the HUD shows none. */
export function measureHudStrip(host: Element | null): ScreenRect | null {
  const strip = document.querySelector(STRIP);
  if (!strip) return null;
  const origin = host?.getBoundingClientRect();
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  // The strip itself spans the screen: its leaves are what is written.
  for (const el of Array.from(strip.querySelectorAll('*'))) {
    if (el.childElementCount) continue;
    const b = el.getBoundingClientRect();
    if (!(b.width > 0) || !(b.height > 0)) continue;
    left = Math.min(left, b.left);
    top = Math.min(top, b.top);
    right = Math.max(right, b.right);
    bottom = Math.max(bottom, b.bottom);
  }
  if (!(right > left) || !(bottom > top)) return null;
  const pad = 6;
  return { x: left - (origin?.left ?? 0), y: top - (origin?.top ?? 0), width: right - left + pad, height: bottom - top + pad };
}
