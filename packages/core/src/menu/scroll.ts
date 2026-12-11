// How a menu page scrolls: a number and the rules that move it. No Pixi, no DOM.
//
// A drag follows the finger and stretches past either end like a rubber band; letting go with
// speed flings the page, which slows down by friction, and a page left past an end springs back.
// Wheels, keys and `scrollTo` set a target the page glides to. The feel copies pixi-silk's
// ScrollView (the same rubber formula, the same friction and glide rates) so a menu scrolls like
// the rest of a pixi-silk interface.
//
// pixi-silk's own ScrollView is not used for three reasons: it is marked experimental; it starts
// dragging on pointer down, with no slop, so it cannot share a surface with rows that are tapped
// and sliders that are dragged; and it needs a renderer to construct, which leaves its physics
// out of reach of a unit test. This class is stepped by whoever owns the frame (`step(dt)`
// returns false once the page rests, and the menu stops asking for frames).

/** Friction of a fling, per second, as an exponent: `v *= exp(-rate * dt)`. */
const FRICTION = 3.2;
/** The same while the page is past an end: it stops within a few frames. */
const EDGE_FRICTION = 18;
/** A fling slower than this, in pixels a second, is at rest. */
const REST_SPEED = 12;
/** A release starts a fling only when the finger moved this recently, in seconds, and this fast. */
const FLING_WINDOW = 0.06;
const FLING_SPEED = 60;
/** Rates of the glide to a target and of the spring back from past an end (pixi-silk's `damp`). */
const GLIDE_RATE = 16;
const SPRING_RATE = 14;
/** How much of the drag past an end the page follows before the rubber band tightens. */
const RUBBER = 0.55;
/** Fastest fling, in pixels a second: a slip of the finger must not throw a page to its end. */
const MAX_FLING = 6000;
/** Fastest a fling may still be going once it is past an end: it overshoots by a thumb's width, not by a screen. */
const EDGE_SPEED = 1400;

/** The pull of a rubber band: how far the page shows past an end for a drag `over` pixels beyond it. */
export function rubberBand(over: number, size: number): number {
  if (over === 0 || size <= 0) return 0;
  const a = Math.abs(over);
  return (1 - 1 / ((a * RUBBER) / size + 1)) * size * Math.sign(over);
}

/** Frame-rate independent approach to a target, as pixi-silk's `damp`. */
const approach = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);

export type ScrollKey = 'ArrowUp' | 'ArrowDown' | 'PageUp' | 'PageDown' | 'Home' | 'End' | ' ';

export class MenuScroller {
  /** The page's offset: 0 at the top, `max` at the bottom, beyond either while it stretches. */
  y = 0;
  /** Pixels a second, while a fling runs. */
  velocity = 0;
  /** Where a wheel, a key or `scrollTo` is heading. Null while a drag or a fling moves the page. */
  target: number | null = null;
  dragging = false;

  private _view = 0;
  private _content = 0;
  private _grabY = 0;
  private _grabAt = 0;
  private _lastY = 0;
  private _lastT = 0;
  private _dragVelocity = 0;

  /** Height of the window and of the page behind it. Keeps the offset in range. */
  setBounds(view: number, content: number): void {
    this._view = Math.max(0, view);
    this._content = Math.max(0, content);
    if (!this.dragging) {
      this.y = this.clamp(this.y);
      if (this.target !== null) this.target = this.clamp(this.target);
    }
  }

  get view(): number {
    return this._view;
  }

  get content(): number {
    return this._content;
  }

  /** The largest resting offset: 0 when the page fits its window. */
  get max(): number {
    return Math.max(0, this._content - this._view);
  }

  /** True while the page is past an end. */
  get stretched(): boolean {
    return this.y < 0 || this.y > this.max;
  }

  /** True while anything is still moving the page. */
  get moving(): boolean {
    return this.dragging || this.target !== null || this.velocity !== 0 || this.stretched;
  }

  clamp(y: number): number {
    return Math.max(0, Math.min(this.max, y));
  }

  /** A finger went down at `pointerY` (any fixed space) at `time` seconds. Stops a fling under it. */
  dragStart(pointerY: number, time: number): void {
    this.dragging = true;
    this.velocity = 0;
    this.target = null;
    this._grabY = pointerY;
    // A page caught past an end keeps where the finger found it: the grab starts from the raw
    // offset that shows at this stretch, so the page does not jump under the finger.
    this._grabAt = this.unstretch(this.y);
    this._lastY = pointerY;
    this._lastT = time;
    this._dragVelocity = 0;
  }

  dragMove(pointerY: number, time: number): void {
    if (!this.dragging) return;
    const raw = this._grabAt - (pointerY - this._grabY);
    const max = this.max;
    const size = this._view || 1;
    this.y = raw < 0 ? rubberBand(raw, size) : raw > max ? max + rubberBand(raw - max, size) : raw;
    const dt = time - this._lastT;
    if (dt > 0) {
      // A light low-pass over the last moves: one late sample must not decide the fling.
      const v = -(pointerY - this._lastY) / dt;
      this._dragVelocity = this._dragVelocity * 0.4 + v * 0.6;
      this._lastY = pointerY;
      this._lastT = time;
    }
  }

