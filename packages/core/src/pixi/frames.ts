// Pixi's ticker asks for the next frame only once the frame before has returned. A frame that
// throws (a listener, or the renderer drawing an object that was destroyed under it) is then the
// last one: nothing moves or draws again, the reels and every animation with it, and a round in
// flight never ends. `keepFramesComing` catches what a frame throws, reports it and lets the
// next frame come: one bad frame, not a game that stands still.

/** The part of a Pixi `Ticker` this needs. */
export interface FrameTicker {
  update(currentTime?: number): void;
  lastTime: number;
}

export type FrameErrorHandler = (error: unknown) => void;

const REPEAT_MS = 5000;

/** The default report: the first error of a kind in full, then one line every 5 s while it keeps coming. */
export function consoleFrameErrors(): FrameErrorHandler {
  const seen = new Map<string, { count: number; told: number }>();
  return (error) => {
    const key = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    const now = Date.now();
    const known = seen.get(key);
    if (!known) {
      seen.set(key, { count: 1, told: now });
      console.error('artubeplate: a frame threw. The rest of that frame was not played or drawn; the frames go on.', error);
    } else if (++known.count && now - known.told >= REPEAT_MS) {
      known.told = now;
      console.error(`artubeplate: a frame threw again (${known.count} frames so far): ${key}`);
    }
  };
}

/**
 * Keep a ticker's frames coming when one of them throws. What a frame throws goes to `onError`
 * (default: the console), the listeners after the one that threw are skipped for that frame, and
 * the next frame is asked for as usual. Returns the function that takes the guard off.
 */
export function keepFramesComing(ticker: FrameTicker, onError: FrameErrorHandler = consoleFrameErrors()): () => void {
  const update = ticker.update;
  const guarded = function (this: FrameTicker, currentTime: number = performance.now()): void {
    try {
      update.call(this, currentTime);
    } catch (error) {
      // The frame ends where it threw. Its time has passed all the same: the next frame is not twice as long.
      this.lastTime = currentTime;
      try {
        onError(error);
      } catch (again) {
        console.error('artubeplate: the frame error handler threw; the frames go on all the same', again, error);
      }
    }
  };
  ticker.update = guarded;
  return () => {
    if (ticker.update === guarded) ticker.update = update;
  };
}
