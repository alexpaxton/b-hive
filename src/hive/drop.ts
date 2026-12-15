import {
  cellKey,
  cellToPoint,
  distance,
  pointToCell,
  sameCell,
  STACK_CELL,
  type Cell,
  type GridLayout,
  type Point,
} from 'src/hive/grid';

export type DropTarget =
  /** A free cell. */
  | { kind: 'cell'; cell: Cell }
  /** A cell with another sticky. The two stickies change places. */
  | { kind: 'swap'; cell: Cell; otherId: number }
  /** The stack. A sticky dropped here is deleted. */
  | { kind: 'stack' }
  /** Nowhere to go. The sticky goes back. */
  | { kind: 'none' };

export interface DropInput {
  layout: GridLayout;
  /** Cells on the screen, without the stack cell. */
  cells: readonly Cell[];
  /** Sticky id by cell key. */
  occupants: ReadonlyMap<string, number>;
  /** The sticky being dragged. Null for a new sticky from the stack. */
  draggedId: number | null;
  /** The pointer (finger or cursor) position. */
  pointer: Point;
}

/**
 * Where a dragged sticky goes if the user lets go now. The cell under the pointer decides.
 * Gaps between hexes are only visual: every point belongs to the nearest cell.
 */
export function resolveDrop(input: DropInput): DropTarget {
  const { layout, cells, occupants, draggedId, pointer } = input;
  const hover = pointToCell(layout, pointer);
  if (sameCell(hover, STACK_CELL)) return { kind: 'stack' };

  const isFree = (cell: Cell) => {
    const id = occupants.get(cellKey(cell));
    return id === undefined || id === draggedId;
  };

  const hoverKey = cellKey(hover);
  const onScreen = cells.some((cell) => cellKey(cell) === hoverKey);
  if (onScreen) {
    if (isFree(hover)) return { kind: 'cell', cell: hover };
    const otherId = occupants.get(hoverKey);
    // A new sticky has no cell to give, so it cannot swap.
    if (otherId !== undefined && draggedId !== null) return { kind: 'swap', cell: hover, otherId };
  }

  // The pointer is off the grid, or a new sticky is over a taken cell: use the nearest free cell.
  let best: Cell | null = null;
  let bestDistance = Infinity;
  for (const cell of cells) {
    if (!isFree(cell)) continue;
    const d = distance(pointer, cellToPoint(layout, cell));
    if (d < bestDistance) {
      best = cell;
      bestDistance = d;
    }
  }
  return best ? { kind: 'cell', cell: best } : { kind: 'none' };
}
