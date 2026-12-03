import assert from 'node:assert/strict';
import test from 'node:test';

import { styleRegistry } from '../generators/index.ts';
import { createDefaultConfig } from '../presets/scenes.ts';
import type { WallpaperGenerator } from '../types/wallpaper.ts';
import { mixHex, normalizeHex, samplePalette, shiftTone } from '../utils/color.ts';
import { applySeparableBlur, processFinishingStrip } from '../utils/finishing.ts';
import { HistoryManager } from '../utils/history.ts';
import { createPRNG, hashSeed, spatialHash01 } from '../utils/prng.ts';
import {
  buildSurpriseConfig,
  computeAspectLockedDimensions,
  decodeConfigFromHash,
  encodeConfigToHash,
  exportConfigJson,
  parseConfigJson,
} from '../utils/share.ts';

test('seeded PRNG and spatial hash are deterministic', () => {
  const a = createPRNG('482910');
  const b = createPRNG('482910');
  const c = createPRNG('482911');

  const seqA = Array.from({ length: 12 }, () => a.next());
  const seqB = Array.from({ length: 12 }, () => b.next());
  const seqC = Array.from({ length: 12 }, () => c.next());

  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);

  const s = hashSeed('wallpaper-seed');
  assert.equal(spatialHash01(s, 120, 450), spatialHash01(s, 120, 450));
  assert.notEqual(spatialHash01(s, 120, 450), spatialHash01(s, 121, 450));
});

