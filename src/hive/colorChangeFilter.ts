import { Filter, GlProgram, UniformGroup } from 'pixi.js';

/**
 * The color change of a sticky: a band of hexagon dots goes across the hex. Behind the band the hex has the new
 * color, in front of it the old color. In the band, dots of the new color grow on the old color.
 *
 * The dot grid, the dot shape and the dot size come from the "Hexagon halftone" shader in Figma (BHive 2,
 * "Color change"). That shader reads the dot size from a green to pink gradient. Here the band gives it, so any
 * two colors work.
 */

const vertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vGlobal;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    vGlobal = position;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    gl_Position = vec4(position, 0.0, 1.0);
    vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
}
`;

const fragment = `
in vec2 vTextureCoord;
in vec2 vGlobal;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec3 uFrom;
uniform vec3 uTo;
/** Hex center, in px. */
uniform vec2 uCenter;
/** Hex width, in px. */
uniform float uWidth;
/** Space between dot centers, in px. */
uniform float uPitch;
/** 0 is all old color, 1 is all new color. */
uniform float uProgress;
/** 1: the new color comes in from the left. -1: from the right. */
uniform float uDirection;
/** Band width, as a part of the hex width. */
uniform float uBand;
/** Smallest and largest dot, as a part of the full dot size. */
uniform float uMinDot;
uniform float uMaxDot;
/** Width of the soft dot edge, in px. */
uniform float uSoftness;

const float HEX_FACTOR_Y = 1.7320508075688772;
const float INV_SQRT3 = 0.5773502691896258;
/** Near the ends of the band, show solid color, so no grid shows on a flat color. */
const float SNAP = 0.02;

// From the Figma shader.
vec2 hexCenter(vec2 p) {
    vec2 s = vec2(1.0, HEX_FACTOR_Y);
    vec2 hA = floor(p / s + 0.5) * s;
    vec2 hB = floor((p + s * 0.5) / s + 0.5) * s - s * 0.5;
    vec2 dA = p - hA;
    vec2 dB = p - hB;
    return dot(dA, dA) < dot(dB, dB) ? hA : hB;
}

// From the Figma shader.
float hexDist(vec2 p) {
    vec2 q = abs(p);
    return max(q.x + q.y * INV_SQRT3, q.y * 2.0 * INV_SQRT3);
}

/** How far the new color is at x: 0 is old, 1 is new. x is from the hex center, in px. */
float newness(float x) {
    float u = x / uWidth + 0.5;
    float s = uDirection > 0.0 ? u : 1.0 - u;
    return clamp((uProgress * (1.0 + uBand) - s) / uBand, 0.0, 1.0);
}

void main(void)
{
    float alpha = texture(uTexture, vTextureCoord).a;
    vec2 p = vGlobal - uCenter;
    vec2 hc = hexCenter(p / uPitch) * uPitch;
    float k = newness(hc.x);
    vec3 color;
    if (k < SNAP) {
        color = uFrom;
    } else if (k > 1.0 - SNAP) {
        color = uTo;
    } else {
        float size = mix(uMinDot, uMaxDot, (k - SNAP) / (1.0 - 2.0 * SNAP));
        float mark = uPitch * 0.5 * size;
        float d = hexDist(p - hc);
        float edge = 1.0 - smoothstep(mark - uSoftness, mark + uSoftness, d);
        color = mix(uFrom, uTo, edge);
    }
    finalColor = vec4(color * alpha, alpha);
}
`;

export interface ColorChangeLook {
  /** Space between dot centers, as a part of the hex width. */
  dotPitch: number;
  /** Band width, as a part of the hex width. */
  band: number;
  /** Smallest and largest dot, as a part of the full dot size. */
  minDot: number;
  maxDot: number;
  /** Width of the soft dot edge, in px. */
  softness: number;
}

export interface ColorChangeFrame {
  from: number;
  to: number;
  /** 1: the new color comes in from the left. -1: from the right. */
  direction: 1 | -1;
  progress: number;
  /** Hex center on the screen, in px. */
  centerX: number;
  centerY: number;
  /** Hex width on the screen, in px. */
  width: number;
}

const toRgb = (color: number, out: Float32Array) => {
  out[0] = ((color >> 16) & 0xff) / 255;
  out[1] = ((color >> 8) & 0xff) / 255;
  out[2] = (color & 0xff) / 255;
};

/** Draws the color change on a sticky body. It uses only the shape (alpha) of what it filters. */
export class ColorChangeFilter extends Filter {
  private readonly uniforms: UniformGroup;

  constructor(private readonly look: ColorChangeLook) {
    const uniforms = new UniformGroup({
      uFrom: { value: new Float32Array(3), type: 'vec3<f32>' },
      uTo: { value: new Float32Array(3), type: 'vec3<f32>' },
      uCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
      uWidth: { value: 1, type: 'f32' },
      uPitch: { value: 1, type: 'f32' },
      uProgress: { value: 0, type: 'f32' },
      uDirection: { value: 1, type: 'f32' },
      uBand: { value: look.band, type: 'f32' },
      uMinDot: { value: look.minDot, type: 'f32' },
      uMaxDot: { value: look.maxDot, type: 'f32' },
      uSoftness: { value: look.softness, type: 'f32' },
    });
    super({
      glProgram: GlProgram.from({ vertex, fragment, name: 'color-change-filter' }),
      resources: { colorChangeUniforms: uniforms },
      // Sharp dots on high density screens.
      resolution: 'inherit',
      antialias: 'inherit',
    });
    this.uniforms = uniforms;
  }

  set(frame: ColorChangeFrame): void {
    const u = this.uniforms.uniforms as {
      uFrom: Float32Array;
      uTo: Float32Array;
      uCenter: Float32Array;
      uWidth: number;
      uPitch: number;
      uProgress: number;
      uDirection: number;
    };
    toRgb(frame.from, u.uFrom);
    toRgb(frame.to, u.uTo);
    u.uCenter[0] = frame.centerX;
    u.uCenter[1] = frame.centerY;
    u.uWidth = frame.width;
    u.uPitch = Math.max(1, frame.width * this.look.dotPitch);
    u.uProgress = frame.progress;
    u.uDirection = frame.direction;
    this.uniforms.update();
  }
}
