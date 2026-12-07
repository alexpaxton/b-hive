import {
  Application,
  CanvasSource,
  Container,
  Graphics,
  GraphicsContext,
  GraphicsPath,
  Sprite,
  Texture,
  type Ticker,
} from 'pixi.js';
import type { HiveColors, HiveConfig } from './config';
import { resolveDrop, type DropTarget } from './drop';
import {
  cellKey,
  cellBox,
  cellToPoint,
  hexCorners,
  makeLayout,
  pointToCell,
  sameCell,
  STACK_CELL,
  topLeftCell,
  visibleCells,
  type Cell,
  type GridLayout,
  type Point,
  type Rect,
} from './grid';
import { Spring } from './spring';

/** A sticky as stored. */
export interface StickyData {
  id: number;
  q: number;
  r: number;
}

export interface HiveCallbacks {
  /** A new sticky was dropped on a free cell. Resolves to the new sticky id. */
  onCreate: (cell: Cell) => Promise<number>;
  /** A sticky was dropped on a cell. If another sticky is there, the two change places. */
  onMove: (id: number, cell: Cell) => Promise<void>;
  /** A sticky was dropped on the stack. */
  onDelete: (id: number) => Promise<void>;
  /** The layout changed. back is the box of the back button hex, in board pixels. */
  onLayout: (layout: { back: Rect | null }) => void;
}

/** Longest time step for one frame, in seconds. Stops a jump after the app was in the background. */
const MAX_DT = 0.05;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Mixes two 0xRRGGBB colors. t = 0 gives a, t = 1 gives b. */
function mixColor(a: number, b: number, t: number): number {
  const channel = (shift: number) =>
    Math.round(lerp((a >> shift) & 0xff, (b >> shift) & 0xff, t)) << shift;
  return channel(16) | channel(8) | channel(0);
}

interface Drawing {
  body: GraphicsContext;
  cell: GraphicsContext;
  shadow: Texture;
}

class StickyView {
  readonly container = new Container();
  readonly shadow: Sprite;
  readonly body: Graphics;
  readonly x: Spring;
  readonly y: Spring;
  readonly scale: Spring;
  readonly alpha: Spring;
  readonly lift: Spring;
  readonly tilt: Spring;
  /** Database id. Null until a new sticky is saved. */
  id: number | null;
  /** The cell this sticky is at, or goes to. Null while it goes into the stack. */
  cell: Cell | null;
  removing = false;

  constructor(
    readonly uid: number,
    id: number | null,
    cell: Cell | null,
    at: Point,
    drawing: Drawing,
    config: HiveConfig,
  ) {
    this.id = id;
    this.cell = cell;
    this.shadow = new Sprite(drawing.shadow);
    this.shadow.anchor.set(0.5);
    this.body = new Graphics(drawing.body);
    this.container.addChild(this.shadow, this.body);
    const { move, effect, tilt } = config.springs;
    this.x = new Spring(at.x, move);
    this.y = new Spring(at.y, move);
    this.scale = new Spring(1, effect);
    this.alpha = new Spring(1, effect);
    this.lift = new Spring(0, effect);
    this.tilt = new Spring(0, tilt);
  }

  setDrawing(drawing: Drawing): void {
    this.shadow.texture = drawing.shadow;
    this.body.context = drawing.body;
  }

  moveTo(point: Point): void {
    this.x.target = point.x;
    this.y.target = point.y;
  }

  jumpTo(point: Point): void {
    this.x.set(point.x);
    this.y.set(point.y);
  }

  /** Moves the springs. Returns true while something still moves. */
  step(dt: number): boolean {
    let moving = false;
    for (const spring of [this.x, this.y, this.scale, this.alpha, this.lift, this.tilt]) {
      if (spring.step(dt)) moving = true;
    }
    return moving;
  }

