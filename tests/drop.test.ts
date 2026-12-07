import { describe, expect, it } from 'vitest';
import { resolveDrop, type DropInput } from '../src/hive/drop';
import { cellKey, cellToPoint, makeLayout, visibleCells, type Cell } from '../src/hive/grid';

const layout = makeLayout({ x: 200, y: 400 }, 60, 6);
const cells = visibleCells(layout, { x: 0, y: 0, width: 400, height: 800 });
const at = (cell: Cell) => cellToPoint(layout, cell);

function input(over: Partial<DropInput>): DropInput {
  return {
    layout,
    cells,
    occupants: new Map(),
    draggedId: null,
    pointer: at({ q: 1, r: 0 }),
    ...over,
  };
}

describe('resolveDrop', () => {
  it('drops on the stack when the pointer is in the stack cell', () => {
    expect(resolveDrop(input({ pointer: { x: 210, y: 405 } }))).toEqual({ kind: 'stack' });
  });

  it('counts the gap next to the stack as the stack', () => {
    // 31px right of the center is past the hex edge (26px) but inside its slot (about 29.6px).
    expect(resolveDrop(input({ pointer: { x: 228, y: 400 } }))).toEqual({ kind: 'stack' });
  });

  it('counts the gap between two cells as the nearer cell', () => {
    const a = at({ q: 1, r: 0 });
    const b = at({ q: 2, r: 0 });
    const gapLeft = { x: (a.x + b.x) / 2 - 1, y: a.y };
    const gapRight = { x: (a.x + b.x) / 2 + 1, y: a.y };
    expect(resolveDrop(input({ pointer: gapLeft }))).toEqual({
      kind: 'cell',
      cell: { q: 1, r: 0 },
    });
    expect(resolveDrop(input({ pointer: gapRight }))).toEqual({
      kind: 'cell',
      cell: { q: 2, r: 0 },
    });
  });

  it('snaps to the free cell under the sticky', () => {
    expect(resolveDrop(input({ pointer: at({ q: 2, r: -1 }) }))).toEqual({
      kind: 'cell',
      cell: { q: 2, r: -1 },
    });
  });

  it('snaps a new sticky over a taken cell to the nearest free cell', () => {
    const occupants = new Map([[cellKey({ q: 2, r: 0 }), 7]]);
    const p = at({ q: 2, r: 0 });
    const result = resolveDrop(input({ occupants, pointer: { x: p.x + 20, y: p.y } }));
    expect(result).toEqual({ kind: 'cell', cell: { q: 3, r: 0 } });
  });

  it('swaps when an existing sticky is over another sticky', () => {
    const occupants = new Map([
      [cellKey({ q: 1, r: 0 }), 1],
      [cellKey({ q: 2, r: 0 }), 2],
    ]);
    const result = resolveDrop(input({ occupants, draggedId: 1, pointer: at({ q: 2, r: 0 }) }));
    expect(result).toEqual({ kind: 'swap', cell: { q: 2, r: 0 }, otherId: 2 });
  });

  it('counts the cell of the dragged sticky as free', () => {
    const occupants = new Map([[cellKey({ q: 1, r: 0 }), 1]]);
    const result = resolveDrop(input({ occupants, draggedId: 1, pointer: at({ q: 1, r: 0 }) }));
    expect(result).toEqual({ kind: 'cell', cell: { q: 1, r: 0 } });
  });

  it('snaps from outside the grid to the nearest free cell on the screen', () => {
    const result = resolveDrop(input({ pointer: { x: -500, y: 400 } }));
    expect(result.kind).toBe('cell');
    if (result.kind === 'cell') expect(cells.map(cellKey)).toContain(cellKey(result.cell));
  });

  it('does not drop on a cell that is left out of the cells, such as the back button', () => {
    const back = { q: 1, r: 0 };
    const withoutBack = cells.filter((cell) => cellKey(cell) !== cellKey(back));
    const result = resolveDrop(input({ cells: withoutBack, pointer: at(back) }));
    expect(result.kind).toBe('cell');
    if (result.kind === 'cell') expect(cellKey(result.cell)).not.toBe(cellKey(back));
  });

  it('gives none when no cell is free', () => {
    const occupants = new Map(cells.map((cell, i) => [cellKey(cell), i + 1]));
    expect(resolveDrop(input({ occupants, pointer: { x: -500, y: 400 } }))).toEqual({
      kind: 'none',
    });
  });
});
