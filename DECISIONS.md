# Decisions

A running log of what we decided and why. Newest entries at the bottom. If a decision changes, add a new entry instead of rewriting an old one.

## 2026-12-05: Design (ideation)

| Decision | Why | Alternatives we rejected |
|---|---|---|
| One habit becomes many: each habit is a garden plot | A single habit was too thin; several gardens give the app depth and make "which one is neglected?" visible | Single habit only |
| A seed grows over real days instead of stamping a finished flower | "Plant a seed and watch it grow" is the core fantasy; it also gives the garden visible age | One finished flower per click |
| Missing days has a real cost, but progress is never deleted | Stakes make it matter; permanent loss makes people quit after a lapse | Strict mode (no grace days); soft mode (no real cost) |
| Only today can be tended | Keeps the log honest without pretending we can verify it | Backfilling past days |
| Flowers are procedural (8 families, seeded genes), not 4 sprites | 4 sprites was too few; genes give effectively unlimited variety for little art effort | More hand-drawn sprites |
| Shared overview map with a plot per habit | See every garden at a glance; neglect is visible across plots | Separate full-screen gardens |
| Perpetual gardens plus monthly review cards | A garden should keep growing; the monthly card keeps the original share idea | Fresh garden every month |
| You place every seed yourself | Placement becomes a ritual and makes cross-pollination a real choice | Auto-placement |
| State is an append-only event log; everything visible is derived | Determinism, easy tests, replay and timelapse, share-by-link all fall out of it | Storing the garden's pixels or plant objects |
| Gentle loss ladder | Weeds, then drooping, then young plants die; mature flowers never do; one free rain day per week | Strict or soft variants |
| Optional gardener agent behind a hosted proxy with a replay fallback | Visitors to the portfolio need to see it without their own key; replay keeps the demo alive if capped | Bring-your-own-key; in-browser model; no LLM |

## 2026-12-05: Build

### Plants that have not bloomed die at miss 4 (seed, sprout and bud)
The spec first said "seed or sprout". While writing the tests for the simulation we found this almost never triggers: a plant reaches the bud stage within 2 days, and weeds only appear from the first unforgiven miss, so by the 4th miss most plants are already past sprout. Plants freeze at whatever stage they reached when a weed stalls them, so including buds means the freshest 2 or 3 plants are the ones a 5-day lapse costs. Bloomed and mature plants are still never removed.

### Days before the first check-in count
A habit starts counting from the day it is created. If you create a habit and do not plant until two days later, the first of those days is covered by the week's rain day and the second is a real miss. In the app, creating a habit always leads straight into planting the first seed, so this rarely matters. Revisit after dogfooding.

### Simulation order within a day
Week close (weekly habits), then growth, then the check-in or the miss. A weed created at the end of day d therefore stalls growth starting day d+1, and a check-in on day d clears a weed before day d+1 growth.

### Rain days forgive the miss but do not reset the miss streak
A forgiven day is neither a hit nor a miss. It keeps the daily streak alive and leaves the miss streak where it was.

### Claude wrote the simulation engine, not the owner
The plan was for the owner to write `derive()` with Claude teaching. It turned out to be too big a first step, so Claude wrote it against the finished tests and walked through it afterwards. The "own one core piece" goal moves to a smaller piece, the flower gene generation.

### Mood and notes wait for Phase 2
The spec lists mood and notes under the Phase 2 "feel" work, and they need a new event type so a mood can be added after planting (the log is append-only). Phase 1 screens do placement, move-until-close, tend-all and settings only.

### Seasons on the ground, rare plants, perfect days (Phase 2 complete)
- **Spring** brings three times as many wild flowers on the meadow and a few blossom petals drifting down. **Autumn** thins the flowers, gathers fallen leaves in drifts on grass and soil, and sends a few leaves tumbling. Summer is the baseline; winter has no wild flowers. Flowers and drifts stay off the sky band.
- **Rare plants:** about 3 in every 100 ordinary seeds grow a rare colour: Crystal (icy blue-white), Ember (red-orange) or Midnight (deep indigo). It is decided from the check-in's id, so it never changes, and milestone plants stay gold instead. Rare plants twinkle now and then and say so on hover.
- **Perfect days:** when every garden that was due today is tended, a golden butterfly visits the map and the map's panel says so.
- With these, everything the spec listed for Phase 2 is in.