  apply(config: HiveConfig, color: number): void {
    const s = config.sticky;
    const lift = this.lift.value;
    this.container.position.set(this.x.value, this.y.value);
    this.container.scale.set(this.scale.value * lerp(1, s.liftScale, lift));
    this.container.skew.x = this.tilt.value;
    this.container.alpha = clamp(this.alpha.value, 0, 1);
    // No shadow at rest. The full shadow shows only while lifted.
    this.shadow.alpha = clamp(lift, 0, 1);
    this.shadow.visible = this.shadow.alpha > 0.001;
    this.shadow.tint = color;
  }
}

interface DragState {
  view: StickyView;
  pointerId: number;
  /** Sticky center minus pointer position. */
  offset: Point;
  /** Cell the sticky came from. Null for a new sticky from the stack. */
  origin: Cell | null;
  target: DropTarget;
  /** The sticky that shows where it would go in a swap. */
  swapPreview: StickyView | null;
  /** Last pointer position. It decides the drop target. */
  lastPoint: Point;
  lastTime: number;
}

/** Draws the hive with Pixi and handles dragging. React only creates it, feeds it data and destroys it. */
export class HiveScene {
  private app = new Application();
  private ready = false;
  private destroyed = false;
  private readonly cleanups: (() => void)[] = [];

  private readonly cellLayer = new Graphics();
  private readonly ghost = new Graphics();
  private readonly stack = new Container();
  private readonly stackBase = new Graphics();
  private readonly stackDelete = new Graphics();
  /** A plus. It turns 45 degrees into an X while a drag happens. */
  private readonly stackIcon = new Graphics();
  private readonly stickyLayer = new Container();
  private readonly dragLayer = new Container();
  private readonly backButton = new Container();
  private readonly backBase = new Graphics();
  private readonly backIcon = new Graphics();

  private readonly ghostX: Spring;
  private readonly ghostY: Spring;
  private readonly ghostAlpha: Spring;
  private readonly stackHover: Spring;
  private readonly stackTurn: Spring;
  private readonly cellFill: Spring;
  private readonly backPress: Spring;

