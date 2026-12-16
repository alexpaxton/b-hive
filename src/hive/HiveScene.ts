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
import {
  randomStickyColor,
  stepStickyColor,
  stickyColorValue,
  type HiveColors,
  type HiveConfig,
  type StickyColor,
} from 'src/hive/config';
import { ColorChangeFilter } from 'src/hive/colorChangeFilter';
import { resolveDrop, type DropTarget } from 'src/hive/drop';
import {
  cellKey,
  cellBox,
  cellToPoint,
  distance,
  fitLayout,
  hexCorners,
  hexWidth,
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
} from 'src/hive/grid';
import { Spring } from 'src/hive/spring';
import { colorSwipe } from 'src/hive/swipe';

/** A sticky as stored. */
export interface StickyData {
  id: number;
  q: number;
  r: number;
  color: StickyColor;
}

export interface HiveCallbacks {
  /** A new sticky was dropped on a free cell. Resolves to the new sticky id. */
  onCreate: (cell: Cell, color: StickyColor) => Promise<number>;
  /** A sticky was dropped on a cell. If another sticky is there, the two change places. */
  onMove: (id: number, cell: Cell) => Promise<void>;
  /** A sticky was dropped on the stack. */
  onDelete: (id: number) => Promise<void>;
  /** A swipe changed the color of a sticky. */
  onColor: (id: number, color: StickyColor) => Promise<void>;
  /** The layout changed. back is the box of the back button hex, in board pixels. */
  onLayout: (layout: { back: Rect | null }) => void;
  /**
   * A sticky came into focus, or the focus ended (null).
   * id is the database id. For a new sticky it is the onCreate promise, because the id comes later.
   * edit is true to start in edit mode (text field has focus) and false for view mode (text is read-only).
   * It runs inside the tap event, so a text field can take focus here and iOS shows the keyboard.
   */
  onFocus: (id: number | Promise<number> | null, edit: boolean) => void;
}