test('color normalization, perceptual OKLab mixing, and palette sampling work accurately', () => {
  assert.equal(normalizeHex('#abc'), '#AABBCC');
  assert.equal(normalizeHex('ff7733'), '#FF7733');

  const mid = mixHex('#0D1B3E', '#FAD96B', 0.5);
  assert.match(mid, /^#[0-9A-F]{6}$/);
  assert.equal(samplePalette(['#112233', '#AABBCC'], 0), '#112233');
  assert.equal(samplePalette(['#112233', '#AABBCC'], 1), '#AABBCC');

  const darker = shiftTone('#DF6B3B', -0.25);
  const lighter = shiftTone('#DF6B3B', 0.2);
  assert.notEqual(darker, lighter);
});

test('style registry loads built-in generators and supports plugin registration', () => {
  const styles = styleRegistry.list();
  const ids = styles.map((s) => s.id);
  assert.ok(ids.includes('folded-ribbon'));
  assert.ok(ids.includes('layered-waves'));
  assert.ok(ids.includes('stacked-capsules'));

  const customPlugin: WallpaperGenerator = {
    id: 'test-plugin',
    name: 'Test Plugin',
    tagline: 'Unit test plugin',
    defaultSceneId: 'ref-folded-ribbon',
    capabilities: {
      supportsRibbonControls: false,
      supportsCapsuleControls: false,
      supportsWaveControls: true,
      supportsBandThickness: true,
    },
    render() {},
  };

  styleRegistry.register(customPlugin);
  assert.equal(styleRegistry.get('test-plugin')?.name, 'Test Plugin');
  assert.ok(styleRegistry.list().some((s) => s.id === 'test-plugin'));

  // Remove temporary test plugin entry so registry stays clean
  (styleRegistry as unknown as { generators: Map<string, WallpaperGenerator> }).generators.delete(
    'test-plugin',
  );
});

test('URL hash and JSON preset round-trip preserve exact settings and reject invalid inputs', () => {
  const base = createDefaultConfig('ref-layered-waves');
  base.seed = 'test-999';
  base.layerCount = 11;
  base.output.width = 3840;
  base.output.height = 2160;
  base.output.format = 'jpg';
  base.output.jpgQuality = 88;

  const hash = encodeConfigToHash(base);
  const decoded = decodeConfigFromHash(hash);
  assert.ok(decoded);
  if (!decoded) throw new Error('Expected decoded config');
  assert.equal(decoded.styleId, 'layered-waves');
  assert.equal(decoded.seed, 'test-999');
  assert.equal(decoded.layerCount, 11);
  assert.equal(decoded.output.width, 3840);
  assert.equal(decoded.output.height, 2160);
  assert.equal(decoded.output.format, 'jpg');
  assert.equal(decoded.output.jpgQuality, 88);

  assert.equal(decodeConfigFromHash('#cfg=!!!not-valid-base64!!!'), null);

  const json = exportConfigJson(base);
  const parsed = parseConfigJson(json);
  assert.deepEqual(parsed, decoded);

  assert.throws(() => parseConfigJson('{"unrelated": 123}'));

  const capScene = createDefaultConfig('ref-mono-capsules');
  assert.equal(capScene.styleId, 'stacked-capsules');
  assert.equal(capScene.capsule.direction, 'horizontal');
  assert.equal(capScene.capsule.shadowStrength, 74);

  const legacyV1 = parseConfigJson(
    JSON.stringify({
      version: 1,
      styleId: 'layered-waves',
      seed: '555',
      palette: ['#112233', '#FF8844'],
      layerCount: 6,
      background: { mode: 'radial', primary: '#101020', secondary: '#050510', angle: 90 },
    }),
  );
  assert.equal(legacyV1.background.mode, 'radial');
  assert.equal(legacyV1.offsetX, 0);
  assert.equal(legacyV1.capsule.direction, 'horizontal');
});

test('aspect-ratio lock scales dimensions proportionally and respects limits', () => {
  const scaled = computeAspectLockedDimensions('width', 2580, 1290, 2796);
  assert.equal(scaled.width, 2580);
  assert.equal(scaled.height, 5592);

  const clamped = computeAspectLockedDimensions('width', 9000, 1920, 1080);
  assert.equal(clamped.width, 8192);
  assert.equal(clamped.height, 4608);
});

test('history manager supports undo, redo, and deduplication', () => {
  const initial = createDefaultConfig('ref-folded-ribbon');
  const history = new HistoryManager(initial);
  assert.equal(history.canUndo(), false);

  // Pushing unchanged copy should not grow stack
  history.push(initial);
  assert.equal(history.size(), 1);

  const step2 = { ...initial, layerCount: 12 };
  history.push(step2);
  assert.equal(history.canUndo(), true);
  assert.equal(history.undo()?.layerCount, initial.layerCount);
  assert.equal(history.canRedo(), true);
  assert.equal(history.redo()?.layerCount, 12);
});

test('buildSurpriseConfig honors seedLocked when true', () => {
  const locked = createDefaultConfig('ref-folded-ribbon');
  locked.seed = 'locked-777';
  locked.seedLocked = true;

  const remixed = buildSurpriseConfig(locked, 'entropy-a');
  assert.equal(remixed.seed, 'locked-777');
  assert.equal(remixed.seedLocked, true);
});

test('strip-based finishing produces identical pixels to full-frame finishing', () => {
  const width = 40;
  const height = 30;
  const makeBuffer = () => {
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        buf[i] = Math.round((x / width) * 255);
        buf[i + 1] = Math.round((y / height) * 200);
        buf[i + 2] = 90;
        buf[i + 3] = 255;
      }
    }
    return buf;
  };

  const full = makeBuffer();
  const options = {
    seed: 'strip-test',
    finishing: {
      grain: 18,
      vignette: 35,
      softBlur: 0,
      brightness: 4,
      contrast: 108,
      saturation: 112,
    },
    enableAntiBandingDither: true,
  };

  processFinishingStrip(full, width, height, 0, width, height, options);

  const strip1 = makeBuffer().slice(0, width * 15 * 4);
  const strip2 = makeBuffer().slice(width * 15 * 4);
  processFinishingStrip(strip1, width, 15, 0, width, height, options);
  processFinishingStrip(strip2, width, 15, 15, width, height, options);

  const combined = new Uint8ClampedArray(full.length);
  combined.set(strip1, 0);
  combined.set(strip2, strip1.length);

  assert.deepEqual(combined, full);

  // Also test separable blur on small buffer completes cleanly
  const blurBuf = makeBuffer();
  applySeparableBlur(blurBuf, width, height, 2.5);
  assert.equal(blurBuf.length, width * height * 4);
});
