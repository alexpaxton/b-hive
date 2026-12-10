import { domAnimation, LazyMotion, m } from 'motion/react';
import type { ReactNode } from 'react';
import { useDraggable } from 'src/gestures/useDraggable';

interface DraggableProps {
  label: string;
  className?: string;
  children: ReactNode;
}

/** A box the user can drag sideways. It springs back when let go. */
export function Draggable({ label, className, children }: DraggableProps) {
  const { ref, x } = useDraggable<HTMLDivElement>();
  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        ref={ref}
        role="group"
        aria-label={label}
        className={className}
        style={{ x, touchAction: 'pan-y' }}
      >
        {children}
      </m.div>
    </LazyMotion>
  );
}