  private layout: GridLayout = makeLayout({ x: 0, y: 0 }, 60, 0);
  private cells: Cell[] = [];
  /** The top left cell. It holds the back button, so no sticky can go there. */
  private backCell: Cell | null = null;
  private cellKeys = new Set<string>();
  private views = new Map<number, StickyView>();
  private nextUid = 1;
  private drag: DragState | null = null;
  private drawing: Drawing | null = null;
  private colors: HiveColors;
  private dark: MediaQueryList;
  /** Last data from the database, kept so a resize can place hidden stickies again. */
  private data: StickyData[] = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly config: HiveConfig,
    private readonly callbacks: HiveCallbacks,
  ) {
    this.dark = window.matchMedia('(prefers-color-scheme: dark)');
    this.colors = this.dark.matches ? config.colors.dark : config.colors.light;
    const { effect } = config.springs;
    this.ghostX = new Spring(0, effect);
    this.ghostY = new Spring(0, effect);
    this.ghostAlpha = new Spring(0, effect);
    this.stackHover = new Spring(0, effect);
    this.stackTurn = new Spring(0, effect);
    this.cellFill = new Spring(0, effect);
    this.backPress = new Spring(0, effect);
  }

  /** Shows the back button as pressed or not. */
  pressBack(down: boolean): void {
    this.backPress.target = down ? 1 : 0;
    this.wake();
  }

  async init(): Promise<void> {
    await this.app.init({
      backgroundAlpha: 0,
      antialias: true,
      resolution: window.devicePixelRatio,
      autoDensity: true,
      width: Math.max(1, this.host.clientWidth),
      height: Math.max(1, this.host.clientHeight),
      preference: 'webgl',
      autoStart: false,
    });
    if (this.destroyed) {
      this.app.destroy(true, { children: true });
      return;
    }
    this.ready = true;

    const canvas = this.app.canvas;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.touchAction = 'none';
    canvas.dataset.testid = 'hive-canvas';
    this.host.appendChild(canvas);

    this.app.stage.eventMode = 'none';
    this.stack.addChild(this.stackBase, this.stackDelete, this.stackIcon);
    this.backButton.addChild(this.backBase, this.backIcon);
    this.stickyLayer.sortableChildren = true;
    this.app.stage.addChild(
      this.cellLayer,
      this.ghost,
      this.backButton,
      this.stack,
      this.stickyLayer,
      this.dragLayer,
    );

    this.app.ticker.add(this.update);
    this.listen();
    this.resize();
    this.setStickies(this.data);
  }

  destroy(): void {
    this.destroyed = true;
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    if (!this.ready) return;
    this.ready = false;
    this.app.ticker.remove(this.update);
    this.drawing?.shadow.destroy(true);
    this.app.destroy(true, { children: true });
  }

  /** Shows the stickies from the database. */
  setStickies(stickies: StickyData[]): void {
    this.data = stickies;
    if (!this.ready) return;
    const byId = new Map(stickies.map((s) => [s.id, s]));

    for (const view of this.views.values()) {
      if (view.removing || view.id === null) continue;
      const data = byId.get(view.id);
      if (!data) {
        if (this.drag?.view === view) this.cancelDrag();
        this.removeView(view, view.cell ? cellToPoint(this.layout, view.cell) : this.stackPoint);
        continue;
      }
      byId.delete(view.id);
      const cell = { q: data.q, r: data.r };
      if (this.drag?.view === view || (view.cell && sameCell(view.cell, cell))) continue;
      view.cell = cell;
      view.moveTo(cellToPoint(this.layout, cell));
    }

    // Stickies with no view yet. A new sticky can show here before onCreate resolves: use its view.
    for (const data of byId.values()) {
      const cell = { q: data.q, r: data.r };
      const pending = this.findView(
        (v) => v.id === null && !v.removing && v.cell !== null && sameCell(v.cell, cell),
      );
      if (pending) {
        pending.id = data.id;
        continue;
      }
      const view = this.addView(data.id, cell, cellToPoint(this.layout, cell));
      view.scale.set(this.config.sticky.hiddenScale);
      view.alpha.set(0);
      view.scale.target = 1;
      view.alpha.target = 1;
    }
    this.refreshVisibility();
    this.wake();
  }

  private get stackPoint(): Point {
    return cellToPoint(this.layout, STACK_CELL);
  }

  private findView(test: (view: StickyView) => boolean): StickyView | undefined {
    for (const view of this.views.values()) if (test(view)) return view;
    return undefined;
  }

  private addView(id: number | null, cell: Cell | null, at: Point): StickyView {
    if (!this.drawing) throw new Error('Hive drawing is not ready');
    const view = new StickyView(this.nextUid++, id, cell, at, this.drawing, this.config);
    this.views.set(view.uid, view);
    this.stickyLayer.addChild(view.container);
    view.apply(this.config, this.colors.shadow);
    return view;
  }

  private removeView(view: StickyView, to: Point): void {
    view.removing = true;
    view.cell = null;
    view.moveTo(to);
    view.lift.target = 0;
    view.tilt.target = 0;
    view.scale.target = this.config.sticky.hiddenScale;
    view.alpha.target = 0;
    this.wake();
  }

  /** Stickies at cells that are not on the screen are hidden. They keep their cell. */
  private refreshVisibility(): void {
    for (const view of this.views.values()) {
      if (view.removing || this.drag?.view === view) continue;
      view.container.visible = view.cell === null || this.cellKeys.has(cellKey(view.cell));
    }
  }

  /** View uid by cell key, for cells on the screen. */
  private occupants(): Map<string, number> {
    const map = new Map<string, number>();
    for (const view of this.views.values()) {
      if (view.removing || !view.cell) continue;
      map.set(cellKey(view.cell), view.uid);
    }
    return map;
  }

  // Layout and drawing

  private resize(): void {
    if (!this.ready) return;
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.app.renderer.resize(width, height);

    const style = getComputedStyle(this.host);
    const pad = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
    const { hexSize, gap, edgeMargin } = this.config.grid;
    const left = pad('padding-left') + edgeMargin;
    const top = pad('padding-top') + edgeMargin;
    const rect: Rect = {
      x: left,
      y: top,
      width: Math.max(0, width - left - pad('padding-right') - edgeMargin),
      height: Math.max(0, height - top - pad('padding-bottom') - edgeMargin),
    };
    const origin = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    this.layout = makeLayout(origin, hexSize, gap);
    const cells = visibleCells(this.layout, rect);
    const back = topLeftCell(cells) ?? null;
    this.backCell = back;
    this.cells = back ? cells.filter((cell) => !sameCell(cell, back)) : cells;
    this.cellKeys = new Set(this.cells.map(cellKey));
    this.callbacks.onLayout({ back: back ? cellBox(this.layout, back) : null });

    this.redraw();
    if (this.drag) this.cancelDrag();
    for (const view of this.views.values()) {
      if (view.cell) view.jumpTo(cellToPoint(this.layout, view.cell));
    }
    this.refreshVisibility();
    this.wake();
  }

  private redraw(): void {
    const { radius } = this.layout;
    const c = this.colors;
    const cornerRadius = radius * this.config.grid.cornerRadius;
    const corners = hexCorners(radius);
    const rounded = corners.map((p) => ({ ...p, radius: cornerRadius }));

    const old = this.drawing;
    const body = new GraphicsContext().roundShape(rounded, cornerRadius).fill(c.sticky);
    const cell = new GraphicsContext()
      .roundShape(rounded, cornerRadius)
      .fill({ color: c.ghost, alpha: 1 });
    const drawing: Drawing = {
      body,
      cell,
      shadow: makeShadowTexture(corners, cornerRadius, this.config),
    };
    this.drawing = drawing;
    for (const view of this.views.values()) view.setDrawing(drawing);
    this.ghost.context = cell;

    // Cell fill, shown only while a drag happens. Stickies cover the cells that have one.
    this.cellLayer.clear();
    for (const cell of this.cells) {
      const { x, y } = cellToPoint(this.layout, cell);
      this.cellLayer.roundShape(
        rounded.map((p) => ({ ...p, x: p.x + x, y: p.y + y })),
        cornerRadius,
      );
    }
    this.cellLayer.fill({ color: c.emptyCell, alpha: this.config.emptyCell.dragAlpha });

    // Button icons are in Figma px on a hex of designRadius. This scales them to the hex.
    const icons = this.config.buttonIcons;
    const unit = radius / icons.designRadius;

    // The stack: the same hex as the back button, with a plus.
    this.stackBase.clear().roundShape(rounded, cornerRadius).fill(c.buttonFill);
    this.stackDelete.clear().roundShape(rounded, cornerRadius).fill(c.buttonIcon);
    // Drawn white so the tint gives its color.
    const { barWidth, barLength, barRadius } = icons.plus;
    const w = barWidth * unit;
    const l = barLength * unit;
    this.stackIcon
      .clear()
      .roundRect(-w / 2, -l / 2, w, l, barRadius * unit)
      .roundRect(-l / 2, -w / 2, l, w, barRadius * unit)
      .fill(0xffffff);
    this.stack.position.copyFrom(this.stackPoint);

    // The back button: a hex with a chevron.
    this.backBase.clear().roundShape(rounded, cornerRadius).fill(c.buttonFill);
    this.backIcon.clear().path(new GraphicsPath(icons.backPath)).fill(c.buttonIcon);
    this.backIcon.scale.set(unit);
    this.backIcon.position.set(-icons.designRadius * unit, -icons.designRadius * unit);
    this.backButton.visible = this.backCell !== null;
    if (this.backCell) this.backButton.position.copyFrom(cellToPoint(this.layout, this.backCell));

    if (old) {
      old.body.destroy();
      old.cell.destroy();
      old.shadow.destroy(true);
    }
  }

  // Animation

  private wake(): void {
    if (this.ready && !this.app.ticker.started) this.app.ticker.start();
  }

  private readonly update = (ticker: Ticker): void => {
    const dt = Math.min(ticker.deltaMS / 1000, MAX_DT);
    let moving = this.drag !== null;

    for (const view of [...this.views.values()]) {
      if (view.step(dt)) moving = true;
      if (view.removing && view.alpha.atRest && view.scale.atRest) {
        this.views.delete(view.uid);
        view.container.destroy({ children: true });
        continue;
      }
      view.apply(this.config, this.colors.shadow);
      // Moving stickies draw over still ones.
      view.container.zIndex = view.x.atRest && view.y.atRest ? 0 : 1;
    }

    for (const spring of [
      this.ghostX,
      this.ghostY,
      this.ghostAlpha,
      this.stackHover,
      this.stackTurn,
      this.cellFill,
      this.backPress,
    ]) {
      if (spring.step(dt)) moving = true;
    }
    this.ghost.position.set(this.ghostX.value, this.ghostY.value);
    this.ghost.alpha = clamp(this.ghostAlpha.value, 0, 1);
    this.ghost.visible = this.ghost.alpha > 0.001;
    this.stack.scale.set(lerp(1, this.config.stack.hoverScale, this.stackHover.value));
    // The delete state: the plus turns into an X and the colors swap.
    const danger = clamp(this.stackTurn.value, 0, 1);
    this.stackDelete.alpha = danger;
    this.cellLayer.alpha = clamp(this.cellFill.value, 0, 1);
    this.cellLayer.visible = this.cellLayer.alpha > 0.001;
    this.stackIcon.rotation = (this.stackTurn.value * Math.PI) / 4;
    this.stackIcon.tint = mixColor(this.colors.buttonIcon, this.colors.buttonFill, danger);
    this.backButton.scale.set(lerp(1, this.config.backButton.pressScale, this.backPress.value));

    if (!moving) ticker.stop();
  };

  // Input

  private listen(): void {
    const canvas = this.app.canvas;
    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement,
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) => {
      target.addEventListener(type, handler);
      this.cleanups.push(() => {
        target.removeEventListener(type, handler);
      });
    };
    on(canvas, 'pointerdown', this.onPointerDown);
    on(canvas, 'pointermove', this.onPointerMove);
    on(canvas, 'pointerup', this.onPointerUp);
    on(canvas, 'pointercancel', this.onPointerCancel);
    on(canvas, 'lostpointercapture', this.onPointerCancel);

    const observer = new ResizeObserver(() => {
      this.resize();
    });
    observer.observe(this.host);
    this.cleanups.push(() => {
      observer.disconnect();
    });

    const onTheme = () => {
      this.colors = this.dark.matches ? this.config.colors.dark : this.config.colors.light;
      this.redraw();
      this.wake();
    };
    this.dark.addEventListener('change', onTheme);
    this.cleanups.push(() => {
      this.dark.removeEventListener('change', onTheme);
    });
  }

  private localPoint(event: PointerEvent): Point {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.drag || !event.isPrimary) return;
    const point = this.localPoint(event);
    let view: StickyView | undefined;
    let origin: Cell | null = null;
    const cell = pointToCell(this.layout, point);
    if (sameCell(cell, STACK_CELL)) {
      view = this.addView(null, null, this.stackPoint);
    } else {
      if (!this.cellKeys.has(cellKey(cell))) return;
      view = this.findView(
        (v) => !v.removing && v.id !== null && v.cell !== null && sameCell(v.cell, cell),
      );
      if (!view) return;
      origin = cell;
    }

    event.preventDefault();
    this.app.canvas.setPointerCapture(event.pointerId);
    view.container.visible = true;
    view.lift.target = 1;
    view.x.set(view.x.value);
    view.y.set(view.y.value);
    this.stickyLayer.removeChild(view.container);
    this.dragLayer.addChild(view.container);
    this.drag = {
      view,
      pointerId: event.pointerId,
      offset: { x: view.x.value - point.x, y: view.y.value - point.y },
      origin,
      target: { kind: 'none' },
      swapPreview: null,
      lastPoint: point,
      lastTime: event.timeStamp,
    };
    this.stackTurn.target = 1;
    this.cellFill.target = 1;
    this.updateTarget();
    this.wake();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.pointerId !== event.pointerId) return;
    const point = this.localPoint(event);
    const { view, offset } = drag;
    view.x.set(point.x + offset.x);
    view.y.set(point.y + offset.y);

    const dt = (event.timeStamp - drag.lastTime) / 1000;
    if (dt > 0) {
      const speed = (point.x - drag.lastPoint.x) / dt;
      const { tiltPerSpeed, maxTilt } = this.config.sticky;
      view.tilt.target = clamp(-speed * tiltPerSpeed, -maxTilt, maxTilt);
    }
    drag.lastPoint = point;
    drag.lastTime = event.timeStamp;

    this.updateTarget();
    this.wake();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.drag.lastPoint = this.localPoint(event);
    this.updateTarget();
    this.drop(this.drag.target);
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.cancelDrag();
  };

  /** Finds where the sticky would go and shows it with the ghost, the swap preview and the stack. */
  private updateTarget(): void {
    const drag = this.drag;
    if (!drag) return;
    const { view, origin } = drag;
    const target = resolveDrop({
      layout: this.layout,
      cells: this.cells,
      occupants: this.occupants(),
      draggedId: origin ? view.uid : null,
      pointer: drag.lastPoint,
    });
    drag.target = target;

    // Ghost on the target cell.
    if (target.kind === 'cell' || target.kind === 'swap') {
      const p = cellToPoint(this.layout, target.cell);
      if (this.ghostAlpha.value < 0.01) {
        this.ghostX.set(p.x);
        this.ghostY.set(p.y);
      }
      this.ghostX.target = p.x;
      this.ghostY.target = p.y;
      this.ghostAlpha.target = this.config.ghost.alpha;
    } else {
      this.ghostAlpha.target = 0;
    }

    // In a swap, the other sticky moves to where the dragged one came from.
    const other = target.kind === 'swap' ? this.views.get(target.otherId) : undefined;
    if (drag.swapPreview && drag.swapPreview !== other) {
      const back = drag.swapPreview;
      if (back.cell) back.moveTo(cellToPoint(this.layout, back.cell));
      drag.swapPreview = null;
    }
    if (other && origin) {
      other.moveTo(cellToPoint(this.layout, origin));
      drag.swapPreview = other;
    }

    const onStack = target.kind === 'stack';
    this.stackHover.target = onStack ? 1 : 0;
  }

  private endDrag(): DragState | null {
    const drag = this.drag;
    if (!drag) return null;
    this.drag = null;
    const { view } = drag;
    view.lift.target = 0;
    view.tilt.target = 0;
    this.dragLayer.removeChild(view.container);
    this.stickyLayer.addChild(view.container);
    this.ghostAlpha.target = 0;
    this.stackHover.target = 0;
    this.stackTurn.target = 0;
    this.cellFill.target = 0;
    if (this.app.canvas.hasPointerCapture(drag.pointerId)) {
      this.app.canvas.releasePointerCapture(drag.pointerId);
    }
    this.wake();
    return drag;
  }

  private cancelDrag(): void {
    const drag = this.endDrag();
    if (!drag) return;
    const { view, origin, swapPreview } = drag;
    if (swapPreview?.cell) swapPreview.moveTo(cellToPoint(this.layout, swapPreview.cell));
    if (origin) view.moveTo(cellToPoint(this.layout, origin));
    else this.removeView(view, this.stackPoint);
  }

  private drop(target: DropTarget): void {
    const drag = this.endDrag();
    if (!drag) return;
    const { view, origin, swapPreview } = drag;
    const id = view.id;

    switch (target.kind) {
      case 'none':
        if (swapPreview?.cell) swapPreview.moveTo(cellToPoint(this.layout, swapPreview.cell));
        if (origin) view.moveTo(cellToPoint(this.layout, origin));
        else this.removeView(view, this.stackPoint);
        return;

      case 'stack':
        this.removeView(view, this.stackPoint);
        if (id !== null && origin) this.report(this.callbacks.onDelete(id));
        return;

      case 'swap':
      case 'cell': {
        if (target.kind === 'swap' && swapPreview && origin) swapPreview.cell = origin;
        view.cell = target.cell;
        view.moveTo(cellToPoint(this.layout, target.cell));
        if (!origin) {
          this.callbacks.onCreate(target.cell).then(
            (newId) => {
              if (!view.removing) view.id = newId;
            },
            (error: unknown) => {
              console.error('Could not create sticky', error);
              if (view.id === null) this.removeView(view, this.stackPoint);
            },
          );
        } else if (id !== null && !sameCell(origin, target.cell)) {
          this.report(this.callbacks.onMove(id, target.cell));
        }
        return;
      }
    }
  }

  /** Logs a failed save. The caller reloads the stickies, which puts the views back. */
  private report(promise: Promise<void>): void {
    promise.catch((error: unknown) => {
      console.error('Could not save sticky', error);
    });
  }
}

