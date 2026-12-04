/** Width in px of the left screen edge zone where iOS starts the swipe-back gesture. */
export const EDGE_ZONE = 24;

const INTERACTIVE_SELECTOR = 'input, textarea, button, a, select, [contenteditable]';
const TEXT_FIELD_SELECTOR = 'input, textarea, [contenteditable]';

/**
 * True when a touch starts where iOS starts the swipe-back gesture.
 * Only the left edge: the app adds no browser history, so there is nothing to swipe forward to.
 * Blocking the right edge too would stop scrolling there for no gain.
 */
export function isBackSwipeTouch(x: number, edge = EDGE_ZONE): boolean {
  return x < edge;
}

function isInside(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

/** Stops Safari pinch zoom, the long-press menu and the edge swipe-back. Returns a cleanup function. */
export function blockNativeGestures(): () => void {
  const prevent = (event: Event) => {
    event.preventDefault();
  };

  const onContextMenu = (event: Event) => {
    if (!isInside(event.target, TEXT_FIELD_SELECTOR)) event.preventDefault();
  };

  const onTouchStart = (event: TouchEvent) => {
    // changedTouches holds the fingers that just touched down. touches[0] can be an older finger.
    const edgeTouch = Array.from(event.changedTouches).find((t) => isBackSwipeTouch(t.clientX));
    if (!edgeTouch) return;
    if (isInside(edgeTouch.target, INTERACTIVE_SELECTOR)) return;
    event.preventDefault();
  };

  const active = { passive: false } as const;
  const gestureEvents = ['gesturestart', 'gesturechange', 'gestureend'];
  for (const name of gestureEvents) document.addEventListener(name, prevent, active);
  document.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('touchstart', onTouchStart, active);

  return () => {
    for (const name of gestureEvents) document.removeEventListener(name, prevent);
    document.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('touchstart', onTouchStart);
  };
}