  /** The finger lifted. A quick release flings; a held one leaves the page where it is. */
  dragEnd(time: number): void {
    if (!this.dragging) return;
    this.dragging = false;
    const fresh = time - this._lastT <= FLING_WINDOW;
    const v = fresh ? this._dragVelocity : 0;
    this.velocity = Math.abs(v) >= FLING_SPEED ? Math.max(-MAX_FLING, Math.min(MAX_FLING, v)) : 0;
    this._dragVelocity = 0;
  }

  /** A drag that was taken over by something else: stop following, keep the page where it is. */
  dragCancel(): void {
    this.dragging = false;
    this._dragVelocity = 0;
  }

  /** Glide to an offset; `animate: false` jumps. */
  scrollTo(y: number, animate = true): void {
    const to = this.clamp(y);
    this.velocity = 0;
    if (animate && Math.abs(to - this.y) > 0.5) this.target = to;
    else {
      this.y = to;
      this.target = null;
    }
  }

  scrollBy(dy: number, animate = true): void {
    this.scrollTo((this.target ?? this.clamp(this.y)) + dy, animate);
  }

  /** A wheel event's `deltaY` and `deltaMode` (0 pixels, 1 lines, 2 pages). True when the page will move. */
  wheel(deltaY: number, deltaMode = 0): boolean {
    const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? this._view : 1;
    const from = this.target ?? this.clamp(this.y);
    const to = this.clamp(from + deltaY * unit);
    if (to === from && !this.stretched) return false;
    this.velocity = 0;
    this.target = to;
    return true;
  }

  /** A scroll key. True when the key is one that scrolls (the caller then keeps it from the page). */
  key(key: string, shift = false): boolean {
    const line = 48;
    const page = Math.max(line, this._view * 0.9);
    switch (key) {
      case 'ArrowDown':
        this.scrollBy(line);
        return true;
      case 'ArrowUp':
        this.scrollBy(-line);
        return true;
      case 'PageDown':
        this.scrollBy(page);
        return true;
      case 'PageUp':
        this.scrollBy(-page);
        return true;
      case ' ':
        this.scrollBy(shift ? -page : page);
        return true;
      case 'Home':
        this.scrollTo(0);
        return true;
      case 'End':
        this.scrollTo(this.max);
        return true;
      default:
        return false;
    }
  }

  /** Bring the band `top`..`top + height` of the page into the window, with a margin around it. */
  reveal(top: number, height: number, margin = 16, animate = true): void {
    const from = this.target ?? this.clamp(this.y);
    let to = from;
    if (top - margin < from) to = top - margin;
    else if (top + height + margin > from + this._view) to = top + height + margin - this._view;
    if (to !== from) this.scrollTo(to, animate);
  }

  /** Advance by `dt` seconds. Returns true while the page is still moving. */
  step(dt: number): boolean {
    if (this.dragging) return true;
    const max = this.max;
    const t = Math.max(0, Math.min(0.1, dt));
    if (this.target !== null) {
      this.y = approach(this.y, this.target, GLIDE_RATE, t);
      if (Math.abs(this.y - this.target) < 0.5) {
        this.y = this.target;
        this.target = null;
      }
      return this.target !== null;
    }
    if (this.velocity !== 0) {
      const out = this.y < 0 || this.y > max;
      if (out) this.velocity = Math.max(-EDGE_SPEED, Math.min(EDGE_SPEED, this.velocity));
      this.y += this.velocity * t;
      this.velocity *= Math.exp(-(out ? EDGE_FRICTION : FRICTION) * t);
      if (Math.abs(this.velocity) < REST_SPEED) this.velocity = 0;
      return true;
    }
    if (this.y < 0 || this.y > max) {
      const end = this.y < 0 ? 0 : max;
      this.y = approach(this.y, end, SPRING_RATE, t);
      if (Math.abs(this.y - end) < 0.5) this.y = end;
      return this.y !== end;
    }
    return false;
  }

  /** Stop everything and put the page at an offset in range. */
  reset(y = 0): void {
    this.dragging = false;
    this.velocity = 0;
    this.target = null;
    this.y = this.clamp(y);
  }

  /** The raw drag offset that shows as the stretched offset `y`: the rubber band, inverted. */
  private unstretch(y: number): number {
    const max = this.max;
    const size = this._view || 1;
    const inverse = (shown: number): number => {
      const a = Math.min(Math.abs(shown), size * 0.999);
      return ((1 / (1 - a / size) - 1) * size) / RUBBER;
    };
    if (y < 0) return -inverse(y);
    if (y > max) return max + inverse(y - max);
    return y;
  }
}
