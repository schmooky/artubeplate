// GLSL for shader transitions (WebGL). A transition body defines `vec4 transition(vec2 uv)` and
// may use `getFromColor(uv)`, `getToColor(uv)`, `progress` (0 → 1) and `ratio` (width / height):
// the same convention as the gl-transitions collection, so bodies written for it drop in.
//
// The presets are plain data: `SHADER_PRESETS` holds the bodies, `SHADER_UNIFORMS` the parameters
// a body declares with their defaults (a wipe's direction, a flash's colour, a ripple's
// frequency), `SHADER_INFO` one line each for a gallery. `shader('clock', { uniforms: { … } })`
// overrides a parameter for one use.
//
// Every body is written in the common subset of GLSL ES 1.00 and 3.00, because pixi compiles a
// shader without a `#version` line as 1.00 on WebGL1 and WebGL2 alike, with `in`, `texture` and
// `finalColor` defined away. So in a body: float literals only, loops with constant bounds, no
// `in` / `out` on function parameters, nothing named `texture`, `sample`, `flat`, `input`.

export const TRANSITION_VERTEX = /* glsl */ `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main(void) {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}
`;

/** One uniform: a float, or a vec2 / vec3 / vec4 as an array. A colour is a vec3 of 0..1 channels (`rgb(0xff8800)`). */
export type UniformValue = number | readonly [number, number] | readonly [number, number, number] | readonly [number, number, number, number];

/** Extra uniforms a body declares, by name. */
export type TransitionUniforms = Record<string, UniformValue>;

/** A `0xRRGGBB` colour as the vec3 a shader takes. */
export function rgb(color: number): [number, number, number] {
  return [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
}

/** The GLSL type of a uniform value. */
export function uniformType(value: UniformValue): 'float' | 'vec2' | 'vec3' | 'vec4' {
  return typeof value === 'number' ? 'float' : (`vec${value.length}` as 'vec2' | 'vec3' | 'vec4');
}

/** Wrap a transition body into a full fragment shader. */
export function transitionFragment(body: string, uniforms: TransitionUniforms = {}): string {
  const decls = Object.entries(uniforms)
    .map(([name, v]) => `uniform ${uniformType(v)} ${name};`)
    .join('\n');
  return /* glsl */ `
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float progress;
uniform float ratio;
${decls}
vec4 getFromColor(vec2 uv) { return texture(uFrom, uv); }
vec4 getToColor(vec2 uv) { return texture(uTo, uv); }
${body}
void main(void) { finalColor = transition(vUV); }
`;
}

/** Value noise, 0..1: shared by the bodies that burn, dissolve or scatter. */
const NOISE = /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}`;

/** One random number per cell, 0..1. */
const RANDOM = /* glsl */ `
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;

