// 35-doll: doll catalog + save format (pure logic, headless-testable).
// Contract: doll-runtime-contract-draft. Colors are palette indices only;
// the palette is shared with 40-gfx. Meshes stay procedural for now;
// external meshes would be referenced by R2 key, never stored in the save.
export const PALETTE = [0xf6bd60, 0x84a59d, 0xf28482, 0x9db4e0, 0xc3aed6, 0xf7ead1, 0x8a5a3b, 0x3b3b4f];
export const BASE_MODEL_ID = 'townplace-base-v2';
export const SLOTS = ['hair', 'top', 'bottom', 'shoes', 'accessory'];

export const CATALOG = [
  { id: 'hair-cap', slot: 'hair', name: '髮蓋', attach: 'head', scaleRange: [0.9, 1.1] },
  { id: 'hair-bun', slot: 'hair', name: '丸子頭', attach: 'head', scaleRange: [0.9, 1.1] },
  { id: 'top-tunic', slot: 'top', name: '上衣', attach: 'torso', scaleRange: [0.95, 1.05] },
  { id: 'top-vest', slot: 'top', name: '背心', attach: 'torso', scaleRange: [0.95, 1.05] },
  { id: 'bottom-shorts', slot: 'bottom', name: '短褲', attach: 'hips', scaleRange: [0.95, 1.05] },
  { id: 'bottom-pants', slot: 'bottom', name: '長褲', attach: 'hips', scaleRange: [0.95, 1.05] },
  { id: 'shoes-basic', slot: 'shoes', name: '鞋', attach: 'foot', scaleRange: [0.9, 1.1] },
  { id: 'shoes-boots', slot: 'shoes', name: '靴子', attach: 'foot', scaleRange: [0.9, 1.1] },
  { id: 'accessory-hat', slot: 'accessory', name: '小帽', attach: 'head', scaleRange: [0.9, 1.1] },
  { id: 'accessory-none', slot: 'accessory', name: '無', attach: 'head', scaleRange: [1, 1] },
];

export function partById(id) {
  return CATALOG.find((p) => p.id === id) ?? null;
}

export function defaultSave(paletteIndex = 0) {
  return {
    version: 1,
    baseModel: BASE_MODEL_ID,
    selections: { hair: 'hair-cap', top: 'top-tunic', bottom: 'bottom-shorts', shoes: 'shoes-basic', accessory: 'accessory-none' },
    colors: {
      hair: (paletteIndex + 6) % PALETTE.length,
      top: paletteIndex % PALETTE.length,
      bottom: (paletteIndex + 5) % PALETTE.length,
      shoes: 7,
      accessory: paletteIndex % PALETTE.length,
    },
  };
}

export function validateSave(save) {
  if (!save || save.version !== 1 || save.baseModel !== BASE_MODEL_ID) return false;
  for (const slot of SLOTS) {
    const part = partById(save.selections?.[slot]);
    if (!part || part.slot !== slot) return false;
    const c = save.colors?.[slot];
    if (!Number.isInteger(c) || c < 0 || c >= PALETTE.length) return false;
  }
  return true;
}

export function serializeSave(save) {
  if (!validateSave(save)) throw new Error('invalid doll save');
  return JSON.stringify(save);
}

export function parseSave(json) {
  const save = JSON.parse(json);
  if (!validateSave(save)) throw new Error('invalid doll save');
  return save;
}

export function resolveDoll(save) {
  if (!validateSave(save)) throw new Error('invalid doll save');
  const resolved = {};
  for (const slot of SLOTS) {
    resolved[slot] = { part: partById(save.selections[slot]), color: PALETTE[save.colors[slot]] };
  }
  return resolved;
}
