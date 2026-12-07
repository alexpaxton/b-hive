/**
 * Hex grid math. The grid is a cartesian grid with the r axis slanted 60 degrees ("axial" coordinates).
 * Hexes are pointy-top. Cell (0, 0) is the sticky stack.
 * Reference: https://www.redblobgames.com/grids/hexagons/
 */

export interface Cell {
  q: number;
  r: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GridLayout {
  /** Pixel position of cell (0, 0). */
  origin: Point;
  /** Center to corner of a drawn hex. */
  radius: number;
  /** Center to corner of the grid slot. It is larger than radius by the gap. */
  spacing: number;
}

const SQRT3 = Math.sqrt(3);
/** Small slack so float error does not drop a hex that touches the edge exactly. */
const EPSILON = 0.001;

export const STACK_CELL: Cell = { q: 0, r: 0 };

/** Turns -0 into 0, so cells compare and print the same. */
const clean = (n: number) => (n === 0 ? 0 : n);

export function cellKey(cell: Cell): string {
  return `${String(cell.q)},${String(cell.r)}`;
}

export function sameCell(a: Cell, b: Cell): boolean {
  return a.q === b.q && a.r === b.r;
}

/**
 * hexSize is the height of the hex bounding box (corner to corner).
 * gap is the space between the parallel edges of two neighbor hexes.
 */
export function makeLayout(origin: Point, hexSize: number, gap: number): GridLayout {
  const radius = hexSize / 2;
  return { origin, radius, spacing: radius + gap / SQRT3 };
}

/**
 * The layout that fits the most rows and columns into the rect.
 * The block of rows is centered in the rect and the top row is a wide row (the row type that holds more cells).
 * Cell (0, 0) is the cell nearest the center of the rect.
 */
export function fitLayout(rect: Rect, hexSize: number, gap: number): GridLayout {
  const base = makeLayout({ x: 0, y: 0 }, hexSize, gap);
  const { radius, spacing } = base;
  const hexW = hexWidth(radius);
  const rowStep = spacing * 1.5;
  const colStep = spacing * SQRT3;
  const rows = Math.max(1, Math.floor((rect.height - 2 * radius + EPSILON) / rowStep) + 1);
  const cols = Math.max(1, Math.floor((rect.width - hexW + EPSILON) / colStep) + 1);
  const blockW = (cols - 1) * colStep + hexW;
  const blockH = (rows - 1) * rowStep + 2 * radius;
  // Put cell (0, 0) at the left end of the top row, then move the origin to the cell nearest the center.
  const topLeft = {
    x: rect.x + (rect.width - blockW) / 2 + hexW / 2,
    y: rect.y + (rect.height - blockH) / 2 + radius,
  };
  const temp: GridLayout = { ...base, origin: topLeft };
  const center = pointToCell(temp, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  return { ...base, origin: cellToPoint(temp, center) };
}

export function hexWidth(radius: number): number {
  return SQRT3 * radius;
}

export function cellToPoint(layout: GridLayout, cell: Cell): Point {
  const { origin, spacing } = layout;
  return {
    x: origin.x + spacing * SQRT3 * (cell.q + cell.r / 2),
    y: origin.y + spacing * 1.5 * cell.r,
  };
}

/** The cell whose grid slot holds the point. */
export function pointToCell(layout: GridLayout, point: Point): Cell {
  const dx = (point.x - layout.origin.x) / layout.spacing;
  const dy = (point.y - layout.origin.y) / layout.spacing;
  return roundCell((SQRT3 / 3) * dx - dy / 3, (2 / 3) * dy);
}

function roundCell(fq: number, fr: number): Cell {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q: clean(q), r: clean(r) };
}

/** True when the whole hex (its bounding box) is inside the rect. */
export function isCellInside(layout: GridLayout, cell: Cell, rect: Rect): boolean {
  const { x, y } = cellToPoint(layout, cell);
  const halfW = hexWidth(layout.radius) / 2;
  const halfH = layout.radius;
  return (
    x - halfW >= rect.x - EPSILON &&
    x + halfW <= rect.x + rect.width + EPSILON &&
    y - halfH >= rect.y - EPSILON &&
    y + halfH <= rect.y + rect.height + EPSILON
  );
}

/** The box around a cell's hex. */
export function cellBox(layout: GridLayout, cell: Cell): Rect {
  const { x, y } = cellToPoint(layout, cell);
  const width = hexWidth(layout.radius);
  const height = layout.radius * 2;
  return { x: x - width / 2, y: y - height / 2, width, height };
}

/** The leftmost cell of the top row. */
export function topLeftCell(cells: readonly Cell[]): Cell | undefined {
  let best: Cell | undefined;
  for (const cell of cells) {
    if (!best || cell.r < best.r || (cell.r === best.r && cell.q < best.q)) best = cell;
  }
  return best;
}

/** All cells whose hex fits fully inside the rect, without the stack cell. Sorted top to bottom, left to right. */
export function visibleCells(layout: GridLayout, rect: Rect): Cell[] {
  const rowStep = layout.spacing * 1.5;
  const colStep = layout.spacing * SQRT3;
  const rMin = Math.floor((rect.y - layout.origin.y) / rowStep) - 1;
  const rMax = Math.ceil((rect.y + rect.height - layout.origin.y) / rowStep) + 1;
  const cells: Cell[] = [];
  for (let r = rMin; r <= rMax; r++) {
    const rowShift = r / 2;
    const qMin = Math.floor((rect.x - layout.origin.x) / colStep - rowShift) - 1;
    const qMax = Math.ceil((rect.x + rect.width - layout.origin.x) / colStep - rowShift) + 1;
    for (let q = qMin; q <= qMax; q++) {
      const cell = { q: clean(q), r: clean(r) };
      if (sameCell(cell, STACK_CELL)) continue;
      if (isCellInside(layout, cell, rect)) cells.push(cell);
    }
  }
  return cells;
}

/** Corners of a pointy-top hex around (0, 0), clockwise from the top. */
export function hexCorners(radius: number): Point[] {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
