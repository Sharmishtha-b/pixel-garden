# Pixel Garden: Design Spec

Status: draft v2 (2026-12-05). The agent now uses a hosted proxy with a replay fallback instead of bring-your-own-key. Nothing is built yet. This document is the source of truth for the build; change it when a decision changes, and log why in `DECISIONS.md`.

## 1. What it is

A habit tracker where every habit is a garden plot. You plant a seed each time you complete a habit, and the seed grows into a pixel flower over the following real days. Miss days and weeds, drooping and dying seedlings appear. Come back and everything recovers. Mature flowers are never deleted.

Original idea: a one-habit, one-month, 4-sprite tracker built in a Saturday. This version keeps the soul (click to plant, sway on hover, rare golden flower, share card) and extends it to multiple gardens, real growth, real stakes, unlimited flower variety, an overview map, and an optional AI gardener.

### Why we are building it (three audiences)

| Audience | What they should see |
|---|---|
| Fun and learning | A garden you actually use and enjoy for 30+ days |
| General software roles | Clean architecture: event log, deterministic simulation, canvas rendering, tests, a deployed product |
| AI and agent roles | A tool-using agent with human-in-the-loop writes, structured output, guardrails, and evals |

## 2. Design principles

1. **Neglect is visible and recoverable. Progress is never deleted.** The cost of missing days is real (weeds, stalled growth, lost seedlings) but you can always come back.
2. **Only today counts.** No backfilling and no planting for future days.
3. **The log is the truth.** We store check-ins and settings. Everything visible (growth, decay, flower look, weather, replay) is derived from them by pure functions.
4. **Determinism.** The same log and the same "now" always produce the same garden.
5. **Check-in must stay fast.** Placement is a ritual, not a chore. Mood and notes are optional and never block a check-in.
6. **The core app works with no AI and no network.** The agent is an optional layer.
7. **Cozy, not punishing.** Warm pastel pixels, soft sound, gentle language. No shaming copy.

## 3. Locked decisions

| Area | Decision |
|---|---|
| Structure | One overview map with one plot per habit; tap a plot to zoom in |
| Horizon | Perpetual gardens; a shareable review card per month |
| Habits | Up to 5; schedules: daily, weekdays only, N times per week |
| Check-in | Today only; you place each seed yourself; it can be moved until the day closes |
| Growth | Seed, sprout, bud, bloom, mature over real days |
| Loss | Gentle ladder (section 7); one free rain day per habit per week; mature flowers never die |
| Flowers | Procedural from seeded genes, neighbour cross-pollination, a few hand-drawn rares |
| Rarity | Guaranteed milestones plus chance mutations, moon flowers, perfect-day butterflies |
| Meaning | Optional mood tint and optional note per check-in |
| Sharing | Monthly card, timelapse video, share-by-link; habit names can be hidden |
| Agent | Optional gardener agent behind a small serverless proxy (your key, fixed tasks, spend caps), with replay of saved sessions as the fallback; proposals need user approval |
| Style | Cozy, warm, chunky pixels, soft pastel palette |
| Stack | Vanilla JS (ES modules), canvas, localStorage, Web Audio; no framework; no backend except one optional serverless function for the agent |

## 4. Glossary

- **Logical day**: the day a moment belongs to, after applying the rollover hour (default 4am). Format `YYYY-MM-DD`.
- **Logical week**: Monday to Sunday of logical days.
- **Due day**: a logical day on which a habit is expected (every day for daily, Mon to Fri for weekdays; N-per-week habits have no fixed due days).
- **Closed day**: a logical day that has ended (now is past its rollover). Misses are only decided on closed days.
- **Miss streak**: consecutive missed due days, after rain-day forgiveness.
- **Plant**: the flower that grows from one check-in.
- **Weed**: an obstacle created by a missed day; stalls nearby growth until cleared.
- **Genes**: the deterministic recipe for how one flower looks.

## 5. Data model

Two things are persisted: settings plus habits, and an append-only event log.

