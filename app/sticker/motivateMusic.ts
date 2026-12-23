/**
 * Motivate's soundtrack, made right in the browser with Web Audio. No audio files, nothing copyrighted.
 * Each start picks a different style of song (never the same one twice in a row), plus a random key,
 * chord loop, tempo and hook, so every click sounds new.
 */

type Ctx = AudioContext;
type Voice = 'stab' | 'piano' | 'pad' | 'organ' | 'pluck';

type Style = {
  name: string;
  bpm: [number, number];
  swing: number;
  kick: number[];
  snare: number[];
  clap: number[];
  hat: number[];
  openHat: number[];
  rolls?: boolean;
  bass: 'octave' | 'offbeat' | 'eighths' | '808' | 'slap' | 'kick';
  chordHits: number[];
  voice: Voice;
  arp: boolean;
  lead: 'bell' | 'pluck' | 'none';
};

const ALL16 = Array.from({ length: 16 }, (_, i) => i);
const EIGHTHS = [0, 2, 4, 6, 8, 10, 12, 14];

const STYLES: Style[] = [
  { name: 'Disco', bpm: [114, 124], swing: 0, kick: [0, 4, 8, 12], snare: [], clap: [4, 12], hat: [1, 3, 5, 7, 9, 11, 13, 15], openHat: [2, 6, 10, 14],
    bass: 'octave', chordHits: [2, 6, 10, 15], voice: 'stab', arp: true, lead: 'bell' },
  { name: 'Piano house', bpm: [120, 126], swing: 0, kick: [0, 4, 8, 12], snare: [], clap: [4, 12], hat: ALL16, openHat: [2, 6, 10, 14],
    bass: 'offbeat', chordHits: [3, 6, 10, 14], voice: 'piano', arp: false, lead: 'bell' },
  { name: 'Synthwave', bpm: [92, 104], swing: 0, kick: [0, 8, 10], snare: [4, 12], clap: [], hat: EIGHTHS, openHat: [],
    bass: 'eighths', chordHits: [0], voice: 'pad', arp: true, lead: 'none' },
  { name: 'Trap bounce', bpm: [136, 148], swing: 0, kick: [0, 7, 10], snare: [8], clap: [8], hat: EIGHTHS, openHat: [], rolls: true,
    bass: '808', chordHits: [0], voice: 'pad', arp: false, lead: 'bell' },
  { name: 'Gospel funk', bpm: [96, 108], swing: 0.16, kick: [0, 3, 8, 11], snare: [4, 12], clap: [], hat: ALL16, openHat: [14],
    bass: 'slap', chordHits: [2, 6, 10, 13], voice: 'organ', arp: false, lead: 'bell' },
  { name: 'Dembow', bpm: [90, 98], swing: 0, kick: [0, 4, 8, 12], snare: [3, 6, 11, 14], clap: [], hat: EIGHTHS, openHat: [],
    bass: 'kick', chordHits: [0, 3, 6, 8, 11, 14], voice: 'pluck', arp: false, lead: 'pluck' },
];

const PROGRESSIONS: number[][][] = [
  // Chords as semitones above the key's root.
  [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], // I  V  vi IV
  [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]], // vi IV I  V
  [[0, 4, 7, 11], [5, 9, 12, 16], [2, 5, 9, 12], [7, 11, 14, 17]], // Imaj7 IVmaj7 ii7 V7
  [[5, 9, 12], [7, 11, 14], [4, 7, 11], [9, 12, 16]], // IV V iii vi
  [[9, 12, 16, 19], [2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11]], // vi7 ii7 V7 Imaj7
];

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
let lastStyle = '';

