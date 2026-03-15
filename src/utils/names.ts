const NAMES = [
  'Cosmo', 'Nova', 'Pixel', 'Ember', 'Drift', 'Sage', 'Orbit', 'Flux',
  'Prism', 'Quark', 'Rune', 'Vex', 'Zephyr', 'Ash', 'Bolt', 'Cinder',
  'Dusk', 'Echo', 'Fern', 'Glyph', 'Haze', 'Iris', 'Jinx', 'Kite',
  'Lark', 'Mist', 'Nyx', 'Onyx', 'Pike', 'Quinn', 'Reed', 'Silo',
  'Thorn', 'Umbra', 'Vale', 'Wren', 'Xeno', 'Yara', 'Zinc', 'Arc',
  'Blaze', 'Coral', 'Dune', 'Flint', 'Grove', 'Hex', 'Ion', 'Jade',
  'Kelp', 'Lux', 'Moss', 'Nebula', 'Opal', 'Pyre', 'Quill', 'Rift',
  'Spark', 'Tide', 'Veil', 'Wisp', 'Apex', 'Birch', 'Crux', 'Dew',
  'Elm', 'Frost', 'Gale', 'Heath', 'Ivy', 'Jet', 'Knox', 'Luna',
  'Mars', 'Node', 'Orca', 'Plume', 'Raze', 'Slate', 'Terra', 'Volt',
];

export function generateSeed(): number {
  return Math.floor(Math.random() * 100000);
}

export function generateName(seed: number): string {
  return NAMES[((seed * 7 + 13) >>> 0) % NAMES.length];
}
