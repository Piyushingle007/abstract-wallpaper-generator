import { foldedRibbonGenerator } from './folded-ribbon.ts';
import { layeredWavesGenerator } from './layered-waves.ts';
import { styleRegistry } from './registry.ts';
import { stackedCapsulesGenerator } from './stacked-capsules.ts';

styleRegistry.register(foldedRibbonGenerator);
styleRegistry.register(layeredWavesGenerator);
styleRegistry.register(stackedCapsulesGenerator);

export { styleRegistry, StyleRegistry } from './registry.ts';
export { foldedRibbonGenerator } from './folded-ribbon.ts';
export { layeredWavesGenerator } from './layered-waves.ts';
export { stackedCapsulesGenerator } from './stacked-capsules.ts';
