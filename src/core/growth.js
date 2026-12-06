// Growth stages from effective age, per plant kind (flower, shrub or tree).

import { CONFIG } from './config.js';

export const STAGE_ORDER = Object.freeze(['seed', 'sprout', 'bud', 'bloom', 'mature']);

/** The kind a species belongs to. Unknown species count as flowers. */
export function kindOf(species) {
  return CONFIG.SPECIES[species] ?? 'flower';
}

/** The growth stage of a plant of this kind at this effective age. */
export function stageForAge(age, kind = 'flower') {
  const ages = CONFIG.KINDS[kind].ages;
  let name = STAGE_ORDER[0];
  for (const stage of STAGE_ORDER) if (age >= ages[stage]) name = stage;
  return name;
}

/** Stages a long lapse can kill. Flowers lose anything unbloomed; shrubs and trees only their youngest. */
export function isFragile(stage, kind = 'flower') {
  return CONFIG.KINDS[kind].fragile.includes(stage);
}