### The sky, redone: recolouring instead of a filter
The first version laid a smooth tinted gradient and a vignette over the whole picture, with smooth light blobs and one-pixel snow and stars everywhere. The owner said it looked like a filter and grainy, and they were right. It was replaced with techniques that suit pixel art:
- **Colour grading per pixel** (`render/grading.js`): each time of day, weather and season is a recolouring of the ground, plants and decorations (split toning, saturation and brightness, autumn greens turning gold, winter greens going dull), snapped to coarse steps and cached, so the scene looks repainted, not tinted.
- **A drawn sky** (`render/atmosphere.js`): colour bands per time of day blended with ordered dithering: indigo, rose and peach at dawn; violet, magenta and orange at dusk; navy at night; greyed for bad weather.
- **A sun and moon that move with the clock** (`sunFor`, `moonFor` in `core/world.js`): the sun rises from behind the hills on the left, arcs across and sets on the right; the moon does the same at night. Heavy cloud hides both.
- **Clouds lit by the sky** (pink at dawn, orange at dusk, dark at night, grey and larger in bad weather), **stars only in the sky band**.
- **Shadows cast away from the sun**: long to the right in the morning, long to the left in the evening, short at noon, a faint smudge at night.
- **Winter**: lying snow over most of the ground with grass showing through, snow-capped trees and bushes, frost on the soil, and falling snow in three layers. **Rain**: light streaks with small splashes.
- **Light at night**: lantern light falls as a dithered pool on the ground; moon flowers get a small dithered glow.
- The old overlay module (`lighting.js`) was removed.

### Phase 2 feel: sky, sound, moods
- **Time of day** follows the device clock: dawn 5 to 7, day 7 to 17, dusk 17 to 20, night otherwise (`core/world.js`). Night brings stars, a moon, fireflies, glowing lanterns and glowing moon flowers.
- **Moon flowers:** a seed planted from 9pm until the day rolls over is a moon flower and glows at night. The same rule counts toward the lantern unlock.
- **Season** follows the real date (meteorological seasons, flipped for the southern hemisphere setting): winter is cooler and snows when it is not sunny; autumn is warmer.
- **Weather** follows the last 7 closed days across all gardens: sunny at 80% or more of due days tended, cloudy from 50%, overcast below, rain when the last three days with anything due were all untended. It is cosmetic only and never changes a rule.
- **Sound** is made with Web Audio (no files): a pop plus the species' note when planting, quiet chimes on hover, thuds for the shovel, a knock for decorations. It starts only after a click or key press, and can be muted from the header or Settings.
- **Mood and note:** after planting, pick one of five moods (Rough, Meh, Okay, Good, Great) and add a note. Stored as an `annotate` event, allowed only on the planting day, like moving a seed. The mood tints the blossom, from cool for a rough day to warm gold for a great one; mood and note show on hover and in the calendar.
- **Bees** visit a garden on a streak of 7 or more, by day.
- **Demo switches** for time of day, weather and season make all of this easy to show.
- Still to do from the spec's Phase 2: rare colour mutations, and a butterfly for perfect days.

