/** Deterministic 32-bit FNV-1a + Murmur finalizer hash for arbitrary string/number seeds. */
export function hashSeed(seed: string | number): number {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export interface PRNG {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, maxInclusive: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  fork(tag: string | number): PRNG;
}

/** Deterministic Mulberry32 PRNG instance. */
export function createPRNG(seed: string | number): PRNG {
  let state = hashSeed(seed) || 0x9e3779b9;
  const baseSeed = String(seed);

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    range(min: number, max: number): number {
      return min + (max - min) * next();
    },
    int(min: number, maxInclusive: number): number {
      return Math.floor(min + (maxInclusive - min + 1) * next());
    },
    chance(probability: number): boolean {
      return next() < probability;
    },
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length) % items.length];
    },
    fork(tag: string | number): PRNG {
      return createPRNG(`${baseSeed}::${tag}`);
    },
  };
}

/**
 * Pure 2D spatial integer hash returning [0, 1).
 * Independent of strip order or canvas chunking so finishing grain/dither is identical across resolutions/strips.
 */
export function spatialHash01(seedNum: number, x: number, y: number): number {
  let h = (seedNum ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

export function generateSeedCode(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return String(num);
}
