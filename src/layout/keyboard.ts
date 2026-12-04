export interface KeyboardLayoutInput {
  baseHeight: number;
  viewportHeight: number;
  offsetTop: number;
  scale: number;
  editableFocused: boolean;
}

export interface KeyboardLayout {
  open: boolean;
  appHeight: string;
  appOffset: string;
}

/** The keyboard counts as open only when it takes more than this many px. */
export const KEYBOARD_MIN_HEIGHT = 100;

const CLOSED: KeyboardLayout = { open: false, appHeight: '100%', appOffset: '0px' };

/**
 * Gives the app frame size and offset for the current visual viewport.
 * Do not compare with window.innerHeight: iOS shrinks it too when the keyboard opens.
 */
export function computeKeyboardLayout(input: KeyboardLayoutInput): KeyboardLayout {
  const { baseHeight, viewportHeight, offsetTop, scale, editableFocused } = input;
  if (Math.abs(scale - 1) > 0.01) return CLOSED;
  const open = editableFocused && baseHeight - viewportHeight > KEYBOARD_MIN_HEIGHT;
  if (!open) return CLOSED;
  return { open, appHeight: `${String(viewportHeight)}px`, appOffset: `${String(offsetTop)}px` };
}

/** Largest viewport height seen for each screen width (one entry per orientation). */
export type BaseHeights = Readonly<Record<number, number>>;

/**
 * Records the viewport height for the current width and keeps the largest one.
 * Heights are kept per width, so after a rotation with the keyboard open
 * the height from before the rotation is still known.
 */
export function nextBaseHeights(
  prev: BaseHeights,
  viewportHeight: number,
  width: number,
): BaseHeights {
  const known = prev[width];
  if (known !== undefined && known >= viewportHeight) return prev;
  return { ...prev, [width]: viewportHeight };
}

export const EDITABLE_SELECTOR = 'input, textarea, [contenteditable]';
