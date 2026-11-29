import type { WallpaperGenerator } from '../types/wallpaper.ts';

export class StyleRegistry {
  private readonly generators = new Map<string, WallpaperGenerator>();

  register(generator: WallpaperGenerator): void {
    this.generators.set(generator.id, generator);
  }

  get(id: string): WallpaperGenerator | undefined {
    return this.generators.get(id);
  }

  require(id: string): WallpaperGenerator {
    const found = this.generators.get(id);
    if (found) return found;
    const first = this.generators.values().next().value;
    if (!first) {
      throw new Error(`No wallpaper generators registered (requested "${id}").`);
    }
    return first;
  }

  list(): WallpaperGenerator[] {
    return Array.from(this.generators.values());
  }
}

export const styleRegistry = new StyleRegistry();
