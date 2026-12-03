import type { DevicePreset } from '../types/wallpaper.ts';

export const DEVICE_PRESETS: readonly DevicePreset[] = [
  { id: 'iphone-1290', name: 'iPhone', category: 'phone', width: 1290, height: 2796 },
  { id: 'iphone-se', name: 'iPhone SE', category: 'phone', width: 750, height: 1334 },
  { id: 'android-1080', name: 'Android', category: 'phone', width: 1080, height: 2400 },
  { id: 'android-qhd', name: 'Android QHD', category: 'phone', width: 1440, height: 3120 },
  { id: 'phone-4k', name: '4K Phone', category: 'phone', width: 2160, height: 3840 },
  { id: 'tablet-ipad', name: 'iPad Pro', category: 'phone', width: 2048, height: 2732 },
  { id: 'desktop-fhd', name: 'Desktop 1080p', category: 'desktop', width: 1920, height: 1080 },
  { id: 'desktop-qhd', name: 'Desktop 1440p', category: 'desktop', width: 2560, height: 1440 },
  { id: 'desktop-4k', name: 'Desktop 4K', category: 'desktop', width: 3840, height: 2160 },
  { id: 'desktop-8k', name: 'Desktop 8K', category: 'desktop', width: 7680, height: 4320 },
];

export function findDevicePreset(id: string): DevicePreset | undefined {
  return DEVICE_PRESETS.find((d) => d.id === id);
}
