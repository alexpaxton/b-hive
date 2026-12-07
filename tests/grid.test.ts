import { describe, expect, it } from 'vitest';
import {
  cellKey,
  cellToPoint,
  hexWidth,
  isCellInside,
  makeLayout,
  topLeftCell,
  pointToCell,
  visibleCells,
  type Rect,
} from '../src/hive/grid';

const layout = makeLayout({ x: 200, y: 400 }, 60, 6);

describe('grid', () => {
  it('puts cell 0,0 at the origin', () => {
    expect(cellToPoint(layout, { q: 0, r: 0 })).toEqual({ x: 200, y: 400 });
  });

  it('keeps the gap between the edges of neighbor hexes', () => {
    const a = cellToPoint(layout, { q: 0, r: 0 });
    const b = cellToPoint(layout, { q: 1, r: 0 });
    expect(b.y).toBe(a.y);
    expect(b.x - a.x - hexWidth(layout.radius)).toBeCloseTo(6);
  });

  it('slants the r axis 60 degrees', () => {
    const p = cellToPoint(layout, { q: 0, r: 1 });
    const angle = (Math.atan2(p.y - 400, p.x - 200) * 180) / Math.PI;
    expect(angle).toBeCloseTo(60);
  });

  it('maps a cell center back to the same cell', () => {
    for (const cell of [
      { q: 0, r: 0 },
      { q: 3, r: -2 },
      { q: -4, r: 5 },
    ]) {
      expect(pointToCell(layout, cellToPoint(layout, cell))).toEqual(cell);
    }
  });

  it('maps a point near a cell center to that cell', () => {
    const p = cellToPoint(layout, { q: 2, r: 1 });
    expect(pointToCell(layout, { x: p.x + 20, y: p.y - 15 })).toEqual({ q: 2, r: 1 });
  });

  it('does not give -0 in a cell', () => {
    const cell = pointToCell(layout, { x: 199, y: 401 });
    expect(Object.is(cell.q, -0)).toBe(false);
    expect(Object.is(cell.r, -0)).toBe(false);
  });

  it('cellKey is stable', () => {
    expect(cellKey({ q: -1, r: 2 })).toBe('-1,2');
  });
});

describe('visibleCells', () => {
  const rect: Rect = { x: 0, y: 0, width: 400, height: 800 };

  it('has only cells whose whole hex is inside the rect', () => {
    const cells = visibleCells(layout, rect);
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) expect(isCellInside(layout, cell, rect)).toBe(true);
  });

  it('has every cell that fits', () => {
    const keys = new Set(visibleCells(layout, rect).map(cellKey));
    for (let r = -20; r <= 20; r++) {
      for (let q = -20; q <= 20; q++) {
        const cell = { q, r };
        if (q === 0 && r === 0) continue;
        expect(keys.has(cellKey(cell))).toBe(isCellInside(layout, cell, rect));
      }
    }
  });

  it('leaves out the stack cell', () => {
    expect(visibleCells(layout, rect).map(cellKey)).not.toContain('0,0');
  });

  it('drops a hex that is cut by the edge', () => {
    const tight: Rect = { x: 0, y: 0, width: 400, height: 800 };
    const edge = makeLayout({ x: 200, y: 400 }, 60, 6);
    const cut = { q: 0, r: 0 };
    const p = cellToPoint(edge, cut);
    const shifted = makeLayout({ x: p.x, y: tight.height - 29 }, 60, 6);
    expect(isCellInside(shifted, cut, tight)).toBe(false);
  });
});

describe('topLeftCell', () => {
  it('is the leftmost cell of the top row', () => {
    const cells = visibleCells(layout, { x: 0, y: 0, width: 400, height: 800 });
    const back = topLeftCell(cells);
    if (!back) throw new Error('No cells');
    const p = cellToPoint(layout, back);
    for (const cell of cells) {
      const c = cellToPoint(layout, cell);
      expect(c.y).toBeGreaterThanOrEqual(p.y);
      if (c.y === p.y) expect(c.x).toBeGreaterThanOrEqual(p.x);
    }
  });

  it('is undefined with no cells', () => {
    expect(topLeftCell([])).toBeUndefined();
  });
});
