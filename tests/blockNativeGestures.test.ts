import { describe, expect, it } from 'vitest';
import { isBackSwipeTouch } from '../src/layout/blockNativeGestures';

describe('isBackSwipeTouch', () => {
  it('is true near the left edge', () => {
    expect(isBackSwipeTouch(0)).toBe(true);
    expect(isBackSwipeTouch(23)).toBe(true);
  });

  it('is false at the edge limit, in the middle and at the right edge', () => {
    expect(isBackSwipeTouch(24)).toBe(false);
    expect(isBackSwipeTouch(195)).toBe(false);
    expect(isBackSwipeTouch(389)).toBe(false);
  });

  it('uses a custom edge width', () => {
    expect(isBackSwipeTouch(30, 40)).toBe(true);
    expect(isBackSwipeTouch(30, 20)).toBe(false);
  });
});
