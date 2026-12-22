/**
 * Motion helpers for the Handover attention cards. Pure presentation: nothing here reads or changes report data.
 * Every effect checks `motionAllowed()` first, so with `prefers-reduced-motion: reduce` (or without matchMedia, as in
 * unit tests) numbers are final at once and nothing flies, scans or scrambles.
 */
export function motionAllowed(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** True only for a real mouse; touch and pen get no hover effects (a tap opens the panel instead). */
export const isHoverPointer = (e: PointerEvent): boolean => e.pointerType === 'mouse';

/** True when keyboard focus (not a mouse click) put focus on the element. */
export function isKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

export const DECODE_MS = 650;
export const DECODE_START_MS = 200;
export const DECODE_STEP_MS = 90;

/**
 * The text of a number part-way through decoding: digits that are not yet "settled" are random, settled ones (from the
 * left) are final. Non-digit characters never change, so the width stays fixed (the number is tabular-nums).
 */
export function decodeFrame(final: string, progress: number, random: () => number = Math.random): string {
  if (progress >= 1) return final;
  return [...final].map((ch, i) => (progress > (i + 1) / (final.length + 1) || !/\d/.test(ch) ? ch : String(Math.floor(random() * 10)))).join('');
}

/** Runs the decode animation; returns a cancel function. The final value is always written last. */
export function runDecode(final: string, write: (text: string) => void, delayMs = 0, done?: () => void): () => void {
  let raf = 0;
  let timer = 0;
  let cancelled = false;
  const start = (): void => {
    const t0 = performance.now();
    const step = (now: number): void => {
      if (cancelled) return;
      const k = (now - t0) / DECODE_MS;
      write(decodeFrame(final, k));
      if (k < 1) raf = requestAnimationFrame(step);
      else done?.();
    };
    raf = requestAnimationFrame(step);
  };
  if (delayMs > 0) timer = window.setTimeout(start, delayMs);
  else start();
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
    write(final);
  };
}
