import { VIEW } from './config';
import type { Quality } from './save';

/** How sharp the picture is, and so how hard the graphics chip works. [most pixels per point on Retina, share on other displays] */
const LEVELS: Record<Quality, [number, number]> = { high: [VIEW.maxPixelRatio, 1], medium: [1.5, 0.85], low: [1, 0.7] };
export const QUALITIES: Quality[] = ['low', 'medium', 'high'];

export function pixelRatio(quality: Quality, screen = devicePixelRatio || 1) {
  const [most, share] = LEVELS[quality];
  return screen > 1 ? Math.min(screen, most) : screen * share;
}

/** When to give up some sharpness for speed. */
const SLOW = {
  /** Share of the chosen sharpness, step by step. */
  steps: [1, 0.85, 0.7, 0.55],
  /** Frames that make one measurement, and the first ones after a change that do not count. */
  frames: 90, settle: 40,
  /** Average milliseconds per frame that count as too slow (60 a second is 16.7). */
  limit: 18.5,
  /** A step has to make frames at least this much shorter to be worth it. */
  gain: 0.94,
};

/**
 * Lowers the resolution while frames keep coming late. If that does not help, the picture was never
 * the problem (a browser saving battery draws 30 a second whatever the size), so it goes back to sharp.
 */
export class Governor {
  private step = 0; private wait = SLOW.settle; private n = 0; private sum = 0;
  /** Average before the last steps, and how many of them in a row did nothing. */
  private before = 0; private vain = 0; private done = false;

  get scale() { return SLOW.steps[this.step]; }
  /** Skip what comes next: a new screen, a resize, a return to the window. */
  pause() { this.wait = SLOW.settle; this.n = this.sum = 0; }
  /** Start afresh, for a newly chosen quality. */
  reset() { this.step = this.before = this.vain = 0; this.done = false; this.pause(); }
  /** Milliseconds since the last frame. True when the scale has changed. */
  frame(ms: number) {
    if (this.done) return false;
    if (this.wait > 0) { this.wait--; return false; }
    this.sum += Math.min(ms, 50); // one long hiccup is not a slow computer
    if (++this.n < SLOW.frames) return false;
    const mean = this.sum / this.n;
    this.n = this.sum = 0;
    if (this.before) {
      this.vain = mean > this.before * SLOW.gain ? this.vain + 1 : 0;
      if (this.vain >= 2) { this.step = Math.max(0, this.step - this.vain); this.done = true; this.pause(); return true; }
    }
    this.before = 0;
    if (mean <= SLOW.limit || this.step === SLOW.steps.length - 1) return false;
    this.before = mean; this.step++; this.pause();
    return true;
  }
}
