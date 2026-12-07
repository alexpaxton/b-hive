export type Screen =
  { name: 'list' } | { name: 'detail'; itemId: number } | { name: 'form' } | { name: 'hive' };

export type StackAction =
  { type: 'push'; screen: Screen } | { type: 'pop' } | { type: 'reset'; stack?: Screen[] };

export const STORAGE_KEY = 'b-hive:screens';
export const MAX_STACK = 50;
export const ROOT_SCREEN: Screen = { name: 'list' };

export function initialStack(): Screen[] {
  return [ROOT_SCREEN];
}

/** Pure stack reducer. The root screen is never popped. */
export function screenStackReducer(stack: Screen[], action: StackAction): Screen[] {
  switch (action.type) {
    case 'push':
      return stack.length >= MAX_STACK ? stack : [...stack, action.screen];
    case 'pop':
      return stack.length > 1 ? stack.slice(0, -1) : stack;
    case 'reset':
      return action.stack && isValidStack(action.stack) ? action.stack : initialStack();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isScreen(value: unknown): value is Screen {
  if (!isRecord(value)) return false;
  switch (value.name) {
    case 'list':
    case 'form':
    case 'hive':
      return true;
    case 'detail':
      return typeof value.itemId === 'number' && Number.isInteger(value.itemId) && value.itemId > 0;
    default:
      return false;
  }
}

function isValidStack(value: unknown): value is Screen[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_STACK &&
    value.every(isScreen) &&
    (value[0] as Screen).name === 'list'
  );
}

/** Reads a stored stack. Bad or missing data gives the list screen alone. */
export function parseStoredStack(raw: string | null): Screen[] {
  if (raw === null) return initialStack();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return initialStack();
  }
  if (!isValidStack(value)) return initialStack();
  return value.map((screen): Screen =>
    screen.name === 'detail' ? { name: 'detail', itemId: screen.itemId } : { name: screen.name },
  );
}

export function topScreen(stack: Screen[]): Screen {
  return stack[stack.length - 1] ?? ROOT_SCREEN;
}

export function screenKey(stack: Screen[]): string {
  const top = topScreen(stack);
  const id = top.name === 'detail' ? `-${String(top.itemId)}` : '';
  return `${String(stack.length)}-${top.name}${id}`;
}
