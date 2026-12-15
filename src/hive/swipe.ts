/** The rule for a sideways swipe that changes the color of the focused sticky. */
export interface ColorSwipeRule {
  /** A swipe must go sideways at least this many times as far as up or down. */
  minRatio: number;
  /** A fast swipe must move at least this far (px). */
  minDistance: number;
  /** A fast swipe must move at least this fast on average (px per ms). */
  minSpeed: number;
  /** A swipe this long (px) counts at any speed. */
  longDistance: number;
}

/**
 * Tells if a press was a sideways color swipe.
 * dx and dy are the move from press to release, in px. ms is the time of the press.
 * Returns -1 for a swipe to the left, 1 for a swipe to the right, and 0 for no swipe.
 */
export function colorSwipe(dx: number, dy: number, ms: number, rule: ColorSwipeRule): -1 | 0 | 1 {
  const distance = Math.abs(dx);
  if (distance < rule.minRatio * Math.abs(dy)) return 0;
  const long = distance >= rule.longDistance;
  const fast = distance >= rule.minDistance && distance / Math.max(ms, 1) >= rule.minSpeed;
  if (!long && !fast) return 0;
  return dx < 0 ? -1 : 1;
}