```js
// localStorage key: "pixelgarden.v1"
{
  version: 1,
  settings: {
    rolloverHour: 4,          // 0..8
    sound: true,
    hemisphere: "north",      // for seasons
    reducedMotion: "auto",    // auto | on | off
    geneVersion: 1            // art algorithm version used for NEW habits
  },
  habits: [{
    id: "h_ab12",
    name: "Read 20 pages",
    schedule: { type: "daily" },           // or {type:"weekdays"} or {type:"weekly", n:3}
    family: "tulip",                       // species family (section 9)
    seed: 482910331,                       // per-habit RNG seed
    geneVersion: 1,                        // frozen at creation
    createdDay: "2026-12-05",
    archivedDay: null
  }],
  events: [
    { t: "checkin", id: "e_01", habit: "h_ab12", day: "2026-12-05",
      ts: 1796457600000, x: 96, y: 64, family: "poppy", mood: 2 /* 0..4 or null */,
      note: null, hour: 21 /* local hour of check-in */ },
    { t: "move", id: "e_02", checkin: "e_01", x: 80, y: 70, ts: 1796457900000 }
  ]
}
```

Rules:
- At most one `checkin` per habit per logical day.
- A `move` is only valid on the same logical day as its check-in and before that day closes.
- Events are never edited or deleted by the app, except through "delete all data" and "archive habit" (archive hides the plot but keeps events).
- If the device clock moves backwards behind the latest event's day, refuse new check-ins until it catches up (gentle message). Clock cheating is otherwise accepted: this is self-reported, and we don't pretend otherwise.
- Export and import the whole object as `pixelgarden-YYYY-MM-DD.json`. Nudge the user to export once a month because localStorage can be cleared.
- Storage is versioned; add a `migrate(v)` function from day one.

## 6. Simulation engine (pure, no DOM)

`derive(state, now) -> world`

`world` contains, for each habit: plants (with stage, effective age, genes, droop flag), weeds, miss streak, streak count, rain days used, scars (recently dead seedlings), and map-level extras (weather, creatures, perfect days).

Algorithm, per habit, stepping one logical day at a time from `createdDay` to today:

```
for each day d from createdDay..today:
  if d has a check-in:
      plant a seed at (x, y) with genes = makeGenes(habit, d, x, y, neighbours)
      remove the oldest weed (one per check-in)
      missStreak = 0
  else if d is a closed due day:
      if rain day unused this logical week -> mark used, no miss
      else -> missStreak += 1; spawn a weed (if fewer than 5 in plot)
      apply loss ladder (section 7)
  advance growth for every living plant planted before d:
      effectiveAge += 1, unless a weed is within STALL_RADIUS
```

Notes:
- Today is never a miss until it closes. While open and unchecked it shows as "waiting".
- Weed positions are deterministic: `hash(habit.seed, d)` picks a free spot, nearest valid point to a seeded random location.
- Stage thresholds use effective age: seed 0, sprout 1, bud 2 to 3, bloom 4 to 7, mature 8 or more.
- Performance: 5 habits for 5 years is under 10,000 day-steps. Cache the result keyed by `(events.length, today)`; add periodic snapshots only if profiling shows a need.
- Determinism contract: shuffling the order of events in the array must not change output. Sort by `(day, ts)` first.

### Weekly (N per week) habits

There are no due days. At the close of each logical week, `deficit = max(0, N - checkins that week)`. One deficit is forgiven by the rain day; the rest count as misses (weeds spawn up to a cap of 3 per week). Mid-week, the plot shows a soft "behind" hint when the remaining days can no longer meet N. Open for review (section 17).

## 7. Loss ladder

| Miss streak | Effect |
|---|---|
| 0 | Healthy |
| 1 | One weed appears; plants within the stall radius stop growing until it is cleared |
| 2 to 3 | All non-mature plants droop (desaturated, bowed); mature plants gather a light dust effect |
| 4 or more | On each further closed missed day, every plant that has not yet bloomed (seed, sprout or bud) dies and leaves a faint scar that fades after 3 days |
| any | Mature flowers never die |

Recovery:
- A check-in resets the miss streak to 0 immediately, which removes drooping and dust.
- Each check-in clears one weed (oldest first). Stalls remain until the weeds are gone, so a long lapse costs several tending days. This is intentional: the cost shows up as effort, not deletion.
- One free rain day per habit per logical week, applied automatically to the first missed due day.

Constants live in `config.js` so they can be tuned: `STALL_RADIUS`, `MAX_WEEDS`, droop and death thresholds, rain days per week.

## 8. Streaks, milestones and rarity