export const SHADER_PRESETS = {
  /** A plain crossfade. */
  fade: /* glsl */ `
vec4 transition(vec2 uv) {
  return mix(getFromColor(uv), getToColor(uv), progress);
}`,

  /** Burns through in noisy patches with a glowing edge. */
  dissolve: /* glsl */ `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec4 transition(vec2 uv) {
  vec2 p = uv * vec2(ratio, 1.0) * 6.0;
  float n = noise(p) * 0.65 + noise(p * 2.7) * 0.35;
  float edge = 0.06;
  float t = progress * (1.0 + 2.0 * edge) - edge;
  float m = smoothstep(n - edge, n + edge, t);
  vec4 c = mix(getFromColor(uv), getToColor(uv), m);
  float rim = 1.0 - abs(m * 2.0 - 1.0);
  rim = rim * rim * 0.9;
  return vec4(c.rgb + vec3(1.0, 0.72, 0.28) * rim, max(c.a, rim));
}`,

  /** A slanted soft wipe, left to right, with a light band on the edge. */
  wipe: /* glsl */ `
vec4 transition(vec2 uv) {
  float soft = 0.12;
  float x = uv.x + (uv.y - 0.5) * 0.18;
  float edge = mix(-0.09 - soft, 1.09, progress);
  float m = 1.0 - smoothstep(edge, edge + soft, x);
  vec4 c = mix(getFromColor(uv), getToColor(uv), m);
  float rim = (1.0 - abs(m * 2.0 - 1.0)) * 0.35;
  return vec4(c.rgb + vec3(rim), max(c.a, rim));
}`,

  /** A circle opening from the centre. */
  iris: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(ratio, 1.0);
  float soft = 0.04;
  float r = progress * (length(vec2(ratio, 1.0) * 0.5) + soft);
  float m = 1.0 - smoothstep(r - soft, r, length(p));
  vec4 c = mix(getFromColor(uv), getToColor(uv), m);
  float rim = (1.0 - abs(m * 2.0 - 1.0)) * 0.6;
  return vec4(c.rgb + vec3(1.0, 0.85, 0.45) * rim, max(c.a, rim));
}`,

  /** A comic starburst opening from the centre, with a white die-cut rim and an ink outline. */
  burst: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(ratio, 1.0);
  float a = atan(p.y, p.x) + progress * 0.9;
  float k = 0.72 + 0.28 * pow(abs(cos(a * 6.0)), 3.0);
  float maxR = length(vec2(ratio, 1.0) * 0.5) / 0.72 + 0.12;
  float r = progress * maxR * k;
  float d = length(p);
  float inside = 1.0 - smoothstep(r - 0.004, r, d);
  float rim = smoothstep(r - 0.004, r, d) * (1.0 - smoothstep(r + 0.018, r + 0.022, d));
  float ink = smoothstep(r + 0.018, r + 0.022, d) * (1.0 - smoothstep(r + 0.03, r + 0.034, d));
  float on = step(0.001, progress) * step(progress, 0.999);
  vec4 c = mix(getFromColor(uv), getToColor(uv), inside);
  c.rgb = mix(c.rgb, vec3(1.0), rim * on);
  c.rgb = mix(c.rgb, vec3(0.04), ink * on);
  return c;
}`,

  /** Comic halftone: dots of the new screen grow across the old one, corner to corner. */
  halftone: /* glsl */ `
vec4 transition(vec2 uv) {
  float cells = 22.0;
  vec2 g = uv * vec2(cells * ratio, cells);
  vec2 cell = floor(g) + 0.5;
  vec2 f = g - cell;
  vec2 cuv = cell / vec2(cells * ratio, cells);
  float sweep = (cuv.x + (1.0 - cuv.y)) * 0.5;
  float t = clamp(progress * 1.6 - sweep * 0.6, 0.0, 1.0);
  float r = t * 0.75;
  float m = 1.0 - smoothstep(r - 0.05, r, length(f));
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** The old screen peels off like a sticker, corner first: a white backing on the flap, a
   *  shadow under the fold, the new screen underneath. */
  peel: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 asp = vec2(ratio, 1.0);
  vec2 n = normalize(vec2(1.0, 1.0));
  vec2 p = uv * asp;
  float L = dot(asp, n);
  float F = mix(L + 0.04, -0.04, progress);
  float q = dot(p, n);
  if (q > F) {
    vec4 c = getToColor(uv);
    float sh = (1.0 - smoothstep(0.0, 0.09, q - F)) * 0.45 * step(0.001, progress) * step(progress, 0.999);
    return vec4(c.rgb * (1.0 - sh), c.a);
  }
  vec2 ur = (p + 2.0 * (F - q) * n) / asp;
  if (ur.x >= 0.0 && ur.x <= 1.0 && ur.y >= 0.0 && ur.y <= 1.0) {
    float d = F - q;
    vec3 back = vec3(0.97, 0.97, 0.95) * (0.8 + 0.2 * smoothstep(0.0, 0.25, d));
    vec2 e = min(ur, 1.0 - ur);
    float edge = 1.0 - smoothstep(0.004, 0.008, min(e.x * ratio, e.y));
    return vec4(mix(back, vec3(0.05), edge), 1.0);
  }
  return getFromColor(uv);
}`,

  /** Pixelates out of the old screen and back into the new one. */
  pixelate: /* glsl */ `
vec4 transition(vec2 uv) {
  float d = min(progress, 1.0 - progress) * 2.0;
  float cells = mix(260.0, 12.0, d * d);
  vec2 size = vec2(1.0 / (cells * ratio), 1.0 / cells);
  vec2 p = d > 0.02 ? (floor(uv / size) + 0.5) * size : uv;
  return mix(getFromColor(p), getToColor(p), smoothstep(0.35, 0.65, progress));
}`,

  // ── wipes ─────────────────────────────────────────────────────────────────
  /** A straight wipe at any angle: the edge travels along `direction`. */
  directional: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 d = normalize(direction);
  vec2 p = (uv - 0.5) * vec2(ratio, 1.0);
  float reach = abs(d.x) * ratio + abs(d.y);
  float x = dot(p, d) / reach + 0.5;
  float soft = max(softness, 0.0005);
  float edge = mix(-soft, 1.0, progress);
  float m = 1.0 - smoothstep(edge, edge + soft, x);
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** Barn doors: the new screen opens from the centre line outwards (sideways, or up and down with `vertical`). */
  barn: /* glsl */ `
vec4 transition(vec2 uv) {
  float d = abs(mix(uv.x, uv.y, step(0.5, vertical)) - 0.5) * 2.0;
  float soft = max(softness, 0.0005);
  float edge = progress * (1.0 + soft);
  float m = 1.0 - smoothstep(edge - soft, edge, d);
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** A diamond opening from `center`. */
  diamond: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 asp = vec2(ratio, 1.0);
  vec2 p = abs(uv - center) * asp;
  vec2 far = max(center, 1.0 - center) * asp;
  float soft = max(softness, 0.0005);
  float r = progress * (far.x + far.y + soft);
  float m = 1.0 - smoothstep(r - soft, r, p.x + p.y);
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** A circle opening from any point of the screen (`center`), with a soft edge and no rim. */
  circle: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 asp = vec2(ratio, 1.0);
  float soft = max(softness, 0.0005);
  float r = progress * (length(max(center, 1.0 - center) * asp) + soft);
  float m = 1.0 - smoothstep(r - soft, r, length((uv - center) * asp));
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** The cartoon iris: the old screen closes down to a dot of `color` at `center`, the new one opens out of it. */
  irisClose: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 asp = vec2(ratio, 1.0);
  float soft = max(softness, 0.0005);
  float t = abs(progress * 2.0 - 1.0);
  float r = t * (0.4 + 0.6 * t) * (length(max(center, 1.0 - center) * asp) + soft);
  float hole = 1.0 - smoothstep(r - soft, r, length((uv - center) * asp));
  vec4 scene = progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  return mix(vec4(color, 1.0), scene, hole);
}`,

  /** Venetian blinds: `count` slats turn over one after another (`stagger`), across or down (`vertical`). */
  blinds: /* glsl */ `
vec4 transition(vec2 uv) {
  float along = mix(uv.y, uv.x, step(0.5, vertical)) * count;
  float lag = clamp(stagger, 0.0, 0.95) * floor(along) / max(count, 1.0);
  float t = clamp((progress - lag) / (1.0 - clamp(stagger, 0.0, 0.95)), 0.0, 1.0);
  float soft = max(softness, 0.0005);
  float edge = t * (1.0 + soft);
  float m = 1.0 - smoothstep(edge - soft, edge, fract(along));
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** A mosaic: both screens break into big tiles (`cells` down the screen at the coarsest) and come back sharp. */
  mosaic: /* glsl */ `
