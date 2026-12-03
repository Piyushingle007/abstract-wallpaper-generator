import type { PRNG } from './prng.ts';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

interface OKLab {
  L: number;
  a: number;
  b: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeHex(input: string): string {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return '#888888';
}

export function hexToRgb(hex: string): RGB {
  const norm = normalizeHex(hex);
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const rr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
  const gg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
  const bb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
  return `#${rr}${gg}${bb}`.toUpperCase();
}

export function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** WCAG relative luminance in [0, 1] for sRGB hex colors. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function linearToSrgb(v: number): number {
  const clamped = clamp(v, 0, 1);
  const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clamp(Math.round(s * 255), 0, 255);
}

function rgbToOklab(rgb: RGB): OKLab {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabToRgb(lab: OKLab): RGB {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: linearToSrgb(r),
    g: linearToSrgb(g),
    b: linearToSrgb(b),
  };
}

/** Perceptual OKLab color mixing for smooth, mud-free gradients. */
export function mixHex(hexA: string, hexB: string, t: number): string {
  const f = clamp(t, 0, 1);
  if (f <= 0) return normalizeHex(hexA);
  if (f >= 1) return normalizeHex(hexB);
  const labA = rgbToOklab(hexToRgb(hexA));
  const labB = rgbToOklab(hexToRgb(hexB));
  const rgb = oklabToRgb({
    L: labA.L + (labB.L - labA.L) * f,
    a: labA.a + (labB.a - labA.a) * f,
    b: labA.b + (labB.b - labA.b) * f,
  });
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

/** Samples smoothly across an ordered palette of 2+ hex stops for t in [0, 1]. */
export function samplePalette(palette: readonly string[], t: number): string {
  if (palette.length === 0) return '#888888';
  if (palette.length === 1) return normalizeHex(palette[0]);
  const f = clamp(t, 0, 1);
  const scaled = f * (palette.length - 1);
  const idx = Math.min(Math.floor(scaled), palette.length - 2);
  const localT = scaled - idx;
  return mixHex(palette[idx], palette[idx + 1], localT);
}

/** Shifts OKLab lightness and optional chroma cleanly without washing hues into gray. */
export function shiftTone(hex: string, lightnessDelta: number, chromaFactor = 1): string {
  const lab = rgbToOklab(hexToRgb(hex));
  const rgb = oklabToRgb({
    L: clamp(lab.L + lightnessDelta, 0.02, 0.98),
    a: lab.a * chromaFactor,
    b: lab.b * chromaFactor,
  });
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/** Generates a curated harmonious random palette (analogous warm-to-deep or twilight gradient). */
export function generateHarmonicPalette(prng: PRNG): {
  colors: string[];
  bgPrimary: string;
  bgSecondary: string;
} {
  const baseHue = prng.range(0, 360);
  const mode = prng.int(0, 2); // 0: light bg + warm ramp, 1: dark sky + glowing horizon, 2: monochrome/duotone editorial
  const stopsCount = prng.int(5, 6);
  const colors: string[] = [];

  if (mode === 0) {
    // Cream/tinted light sky + cascading rich tones
    const hueDrift = prng.pick([-1, 1]) * prng.range(24, 58);
    for (let i = 0; i < stopsCount; i++) {
      const t = i / (stopsCount - 1);
      const h = baseHue + hueDrift * t;
      const s = prng.range(58, 86) - t * 12;
      const l = 72 - t * 52;
      colors.push(hslToHex(h, s, l));
    }
    return {
      colors,
      bgPrimary: hslToHex(baseHue + 10, 36, 95),
      bgSecondary: hslToHex(baseHue + 14, 30, 88),
    };
  }

  if (mode === 1) {
    // Deep moody sky -> glowing horizon bands
    const hueSpan = prng.pick([-1, 1]) * prng.range(60, 145);
    for (let i = 0; i < stopsCount; i++) {
      const t = i / (stopsCount - 1);
      const h = baseHue + hueSpan * t;
      const s = 42 + Math.sin(t * Math.PI) * 44;
      const l = 18 + t * 62;
      colors.push(hslToHex(h, s, l));
    }
    return {
      colors,
      bgPrimary: hslToHex(baseHue - 12, 52, 11),
      bgSecondary: hslToHex(baseHue, 48, 20),
    };
  }

  // Editorial duotone / split-analogous
  const accentHue = baseHue + prng.pick([-38, 38, 150, -150]);
  for (let i = 0; i < stopsCount; i++) {
    const t = i / (stopsCount - 1);
    const h = i < stopsCount / 2 ? baseHue + t * 18 : accentHue + (t - 0.5) * 20;
    const s = prng.range(35, 76);
    const l = 24 + (1 - Math.abs(t - 0.55)) * 46;
    colors.push(hslToHex(h, s, l));
  }
  return {
    colors,
    bgPrimary: hslToHex(baseHue, 24, 13),
    bgSecondary: hslToHex(accentHue, 28, 21),
  };
}
