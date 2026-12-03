export type CanvasLike2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type BackgroundMode = 'solid' | 'gradient' | 'radial';
export type ExportFormat = 'png' | 'jpg';
export type StackDirection = 'horizontal' | 'vertical' | 'diagonal' | 'fan';
export type CapsuleFillMode = 'solid' | 'sheen' | 'outline';

export interface BackgroundSettings {
  mode: BackgroundMode;
  primary: string;
  secondary: string;
  angle: number;
}

export interface RibbonSettings {
  foldDepth: number;
  shadowStrength: number;
  edgeHighlightWidth: number;
  edgeHighlightIntensity: number;
  curlSize: number;
}

export interface CapsuleSettings {
  direction: StackDirection;
  overlap: number;
  cornerRadius: number;
  scale: number;
  shadowStrength: number;
  fillMode: CapsuleFillMode;
  reverseOrder: boolean;
}

export interface FinishingSettings {
  grain: number;
  vignette: number;
  softBlur: number;
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface OutputSettings {
  devicePresetId: string;
  width: number;
  height: number;
  aspectLocked: boolean;
  format: ExportFormat;
  jpgQuality: number;
}

export interface WallpaperConfig {
  version: number;
  styleId: string;
  seed: string;
  seedLocked: boolean;
  palette: string[];
  layerCount: number;
  waveAmplitude: number;
  frequency: number;
  smoothness: number;
  bandThickness: number;
  horizonPosition: number;
  rotation: number;
  offsetX: number;
  offsetY: number;
  background: BackgroundSettings;
  ribbon: RibbonSettings;
  capsule: CapsuleSettings;
  finishing: FinishingSettings;
  output: OutputSettings;
}

export interface RenderDimensions {
  width: number;
  height: number;
  quality: 'draft' | 'preview' | 'export';
}

export interface GeneratorCapabilities {
  supportsRibbonControls: boolean;
  supportsCapsuleControls: boolean;
  supportsWaveControls: boolean;
  supportsBandThickness: boolean;
}

export interface WallpaperGenerator {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly defaultSceneId: string;
  readonly capabilities: GeneratorCapabilities;
  render(ctx: CanvasLike2D, config: WallpaperConfig, dims: RenderDimensions): void;
}

export interface PalettePreset {
  id: string;
  name: string;
  colors: string[];
  suggestedBg?: BackgroundSettings;
}

export interface DevicePreset {
  id: string;
  name: string;
  category: 'phone' | 'desktop';
  width: number;
  height: number;
}

export interface ScenePreset {
  id: string;
  name: string;
  subtitle: string;
  badge?: string;
  config: Omit<WallpaperConfig, 'version' | 'output' | 'seedLocked'>;
}

export interface RecentCreation {
  id: string;
  createdAt: number;
  name: string;
  thumbnailDataUrl: string;
  config: WallpaperConfig;
}

export interface ExportProgress {
  percent: number;
  stage: string;
}
