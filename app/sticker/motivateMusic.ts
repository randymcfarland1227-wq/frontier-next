/**
 * Motivate's soundtrack: a short, upbeat disco-pop loop made right in the browser with Web Audio.
 * No audio files, nothing copyrighted. Each start picks a key, a chord loop and a tempo, so every
 * click sounds a little different.
 */

type Ctx = AudioContext;

const PROGRESSIONS: number[][][] = [
  // Chords as semitones above the key's root (root position triads / sevenths).
  [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], // I  V  vi IV
  [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]], // vi IV I  V
  [[0, 4, 7, 11], [5, 9, 12, 16], [2, 5, 9, 12], [7, 11, 14, 17]], // Imaj7 IVmaj7 ii7 V7
  [[5, 9, 12], [7, 11, 14], [4, 7, 11], [9, 12, 16]], // IV V iii vi
];

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export type MotivateMusic = { stop: () => void; setMuted: (muted: boolean) => void };

export function startMotivateMusic(muted: boolean): MotivateMusic | null {
  const AC: typeof AudioContext | undefined =
    typeof window === 'undefined' ? undefined : window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  let ctx: Ctx;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  void ctx.resume();

  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  const LEVEL = 0.55;
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(muted ? 0 : LEVEL, ctx.currentTime + 0.6);

  // A little room so the stabs and bells sparkle instead of sounding dry.
  const echo = ctx.createDelay(1);
  const echoGain = ctx.createGain();
  echoGain.gain.value = 0.22;
  echo.connect(echoGain).connect(echo);
  echoGain.connect(master);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const root = 48 + pick([0, 2, 3, 5, 7, 8, 10]); // C3 … A#3
  const prog = pick(PROGRESSIONS);
  const bpm = 112 + Math.floor(Math.random() * 14);
  const step = 60 / bpm / 4; // one 16th note
  echo.delayTime.value = step * 3;

  const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };

  const kick = (t: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    env(g, t, 0.9, 0.002, 0.32);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.4);
  };
  const hiss = (t: number, freq: number, type: BiquadFilterType, peak: number, decay: number, to: AudioNode = master) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    env(g, t, peak, 0.001, decay);
    s.connect(f).connect(g).connect(to);
    s.start(t);
    s.stop(t + decay + 0.05);
  };
  const clap = (t: number) => {
    for (const d of [0, 0.012, 0.024]) hiss(t + d, 1600, 'bandpass', 0.35, 0.12);
  };
  const tone = (t: number, midi: number, type: OscillatorType, peak: number, decay: number, cutoff: number, send = false) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = midiToHz(midi);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff / 3), t + decay);
    const g = ctx.createGain();
    env(g, t, peak, 0.005, decay);
    o.connect(f).connect(g).connect(master);
    if (send) g.connect(echo);
    o.start(t);
    o.stop(t + decay + 0.05);
  };

  // Opening "ta-da": a quick rising bell run.
  const t0 = ctx.currentTime + 0.05;
  [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(t0 + i * 0.045, root + 24 + n, 'triangle', 0.16, 0.5, 6000, true));
  hiss(t0, 6000, 'highpass', 0.12, 0.9);

  let next = ctx.currentTime + 0.4;
  let n = 0;
  const melody = Array.from({ length: 16 }, () => (Math.random() < 0.38 ? pick([0, 2, 4, 7, 9, 12]) : null));

  const schedule = () => {
    while (next < ctx.currentTime + 0.15) {
      const s = n % 16;
      const bar = Math.floor(n / 16) % 4;
      const chord = prog[bar];
      if (s % 4 === 0) kick(next);
      if (s % 4 === 2) hiss(next, 8000, 'highpass', 0.18, 0.05);
      if (s % 2 === 1) hiss(next, 10000, 'highpass', 0.05, 0.025);
      if (s === 4 || s === 12) clap(next);
      // Octave-bouncing bass on the off-beats.
      if (s % 2 === 0) tone(next, root - 12 + chord[0] + (s % 4 === 2 ? 12 : 0), 'sawtooth', 0.22, step * 1.6, 900);
      // Chord stabs.
      if (s === 2 || s === 6 || s === 10 || s === 15) for (const c of chord) tone(next, root + 12 + c, 'square', 0.045, step * 2.2, 2600, true);
      // Sparkly arpeggio.
      tone(next, root + 24 + chord[s % chord.length], 'triangle', 0.035, step * 1.4, 5000);
      // A bell hook that changes each click.
      const m = melody[s];
      if (m !== null && Math.floor(n / 16) % 2 === 1) tone(next, root + 36 + m, 'sine', 0.09, step * 3, 7000, true);
      next += step;
      n++;
    }
  };
  schedule();
  const timer = window.setInterval(schedule, 40);

  let stopped = false;
  return {
    setMuted(m: boolean) {
      if (stopped) return;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(m ? 0 : LEVEL, now + 0.25);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.5);
      window.setTimeout(() => void ctx.close(), 700);
    },
  };
}