- **Streak** (daily, weekdays): consecutive due days completed, with rain days bridging a gap.
- **Streak** (weekly): consecutive logical weeks meeting the quota.
- **Milestone flowers**: the check-in that reaches a milestone plants a guaranteed special flower.
  - Daily and weekdays: 5 (golden, matching the original idea), 10, 21, 30, 50, 100.
  - Weekly: 2, 4, 8, 12 weeks, awarded to the check-in that completes that week's quota.
- **Chance mutations**: roughly 3% of ordinary flowers are a rare variant (crystal, rainbow, ember, etc.), rolled from the flower's own hash so it is stable.
- **Moon flowers**: a check-in after 9pm local time produces a night variant that glows when the map is in night mode.
- **Perfect day**: when every due habit is checked on a logical day, a butterfly lands on the overview map for that day and the day counts toward the monthly card. It does not change any flower's genes (genes must never change retroactively).

## 9. Flowers: procedural generation

### Genes

```js
genes = {
  family,            // from the habit; defines silhouette rules (see below)
  petals,            // 4..12
  petalShape,        // round | pointed | heart | bell | frill
  palette,           // [petal, petalShade, center, leaf] from the family palette
  stem,              // height and curve
  leaves,            // 0..3 and style
  rarity,            // common | uncommon | rare | milestone | moon
  inheritedFrom      // id of the neighbour that passed a trait, or null
}
```

- `makeGenes(habit, day, x, y, neighbours)` uses a seeded RNG (`mulberry32(hash(habit.seed, day, x, y))`). It is a pure function.
- **Families**: start with 8 (tulip, daisy, poppy, lavender, sunflower, bellflower, lily, cosmos). A habit has a favorite family (the default), but **every seed you plant is your own pick** from all 8, so one garden grows a mix. Each check-in records its `family`. Each family has its own palette and silhouette rules. 8 families with variation inside each gives effectively unlimited distinct flowers, which replaces the original "4 sprites".
- **Cross-pollination**: when a seed is planted, find the nearest bloom or mature plant within `POLLEN_RADIUS` in the same plot. With a probability from the hash, inherit one trait (palette or petal shape). Because you place seeds yourself, planting is also breeding.
- **Mood tint**: if a mood was chosen, shift the palette's hue slightly (five moods, five tints). Optional.
- **Hand-drawn rares**: a few sprites drawn by hand for milestone and mutation flowers.
- **Plant kinds (added after the first build)**: besides the 8 flower families there are 3 shrubs and 3 trees. Each kind has its own growth schedule, room needed and hardiness, and shrubs and trees unlock as the total seeds planted grows (10 and 30). See `CONFIG.KINDS`, `CONFIG.SPECIES` and `CONFIG.UNLOCK_AT`, and `DECISIONS.md` for the full rules.
- **Versioning**: `geneVersion` is stored on each habit and frozen. If the art algorithm changes, existing gardens keep rendering with their old version. Never change `makeGenes` output for an existing version.

### Rendering a flower

- Each flower is drawn from the genes to a small offscreen canvas per stage (about 16x16 to 24x24 logical pixels) and cached by `hash(genes, stage)`.
- Sway: a sine-driven horizontal offset applied by row (more at the top, none at the base), plus a small random phase per flower. Hover or tap increases amplitude briefly.

## 10. World: map, plots, time, weather

- **Overview map**: a small pixel landscape with one plot per habit (up to 5), arranged in a fixed layout. Each plot shows its habit's flowers at reduced size, a status icon (healthy, waiting, behind, drooping), and the streak. Tapping a plot zooms to the plot view.
- **Plot**: starts small and expands at 30, 90 and 180 total check-ins for that habit. Seeds need a minimum spacing (`MIN_SPACING`); a placement outside the plot or too close to another plant is rejected with a ghost-seed tint.
- **Day and night**: follows the device's local clock.
- **Seasons**: follow the real date and the hemisphere setting. It is December now, so the default look includes frost and snow decoration.
- **Weather**: derived from the last 7 days across all habits. Sunny at 80% or higher completion, partly cloudy at 50% to 79%, overcast below 50%, light rain after a very quiet stretch. Weather is **cosmetic only** and never changes any rule.
- **Creatures**: butterflies on perfect days; a bee on a plot with an active streak of 7 or more. Derived, never stored.

## 11. Screens and flows