### A calendar, the shovel and decorations
- **Calendar:** placement is free, so a garden alone does not show which day was which. Each plot's panel has a month calendar: tended days carry a dot in that plant's colour, missed days are marked, rain days are blue, days that were not due are faded. Hovering or clicking a tended day frames that day's plant in gold with a small arrow. The map's panel has an overview calendar (all, some or none of the due gardens tended). Backed by `days` in each derived garden view.
- **Shovel:** dig up a plant that has bloomed and replant it elsewhere, once per garden per logical week (`CONFIG.TRANSPLANTS_PER_WEEK`). Stored as a `transplant` event with its logical day, and applied in the simulation on that day, so growth and weeds before the move are unchanged. Younger plants cannot be moved (today's seed still moves by dragging).
- **Decorations:** scarecrow, bird bath, bench, lantern and garden gnome; one of each per garden; purely for looks for now. Each unlocks through a different achievement (best streak 5, 20 seeds, 3 perfect days, 3 check-ins after 9pm, 50 seeds). Stored as `decor`, `decor-move` and `decor-remove` events. They can be dragged any time and removed ("back in the shed"). Seeds and decorations keep clear of each other (radius sums, like plants).
- Possible later: give the scarecrow a real effect (for example, keeping one weed away a week), and let decorations glow at night once day and night arrive.

### Plant kinds: flowers, shrubs and trees
Gardens can now grow three kinds of plant, 14 species in all, so a bed reads as a real garden and long-term habits have something slower to grow.
- **Species:** 8 flowers (as before), 3 shrubs (hydrangea, rose bush, berry bush), 3 trees (cherry blossom, apple, pine).
- **Growth time:** the effective age at which each stage begins is per kind (`CONFIG.KINDS`). Flowers mature at 8 days, shrubs at 21, trees at 42. Weeds stall them all the same way.
- **Room:** each kind has a radius (flower 8, shrub 12, tree 18); two plants need the sum of their radii between them, so a tree and a flower need 26 and two trees 36. Big seeds also keep further from weeds.
- **Hardiness:** a long lapse kills flowers at seed, sprout or bud, but shrubs and trees only at seed or sprout. Tending a tree for 10 days is enough to make it safe, which is a small reward for patience. Mature plants still never die.
- **Unlocks:** shrubs unlock after 10 seeds planted in total, trees after 30 (`CONFIG.UNLOCK_AT`). The count is across all gardens and can only go up, so a lapse never takes an unlock away. The rule is enforced in `addCheckin` and reported by `derive` (`seedsPlanted`, `unlocked`).
- **Data:** a check-in's `family` field now holds any species id (the name stayed so saved data still loads); old check-ins without one fall back to the garden's flower. Each derived plant also carries its `kind`.
- **UI:** the seed picker has a tab per kind; locked kinds show a padlock, greyed packets and how many seeds are still needed. Number keys pick within the open tab. Spacing checks and hit areas use each plant's own size.
- **Wilting:** flowers bow over; shrubs and trees only sag a little and go grey, since bending a trunk looks wrong.
- **Golden milestone plants:** flowers get golden petals; shrubs and trees get golden foliage and fruit.
- Not decided yet: tree-specific rewards beyond unlocks, and whether trees should be limited per garden.

### The scene fills its frame at any screen size
The picture used to scale in whole-number steps, which left gaps at some window sizes. Now the canvas grows to fill the available space (capped at 2.2x the content's width and 1.6x its height so phones and huge monitors do not get absurd scenes). The map's design area or the plot sits centred at the biggest whole-number zoom that fits, and meadow, trees, bushes and sky extend to cover the rest, so a bigger screen shows a fuller scene. Pixels stay crisp because the zoom is still a whole number. Trade-off: scenery is rebuilt (and cached, a few sizes at a time) whenever the canvas size changes.

### "Refined cozy" replaces the first bright cozy look
The owner found the first look childish. The pixel-art direction stays, but: a calmer, less saturated palette; a soft golden-hour wash and a gentle vignette over every scene (`src/render/lighting.js`); thinner, quieter UI frames; a slim wooden header; a pixel font for headings, labels and buttons only, and a plain readable font for body text. Flowers get a touch of warm grey so every family sits in the same world.

### Every seed is its own flower pick
The first build gave each garden one flower family, so every bed looked samey and there was no choice when planting. Now a habit's flower is only the default: each seed records its own `family`, chosen from seed packets in the side panel (number keys 1 to 8 work too), with a faint preview of the flower on the ghost seed. Older check-ins with no `family` fall back to the garden's flower. Idea parked for later: unlock new flowers through streak milestones.

### Two-column game layout
On wide screens the garden fills the left and a sticky side panel (cards, seed packets, actions) sits on the right; below 1100px everything stacks. Cards show a sky-and-grass window with the garden's flower, plus pixel icons for streak and seeds planted.

### Cozy farming-game look, and flowers drawn by code (replaces the first placeholder art)
The first screens used flat placeholder plants and plain boxes, and the owner rejected them as ugly. We chose the "cozy farming game" direction: layered, warm pixel art in the spirit of Stardew Valley.
- **Flowers** are generated by code (`src/render/sprites.js`, `src/render/pixelart.js`): 8 families with their own silhouettes (tulip cup, daisy, poppy, lavender spike, sunflower, bellflower, lily, cosmos), shaded from the top left, with a dark outline, in 5 growth stages. Wilted, dusty and golden versions come from palette changes plus a bend. Each plant picks one of 6 variants (lean, size, tint) from its id so a bed never looks stamped. Sprites are baked once into tiny cached canvases; sway redraws them in horizontal strips.
- **Ground** is painted once and cached (`src/render/groundArt.js`): textured grass, tilled soil with furrows and pebbles, wooden fences with posts, wild flowers.
- **The map** is a small farm scene: sky, hills, a dirt path, blossom trees, drifting clouds, butterflies, fenced beds, and wooden signposts as labels.
- **The page** uses a meadow background, a wooden header sign, a wood-framed picture, and parchment panels. The dev sprite sheet at `/dev/sprites.html` shows every flower at every stage.
- Everything that draws a plant still goes through `drawPlant()`, so the later gene system (inheritance, rarity) plugs in without touching the screens.

### Demo mode for showing and testing
`?demo` builds a deterministic 60-day history in memory (nothing is saved) with a slider that moves the clock from 59 days back to 14 days ahead. It is how we check growth, weeds and wilting without waiting real days, and it doubles as the "scrub through a simulated garden" showcase for Phase 1.

### Canvas for pixels, DOM for everything else
The garden is drawn on a low-resolution canvas scaled by whole numbers so pixels stay crisp. Buttons, labels, lists and dialogs are real DOM, which keeps them keyboard-accessible and readable by screen readers. The map's plots are transparent buttons laid over the canvas.

### Test-first for the simulation engine
`tests/simulate.test.js` is the written specification for `derive()`. The tests were validated against a private reference implementation, so a failing test means an implementation gap, not a wrong test.

### Pressed-flower album, rare seed packets, watering, visitors and seasonal surprises
- **Harvesting ("Press")** is a new event, `{t:'harvest', habit, target, day}`. Only bloomed or mature plants can be pressed. The plant leaves the bed on that day and becomes an album entry (species, stage, planted and pressed days, mood, note, rare colour, milestone, moon flower). This is also the answer to a full bed: when `hasRoom(view, kind)` finds no spot, the seed picker says so and offers the Press tool. We chose harvesting over growing the bed forever because it keeps beds readable and makes a full garden feel like an achievement, not a dead end.
- **The album** (header button) shows a collection page (species found out of 14, rare colours grown, milestones, packets left) and a card per pressed plant with a dried, slightly faded look.
- **Rare seed packets**: one is earned at every streak milestone, derived from the log (`packets = { earned, used, left }`), so nothing extra is stored. Planting with one stores `packet` on the check-in and forces that rare colour. The milestone toast announces a new packet.
- **Watering** is a same-day ritual event, `{t:'water', checkin}`. It is cosmetic: a falling-drops effect, three soft drips, and a damp patch of soil for the rest of the day. It never changes growth, so it can never become a chore that punishes you.
- **Visitors** (render only, all derived): a cat naps on the fence of the garden with the longest current streak (3 or more), by day and not in rain; a hedgehog walks under the fence at night once a streak reaches 14; a sparrow perches on a bird bath and dips in now and then. In the garden view they are drawn at 2x when the grass margin has room, so they read clearly next to the plants.
- **Seasonal surprises**: a snowman beside a garden in winter after 3 tended days that season, up to 3 pumpkins in autumn (one per 5 tended days), and a rainbow on the map the first day the rain stops. Tended days are counted from the season's start (`seasonStart`); the demo's season override counts the last four weeks instead, since an overridden season has no real start. The demo weather picker gains a "rainbow" option.
- **Constellations**: at night, each garden with a best streak of 5 or more draws its own small constellation in the map sky, placed from the garden's seed so it is always the same shape, with one more star per week of its best streak (3 to 10 stars).
- **Spotify** was discussed and deferred: embedding a pasted playlist link is easy, but full in-app playback needs Premium, OAuth and a hosted site, which belongs with Phase 3.

### Colour themes for the page
Settings now has a Colours picker with six themes (Meadow, Cream, Blossom, Dusk, Midnight, Forest). A theme only recolours the page background, header bar, panels, frame and accents through CSS variables set by `data-theme` on the page root; the garden art and its sky, seasons and weather are untouched, so the scene always looks as designed. The choice is saved as `settings.theme` (older saves fall back to Meadow; unknown values are rejected on import). Chosen over one fixed new colour because the owner wasn't sure which direction they wanted, and it is cheap to extend.
