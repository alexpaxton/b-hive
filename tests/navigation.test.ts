import { describe, expect, it } from 'vitest';
import { parseStoredStack, screenStackReducer, type Screen } from '../src/navigation/stack';

const list: Screen = { name: 'list' };
const detail3: Screen = { name: 'detail', itemId: 3 };
const form: Screen = { name: 'form' };

describe('screenStackReducer', () => {
  it('push adds a screen on top', () => {
    expect(screenStackReducer([list], { type: 'push', screen: detail3 })).toEqual([list, detail3]);
  });

  it('pop removes the top screen', () => {
    expect(screenStackReducer([list, detail3], { type: 'pop' })).toEqual([list]);
  });

  it('pop does not remove the root screen', () => {
    expect(screenStackReducer([list], { type: 'pop' })).toEqual([list]);
  });

  it('reset with no stack goes back to the list screen', () => {
    expect(screenStackReducer([list, detail3, form], { type: 'reset' })).toEqual([list]);
  });

  it('reset with a valid stack uses it', () => {
    expect(screenStackReducer([list], { type: 'reset', stack: [list, form] })).toEqual([
      list,
      form,
    ]);
  });

  it('reset with a stack that does not start at the list goes back to the list', () => {
    expect(screenStackReducer([list, form], { type: 'reset', stack: [form] })).toEqual([list]);
  });

  it('does not change the input stack', () => {
    const stack: Screen[] = [list];
    screenStackReducer(stack, { type: 'push', screen: form });
    expect(stack).toEqual([list]);
  });
});

describe('parseStoredStack', () => {
  it('gives the list screen for null', () => {
    expect(parseStoredStack(null)).toEqual([list]);
  });

  it('gives the list screen for bad JSON', () => {
    expect(parseStoredStack('{not json')).toEqual([list]);
  });

  it('gives the list screen for JSON of the wrong shape', () => {
    expect(parseStoredStack('42')).toEqual([list]);
    expect(parseStoredStack('[]')).toEqual([list]);
    expect(parseStoredStack('[{"name":"unknown"}]')).toEqual([list]);
    expect(parseStoredStack('[{"name":"list"},{"name":"detail","itemId":"3"}]')).toEqual([list]);
    expect(parseStoredStack('[{"name":"form"}]')).toEqual([list]);
  });

  it('reads a valid stack', () => {
    expect(parseStoredStack(JSON.stringify([list, detail3, form]))).toEqual([list, detail3, form]);
  });

  it('round-trips with the reducer output', () => {
    const stack = screenStackReducer([list], { type: 'push', screen: form });
    expect(parseStoredStack(JSON.stringify(stack))).toEqual(stack);
  });
});

describe('hive screen', () => {
  it('is a valid stored screen', () => {
    const stack: Screen[] = [list, { name: 'hive' }];
    expect(parseStoredStack(JSON.stringify(stack))).toEqual(stack);
  });
});