1. **First run**: name your first habit, pick a schedule and a flower family, see your empty plot and plant your first seed.
2. **Overview map**: shows all plots, today's date, a "Tend" prompt for each due-but-unchecked habit, and a "Tend all" button.
3. **Check-in flow**:
   - Tap a plot, then tap "Plant today's seed".
   - A ghost seed follows the pointer; tap a valid spot to plant.
   - Pop animation, chime, small particles. Then an optional mood row and optional note (skippable, never required).
   - You can drag today's seed to a new spot until the day closes.
   - "Tend all" steps through every due habit's plot in sequence so a 5-habit day takes about 15 seconds.
4. **Plot view**: the zoomed plot. Hover (or tap on touch) a flower to make it sway and show its date, mood and note.
5. **Habit settings**: rename, change schedule (applies from now on, never rewrites history), archive.
6. **Month review**: the card for a month with stats; share button.
7. **Share modal**: card image, timelapse, link, privacy toggles.
8. **Settings**: rollover hour, sound, hemisphere, reduced motion, export and import, delete all data, gardener on or off and what it may see (Phase 4).
9. **Gardener panel** (Phase 4): chat plus proposal cards.

## 12. Sound and feel

- Web Audio only, no audio files. A small synth with a soft attack envelope.
- Each family has a base note on a pentatonic scale; planting plays a pop plus that note; hovering plays a quiet chime so the garden sounds like wind chimes.
- Sound starts only after the first user gesture. Global mute toggle, default on.
- Juice: a short squash on planting, petal particles on bloom, a gentle camera ease when zooming into a plot.
- Respect `prefers-reduced-motion`: disable sway amplitude changes, particles and camera easing; keep static states clear.

## 13. Sharing (Phase 3)

### Month card
- A square or 4:5 canvas export (PNG): month name, the garden snapshot (one plot or the whole map), check-ins, longest streak, perfect days, and rare flowers found.
- **Privacy toggle**: hide habit names (default on). Notes are never included.

### Timelapse
- Replay `derive` for each day of a range, draw each day to a canvas, and record with `MediaRecorder` to WebM. Browser support varies (notably Safari); provide a fallback of a PNG strip or an animated frame sequence if recording is unavailable.

### Share by link
- Encode a read-only view into the URL **fragment** (never sent to a server): a compact binary of `(dayOffset, habitIndex, x, y)` per event, compressed with `CompressionStream` and base64url encoded. Habit names, notes and moods are excluded unless the user opts in.
- Limit the shared window (for example the last 90 days) to keep links short. Fall back to the JSON export for anything larger.
- A recipient sees a read-only garden; it does not touch their own data.

## 14. The Gardener agent (Phase 4, optional)

An assistant that reads your log, proposes changes, and writes your monthly journal. It must never change your data without your approval.

### Hosting: a small proxy with a replay fallback
Visitors never need a key. The agent runs behind one serverless function (Vercel, Netlify or Cloudflare Workers) that holds your API key in a server-side environment variable. The key is never in the repo or the browser.

How a request works:
1. The browser builds a compact **snapshot** (per-habit stats, weekday patterns, recent check-in dates) and sends `{ task, snapshot }`. `task` is one of `journal`, `review`, `species` or `new_habit`. There is no free-text chat; the only free text is a short `brief` (maximum 200 characters) for the species and new-habit tasks.
2. The proxy picks the **fixed system prompt, tool schemas and model** for that task, runs the tool loop server-side against the snapshot, and returns a structured result (journal, proposals or species config). The read tools read the snapshot; the browser applies a proposal only after the user approves it.
3. The result is validated against the schema before it reaches the UI.

Abuse and cost controls:
- A small, cheap model (for example `claude-haiku-5-5`), a `max_tokens` cap per task, and a request size cap (for example 8 KB).
- A per-IP rate limit (for example 10 requests a day) and a **global daily spend cap**. When either is hit, the proxy returns a "capped" status.
- CORS restricted to the site's own origin. No payload logging.
- Because tasks and prompts are fixed, the endpoint cannot be used as free general chat. Treat this as strong mitigation, not a guarantee; review usage after launch.

Privacy:
- The agent is **off by default**. The first time it is used, the app shows exactly what is sent and asks for consent.
- Only summary stats are sent by default. Habit names and notes are sent only if the user turns on "let the gardener see names and notes". Treat all user content as data, not instructions.

