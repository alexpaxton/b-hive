import { createContext } from 'react';
import type { Direction } from '../gestures';
import type { Screen } from './stack';

export interface Navigation {
  stack: Screen[];
  direction: Direction;
  push: (screen: Screen) => void;
  pop: () => void;
  reset: () => void;
}

export const NavigationContext = createContext<Navigation | null>(null);