export type MotivateMusic = { stop: () => void; setMuted: (muted: boolean) => void; style: string };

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

  const style = pick(STYLES.filter(s => s.name !== lastStyle));
  lastStyle = style.name;

  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  const LEVEL = 0.55;
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(muted ? 0 : LEVEL, ctx.currentTime + 0.6);

  // A little echo so chords and bells sparkle instead of sounding dry.
  const echo = ctx.createDelay(1);
  const echoGain = ctx.createGain();
  echoGain.gain.value = style.voice === 'pad' ? 0.3 : 0.22;
  echo.connect(echoGain).connect(echo);
  echoGain.connect(master);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const root = 48 + pick([0, 2, 3, 5, 7, 8, 10]); // C3 … A#3
  const prog = pick(PROGRESSIONS);
  const bpm = style.bpm[0] + Math.floor(Math.random() * (style.bpm[1] - style.bpm[0] + 1));
  const step = 60 / bpm / 4; // one 16th note
  echo.delayTime.value = step * 3;

  const env = (g: GainNode, t: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };

  function tone(t: number, midi: number, type: OscillatorType, peak: number, decay: number, cutoff: number, send = false, attack = 0.005) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = midiToHz(midi);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, cutoff / 3), t + attack + decay);
    const g = ctx.createGain();
    env(g, t, peak, attack, decay);
    o.connect(f).connect(g).connect(master);
    if (send) g.connect(echo);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }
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
  const hiss = (t: number, freq: number, type: BiquadFilterType, peak: number, decay: number) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    env(g, t, peak, 0.001, decay);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + decay + 0.05);
  };
  const clap = (t: number) => {
    for (const d of [0, 0.012, 0.024]) hiss(t + d, 1600, 'bandpass', 0.35, 0.12);
  };
  const snare = (t: number) => {
    hiss(t, 2200, 'highpass', 0.32, style.name === 'Synthwave' ? 0.35 : 0.16);
    tone(t, 50, 'triangle', 0.2, 0.08, 3000);
  };
  const bass808 = (t: number, midi: number, glideFrom?: number) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(midiToHz(glideFrom ?? midi), t);
    if (glideFrom !== undefined) o.frequency.exponentialRampToValueAtTime(midiToHz(midi), t + 0.12);
    const g = ctx.createGain();
    env(g, t, 0.55, 0.005, step * 6);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + step * 6 + 0.05);
  };
  const chord = (t: number, notes: number[], s: number) => {
    for (const c of notes) {
      const m = root + 12 + c;
      if (style.voice === 'stab') tone(t, m, 'square', 0.045, step * 2.2, 2600, true);
      else if (style.voice === 'piano') tone(t, m + 12, 'triangle', 0.09, step * 3, 4500, true);
      else if (style.voice === 'pad') tone(t, m, 'sawtooth', 0.035, step * 14, 1400, true, step * 2);
      else if (style.voice === 'organ') {
        tone(t, m, 'sine', 0.06, step * 1.8, 3000);
        tone(t, m + 12, 'sine', 0.03, step * 1.8, 3000);
      } else tone(t, m + 12, 'triangle', 0.07, step * (s === 0 ? 1.5 : 1), 3500, true);
    }
  };

  // Opening "ta-da": a quick rising bell run.
  const t0 = ctx.currentTime + 0.05;
  [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(t0 + i * 0.045, root + 24 + n, 'triangle', 0.16, 0.5, 6000, true));
  hiss(t0, 6000, 'highpass', 0.12, 0.9);

  let next = ctx.currentTime + 0.4;
  let n = 0;
  const melody = Array.from({ length: 16 }, () => (Math.random() < 0.38 ? pick([0, 2, 4, 7, 9, 12]) : null));
  const slap = [0, 3, 6, 7, 10, 14];

  const schedule = () => {
    while (next < ctx.currentTime + 0.15) {
      const s = n % 16;
      const bar = Math.floor(n / 16) % 4;
      const c = prog[bar];
      const t = next + (s % 2 === 1 ? style.swing * step : 0);
      if (style.kick.includes(s)) kick(t);
      if (style.snare.includes(s)) snare(t);
      if (style.clap.includes(s)) clap(t);
      if (style.hat.includes(s)) hiss(t, 10000, 'highpass', s % 4 === 0 ? 0.07 : 0.045, 0.025);
      if (style.rolls && s >= 12 && bar % 2 === 1) hiss(t + step / 2, 10000, 'highpass', 0.04, 0.02);
      if (style.openHat.includes(s)) hiss(t, 8000, 'highpass', 0.16, 0.06);

      const low = root - 12 + c[0];
      if (style.bass === 'octave' && s % 2 === 0) tone(t, low + (s % 4 === 2 ? 12 : 0), 'sawtooth', 0.22, step * 1.6, 900);
      if (style.bass === 'offbeat' && s % 4 === 2) tone(t, low, 'sine', 0.4, step * 1.8, 600);
      if (style.bass === 'eighths' && s % 2 === 0) tone(t, low, 'sawtooth', 0.18, step * 1.5, 700);
      if (style.bass === '808' && style.kick.includes(s)) bass808(t, low - 12, s === 10 && bar % 2 === 1 ? low : undefined);
      if (style.bass === 'slap' && slap.includes(s)) tone(t, low + (s === 7 || s === 14 ? 12 : 0), 'square', 0.16, step * 1.1, 1300);
      if (style.bass === 'kick' && style.kick.includes(s)) tone(t, low, 'sine', 0.35, step * 2.5, 500);

      if (style.chordHits.includes(s)) chord(t, c, s);
      if (style.arp) tone(t, root + 24 + c[s % c.length], style.voice === 'pad' ? 'sawtooth' : 'triangle', 0.03, step * 1.4, style.voice === 'pad' ? 2200 : 5000);
      const m = melody[s];
      if (style.lead !== 'none' && m !== null && Math.floor(n / 16) % 2 === 1) {
        if (style.lead === 'bell') tone(t, root + 36 + m, 'sine', 0.09, step * 3, 7000, true);
        else tone(t, root + 24 + m, 'triangle', 0.08, step * 1.2, 4000, true);
      }
      next += step;
      n++;
    }
  };
  schedule();
  const timer = window.setInterval(schedule, 40);

  let stopped = false;
  return {
    style: style.name,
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