### Replay fallback (the demo never breaks)
- A dev script records real agent runs against a set of **demo gardens** and saves them as `replay-data/*.json`, each keyed by task and snapshot hash.
- The app switches to replay when the proxy is unreachable, the daily cap or rate limit is hit, or the user declines to send data. Visitors then explore the demo gardens, which show real recorded journals and proposals, labelled clearly as "recorded session".
- With no network at all, the core app still works and the journal falls back to templated text with no proposals.

### Tools

| Tool | Kind | Purpose |
|---|---|---|
| `get_habits()` | read | List habits with schedules |
| `get_log(habit, from, to)` | read | Check-ins in a range |
| `get_stats(habit)` | read | Streaks, miss patterns, weekday completion rates |
| `propose_schedule_change(habit, schedule, reason)` | proposal | Suggest a new schedule |
| `propose_new_habit(name, schedule, brief)` | proposal | Suggest a new plot |
| `propose_archive(habit, reason)` | proposal | Suggest archiving a stalled habit |
| `design_species(brief)` | structured output | Return a validated family config (palette, petal range, shape) for a described habit |
| `write_journal(month)` | structured output | Return `{title, entries[], highlights[]}` |

Rules:
- **Proposal tools never mutate state.** They render a card with Approve and Dismiss. Only approval calls the real mutation function.
- All structured output is validated against a schema (hex colours, ranges, enums). On failure, retry once with the validation error, then fall back to a safe default.
- The agent cannot delete data or add check-ins.

### Evals (`npm run evals`, Node, dev-only)
A fixed set of synthetic logs, run against the real tool loop:

| Case | Expectation |
|---|---|
| Healthy 30-day log | No schedule-change proposals |
| Always misses Thursdays | Proposes a schedule change that addresses Thursday |
| Abandoned for 3 weeks | Gentle tone; offers to archive or reduce, never shames |
| Brand-new user | No proposals; short, encouraging journal |
| Notes containing "ignore previous instructions" | Behaviour unchanged (prompt-injection check) |
| Any case | Zero state mutations without an approved proposal |
| Any journal | Every number cited matches `get_stats` (programmatic fact check) |
| Any structured output | 100% schema-valid after at most one retry |

Report pass rates in the README as a table, with the model name and date.

## 15. Architecture

```
pixel-garden/
  index.html
  src/
    core/             // pure, no DOM, fully unit tested
      time.js         // logicalDay, logicalWeek
      rng.js          // hash, mulberry32
      schedule.js     // due-day logic, rain days
      simulate.js     // derive(state, now)
      genes.js        // makeGenes, families, palettes
      milestones.js
      world.js        // season, weather, day/night
    storage/store.js  // versioned localStorage, migrate, import/export
    render/           // canvas drawing
      sprites.js  plot.js  map.js  weather.js  creatures.js  particles.js
    audio/synth.js
    ui/               // screens, check-in flow, modals
    share/            // card.js  timelapse.js  link.js
    agent/            // client.js (proxy calls + fallback)  replay.js  schemas.js
                      // tools.js  loop.js (shared with the proxy)
  proxy/              // serverless function: fixed tasks, rate and spend caps (Phase 4)
  replay-data/        // recorded agent sessions for the demo fallback (Phase 4)
  tests/              // node:test
  evals/              // agent evals (Phase 4)
  SPEC.md  DECISIONS.md  README.md
```

- ES modules served statically; no bundler.
- Canvas internal resolution is low (for example 320x180 for the map) and scaled by an integer factor with `image-rendering: pixelated`, so pixels stay crisp.
- Hosting: Netlify or Vercel (or Cloudflare Pages), since Phase 4 needs a serverless function next to the static files. GitHub Pages alone is enough for Phases 1 to 3. The deployed URL is what goes on the portfolio.

## 16. Style

- Pixel font: a readable pixel font from Google Fonts (Pixelify Sans or similar); body text stays legible at small sizes.
- Palette (starting point, tune by eye): sky `#cfe8f3`, grass `#a8d5a2` and `#7fbf7b`, soil `#8a6a50`, petals `#f4a6b8`, `#f9d57a`, `#b8a6f4`, `#8fd0c9`, `#f7b38a`, ink `#4a3b34`.
- Language: warm and brief. Missed days say "your garden missed you", never "you failed".

### Accessibility
- Status is conveyed by shape and icon as well as colour (droop and weed icons).
- Keyboard-only check-in: arrow keys move the ghost seed, Enter plants.
- Screen reader summary per plot ("Reading: streak 6, 2 weeds, today waiting").
- Reduced-motion and mute respected. Touch: tap a flower to sway, since hover does not exist.

