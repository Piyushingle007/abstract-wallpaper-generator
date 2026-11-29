import type { ScenePreset, WallpaperConfig } from '../types/wallpaper.ts';

export const CONFIG_VERSION = 1;

export const SCENE_PRESETS: readonly ScenePreset[] = [
  {
    id: 'ref-folded-ribbon',
    name: 'Warm Folded Ribbon',
    subtitle: 'Cream sky & warm rust curling layers',
    badge: 'Ref 1',
    config: {
      styleId: 'folded-ribbon',
      seed: '482910',
      palette: ['#F29E69', '#DF6B3B', '#BE4623', '#8C2C16', '#56180E', '#240B07'],
      layerCount: 7,
      waveAmplitude: 56,
      frequency: 1.25,
      smoothness: 84,
      bandThickness: 1.05,
      horizonPosition: 0.25,
      rotation: -4,
      background: {
        mode: 'gradient',
        primary: '#FBF4E9',
        secondary: '#F1DFC7',
        angle: 180,
      },
      ribbon: {
        foldDepth: 64,
        shadowStrength: 74,
        edgeHighlightWidth: 2.2,
        edgeHighlightIntensity: 88,
        curlSize: 58,
      },
      finishing: {
        grain: 12,
        vignette: 32,
        softBlur: 0,
        brightness: 0,
        contrast: 104,
        saturation: 105,
      },
    },
  },
  {
    id: 'ref-layered-waves',
    name: 'Twilight Layered Waves',
    subtitle: 'Navy sky into mauve, coral & gold',
    badge: 'Ref 2',
    config: {
      styleId: 'layered-waves',
      seed: '739204',
      palette: ['#1A294E', '#623C66', '#BC5462', '#EA8244', '#F6B046', '#FCE07A'],
      layerCount: 8,
      waveAmplitude: 42,
      frequency: 1.35,
      smoothness: 88,
      bandThickness: 1.02,
      horizonPosition: 0.28,
      rotation: 0,
      background: {
        mode: 'solid',
        primary: '#0D1B3E',
        secondary: '#172957',
        angle: 180,
      },
      ribbon: {
        foldDepth: 55,
        shadowStrength: 65,
        edgeHighlightWidth: 2.0,
        edgeHighlightIntensity: 80,
        curlSize: 48,
      },
      finishing: {
        grain: 0,
        vignette: 0,
        softBlur: 0,
        brightness: 0,
        contrast: 100,
        saturation: 100,
      },
    },
  },
  {
    id: 'ocean-folds',
    name: 'Abyssal Silk',
    subtitle: 'Deep teal ribbons with crisp rim light',
    config: {
      styleId: 'folded-ribbon',
      seed: '193847',
      palette: ['#9FE3D5', '#42ACAA', '#1B7B8C', '#104E66', '#0A2B40', '#05131E'],
      layerCount: 8,
      waveAmplitude: 60,
      frequency: 1.4,
      smoothness: 80,
      bandThickness: 0.98,
      horizonPosition: 0.22,
      rotation: 6,
      background: {
        mode: 'gradient',
        primary: '#071826',
        secondary: '#0F2E44',
        angle: 170,
      },
      ribbon: {
        foldDepth: 72,
        shadowStrength: 78,
        edgeHighlightWidth: 2.4,
        edgeHighlightIntensity: 82,
        curlSize: 66,
      },
      finishing: {
        grain: 14,
        vignette: 26,
        softBlur: 0,
        brightness: 2,
        contrast: 106,
        saturation: 104,
      },
    },
  },
  {
    id: 'midnight-horizon',
    name: 'Midnight Horizon',
    subtitle: 'Cool indigo & silver flat wave strata',
    config: {
      styleId: 'layered-waves',
      seed: '560182',
      palette: ['#121E3A', '#1E3260', '#324E85', '#5270A6', '#839EC9', '#C4D4EB'],
      layerCount: 9,
      waveAmplitude: 36,
      frequency: 1.15,
      smoothness: 90,
      bandThickness: 1.05,
      horizonPosition: 0.3,
      rotation: 0,
      background: {
        mode: 'gradient',
        primary: '#070D1D',
        secondary: '#101B36',
        angle: 180,
      },
      ribbon: {
        foldDepth: 50,
        shadowStrength: 60,
        edgeHighlightWidth: 2.0,
        edgeHighlightIntensity: 75,
        curlSize: 45,
      },
      finishing: {
        grain: 6,
        vignette: 12,
        softBlur: 0,
        brightness: 0,
        contrast: 102,
        saturation: 98,
      },
    },
  },
];

export function cloneConfig(config: WallpaperConfig): WallpaperConfig {
  return {
    ...config,
    palette: [...config.palette],
    background: { ...config.background },
    ribbon: { ...config.ribbon },
    finishing: { ...config.finishing },
    output: { ...config.output },
  };
}

export function createDefaultConfig(sceneId = 'ref-folded-ribbon'): WallpaperConfig {
  const scene = SCENE_PRESETS.find((s) => s.id === sceneId) ?? SCENE_PRESETS[0];
  return {
    version: CONFIG_VERSION,
    ...scene.config,
    palette: [...scene.config.palette],
    background: { ...scene.config.background },
    ribbon: { ...scene.config.ribbon },
    finishing: { ...scene.config.finishing },
    seedLocked: false,
    output: {
      devicePresetId: 'iphone-1290',
      width: 1290,
      height: 2796,
      aspectLocked: true,
      format: 'png',
      jpgQuality: 95,
    },
  };
}
