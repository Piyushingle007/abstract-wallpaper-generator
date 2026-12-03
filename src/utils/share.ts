import { styleRegistry } from '../generators/index.ts';
import { PALETTE_PRESETS } from '../presets/palettes.ts';
import { CONFIG_VERSION, createDefaultConfig } from '../presets/scenes.ts';
import type { WallpaperConfig } from '../types/wallpaper.ts';
import { clamp, generateHarmonicPalette, normalizeHex } from './color.ts';
import { createPRNG, generateSeedCode } from './prng.ts';

function num(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return clamp(val, min, max);
}

function intNum(val: unknown, fallback: number, min: number, max: number): number {
  return Math.round(num(val, fallback, min, max));
}

function str(val: unknown, fallback: string): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
}

export function sanitizeConfig(
  raw: unknown,
  base: WallpaperConfig = createDefaultConfig(),
): WallpaperConfig {
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const styleId = str(obj.styleId, base.styleId);
  const validStyleId = styleRegistry.get(styleId)?.id ?? base.styleId;

  const rawPalette = Array.isArray(obj.palette)
    ? obj.palette.filter((c): c is string => typeof c === 'string').map(normalizeHex)
    : base.palette;
  const palette = rawPalette.length >= 2 ? rawPalette.slice(0, 12) : [...base.palette];

  const bgRaw = (obj.background && typeof obj.background === 'object'
    ? obj.background
    : {}) as Record<string, unknown>;
  const ribRaw = (obj.ribbon && typeof obj.ribbon === 'object'
    ? obj.ribbon
    : {}) as Record<string, unknown>;
  const capRaw = (obj.capsule && typeof obj.capsule === 'object'
    ? obj.capsule
    : {}) as Record<string, unknown>;
  const finRaw = (obj.finishing && typeof obj.finishing === 'object'
    ? obj.finishing
    : {}) as Record<string, unknown>;
  const outRaw = (obj.output && typeof obj.output === 'object'
    ? obj.output
    : {}) as Record<string, unknown>;

  const validBgMode =
    bgRaw.mode === 'solid' || bgRaw.mode === 'gradient' || bgRaw.mode === 'radial'
      ? bgRaw.mode
      : base.background.mode;

  const validCapDir =
    capRaw.direction === 'horizontal' ||
    capRaw.direction === 'vertical' ||
    capRaw.direction === 'diagonal' ||
    capRaw.direction === 'fan'
      ? capRaw.direction
      : base.capsule.direction;

  const validCapFill =
    capRaw.fillMode === 'solid' || capRaw.fillMode === 'sheen' || capRaw.fillMode === 'outline'
      ? capRaw.fillMode
      : base.capsule.fillMode;

  return {
    version: CONFIG_VERSION,
    styleId: validStyleId,
    seed: str(obj.seed, base.seed).slice(0, 32),
    seedLocked: typeof obj.seedLocked === 'boolean' ? obj.seedLocked : base.seedLocked,
    palette,
    layerCount: intNum(obj.layerCount, base.layerCount, 2, 18),
    waveAmplitude: num(obj.waveAmplitude, base.waveAmplitude, 0, 100),
    frequency: num(obj.frequency, base.frequency, 0.2, 5.0),
    smoothness: num(obj.smoothness, base.smoothness, 0, 100),
    bandThickness: num(obj.bandThickness, base.bandThickness, 0.2, 2.5),
    horizonPosition: num(obj.horizonPosition, base.horizonPosition, 0.04, 0.92),
    rotation: num(obj.rotation, base.rotation, -180, 180),
    offsetX: num(obj.offsetX, base.offsetX, -40, 40),
    offsetY: num(obj.offsetY, base.offsetY, -40, 40),
    background: {
      mode: validBgMode,
      primary: typeof bgRaw.primary === 'string' ? normalizeHex(bgRaw.primary) : base.background.primary,
      secondary:
        typeof bgRaw.secondary === 'string' ? normalizeHex(bgRaw.secondary) : base.background.secondary,
      angle: num(bgRaw.angle, base.background.angle, 0, 360),
    },
    ribbon: {
      foldDepth: num(ribRaw.foldDepth, base.ribbon.foldDepth, 0, 100),
      shadowStrength: num(ribRaw.shadowStrength, base.ribbon.shadowStrength, 0, 100),
      edgeHighlightWidth: num(ribRaw.edgeHighlightWidth, base.ribbon.edgeHighlightWidth, 0, 6),
      edgeHighlightIntensity: num(
        ribRaw.edgeHighlightIntensity,
        base.ribbon.edgeHighlightIntensity,
        0,
        100,
      ),
      curlSize: num(ribRaw.curlSize, base.ribbon.curlSize, 0, 100),
    },
    capsule: {
      direction: validCapDir,
      overlap: num(capRaw.overlap, base.capsule.overlap, -30, 80),
      cornerRadius: num(capRaw.cornerRadius, base.capsule.cornerRadius, 0, 100),
      scale: num(capRaw.scale, base.capsule.scale, 30, 130),
      shadowStrength: num(capRaw.shadowStrength, base.capsule.shadowStrength, 0, 100),
      fillMode: validCapFill,
      reverseOrder:
        typeof capRaw.reverseOrder === 'boolean' ? capRaw.reverseOrder : base.capsule.reverseOrder,
    },
    finishing: {
      grain: num(finRaw.grain, base.finishing.grain, 0, 100),
      vignette: num(finRaw.vignette, base.finishing.vignette, 0, 100),
      softBlur: num(finRaw.softBlur, base.finishing.softBlur, 0, 20),
      brightness: num(finRaw.brightness, base.finishing.brightness, -50, 50),
      contrast: num(finRaw.contrast, base.finishing.contrast, 50, 150),
      saturation: num(finRaw.saturation, base.finishing.saturation, 0, 200),
    },
    output: {
      devicePresetId: str(outRaw.devicePresetId, base.output.devicePresetId),
      width: intNum(outRaw.width, base.output.width, 100, 8192),
      height: intNum(outRaw.height, base.output.height, 100, 8192),
      aspectLocked:
        typeof outRaw.aspectLocked === 'boolean' ? outRaw.aspectLocked : base.output.aspectLocked,
      format: outRaw.format === 'jpg' || outRaw.format === 'png' ? outRaw.format : base.output.format,
      jpgQuality: intNum(outRaw.jpgQuality, base.output.jpgQuality, 50, 100),
    },
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeConfigToHash(config: WallpaperConfig): string {
  const json = JSON.stringify(config);
  const bytes = new TextEncoder().encode(json);
  return `#cfg=${bytesToBase64Url(bytes)}`;
}

export function decodeConfigFromHash(hash: string): WallpaperConfig | null {
  if (!hash || !hash.includes('cfg=')) return null;
  try {
    const clean = hash.replace(/^#/, '');
    const match = clean.match(/(?:^|&)cfg=([^&]+)/);
    if (!match) return null;
    const bytes = base64UrlToBytes(match[1]);
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    return sanitizeConfig(parsed);
  } catch {
    return null;
  }
}

export function exportConfigJson(config: WallpaperConfig): string {
  return JSON.stringify(config, null, 2);
}

export function parseConfigJson(rawText: string, base?: WallpaperConfig): WallpaperConfig {
  const parsed: unknown = JSON.parse(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Preset JSON must be an object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (!('styleId' in obj) && !('palette' in obj) && !('layerCount' in obj)) {
    throw new Error('JSON file is missing wallpaper preset fields.');
  }
  return sanitizeConfig(parsed, base);
}

/** Computes paired dimension when aspect ratio lock is active. */
export function computeAspectLockedDimensions(
  changedAxis: 'width' | 'height',
  newValue: number,
  prevWidth: number,
  prevHeight: number,
): { width: number; height: number } {
  const ratio = Math.max(0.05, prevWidth) / Math.max(0.05, prevHeight);
  if (changedAxis === 'width') {
    const width = intNum(newValue, prevWidth, 100, 8192);
    const height = intNum(width / ratio, prevHeight, 100, 8192);
    return { width, height };
  }
  const height = intNum(newValue, prevHeight, 100, 8192);
  const width = intNum(height * ratio, prevWidth, 100, 8192);
  return { width, height };
}

/** Builds a cohesive randomized wallpaper configuration, honoring `seedLocked`. */
export function buildSurpriseConfig(current: WallpaperConfig, entropy?: string): WallpaperConfig {
  const nextSeed = current.seedLocked ? current.seed : generateSeedCode();
  const prng = createPRNG(entropy ?? `${nextSeed}::${Date.now()}::${Math.random()}`);
  const generators = styleRegistry.list();
  const pickedStyle = prng.pick(generators);

  const usePresetPalette = prng.chance(0.45);
  let palette: string[];
  let bgPrimary: string;
  let bgSecondary: string;

  if (usePresetPalette) {
    const p = prng.pick(PALETTE_PRESETS);
    palette = [...p.colors];
    bgPrimary = p.suggestedBg?.primary ?? current.background.primary;
    bgSecondary = p.suggestedBg?.secondary ?? current.background.secondary;
  } else {
    const gen = generateHarmonicPalette(prng);
    palette = gen.colors;
    bgPrimary = gen.bgPrimary;
    bgSecondary = gen.bgSecondary;
  }

  const isRibbon = pickedStyle.id === 'folded-ribbon';
  const isCapsules = pickedStyle.id === 'stacked-capsules';

  return {
    ...current,
    styleId: pickedStyle.id,
    seed: nextSeed,
    palette,
    layerCount: prng.int(isCapsules ? 6 : isRibbon ? 5 : 6, isCapsules ? 11 : isRibbon ? 10 : 12),
    waveAmplitude: isCapsules ? Math.round(prng.range(0, 18)) : Math.round(prng.range(30, 74)),
    frequency: Number(prng.range(0.8, 2.2).toFixed(2)),
    smoothness: Math.round(prng.range(68, 95)),
    bandThickness: Number(prng.range(0.82, 1.32).toFixed(2)),
    horizonPosition: isCapsules
      ? Number(prng.range(0.42, 0.62).toFixed(2))
      : Number(prng.range(0.18, 0.42).toFixed(2)),
    rotation: isRibbon
      ? Math.round(prng.range(-18, 18))
      : isCapsules
        ? Math.round(prng.range(-14, 14))
        : Math.round(prng.range(-8, 8)),
    offsetX: 0,
    offsetY: 0,
    background: {
      mode: isCapsules
        ? prng.pick(['solid', 'radial', 'gradient'] as const)
        : prng.chance(0.7)
          ? 'gradient'
          : 'solid',
      primary: bgPrimary,
      secondary: bgSecondary,
      angle: Math.round(prng.range(135, 225)),
    },
    ribbon: {
      foldDepth: Math.round(prng.range(38, 84)),
      shadowStrength: Math.round(prng.range(52, 88)),
      edgeHighlightWidth: Number(prng.range(1.4, 3.2).toFixed(1)),
      edgeHighlightIntensity: Math.round(prng.range(60, 95)),
      curlSize: Math.round(prng.range(32, 78)),
    },
    capsule: {
      direction: prng.pick(['horizontal', 'vertical', 'diagonal', 'fan'] as const),
      overlap: Math.round(prng.range(30, 58)),
      cornerRadius: prng.pick([28, 65, 100, 100]),
      scale: Math.round(prng.range(78, 98)),
      shadowStrength: prng.chance(0.55) ? Math.round(prng.range(45, 82)) : 0,
      fillMode: prng.pick(['solid', 'solid', 'sheen'] as const),
      reverseOrder: prng.chance(0.25),
    },
    finishing: {
      grain: isRibbon ? Math.round(prng.range(6, 20)) : Math.round(prng.range(0, 10)),
      vignette: isRibbon ? Math.round(prng.range(14, 42)) : Math.round(prng.range(0, 16)),
      softBlur: 0,
      brightness: 0,
      contrast: Math.round(prng.range(98, 106)),
      saturation: Math.round(prng.range(96, 114)),
    },
  };
}