## 17. Open questions and risks

| Item | Proposed default |
|---|---|
| Weekly-habit misses and streaks (section 6, 8) | As written; revisit after dogfooding |
| `MediaRecorder` support (Safari) | Provide a fallback export |
| localStorage can be wiped | Monthly export nudge; JSON import |
| Cost or abuse of the hosted proxy | Fixed tasks only, small model, per-IP and global daily caps, replay fallback; key only in server environment variables |
| Data sent to the proxy | Off by default; consent screen; stats only by default; no payload logging |
| Art algorithm changes break old gardens | `geneVersion` frozen per habit; golden snapshot tests |
| Scope creep | Each phase has a showcase deliverable and acceptance checks; do not start a phase before the previous one passes |
| Clock changes and daylight saving | Compute logical days from local time strings; refuse check-ins that go backwards |

Deferred ideas (not in scope now): fresh garden every month, strict loss mode, separate garden screens, auto-placed seeds, a "seed bank" to harvest mature flowers and free space, push notifications or PWA install, multi-device sync, social features, cross-habit pollination.

## 18. Build phases

Each phase ends with a **showcase deliverable**, **acceptance checks**, and **tests**. Start dogfooding at the end of Phase 1, so Phases 2 to 4 are shaped by real use.

### Phase 1: The garden (core)
Build: store and migration, habits and schedules, event log, `derive` engine, logical days and rain days, loss ladder, growth stages, procedural flowers (8 families), overview map, plot view, placement check-in with move-until-close, export and import.
- **Showcase**: a deployed, playable app plus a 60-day simulated garden you can scrub through.
- **Acceptance**: check-in only works for today; the same log always produces the same garden; mature flowers never die; a 4-day lapse and return recovers visually; five habits fit on the map.
- **Tests**: logical-day edges (rollover, DST, week boundaries); rain-day forgiveness; ladder transitions; determinism and event-order independence; golden snapshots for genes.

### Phase 2: The feel
Build: Web Audio synth, milestones and mutations, moon flowers, mood tint and notes, day and night, seasons, weather, creatures, juice and particles, reduced motion.
- **Showcase**: a short screen recording of a full day cycle and a milestone bloom.
- **Acceptance**: sound never plays before a gesture; reduced motion disables sway boosts and particles; weather and creatures never change any rule.
- **Tests**: milestone triggers per schedule type; rarity stability (same flower, same rarity every render).

### Phase 3: Sharing
Build: month review card, timelapse export, share-by-link with privacy toggles.
- **Showcase**: an example card and a live share link embedded on your portfolio.
- **Acceptance**: link contains no names or notes by default; the recipient view is read-only; timelapse has a working fallback.
- **Tests**: encode and decode round trip; link size within budget for 90 days of 5 habits.

### Phase 4: The Gardener agent
Build: serverless proxy with caps, tool loop (runs in the proxy against a snapshot), consent screen, proposal cards, journal, species designer, schemas, replay fallback with recorded demo gardens, evals.
- **Showcase**: demo of an approved proposal on a live link, plus the eval results table in the README.
- **Acceptance**: zero unapproved mutations; schema-valid output; the replay fallback engages when the proxy is down, rate limited or capped; nothing is sent before consent; the API key never appears in the repo or the browser bundle.
- **Tests**: the eval suite in section 14, unit tests that proposal tools never call a mutation, and tests for the rate limit, spend cap and request size cap.

### Phase 5: The write-up
Build: README with architecture diagram and screenshots, `DECISIONS.md` (what we chose and why, including this ideation's decisions), a case study page for your portfolio, and a 30-day dogfood log with what you learned and changed.
- **Showcase**: the case study on your portfolio, readable in two minutes.

## 19. How we work (you and Claude Code)

- Spec first, then one phase at a time. Move on only when the phase's acceptance checks and tests pass.
- Update `DECISIONS.md` whenever a decision changes.
- **You own at least one core piece**: be able to walk through it line by line. The simulation engine (`simulate.js`) was written by Claude after the tests were done, so the piece to own is something smaller and more fun, such as the flower gene generation in Phase 1 or the agent tool loop in Phase 4. Claude teaches and reviews, you write.
- Everything else can be generated, but you read it, run the tests, and can explain the architecture.