vec4 transition(vec2 uv) {
  float d = min(progress, 1.0 - progress) * 2.0;
  float n = mix(320.0, max(cells, 2.0), sqrt(d));
  vec2 tile = vec2(1.0 / (n * ratio), 1.0 / n);
  vec2 p = d > 0.02 ? (floor(uv / tile) + 0.5) * tile : uv;
  return mix(getFromColor(p), getToColor(p), smoothstep(0.4, 0.6, progress));
}`,

  /** Random squares of a `size` grid flip to the new screen. */
  squares: /* glsl */ `${RANDOM}
vec4 transition(vec2 uv) {
  float soft = max(softness, 0.0005);
  float r = rnd(floor(size * uv));
  float m = 1.0 - smoothstep(-soft, 0.0, r - progress * (1.0 + soft));
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** A clean dissolve through noise (no glowing edge): `scale` sets the grain. */
  noise: /* glsl */ `${NOISE}
vec4 transition(vec2 uv) {
  vec2 p = uv * vec2(ratio, 1.0) * scale;
  float n = noise(p) * 0.6 + noise(p * 2.3 + 7.1) * 0.4;
  float soft = max(softness, 0.0005);
  float t = progress * (1.0 + 2.0 * soft) - soft;
  float m = smoothstep(n - soft, n + soft, t);
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** A clock hand sweeps the new screen in around `center`, from `startAngle` (radians, 0 = 3 o'clock). */
  clock: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 p = (uv - center) * vec2(ratio, 1.0);
  float turn = 6.28318530718;
  float a = mod((atan(p.y, p.x) - startAngle) * clockwise, turn) / turn;
  float soft = max(softness, 0.0005);
  float edge = progress * (1.0 + soft);
  float m = 1.0 - smoothstep(edge - soft, edge, a);
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  /** The wind blows the old screen away in streaks, left to right. */
  wind: /* glsl */ `${RANDOM}
vec4 transition(vec2 uv) {
  float s = clamp(size, 0.01, 0.9);
  float r = rnd(vec2(0.0, floor(uv.y * 360.0)));
  float m = 1.0 - smoothstep(-s, 0.0, uv.x * (1.0 - s) + s * r - progress * (1.0 + s));
  return mix(getFromColor(uv), getToColor(uv), m);
}`,

  // ── through a colour ──────────────────────────────────────────────────────
  /** A camera flash: the old screen burns out to `color`, the new one comes out of the light. */
  flash: /* glsl */ `
vec4 transition(vec2 uv) {
  float f = 1.0 - abs(progress * 2.0 - 1.0);
  f *= f;
  vec4 scene = progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  vec3 lit = scene.rgb + color * f * intensity;
  return vec4(mix(lit, color, smoothstep(0.45, 1.0, f)), max(scene.a, f));
}`,

  /** Stage curtains of `color` close over the old screen and open on the new one. */
  curtain: /* glsl */ `
vec4 transition(vec2 uv) {
  float t = 1.0 - abs(progress * 2.0 - 1.0);
  t = t * t * (3.0 - 2.0 * t);
  float side = abs(uv.x - 0.5) * 2.0;
  float sway = 0.012 * sin(uv.y * 9.0 + progress * 20.0) * t * (1.0 - t) * 4.0;
  float hem = 1.0 - t * 1.03 + sway;
  float covered = step(hem, side) * step(0.0005, t);
  vec4 scene = progress < 0.5 ? getFromColor(uv) : getToColor(uv);
  float x = (side - hem) / max(1.0 - hem, 0.001);
  float fold = 0.5 + 0.5 * cos(x * folds * 3.14159265 * (2.0 - t));
  vec3 cloth = color * (0.3 + 0.8 * fold) * (1.0 - 0.25 * uv.y);
  cloth += vec3(1.0, 0.85, 0.6) * pow(fold, 8.0) * 0.14;
  scene.rgb *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.08, hem - side), step(0.001, t));
  float trim = (1.0 - smoothstep(0.0, 0.01, abs(side - hem - 0.012))) * covered;
  vec3 c = mix(mix(scene.rgb, cloth, covered), vec3(0.95, 0.78, 0.35), trim * 0.9);
  return vec4(c, max(scene.a, covered));
}`,

  /** Paper on fire: the old screen chars, glows `color` along the edge and burns away from the bottom up. */
  burn: /* glsl */ `${NOISE}
