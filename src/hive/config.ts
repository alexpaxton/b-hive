/**
 * Values that control how the hive looks and moves. Change them here. In dev, the hive reloads on save.
 * Sizes are in CSS pixels. Colors are hex numbers.
 */
export const hiveConfig = {
  grid: {
    /** Height of a hex bounding box, corner to corner. The width is about 0.866 of this. */
    hexSize: 60,
    /** Space between the parallel edges of two neighbor hexes. */
    gap: 6,
    /** Space kept free at each edge of the screen. Hexes that go into it are not cells. */
    edgeMargin: 8,
    /**
     * Corner rounding of each hex, as a part of the hex radius (center to corner).
     * From Figma: a 66 px hex (radius 33) with a 10 px corner radius.
     */
    cornerRadius: 10 / 33,
  },

  sticky: {
    /** Scale while lifted (dragged). */
    liftScale: 1.12,
    /**
     * Drop shadows while lifted, from Figma. There is no shadow at rest.
     * y is the offset down and blur is the Figma blur value, both in px at the lifted size.
     */
    liftShadows: [
      { y: 5, blur: 16, alpha: 0.25 },
      { y: 1, blur: 6, alpha: 0.15 },
    ],
    /** Tilt (skew, in radians) per px/s of drag speed, and the largest tilt. */
    tiltPerSpeed: 0.00025,
    maxTilt: 0.2,
    /** Scale when a sticky first shows or goes into the stack. */
    hiddenScale: 0.4,
  },

  /**
   * Icon shapes of the stack (add / delete) and the back button, from Figma.
   * Units are Figma px on a 66 px hex (radius 33). They scale with the hex. The center is 0, 0.
   */
  buttonIcons: {
    designRadius: 33,
    /** The plus: two bars. It turns 45 degrees into the delete X. */
    plus: { barWidth: 8, barLength: 22, barRadius: 2 },
    /** The back chevron, as an SVG path on the 66 x 66 frame (center at 33, 33). */
    backPath:
      'M39.45 36.6091L33 32.8791L39.46 29.1591C40.41 28.6091 41 27.5891 41 26.4791V21.3291C41 20.3091 39.89 19.6691 39 20.1791L24.54 28.5291C23.59 29.0791 23 30.0991 23 31.1991V34.5591C23 35.6691 23.59 36.6891 24.55 37.2391L39 45.5891C39.89 46.0991 41 45.4591 41 44.4391V39.2891C41 38.1791 40.41 37.1591 39.45 36.6091Z',
  },

  stack: {
    /** Scale of the stack while a sticky is over it. */
    hoverScale: 1.15,
  },

  backButton: {
    /** Scale while pressed. */
    pressScale: 0.88,
  },

  ghost: {
    alpha: 0.35,
  },

  /** Tap and drag tell-apart. */
  press: {
    /** A press that moves more than this (px) is a drag, not a tap. */
    tapSlop: 10,
    /** A press held longer than this (ms) is a drag, not a tap. */
    tapMaxMs: 250,
  },

  /** A tapped sticky in focus: it grows and the space between cells grows to make room. */
  focus: {
    /** Space between the focused hex and the left and right edges of the screen. */
    sideMargin: 60,
    /** Upward move (px) that ends the focus. */
    swipeDistance: 40,
    /** The text box in the focused hex, from Figma: 260 x 150 on a hex 285.8 px wide. */
    input: {
      widthOfHex: 260 / 285.8,
      aspect: 150 / 260,
      /** Most lines of text, counting wrapped lines. An edit that makes more is undone. */
      maxLines: 5,
    },
  },

  emptyCell: {
    /** Fill alpha of empty cells while a drag happens. They have no fill at other times. */
    dragAlpha: 0.06,
  },

  springs: {
    /** Stickies moving to a cell. */
    move: { stiffness: 380, damping: 30 },
    /** Lift, scale, ghost and stack effects. */
    effect: { stiffness: 500, damping: 34 },
    /** Tilt going back to flat. */
    tilt: { stiffness: 300, damping: 18 },
    /** Focus zoom in and out. The zoom and the hex growth use it together, so they stay in step. */
    focus: { stiffness: 260, damping: 30 },
  },

  /**
   * buttonFill and buttonIcon color the back button and the add stack.
   * The delete state swaps them: the hex gets buttonIcon and the icon gets buttonFill.
   */
  colors: {
    light: {
      sticky: 0xffcc00,
      ghost: 0xffcc00,
      buttonFill: 0xffffff,
      buttonIcon: 0x333333,
      emptyCell: 0x000000,
      shadow: 0x000000,
    },
    dark: {
      sticky: 0xffd60a,
      ghost: 0xffd60a,
      buttonFill: 0x1c1c1e,
      buttonIcon: 0xe5e5ea,
      emptyCell: 0xffffff,
      shadow: 0x000000,
    },
  },
};

export type HiveConfig = typeof hiveConfig;
export type HiveColors = HiveConfig['colors']['light'];
