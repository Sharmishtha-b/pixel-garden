// Tiny sound effects made with Web Audio: no audio files. Each species has its own note on a
// pentatonic scale, so planting and hovering sound like a soft wind chime. Browsers only allow
// sound after the person has clicked or pressed a key, so nothing plays before unlock().

const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
const NOTE = {
  tulip: 0, daisy: 1, poppy: 2, lavender: 3, sunflower: 4, bellflower: 5, lily: 6, cosmos: 7,
  hydrangea: 2, rosebush: 4, berrybush: 6, cherry: 5, apple: 3, pine: 1,
};

let ctx = null;
let enabled = true;
let lastChime = 0;

function tone(freq, { type = 'sine', dur = 0.4, vol = 0.12, attack = 0.005, slide = 0, delay = 0 } = {}) {
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(freq * slide, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

const noteOf = (species) => SCALE[NOTE[species] ?? 0];

export const sound = {
  /** Call from a click or key press: creates (or wakes) the audio context. */
  unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
  },
  setEnabled(on) { enabled = on; },

  /** Planting: a soft pop, then the species' note an octave up. */
  pop(species) {
    if (!enabled) return;
    tone(180, { type: 'triangle', dur: 0.12, vol: 0.16, slide: 2.2 });
    tone(noteOf(species) * 2, { dur: 0.7, vol: 0.1, delay: 0.06 });
  },
  /** Hovering a plant: a quiet chime, never more than a few a second. */
  chime(species) {
    if (!enabled) return;
    const now = performance.now();
    if (now - lastChime < 180) return;
    lastChime = now;
    tone(noteOf(species) * 2, { type: 'triangle', dur: 0.9, vol: 0.035, attack: 0.01 });
  },
  /** The shovel: two low thuds. */
  dig() {
    if (!enabled) return;
    tone(120, { type: 'square', dur: 0.12, vol: 0.04, slide: 0.6 });
    tone(95, { type: 'square', dur: 0.14, vol: 0.04, slide: 0.6, delay: 0.14 });
  },
  /** Watering: three soft drips. */
  water() {
    if (!enabled) return;
    tone(880, { dur: 0.12, vol: 0.05, slide: 0.7 });
    tone(740, { dur: 0.12, vol: 0.05, slide: 0.7, delay: 0.12 });
    tone(990, { dur: 0.14, vol: 0.05, slide: 0.7, delay: 0.24 });
  },
  /** Pressing a flower into the album: a soft page turn. */
  press() {
    if (!enabled) return;
    tone(520, { type: 'triangle', dur: 0.25, vol: 0.06, slide: 1.5 });
    tone(780, { type: 'sine', dur: 0.5, vol: 0.05, delay: 0.15 });
  },
  /** Placing a decoration: a small wooden knock. */
  place() {
    if (!enabled) return;
    tone(330, { type: 'triangle', dur: 0.1, vol: 0.1, slide: 0.7 });
    tone(495, { type: 'triangle', dur: 0.12, vol: 0.06, delay: 0.07 });
  },
};