vec4 transition(vec2 uv) {
  vec2 p = uv * vec2(ratio, 1.0) * scale;
  float n = noise(p) * 0.55 + noise(p * 2.1 + 3.7) * 0.3 + noise(p * 4.3 + 9.2) * 0.15;
  n = n * 0.7 + uv.y * -0.3 + 0.3;
  float w = max(width, 0.005);
  float d = progress * (1.0 + 2.0 * w) - w - n;
  float gone = smoothstep(0.0, 0.012, d);
  float charred = smoothstep(-w, 0.0, d);
  vec4 fr = getFromColor(uv);
  fr.rgb *= 1.0 - 0.92 * charred * charred;
  float ember = 1.0 - smoothstep(0.0, w * 0.45, abs(d + 0.004));
  vec4 c = mix(fr, getToColor(uv), gone);
  c.rgb += color * ember * 1.4 + vec3(1.0, 0.9, 0.6) * pow(ember, 6.0) * 0.6;
  c.a = max(c.a, ember);
  return c;
}`,

  // ── distortions ───────────────────────────────────────────────────────────
  /** A zoom blur: the old screen rushes at the viewer in streaks from `center`, the new one lands out of them. */
  zoomBlur: /* glsl */ `
vec4 transition(vec2 uv) {
  float amt = strength * sin(progress * 3.14159265);
  vec2 dir = uv - center;
  vec2 fromUv = center + dir * (1.0 - zoom * progress);
  vec2 toUv = center + dir * (1.0 - zoom * (1.0 - progress));
  vec4 a = vec4(0.0);
  vec4 b = vec4(0.0);
  for (int i = 0; i < 12; i++) {
    float f = 1.0 - amt * float(i) / 11.0;
    a += getFromColor(center + (fromUv - center) * f);
    b += getToColor(center + (toUv - center) * f);
  }
  return mix(a, b, smoothstep(0.25, 0.75, progress)) / 12.0;
}`,

  /** A broken signal: bands of the picture jump sideways, the colours split, and band by band it is the new screen. */
  glitch: /* glsl */ `${RANDOM}
