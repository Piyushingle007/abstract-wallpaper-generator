import type { PalettePreset } from '../types/wallpaper.ts';

export const PALETTE_PRESETS: readonly PalettePreset[] = [
  {
    id: 'sunset',
    name: 'Sunset',
    colors: ['#1E2A4A', '#6A3F67', '#C75861', '#EB8144', '#F6B148', '#FCE07B'],
    suggestedBg: { mode: 'gradient', primary: '#0C1736', secondary: '#182A54', angle: 180 },
  },
  {
    id: 'desert',
    name: 'Desert',
    colors: ['#F4A26E', '#E4723C', '#C44B27', '#8F2D18', '#541810', '#230B08'],
    suggestedBg: { mode: 'gradient', primary: '#FBF3E7', secondary: '#F0DFC8', angle: 180 },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    colors: ['#0E1428', '#1C294F', '#2E4374', '#4B6396', '#7A8EB8', '#BAC7E0'],
    suggestedBg: { mode: 'gradient', primary: '#070B17', secondary: '#111A33', angle: 180 },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    colors: ['#0A233A', '#11425E', '#196A7D', '#28989D', '#5CC5B7', '#B2E8DA'],
    suggestedBg: { mode: 'gradient', primary: '#061524', secondary: '#0C2D47', angle: 180 },
  },
  {
    id: 'forest',
    name: 'Forest',
    colors: ['#15231A', '#243D2C', '#3B5E41', '#5D8056', '#8DA576', '#CBD4AD'],
    suggestedBg: { mode: 'gradient', primary: '#0D1710', secondary: '#1A2D1F', angle: 180 },
  },
  {
    id: 'mono',
    name: 'Mono',
    colors: ['#E8E8EA', '#B6B7BE', '#82848D', '#52545C', '#2B2C32', '#121317'],
    suggestedBg: { mode: 'gradient', primary: '#F5F5F7', secondary: '#DCDCE2', angle: 180 },
  },
  {
    id: 'neon',
    name: 'Neon',
    colors: ['#190B36', '#5F148F', '#D9228A', '#FF4D6D', '#00D2FF', '#6EFFB3'],
    suggestedBg: { mode: 'gradient', primary: '#09031A', secondary: '#1D093D', angle: 180 },
  },
];

export function findPalettePreset(id: string): PalettePreset | undefined {
  return PALETTE_PRESETS.find((p) => p.id === id);
}
