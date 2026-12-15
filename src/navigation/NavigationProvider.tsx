import { useEffect, useMemo, useReducer, type ReactNode } from 'react';
import type { Direction } from 'src/gestures';
import { NavigationContext, type Navigation } from 'src/navigation/context';
import {
  parseStoredStack,
  screenStackReducer,
  STORAGE_KEY,
  type Screen,
  type StackAction,
} from 'src/navigation/stack';

interface State {
  stack: Screen[];
  direction: Direction;
}

function reducer(state: State, action: StackAction): State {
  return {
    stack: screenStackReducer(state.stack, action),
    direction: action.type === 'push' ? 1 : -1,
  };
}

function loadState(): State {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked. Start on the list screen.
  }
  return { stack: parseStoredStack(raw), direction: 1 };
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.stack));
    } catch {
      // Not saved. The app still works for this session.
    }
  }, [state.stack]);

  const nav = useMemo<Navigation>(
    () => ({
      stack: state.stack,
      direction: state.direction,
      push: (screen) => {
        dispatch({ type: 'push', screen });
      },
      pop: () => {
        dispatch({ type: 'pop' });
      },
      reset: () => {
        dispatch({ type: 'reset' });
      },
    }),
    [state],
  );

  return <NavigationContext value={nav}>{children}</NavigationContext>;
}