vec4 transition(vec2 uv) {
  float amt = sin(progress * 3.14159265) * strength;
  float tick = floor(progress * 24.0);
  float band = floor(uv.y * blocks);
  float jump = step(0.55, rnd(vec2(tick, band)));
  float shift = (rnd(vec2(band, tick)) - 0.5) * 0.35 * amt * jump;
  float split = 0.02 * amt * (0.5 + rnd(vec2(tick, 3.7)));
  float m = step(rnd(vec2(band, 5.0)), smoothstep(0.25, 0.75, progress));
  vec2 p = vec2(fract(uv.x + shift), uv.y);
  vec2 s = vec2(split, 0.0);
  vec4 fr = vec4(getFromColor(p + s).r, getFromColor(p).g, getFromColor(p - s).b, getFromColor(p).a);
  vec4 to = vec4(getToColor(p + s).r, getToColor(p).g, getToColor(p - s).b, getToColor(p).a);
  vec4 c = mix(fr, to, m);
  c.rgb *= 1.0 - 0.18 * amt * step(0.5, fract(uv.y * 180.0));
  c.rgb += vec3(0.08) * amt * rnd(uv * vec2(311.0, 173.0) + tick);
  return c;
}`,

  /** Rings of water run out from `center` and carry the new screen in. */
  ripple: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 asp = vec2(ratio, 1.0);
  vec2 dir = (uv - center) * asp;
  float dist = length(dir);
  float wave = sin(dist * frequency - progress * speed);
  float env = sin(progress * 3.14159265);
  vec2 offset = dir / max(dist, 0.0001) * wave * amplitude * env / asp;
  vec2 p = clamp(uv + offset, 0.0, 1.0);
  return mix(getFromColor(p), getToColor(p), smoothstep(0.2, 0.8, progress));
}`,

  /** The picture twists around its centre like water down a drain and untwists as the new screen. */
  swirl: /* glsl */ `
vec4 transition(vec2 uv) {
  vec2 asp = vec2(ratio, 1.0);
  vec2 p = (uv - 0.5) * asp;
  float reach = length(asp) * 0.5;
  float a = strength * sin(progress * 3.14159265) * (1.0 - smoothstep(0.0, reach, length(p)));
  float s = sin(a);
  float c = cos(a);
  vec2 q = clamp(vec2(p.x * c - p.y * s, p.x * s + p.y * c) / asp + 0.5, 0.0, 1.0);
  return mix(getFromColor(q), getToColor(q), smoothstep(0.3, 0.7, progress));
}`,
} as const;

