import { describe, expect, it } from 'vitest';
import { STICKY_COLOR_COUNT, hiveConfig, stepStickyColor } from 'src/hive/config';
import { colorSwipe, type ColorSwipeRule } from 'src/hive/swipe';

const rule: ColorSwipeRule = { minRatio: 2, minDistance: 50, minSpeed: 0.5, longDistance: 120 };

describe('colorSwipe', () => {
  it('takes a fast swipe to the right or left', () => {
    expect(colorSwipe(60, 0, 100, rule)).toBe(1);
    expect(colorSwipe(-60, 5, 100, rule)).toBe(-1);
  });

  it('takes a long swipe at any speed', () => {
    expect(colorSwipe(130, 0, 5000, rule)).toBe(1);
    expect(colorSwipe(-120, 0, 5000, rule)).toBe(-1);
  });

  it('ignores a slow swipe that is not long', () => {
    expect(colorSwipe(100, 0, 1000, rule)).toBe(0);
  });

  it('ignores a fast swipe that is too short', () => {
    expect(colorSwipe(40, 0, 10, rule)).toBe(0);
  });

  it('ignores a move that is not sideways enough', () => {
    expect(colorSwipe(200, 101, 100, rule)).toBe(0);
    expect(colorSwipe(200, 100, 100, rule)).toBe(1);
  });

  it('does not divide by zero', () => {
    expect(colorSwipe(60, 0, 0, rule)).toBe(1);
  });

  it('matches the config shape', () => {
    expect(colorSwipe(0, 0, 0, hiveConfig.focus.colorSwipe)).toBe(0);
  });
});

describe('stepStickyColor', () => {
  it('goes to the next and previous color', () => {
    expect(stepStickyColor(2, 1)).toBe(3);
    expect(stepStickyColor(2, -1)).toBe(1);
  });

  it('goes around at the ends', () => {
    expect(stepStickyColor(STICKY_COLOR_COUNT - 1, 1)).toBe(0);
    expect(stepStickyColor(0, -1)).toBe(STICKY_COLOR_COUNT - 1);
  });
});
