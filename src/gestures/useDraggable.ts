import { useDrag } from '@use-gesture/react';
import { animate, useMotionValue, type MotionValue } from 'motion/react';
import { useRef, type RefObject } from 'react';

export interface Draggable<T extends HTMLElement> {
  ref: RefObject<T | null>;
  x: MotionValue<number>;
}

const springBack = { type: 'spring', stiffness: 500, damping: 40 } as const;

/** Lets the user drag an element sideways. On release it springs back to where it started. */
export function useDraggable<T extends HTMLElement>(): Draggable<T> {
  const ref = useRef<T>(null);
  const x = useMotionValue(0);

  useDrag(
    ({ down, movement: [mx] }) => {
      if (down) {
        x.stop();
        x.set(mx);
      } else {
        void animate(x, 0, springBack);
      }
    },
    { target: ref, axis: 'x', filterTaps: true, pointer: { touch: true } },
  );

  return { ref, x };
}
