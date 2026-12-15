import { useEffect } from 'react';
import {
  computeKeyboardLayout,
  EDITABLE_SELECTOR,
  nextBaseHeights,
  type BaseHeights,
} from 'src/layout/keyboard';

/** How long to update on each animation frame after a focus or viewport event. */
const ANIMATION_MS = 600;

/**
 * Keeps the app frame above the iOS keyboard.
 * Sets --app-h and --app-y on <html>, and the data-kb attribute while the keyboard is open.
 */
export function useKeyboardViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let bases: BaseHeights = { [window.innerWidth]: vv.height };
    let frame = 0;
    let loopUntil = 0;

    const sync = () => {
      if (Math.abs(vv.scale - 1) > 0.01) return;
      const width = window.innerWidth;
      bases = nextBaseHeights(bases, vv.height, width);
      const editableFocused = document.activeElement?.matches(EDITABLE_SELECTOR) ?? false;
      const layout = computeKeyboardLayout({
        baseHeight: bases[width] ?? vv.height,
        viewportHeight: vv.height,
        offsetTop: vv.offsetTop,
        scale: vv.scale,
        editableFocused,
      });
      root.style.setProperty('--app-h', layout.appHeight);
      root.style.setProperty('--app-y', layout.appOffset);
      root.toggleAttribute('data-kb', layout.open);
      if (layout.open && window.scrollY !== 0) window.scrollTo(0, 0);
    };

    const tick = () => {
      sync();
      frame = performance.now() < loopUntil ? requestAnimationFrame(tick) : 0;
    };

    // Update on every frame for a short time, because iOS moves the page while the keyboard animates.
    const startLoop = () => {
      loopUntil = performance.now() + ANIMATION_MS;
      if (frame === 0) frame = requestAnimationFrame(tick);
      sync();
    };

    vv.addEventListener('resize', startLoop);
    vv.addEventListener('scroll', startLoop);
    document.addEventListener('focusin', startLoop);
    document.addEventListener('focusout', startLoop);
    sync();

    return () => {
      vv.removeEventListener('resize', startLoop);
      vv.removeEventListener('scroll', startLoop);
      document.removeEventListener('focusin', startLoop);
      document.removeEventListener('focusout', startLoop);
      cancelAnimationFrame(frame);
      root.style.removeProperty('--app-h');
      root.style.removeProperty('--app-y');
      root.removeAttribute('data-kb');
    };
  }, []);
}
