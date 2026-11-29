import { foldedRibbonGenerator } from './folded-ribbon.ts';
import { layeredWavesGenerator } from './layered-waves.ts';
import { styleRegistry } from './registry.ts';

styleRegistry.register(foldedRibbonGenerator);
styleRegistry.register(layeredWavesGenerator);

export { styleRegistry, StyleRegistry } from './registry.ts';
export { foldedRibbonGenerator } from './folded-ribbon.ts';
export { layeredWavesGenerator } from './layered-waves.ts';