/** Longest time step for one frame, in seconds. Stops a jump after the app was in the background. */
const MAX_DT = 0.05;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Slow at the start and the end, fast in the middle. t goes from 0 to 1. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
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
  /** 1 while this sticky is in focus. */
  readonly focus: Spring;
  /** Database id. Null until a new sticky is saved. */
  id: number | null;
  /** The cell this sticky is at, or goes to. Null while it goes into the stack. */
  cell: Cell | null;
  color: StickyColor;
  /**
   * A color set by a swipe that the database does not show yet. While set, the database data does not
   * change the color, so an older read cannot undo the swipe for a moment.
   */
  localColor: StickyColor | null = null;
  removing = false;
  /** The color change after a swipe, while it plays. */
  private colorChange: {
    from: StickyColor;
    direction: 1 | -1;
    /** 0 at the start, 1 at the end. */
    time: number;
    duration: number;
  } | null = null;
  private colorFilter: ColorChangeFilter | null = null;
  /** True while the color filter is on the body. */
  private colorFilterOn = false;

  constructor(
    readonly uid: number,
    id: number | null,
    cell: Cell | null,
    color: StickyColor,
    at: Point,
    drawing: Drawing,
    config: HiveConfig,
  ) {
    this.id = id;
    this.cell = cell;
    this.color = color;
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
    this.focus = new Spring(0, config.springs.focus);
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

  /**
   * Plays the change from the color from to the current color.
   * direction 1 brings the new color in from the left, -1 from the right.
   */
  startColorChange(from: StickyColor, direction: 1 | -1, duration: number): void {
    // A change that still plays ends at once. The new change starts from its color.
    this.colorChange = { from, direction, time: 0, duration };
  }

  /** Moves the springs. Returns true while something still moves. */
  step(dt: number): boolean {
    let moving = false;
    if (this.colorChange) {
      this.colorChange.time += dt / Math.max(this.colorChange.duration, 0.001);
      if (this.colorChange.time >= 1) this.colorChange = null;
      moving = true;
    }
    for (const spring of [
      this.x,
      this.y,
      this.scale,
      this.alpha,
      this.lift,
      this.tilt,
      this.focus,
    ]) {
      if (spring.step(dt)) moving = true;
    }
    return moving;
  }

  /**
   * at is the screen position. focusScale is the scale of this hex when fully in focus.
   * width is the hex width at scale 1.
   */
  apply(config: HiveConfig, color: number, at: Point, focusScale: number, width: number): void {
    const lift = this.lift.value;
    this.container.position.set(at.x, at.y);
    this.container.scale.set(this.displayScale(config, focusScale));
    this.container.skew.x = this.tilt.value;
    this.container.alpha = clamp(this.alpha.value, 0, 1);
    // No shadow at rest. The full shadow shows only while lifted.
    this.shadow.alpha = clamp(lift, 0, 1);
    this.shadow.visible = this.shadow.alpha > 0.001;
    this.shadow.tint = color;
    this.body.tint = stickyColorValue(config, this.color);
    this.applyColorChange(config, at, width);
  }

  private applyColorChange(config: HiveConfig, at: Point, width: number): void {
    const change = this.colorChange;
    if (!change) {
      if (this.colorFilterOn) {
        this.body.filters = null;
        this.colorFilterOn = false;
      }
      return;
    }
    this.colorFilter ??= new ColorChangeFilter(config.focus.colorChange);
    this.colorFilter.set({
      from: stickyColorValue(config, change.from),
      to: stickyColorValue(config, this.color),
      direction: change.direction,
      progress: easeInOut(Math.min(change.time, 1)),
      centerX: at.x,
      centerY: at.y,
      width: width * this.container.scale.x,
    });
    if (!this.colorFilterOn) {
      this.body.filters = [this.colorFilter];
      this.colorFilterOn = true;
    }
  }

  destroy(): void {
    this.body.filters = null;
    this.colorFilter?.destroy();
    this.colorFilter = null;
    this.container.destroy({ children: true });
  }

  displayScale(config: HiveConfig, focusScale: number): number {
    return (
      this.scale.value *
      lerp(1, config.sticky.liftScale, this.lift.value) *
      lerp(1, focusScale, this.focus.value)
    );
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
  startPoint: Point;
  startTime: number;
  /**
   * False until the press moves past the tap slop or is held past the tap time.
   * Until then the drag effects (ghost, stack X, cell fill) stay off, and a release is a tap.
   */
  armed: boolean;
}

/** A press while a sticky is in focus. It is a tap or a swipe, never a drag. */
interface PressState {
  pointerId: number;
  start: Point;
  startTime: number;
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
  /** 0 is the normal grid. 1 is the grid spread out around the focused sticky. */
  private readonly zoom: Spring;
  /** The grid point (in normal layout px) that moves to the focus center. */
  private readonly anchorX: Spring;
  private readonly anchorY: Spring;

  private layout: GridLayout = makeLayout({ x: 0, y: 0 }, 60, 0);
  private cells: Cell[] = [];
  /** The top left cell. It holds the back button, so no sticky can go there. */
  private backCell: Cell | null = null;
  private cellKeys = new Set<string>();
  private views = new Map<number, StickyView>();
  private nextUid = 1;
  private drag: DragState | null = null;
  private press: PressState | null = null;
  /** uid of the sticky in focus. */
  private focusedUid: number | null = null;
  /** Scale of the focused hex at full zoom. */
  private focusScale = 1;
  /** Scale of the space between cell centers at full zoom. */
  private focusSpread = 1;
  /** Screen point where the focused hex sits. */
  private focusCenter: Point = { x: 0, y: 0 };
  /** Width the grid was fit to. */
  private gridWidth = 0;
  /** The text field that sits on the focused hex. The scene moves it. */
  private editor: HTMLTextAreaElement | null = null;
  private editorCleanup: (() => void) | null = null;
  /** uid of the sticky the editor is on. It stays set while the focus zooms out, so the editor fades with it. */
  private editorUid: number | null = null;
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
    const { focus } = config.springs;
    this.zoom = new Spring(0, focus);
    this.anchorX = new Spring(0, focus);
    this.anchorY = new Spring(0, focus);
  }

  /** Sets the text field that the scene puts on the focused hex. A sideways swipe on it changes the color. */
  setEditor(editor: HTMLTextAreaElement | null): void {
    this.editorCleanup?.();
    this.editorCleanup = null;
    this.editor = editor;
    if (editor) this.editorCleanup = this.listenForEditorSwipe(editor);
    this.sizeEditor();
    this.wake();
  }

  /** The text field covers most of the focused hex, so its presses are checked for a color swipe too. */
  private listenForEditorSwipe(editor: HTMLTextAreaElement): () => void {
    let press: PressState | null = null;
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary) return;
      press = {
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        startTime: event.timeStamp,
      };
    };
    const onUp = (event: PointerEvent) => {
      if (press?.pointerId !== event.pointerId) return;
      const { start, startTime } = press;
      press = null;
      // A mouse drag that selects text is not a swipe.
      if (editor.selectionStart !== editor.selectionEnd) return;
      this.swipeColor(
        event.clientX - start.x,
        event.clientY - start.y,
        event.timeStamp - startTime,
      );
    };
    const onCancel = (event: PointerEvent) => {
      if (press?.pointerId === event.pointerId) press = null;
    };
    editor.addEventListener('pointerdown', onDown);
    editor.addEventListener('pointerup', onUp);
    editor.addEventListener('pointercancel', onCancel);
    return () => {
      editor.removeEventListener('pointerdown', onDown);
      editor.removeEventListener('pointerup', onUp);
      editor.removeEventListener('pointercancel', onCancel);
    };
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
    this.editorCleanup?.();
    this.editorCleanup = null;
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
      if (view.localColor === data.color) view.localColor = null;
      if (view.localColor === null) view.color = data.color;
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
        // Keep the color of the view. A swipe can change it before the new sticky is saved.
        pending.id = data.id;
        continue;
      }
      const view = this.addView(data.id, cell, data.color, cellToPoint(this.layout, cell));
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

  private addView(id: number | null, cell: Cell | null, color: StickyColor, at: Point): StickyView {
    if (!this.drawing) throw new Error('Hive drawing is not ready');
    const view = new StickyView(this.nextUid++, id, cell, color, at, this.drawing, this.config);
    this.views.set(view.uid, view);
    this.stickyLayer.addChild(view.container);
    this.applyView(view);
    return view;
  }

  private applyView(view: StickyView): void {
    const at = this.project({ x: view.x.value, y: view.y.value });
    view.apply(this.config, this.colors.shadow, at, this.focusScale, hexWidth(this.layout.radius));
  }

  private removeView(view: StickyView, to: Point): void {
    if (view.uid === this.focusedUid) this.unfocus();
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

    // While in focus the keyboard is open and the board is shorter. Keep the grid and only move the focused hex
    // to the middle of the space above the keyboard.
    if ((this.focusedUid !== null || this.zoom.value > 0.01) && width === this.gridWidth) {
      this.updateFocusGeometry(width, rect);
      this.wake();
      return;
    }
    this.gridWidth = width;
    this.layout = fitLayout(rect, hexSize, gap);
    const cells = visibleCells(this.layout, rect);
    const back = topLeftCell(cells) ?? null;
    this.backCell = back;
    this.cells = back ? cells.filter((cell) => !sameCell(cell, back)) : cells;
    this.cellKeys = new Set(this.cells.map(cellKey));
    this.callbacks.onLayout({ back: back ? cellBox(this.layout, back) : null });
    this.updateFocusGeometry(width, rect);

    this.redraw();
    if (this.drag) this.cancelDrag();
    for (const view of this.views.values()) {
      if (view.cell) view.jumpTo(cellToPoint(this.layout, view.cell));
    }
    const focused = this.focusedView();
    if (focused) {
      this.anchorX.set(focused.x.value);
      this.anchorY.set(focused.y.value);
    }
    this.refreshVisibility();
    this.wake();
  }

  /**
   * The focused hex grows until it is sideMargin from the left and right screen edges, but not wider than maxWidth.
   * The space between cell centers grows just enough that the big hex and a normal neighbor keep the normal gap.
   */
  private updateFocusGeometry(width: number, rect: Rect): void {
    const { radius, spacing } = this.layout;
    const { sideMargin, maxWidth } = this.config.focus;
    const targetWidth = Math.min(width - 2 * sideMargin, maxWidth);
    this.focusScale = Math.max(1, targetWidth / hexWidth(radius));
    const bigRadius = radius * this.focusScale;
    // Neighbor centers are spacing * sqrt3 apart. The gap is that minus the two apothems (radius * sqrt3 / 2).
    // spacing - radius keeps the normal gap.
    const spacingNeeded = (bigRadius + radius) / 2 + (spacing - radius);
    this.focusSpread = spacingNeeded / spacing;
    this.focusCenter = { x: width / 2, y: rect.y + rect.height / 2 };
    this.sizeEditor();
  }

  /** The editor size at full zoom. The scene scales it down while the zoom moves. */
  private sizeEditor(): void {
    if (!this.editor) return;
    const { widthOfHex, aspect } = this.config.focus.input;
    const width = hexWidth(this.layout.radius) * this.focusScale * widthOfHex;
    this.editor.style.width = `${String(width)}px`;
    this.editor.style.height = `${String(width * aspect)}px`;
  }

  /** Puts the editor on its sticky, at the sticky's scale, and fades it with the focus. */
  private placeEditor(): void {
    const editor = this.editor;
    if (!editor) return;
    const view = this.editorUid === null ? undefined : this.views.get(this.editorUid);
    const opacity = view && !view.removing ? clamp(view.focus.value, 0, 1) : 0;
    // Not visibility: hidden. A hidden element cannot take focus, and the focus comes before the fade in.
    editor.style.opacity = String(opacity);
    editor.style.pointerEvents = this.focusedUid !== null ? 'auto' : 'none';
    if (!view || opacity <= 0.01) return;
    const at = this.project({ x: view.x.value, y: view.y.value });
    const scale = view.displayScale(this.config, this.focusScale) / this.focusScale;
    editor.style.transform = `translate(${String(at.x)}px, ${String(at.y)}px) translate(-50%, -50%) scale(${String(scale)})`;
  }

  /**
   * Normal layout px to screen px. At zoom 0 it changes nothing.
   * At zoom 1 the anchor goes to the focus center and the distances from it grow by focusSpread.
   */
  private project(p: Point): Point {
    const z = this.zoom.value;
    if (z === 0) return p;
    const k = this.focusSpread;
    const c = this.focusCenter;
    return {
      x: lerp(p.x, c.x + k * (p.x - this.anchorX.value), z),
      y: lerp(p.y, c.y + k * (p.y - this.anchorY.value), z),
    };
  }

  private redraw(): void {
    const { radius } = this.layout;
    const c = this.colors;
    const cornerRadius = radius * this.config.grid.cornerRadius;
    const corners = hexCorners(radius);
    const rounded = corners.map((p) => ({ ...p, radius: cornerRadius }));

    const old = this.drawing;
    // Drawn white so the tint gives each sticky its color.
    const body = new GraphicsContext().roundShape(rounded, cornerRadius).fill(0xffffff);
    const cell = new GraphicsContext().roundShape(rounded, cornerRadius).fill(0xffffff);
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

    // The back button: a hex with a chevron.
    this.backBase.clear().roundShape(rounded, cornerRadius).fill(c.buttonFill);
    this.backIcon.clear().path(new GraphicsPath(icons.backPath)).fill(c.buttonIcon);
    this.backIcon.scale.set(unit);
    this.backIcon.position.set(-icons.designRadius * unit, -icons.designRadius * unit);
    this.backButton.visible = this.backCell !== null;
    this.placeButtons();

    if (old) {
      old.body.destroy();
      old.cell.destroy();
      old.shadow.destroy(true);
    }
  }

  /** Puts the stack and the back button at their cells, through the focus zoom. */
  private placeButtons(): void {
    this.stack.position.copyFrom(this.project(this.stackPoint));
    if (this.backCell) {
      this.backButton.position.copyFrom(this.project(cellToPoint(this.layout, this.backCell)));
    }
  }

  // Animation

  private wake(): void {
    if (this.ready && !this.app.ticker.started) this.app.ticker.start();
  }

  private readonly update = (ticker: Ticker): void => {
    const dt = Math.min(ticker.deltaMS / 1000, MAX_DT);
    let moving = this.drag !== null;
    if (
      this.drag &&
      !this.drag.armed &&
      performance.now() - this.drag.startTime > this.config.press.tapMaxMs
    ) {
      this.armDrag();
    }

    const focused = this.focusedView();
    if (focused) {
      // The focused sticky can move if the database changes. The zoom follows it.
      this.anchorX.target = focused.x.target;
      this.anchorY.target = focused.y.target;
    }
    for (const spring of [this.zoom, this.anchorX, this.anchorY]) {
      if (spring.step(dt)) moving = true;
    }

    for (const view of [...this.views.values()]) {
      if (view.step(dt)) moving = true;
      if (view.removing && view.alpha.atRest && view.scale.atRest) {
        this.views.delete(view.uid);
        view.destroy();
        continue;
      }
      this.applyView(view);
      // The focused sticky draws over all. Moving stickies draw over still ones.
      view.container.zIndex = view.focus.value > 0.001 ? 2 : view.x.atRest && view.y.atRest ? 0 : 1;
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
    this.placeButtons();
    this.placeEditor();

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
    // Stops the tap that iOS makes from a touch. That tap would move the text focus off the editor
    // and close the keyboard. Pointer events still come.
    const noTap = (event: TouchEvent) => {
      event.preventDefault();
    };
    canvas.addEventListener('touchstart', noTap, { passive: false });
    this.cleanups.push(() => {
      canvas.removeEventListener('touchstart', noTap);
    });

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
    if (this.drag || this.press || !event.isPrimary) return;
    const point = this.localPoint(event);
    // While a sticky is in focus, or the zoom still goes back, a press is a tap or a swipe. It never drags.
    if (this.focusedUid !== null || this.zoom.value > 0.01) {
      event.preventDefault();
      this.app.canvas.setPointerCapture(event.pointerId);
      this.press = { pointerId: event.pointerId, start: point, startTime: event.timeStamp };
      return;
    }
    let view: StickyView | undefined;
    let origin: Cell | null = null;
    const cell = pointToCell(this.layout, point);
    if (sameCell(cell, STACK_CELL)) {
      view = this.addView(null, null, randomStickyColor(), this.stackPoint);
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
      startPoint: point,
      startTime: event.timeStamp,
      armed: false,
    };
    // A new sticky from the stack cannot be a tap.
    if (!origin) this.armDrag();
    else this.updateTarget();
    this.wake();
  };

  /** The press is a drag: show the drag effects. */
  private armDrag(): void {
    const drag = this.drag;
    if (!drag || drag.armed) return;
    drag.armed = true;
    this.stackTurn.target = 1;
    this.cellFill.target = 1;
    this.updateTarget();
    this.wake();
  }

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

    if (!drag.armed && distance(point, drag.startPoint) > this.config.press.tapSlop) {
      this.armDrag();
    } else {
      this.updateTarget();
    }
    this.wake();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.press?.pointerId === event.pointerId) {
      this.endPress(event);
      return;
    }
    const drag = this.drag;
    if (drag?.pointerId !== event.pointerId) return;
    if (!drag.armed && drag.origin) {
      // A tap on a sticky: put it back and focus on it in view mode.
      const { view, origin } = drag;
      this.endDrag();
      view.moveTo(cellToPoint(this.layout, origin));
      this.focusOn(view, false);
      return;
    }
    drag.lastPoint = this.localPoint(event);
    this.updateTarget();
    this.drop(drag.target);
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.press?.pointerId === event.pointerId) {
      this.press = null;
      return;
    }
    if (this.drag?.pointerId !== event.pointerId) return;
    this.cancelDrag();
  };

  /** End of a press while in focus. A swipe up or a tap off the stickies ends the focus. A tap on a sticky focuses it. */
  private endPress(event: PointerEvent): void {
    const press = this.press;
    if (!press) return;
    this.press = null;
    if (this.app.canvas.hasPointerCapture(press.pointerId)) {
      this.app.canvas.releasePointerCapture(press.pointerId);
    }
    const point = this.localPoint(event);
    const dx = point.x - press.start.x;
    const dy = point.y - press.start.y;
    if (-dy > this.config.focus.swipeDistance && Math.abs(dy) > Math.abs(dx)) {
      this.unfocus();
      return;
    }
    if (this.swipeColor(dx, dy, event.timeStamp - press.startTime)) return;
    const { tapSlop, tapMaxMs } = this.config.press;
    if (Math.hypot(dx, dy) > tapSlop || event.timeStamp - press.startTime > tapMaxMs) return;
    const view = this.stickyAt(point);
    if (view) this.focusOn(view, false);
    else this.unfocus();
  }

  /** The sticky drawn under a screen point, if any. */
  private stickyAt(point: Point): StickyView | undefined {
    let best: StickyView | undefined;
    for (const view of this.views.values()) {
      if (view.removing || view.id === null || !view.cell || !view.container.visible) continue;
      const center = this.project({ x: view.x.value, y: view.y.value });
      const radius = this.layout.radius * view.displayScale(this.config, this.focusScale);
      if (!insideHex(point, center, radius)) continue;
      if (!best || view.container.zIndex > best.container.zIndex) best = view;
    }
    return best;
  }

  /**
   * Changes the color of the focused sticky if the move was a color swipe: left to the previous color,
   * right to the next. Returns true if it was a swipe.
   */
  private swipeColor(dx: number, dy: number, ms: number): boolean {
    const view = this.focusedView();
    if (!view || view.removing) return false;
    const step = colorSwipe(dx, dy, ms, this.config.focus.colorSwipe);
    if (step === 0) return false;
    const color = stepStickyColor(view.color, step);
    // A swipe to the left brings the new color in from the right.
    view.startColorChange(view.color, step === -1 ? -1 : 1, this.config.focus.colorChange.duration);
    view.color = color;
    view.localColor = color;
    // A new sticky without an id yet saves the color when its id comes (see drop).
    if (view.id !== null) this.saveColor(view, view.id, color);
    this.wake();
    return true;
  }

  private saveColor(view: StickyView, id: number, color: StickyColor): void {
    this.callbacks.onColor(id, color).catch((error: unknown) => {
      console.error('Could not save sticky color', error);
      if (view.localColor !== color) return;
      // Show the stored color again.
      view.localColor = null;
      const stored = this.data.find((data) => data.id === id);
      if (stored) view.color = stored.color;
      this.wake();
    });
  }

  // Focus

  private focusedView(): StickyView | undefined {
    return this.focusedUid === null ? undefined : this.views.get(this.focusedUid);
  }

  /** id is the database id, or for a new sticky the promise of it. */
  private focusOn(
    view: StickyView,
    edit: boolean,
    id: number | Promise<number> | null = view.id,
  ): void {
    if (view.uid === this.focusedUid) return;
    const previous = this.focusedView();
    if (previous) previous.focus.target = 0;
    this.focusedUid = view.uid;
    this.editorUid = view.uid;
    view.focus.target = 1;
    // From the normal grid, zoom in on the sticky. From another focus, slide over to it.
    if (this.zoom.value < 0.01) {
      this.anchorX.set(view.x.target);
      this.anchorY.set(view.y.target);
    }
    this.zoom.target = 1;
    if (id !== null) this.callbacks.onFocus(id, edit);
    this.wake();
  }

  private unfocus(): void {
    if (this.focusedUid === null) return;
    const view = this.focusedView();
    if (view) view.focus.target = 0;
    this.focusedUid = null;
    this.zoom.target = 0;
    this.callbacks.onFocus(null, false);
    this.wake();
  }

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
    if (drag.armed && (target.kind === 'cell' || target.kind === 'swap')) {
      const p = cellToPoint(this.layout, target.cell);
      if (this.ghostAlpha.value < 0.01) {
        this.ghostX.set(p.x);
        this.ghostY.set(p.y);
      }
      this.ghost.tint = stickyColorValue(this.config, view.color);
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
          const created = this.callbacks.onCreate(target.cell, view.color);
          const createdColor = view.color;
          created.then(
            (newId) => {
              if (view.removing) return;
              view.id = newId;
              // The color was swiped before the sticky was saved.
              if (view.color !== createdColor) this.saveColor(view, newId, view.color);
            },
            (error: unknown) => {
              console.error('Could not create sticky', error);
              if (view.id === null) this.removeView(view, this.stackPoint);
            },
          );
          // A new sticky opens in edit mode.
          this.focusOn(view, true, created);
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

/** True when the point is inside the pointy-top hex. */
function insideHex(point: Point, center: Point, radius: number): boolean {
  const dx = Math.abs(point.x - center.x);
  const dy = Math.abs(point.y - center.y);
  return dx <= (radius * Math.sqrt(3)) / 2 && dy <= radius - dx / Math.sqrt(3);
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