/**
 * The lifted shadow of a sticky, drawn once with canvas 2D and used by every sticky.
 * The shadow sprite is a child of the sticky, so the lift scale also scales it.
 * The values are divided by that scale, so the lifted shadow has the Figma sizes.
 */
function makeShadowTexture(corners: Point[], cornerRadius: number, config: HiveConfig): Texture {
  const { liftScale, liftShadows } = config.sticky;
  const shadows = liftShadows.map((s) => ({
    y: s.y / liftScale,
    blur: s.blur / liftScale,
    alpha: s.alpha,
  }));
  const dpr = window.devicePixelRatio;
  const reach = Math.max(...corners.map((p) => Math.abs(p.y)));
  // A canvas blur of b is a Gaussian with a standard deviation of b / 2. It fades out by 3 deviations.
  const margin = Math.max(...shadows.map((s) => Math.abs(s.y) + 1.5 * s.blur));
  const size = Math.ceil(2 * (reach + margin));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(size * dpr);
  canvas.height = Math.ceil(size * dpr);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Draw the hex off the canvas and move only its shadow onto the canvas,
    // so the texture holds the shadow and not the hex.
    const away = size * 2;
    ctx.scale(dpr, dpr);
    ctx.translate(size / 2 - away, size / 2);
    ctx.fillStyle = '#fff';
    for (const s of shadows) {
      // Shadow values are in device pixels and ignore the transform.
      ctx.shadowOffsetX = away * dpr;
      ctx.shadowOffsetY = s.y * dpr;
      ctx.shadowBlur = s.blur * dpr;
      ctx.shadowColor = `rgba(255, 255, 255, ${String(s.alpha)})`;
      ctx.beginPath();
      roundedHexPath(ctx, corners, cornerRadius);
      ctx.fill();
    }
  }
  return new Texture({ source: new CanvasSource({ resource: canvas, resolution: dpr }) });
}

/** Adds a hex with round corners (circular arcs, as Pixi roundShape draws) to the path. */
function roundedHexPath(
  ctx: CanvasRenderingContext2D,
  corners: Point[],
  cornerRadius: number,
): void {
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  corners.forEach((p, i) => {
    const prev = corners.at(i - 1) ?? p;
    const next = corners.at((i + 1) % corners.length) ?? p;
    if (i === 0) {
      const start = mid(prev, p);
      ctx.moveTo(start.x, start.y);
    }
    const end = mid(p, next);
    ctx.arcTo(p.x, p.y, end.x, end.y, cornerRadius);
  });
  ctx.closePath();
}
