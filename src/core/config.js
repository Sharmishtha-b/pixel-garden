// Tunable constants. Rules read from here so balance can change in one place.
// Spec: SPEC.md sections 6 to 10.

export const CONFIG = Object.freeze({
  DEFAULT_ROLLOVER_HOUR: 4,
  MAX_HABITS: 5,
  NAME_MAX: 40,
  NOTE_MAX: 280,

  FAMILIES: Object.freeze([
    'tulip', 'daisy', 'poppy', 'lavender', 'sunflower', 'bellflower', 'lily', 'cosmos',
  ]),

  // Plant kinds. `ages` is the effective age (growing days) at which each stage begins.
  // `radius` is how much room a plant takes (two plants need the sum of their radii between
  // them). `fragile` lists the stages a long lapse can kill; bigger plants are hardier.
  KINDS: Object.freeze({
    flower: Object.freeze({
      label: 'Flowers', radius: 8,
      ages: Object.freeze({ seed: 0, sprout: 1, bud: 2, bloom: 4, mature: 8 }),
      fragile: Object.freeze(['seed', 'sprout', 'bud']),
    }),
    shrub: Object.freeze({
      label: 'Shrubs', radius: 12,
      ages: Object.freeze({ seed: 0, sprout: 2, bud: 5, bloom: 10, mature: 21 }),
      fragile: Object.freeze(['seed', 'sprout']),
    }),
    tree: Object.freeze({
      label: 'Trees', radius: 18,
      ages: Object.freeze({ seed: 0, sprout: 3, bud: 10, bloom: 21, mature: 42 }),
      fragile: Object.freeze(['seed', 'sprout']),
    }),
  }),

  // Every plant you can grow, and the kind it belongs to. A check-in's `family` is one of these.
  SPECIES: Object.freeze({
    tulip: 'flower', daisy: 'flower', poppy: 'flower', lavender: 'flower',
    sunflower: 'flower', bellflower: 'flower', lily: 'flower', cosmos: 'flower',
    hydrangea: 'shrub', rosebush: 'shrub', berrybush: 'shrub',
    cherry: 'tree', apple: 'tree', pine: 'tree',
  }),

  // Total seeds planted (across all gardens) needed before a kind can be planted.
  UNLOCK_AT: Object.freeze({ flower: 0, shrub: 10, tree: 30 }),

  // Decorations: one of each per garden, purely for looks. Each unlocks through an
  // achievement: unlock.type is one of streak (best streak in any garden), seeds (total
  // planted), perfect (perfect days) or night (check-ins from NIGHT_FROM_HOUR onwards).
  DECOR: Object.freeze({
    scarecrow: Object.freeze({ label: 'Scarecrow', radius: 9, unlock: Object.freeze({ type: 'streak', n: 5 }), hint: 'reach a 5-day streak' }),
    birdbath: Object.freeze({ label: 'Bird bath', radius: 9, unlock: Object.freeze({ type: 'seeds', n: 20 }), hint: 'plant 20 seeds' }),
    bench: Object.freeze({ label: 'Bench', radius: 13, unlock: Object.freeze({ type: 'perfect', n: 3 }), hint: 'have 3 perfect days' }),
    lantern: Object.freeze({ label: 'Lantern', radius: 6, unlock: Object.freeze({ type: 'night', n: 3 }), hint: 'check in after 9pm three times' }),
    gnome: Object.freeze({ label: 'Garden gnome', radius: 7, unlock: Object.freeze({ type: 'seeds', n: 50 }), hint: 'plant 50 seeds' }),
  }),
  NIGHT_FROM_HOUR: 21,

  // The shovel: grown plants (bloom or mature) each garden can move per logical week.
  TRANSPLANTS_PER_WEEK: 1,

  // Loss ladder (SPEC section 7).
  STALL_RADIUS: 40,          // a weed this close stops a plant growing
  WEED_NEAR_FACTOR: 0.75,    // weeds spawn within this fraction of STALL_RADIUS of a growing plant
  MAX_WEEDS: 5,              // per plot
  MAX_WEEKLY_MISSES: 3,      // misses charged when a weekly quota week closes short
  DROOP_AT: 2,               // miss streak at which plants droop
  DEATH_AT: 4,               // miss streak at which unbloomed plants die
  RAIN_DAYS_PER_WEEK: 1,     // forgiven misses per habit per logical week
  SCAR_DAYS: 3,              // how long a dead seedling leaves a mark

  // Geometry (logical pixels).
  MIN_SPACING: 16,
  POLLEN_RADIUS: 48,
  PLOT_SIZES: Object.freeze([
    Object.freeze({ at: 0, w: 192, h: 128 }),
    Object.freeze({ at: 30, w: 224, h: 144 }),
    Object.freeze({ at: 90, w: 256, h: 160 }),
    Object.freeze({ at: 180, w: 288, h: 176 }),
  ]),

  // Milestones: the check-in that reaches one plants a guaranteed special flower.
  MILESTONES_DAILY: Object.freeze([5, 10, 21, 30, 50, 100]),
  MILESTONES_WEEKLY: Object.freeze([2, 4, 8, 12]),

  // About 3 in every 100 ordinary seeds grow a rare colour.
  MUTATION_CHANCE: 0.03,
  RARES: Object.freeze(['crystal', 'ember', 'midnight']),
  // Page colour themes (the area around the garden, header and panels). The garden art is unchanged.
  THEMES: Object.freeze([
    { id: 'meadow', label: 'Meadow', swatch: ['#a7b78e', '#4d3a2b', '#f3ead6'] },
    { id: 'cream', label: 'Cream', swatch: ['#efe2c8', '#6b5440', '#fffaf0'] },
    { id: 'blossom', label: 'Blossom', swatch: ['#e8bfcb', '#6e3f52', '#fbeff0'] },
    { id: 'dusk', label: 'Dusk', swatch: ['#4a3a63', '#271c3b', '#f1eaf4'] },
    { id: 'midnight', label: 'Midnight', swatch: ['#2f4a68', '#18283b', '#e9eff3'] },
    { id: 'forest', label: 'Forest', swatch: ['#3d5c44', '#1f3325', '#eef0dc'] },
  ]),
});