export type ShaderPreset = keyof typeof SHADER_PRESETS;

/**
 * The parameters each parameterised preset declares, with their defaults. Pass other values in
 * `shader(preset, { uniforms })`; a name that is not listed here is not a parameter of that preset.
 * Points and sizes are fractions of the screen, angles are radians, colours are `rgb(0xRRGGBB)`.
 */
export const SHADER_UNIFORMS: { readonly [K in ShaderPreset]?: TransitionUniforms } = {
  directional: { direction: [1, 0], softness: 0.08 },
  barn: { vertical: 0, softness: 0.04 },
  diamond: { center: [0.5, 0.5], softness: 0.03 },
  circle: { center: [0.5, 0.5], softness: 0.03 },
  irisClose: { center: [0.5, 0.5], color: [0, 0, 0], softness: 0.006 },
  blinds: { count: 9, vertical: 0, stagger: 0.35, softness: 0.06 },
  mosaic: { cells: 14 },
  squares: { size: [14, 8], softness: 0.45 },
  noise: { scale: 6, softness: 0.08 },
  clock: { center: [0.5, 0.5], startAngle: -Math.PI / 2, clockwise: 1, softness: 0.02 },
  wind: { size: 0.22 },
  flash: { color: [1, 1, 1], intensity: 1.2 },
  curtain: { color: [0.5, 0.05, 0.1], folds: 9 },
  burn: { color: [1, 0.45, 0.1], scale: 5, width: 0.08 },
  zoomBlur: { center: [0.5, 0.5], strength: 0.35, zoom: 0.25 },
  glitch: { strength: 0.7, blocks: 18 },
  ripple: { center: [0.5, 0.5], amplitude: 0.035, frequency: 28, speed: 10 },
  swirl: { strength: 5 },
};

/** One line per preset, for a gallery. */
export const SHADER_INFO: { readonly [K in ShaderPreset]: string } = {
  fade: 'A plain crossfade.',
  dissolve: 'Burns through in noisy patches with a glowing edge.',
  wipe: 'A slanted soft wipe, left to right, with a light band on the edge.',
  iris: 'A circle opening from the centre, with a warm rim.',
  burst: 'A comic starburst opening from the centre, white rim and ink outline.',
  halftone: 'Comic halftone: dots of the new screen grow across the old one.',
  peel: 'The old screen peels off like a sticker, corner first.',
  pixelate: 'Pixelates out of the old screen and back into the new one.',
  directional: 'A straight wipe at any angle.',
  barn: 'Barn doors opening from the centre line.',
  diamond: 'A diamond opening from a point.',
  circle: 'A soft circle opening from any point.',
  irisClose: 'The cartoon iris: closes to a dot of colour, opens on the new screen.',
  blinds: 'Venetian blinds turning over one after another.',
  mosaic: 'Both screens break into big tiles and come back sharp.',
  squares: 'Random squares flip to the new screen.',
  noise: 'A clean dissolve through noise.',
  clock: 'A clock hand sweeps the new screen in.',
  wind: 'The wind blows the old screen away in streaks.',
  flash: 'A camera flash: out to white (or a colour), in from the light.',
  curtain: 'Stage curtains close over the old screen and open on the new one.',
  burn: 'Paper on fire: chars, glows along the edge, burns away.',
  zoomBlur: 'A zoom blur: streaks from the centre, the new screen lands out of them.',
  glitch: 'A broken signal: bands jump, colours split.',
  ripple: 'Rings of water carry the new screen in.',
  swirl: 'The picture twists down a drain and untwists as the new screen.',
};

/** A preset as the `{ glsl, uniforms }` that `shader()` takes, with some parameters changed. */
export function shaderPreset(preset: ShaderPreset, uniforms: TransitionUniforms = {}): { glsl: string; uniforms: TransitionUniforms } {
  return { glsl: SHADER_PRESETS[preset], uniforms: { ...SHADER_UNIFORMS[preset], ...uniforms } };
}
