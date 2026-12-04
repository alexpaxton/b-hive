import { describe, expect, it } from 'vitest';
import { computeKeyboardLayout } from '../src/layout/keyboard';
import { nextBaseHeights } from '../src/layout/keyboard';

const closed = { open: false, appHeight: '100%', appOffset: '0px' };

describe('computeKeyboardLayout', () => {
  it('opens with iOS 18.6 installed app numbers', () => {
    expect(
      computeKeyboardLayout({
        baseHeight: 812,
        viewportHeight: 494,
        offsetTop: 318,
        scale: 1,
        editableFocused: true,
      }),
    ).toEqual({ open: true, appHeight: '494px', appOffset: '318px' });
  });

  it('opens with iOS 26.3 Safari numbers', () => {
    expect(
      computeKeyboardLayout({
        baseHeight: 714,
        viewportHeight: 377,
        offsetTop: 337,
        scale: 1,
        editableFocused: true,
      }),
    ).toEqual({ open: true, appHeight: '377px', appOffset: '337px' });
  });

  it('stays closed when no editable element has focus', () => {
    expect(
      computeKeyboardLayout({
        baseHeight: 812,
        viewportHeight: 494,
        offsetTop: 318,
        scale: 1,
        editableFocused: false,
      }),
    ).toEqual(closed);
  });

  it('stays closed when the viewport did not shrink', () => {
    expect(
      computeKeyboardLayout({
        baseHeight: 812,
        viewportHeight: 812,
        offsetTop: 0,
        scale: 1,
        editableFocused: true,
      }),
    ).toEqual(closed);
  });

  it('needs a shrink of more than 100px', () => {
    const input = { baseHeight: 812, offsetTop: 0, scale: 1, editableFocused: true };
    expect(computeKeyboardLayout({ ...input, viewportHeight: 712 })).toEqual(closed);
    expect(computeKeyboardLayout({ ...input, viewportHeight: 711 })).toEqual({
      open: true,
      appHeight: '711px',
      appOffset: '0px',
    });
  });

  it('stays closed when the page is zoomed', () => {
    const input = {
      baseHeight: 812,
      viewportHeight: 494,
      offsetTop: 318,
      editableFocused: true,
    };
    expect(computeKeyboardLayout({ ...input, scale: 1.5 })).toEqual(closed);
    expect(computeKeyboardLayout({ ...input, scale: 0.98 })).toEqual(closed);
  });

  it('accepts a scale within 0.01 of 1', () => {
    expect(
      computeKeyboardLayout({
        baseHeight: 812,
        viewportHeight: 494,
        offsetTop: 318,
        scale: 1.005,
        editableFocused: true,
      }).open,
    ).toBe(true);
  });
});

describe('nextBaseHeights', () => {
  it('keeps the largest height for a width', () => {
    let bases = nextBaseHeights({}, 812, 402);
    bases = nextBaseHeights(bases, 494, 402);
    expect(bases[402]).toBe(812);
  });

  it('keeps the height for each width, so a rotation does not lose it', () => {
    let bases = nextBaseHeights({}, 812, 402);
    bases = nextBaseHeights(bases, 300, 874); // landscape with keyboard open
    bases = nextBaseHeights(bases, 494, 402); // back to portrait, keyboard still open
    expect(bases[402]).toBe(812);
    expect(bases[874]).toBe(300);
  });

  it('returns the same object when nothing changes', () => {
    const bases = nextBaseHeights({}, 812, 402);
    expect(nextBaseHeights(bases, 500, 402)).toBe(bases);
  });
});
