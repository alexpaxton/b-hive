/**
 * The default sticky theme, from Figma. A sticky stores its color as a number: the index in this list.
 * Its length is the number of sticky colors.
 */
const defaultStickyTheme = [
  0x6f94fd, // 0 blue
  0x90e07e, // 1 green
  0xffc35f, // 2 orange
  0xeb6bf9, // 3 purple
  0xff687e, // 4 pink
  0x5fe2e6, // 5 cyan
] as const;

/** One color value for each sticky color number. All themes have as many colors as the default theme. */
export type StickyTheme = SameLength<typeof defaultStickyTheme>;
/** A list of numbers with the same length as T. */
type SameLength<T extends readonly number[]> = { readonly [K in keyof T]: number };

/** A sticky color number, from 0 to STICKY_COLOR_COUNT - 1. */
export type StickyColor = number;
export const STICKY_COLOR_COUNT = defaultStickyTheme.length;

/** One of the sticky color numbers, chosen at random. */
export function randomStickyColor(random = Math.random): StickyColor {
  return Math.floor(random() * STICKY_COLOR_COUNT);
}

/** The color step places after color in the list. It goes around at the ends. step can be negative. */
export function stepStickyColor(color: StickyColor, step: number): StickyColor {
  return (((color + step) % STICKY_COLOR_COUNT) + STICKY_COLOR_COUNT) % STICKY_COLOR_COUNT;
}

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
    /** Largest width (px) of the focused hex. */
    maxWidth: 308,
    /** Upward move (px) that ends the focus. */
    swipeDistance: 40,
    /**
     * A sideways swipe on the focused sticky changes its color: left to the previous color, right to the next.
     * It must be fast or long, so a small or slow move does not change the color by accident.
     */
    colorSwipe: {
      /** The swipe must go sideways at least this many times as far as up or down. */
      minRatio: 2,
      /** A fast swipe must move at least this far (px). */
      minDistance: 50,
      /** A fast swipe must move at least this fast on average (px per ms). 0.5 is 500 px/s. */
      minSpeed: 0.5,
      /** A swipe this long (px) counts at any speed. */
      longDistance: 120,
    },
    /**
     * The color change after a swipe, from Figma ("Color change"): a band of hexagon dots goes across the hex.
     * A swipe to the left brings the new color in from the right, a swipe to the right from the left.
     */
    colorChange: {
      /** Time of the change, in seconds. */
      duration: 0.5,
      /** Space between dot centers, as a part of the hex width. From Figma: 8 px on a hex 285.8 px wide. */
      dotPitch: 8 / 285.788,
      /** Width of the dot band, as a part of the hex width. */
      band: 0.5,
      /** Smallest and largest dot, as a part of the full dot size. From Figma: 0% and 100%. */
      minDot: 0,
      maxDot: 1,
      /** Width of the soft dot edge, in px. */
      softness: 0.75,
    },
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
   * Sticky themes. A theme maps each sticky color number (the list index) to a color value.
   * Every theme must have as many colors as the default theme. The same theme is used in light and dark mode.
   */
  stickyThemes: {
    default: defaultStickyTheme,
  } satisfies Record<string, StickyTheme>,
  /** The sticky theme in use. */
  stickyTheme: 'default' as const,

  /**
   * buttonFill and buttonIcon color the back button and the add stack.
   * The delete state swaps them: the hex gets buttonIcon and the icon gets buttonFill.
   */
  colors: {
    light: {
      buttonFill: 0xffffff,
      buttonIcon: 0x333333,
      emptyCell: 0x000000,
      shadow: 0x000000,
    },
    dark: {
      buttonFill: 0x1c1c1e,
      buttonIcon: 0xe5e5ea,
      emptyCell: 0xffffff,
      shadow: 0x000000,
    },
  },
};

export type HiveConfig = typeof hiveConfig;
export type HiveColors = HiveConfig['colors']['light'];

/** The color value of a sticky color number in the theme in use. An unknown number gets the first color. */
export function stickyColorValue(config: HiveConfig, color: StickyColor): number {
  const theme = config.stickyThemes[config.stickyTheme];
  return theme[color] ?? theme[0];
}
