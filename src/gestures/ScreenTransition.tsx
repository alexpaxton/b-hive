import { AnimatePresence, domAnimation, LazyMotion, m, type Variants } from 'motion/react';
import type { ReactNode } from 'react';

/** 1 = push (new screen comes in from the right), -1 = pop (top screen goes out to the right). */
export type Direction = 1 | -1;

const variants: Variants = {
  enter: (d: Direction) => ({ x: d > 0 ? '100%' : '-30%', zIndex: d > 0 ? 1 : 0 }),
  center: (d: Direction) => ({ x: '0%', zIndex: d > 0 ? 1 : 0, pointerEvents: 'auto' }),
  // The leaving screen must not take taps. Otherwise a fast double tap on Back pops two screens.
  exit: (d: Direction) => ({
    x: d > 0 ? '-30%' : '100%',
    zIndex: d > 0 ? 0 : 1,
    pointerEvents: 'none',
  }),
};

const transition = { type: 'tween', ease: [0.32, 0.72, 0, 1], duration: 0.35 } as const;

interface ScreenTransitionProps {
  screenKey: string;
  direction: Direction;
  className?: string;
  children: ReactNode;
}

/** Slides screens in and out like an iOS navigation stack. */
export function ScreenTransition({
  screenKey,
  direction,
  className,
  children,
}: ScreenTransitionProps) {
  return (
    <LazyMotion features={domAnimation} strict>
      <AnimatePresence initial={false} custom={direction}>
        <m.div
          key={screenKey}
          className={className}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={transition}
        >
          {children}
        </m.div>
      </AnimatePresence>
    </LazyMotion>
  );
}
