/**
 * Bedtime's lullaby, made right in the browser with Web Audio. No audio files, nothing copyrighted.
 * Soft and slow, no drums. Each start picks a different style (never the same one twice in a row),
 * plus a random key and chord loop. It fades in gently and fades itself out after 15 minutes, so it
 * can play while Randy drifts off.
 */

type Style = { name: string; bpm: [number, number]; box: boolean; pad: boolean; piano: boolean; rain: boolean; chimes: boolean };

const STYLES: Style[] = [
  { name: 'Music box', bpm: [64, 72], box: true, pad: true, piano: false, rain: false, chimes: false },
  { name: 'Starlight pad', bpm: [54, 60], box: false, pad: true, piano: false, rain: false, chimes: true },
  { name: 'Lullaby piano', bpm: [58, 66], box: false, pad: true, piano: true, rain: false, chimes: false },
  { name: 'Rain and chimes', bpm: [56, 62], box: false, pad: true, piano: false, rain: true, chimes: true },
];

const PROGRESSIONS: number[][][] = [
  // Chords as semitones above the key's root. Gentle, mostly major-seventh colors.
  [[0, 4, 7, 11], [5, 9, 12, 16], [9, 12, 16, 19], [7, 11, 14, 17]], // Imaj7 IVmaj7 vi7 V7
  [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], // I vi IV V
  [[5, 9, 12, 16], [0, 4, 7, 11], [5, 9, 12, 16], [7, 11, 14, 17]], // IVmaj7 Imaj7 IVmaj7 V7
  [[0, 4, 7, 14], [4, 7, 11, 14], [5, 9, 12, 16], [5, 8, 12, 15]], // Iadd9 iii IV iv
];

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
let lastStyle = '';
const FADE_AFTER = 15 * 60; // seconds

export type BedtimeMusic = { stop: () => void; setMuted: (muted: boolean) => void; style: string };

export function startBedtimeMusic(muted: boolean): BedtimeMusic | null {
  const AC: typeof AudioContext | undefined =
    typeof window === 'undefined' ? undefined : window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  let ctx: AudioContext;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  void ctx.resume();

  const style = pick(STYLES.filter(s => s.name !== lastStyle));
  lastStyle = style.name;

  const master = ctx.createGain();
  master.connect(ctx.destination);
  const LEVEL = 0.4;
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(muted ? 0 : LEVEL, ctx.currentTime + 2.5);
  const started = ctx.currentTime;

  // A long, soft echo for a dreamy room sound.
  const echo = ctx.createDelay(2);
  const echoGain = ctx.createGain();
  const echoTone = ctx.createBiquadFilter();
  echoTone.type = 'lowpass';
  echoTone.frequency.value = 2600;
  echoGain.gain.value = 0.38;
  echo.connect(echoTone).connect(echoGain).connect(echo);
  echoGain.connect(master);

  const root = 53 + pick([0, 2, 3, 5, 7]); // F3 … C4
  const prog = pick(PROGRESSIONS);
  const bpm = style.bpm[0] + Math.floor(Math.random() * (style.bpm[1] - style.bpm[0] + 1));
  const beat = 60 / bpm;
  const eighth = beat / 2;
  echo.delayTime.value = beat * 0.75;

  const note = (t: number, midi: number, type: OscillatorType, peak: number, attack: number, release: number, cutoff = 4000, send = true) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = midiToHz(midi);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
    o.connect(f).connect(g).connect(master);
    if (send) g.connect(echo);
    o.start(t);
    o.stop(t + attack + release + 0.1);
  };
  // Music box tine: a sine plus a faint bright overtone, quick attack, long ring.
  const tine = (t: number, midi: number, peak = 0.07) => {
    note(t, midi, 'sine', peak, 0.004, 2.2, 8000);
    note(t, midi + 24, 'sine', peak * 0.18, 0.002, 0.5, 9000, false);
  };
  const pianoKey = (t: number, midi: number, peak = 0.06) => {
    note(t, midi, 'triangle', peak, 0.01, 2.6, 2400);
    note(t, midi + 12, 'sine', peak * 0.25, 0.01, 1.4, 3000, false);
  };
  const padChord = (t: number, notes: number[], len: number) => {
    for (const c of notes) {
      for (const detune of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midiToHz(root + c);
        o.detune.value = detune;
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 900;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.012, t + len * 0.4);
        g.gain.linearRampToValueAtTime(0.0001, t + len * 1.05);
        o.connect(f).connect(g).connect(master);
        g.connect(echo);
        o.start(t);
        o.stop(t + len * 1.1);
      }
    }
  };

  // Soft rain: filtered noise that breathes a little.
  let rain: AudioBufferSourceNode | null = null;
  if (style.rain) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    rain = ctx.createBufferSource();
    rain.buffer = buf;
    rain.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5000;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    rain.connect(hp).connect(lp).connect(g).connect(master);
    rain.start();
  }

  const melody = Array.from({ length: 8 }, () => pick([0, 2, 4, 7, 9, 12, 14, 16]));
  let next = ctx.currentTime + 0.3;
  let n = 0; // eighth notes
  const schedule = () => {
    while (next < ctx.currentTime + 0.3) {
      const bar = Math.floor(n / 8) % prog.length;
      const s = n % 8;
      const c = prog[bar];
      if (s === 0 && style.pad) padChord(next, c, beat * 4);
      if (style.box) {
        // Rolling broken chord, two octaves up, with a little tune every other bar.
        const m = Math.floor(n / 8) % 2 === 1 && s % 2 === 0 ? melody[s] : null;
        tine(next, root + 24 + (m ?? c[s % c.length]), m !== null ? 0.08 : 0.05);
      }
      if (style.piano) {
        if (s === 0) pianoKey(next, root - 12 + c[0], 0.07);
        if (s % 2 === 0) pianoKey(next, root + 12 + c[(s / 2) % c.length], 0.045);
        if (Math.floor(n / 8) % 2 === 1 && (s === 3 || s === 6)) pianoKey(next, root + 24 + melody[s], 0.05);
      }
      if (style.chimes && Math.random() < 0.18) tine(next + Math.random() * eighth, root + 24 + pick(c) + 12, 0.035);
      next += eighth;
      n++;
    }
  };
  schedule();
  const timer = window.setInterval(schedule, 80);

  let stopped = false;
  const fadeTo = (v: number, secs: number) => {
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(v, now + secs);
  };
  // Sleep timer: a slow fade out after 15 minutes, then everything stops.
  master.gain.linearRampToValueAtTime(muted ? 0 : LEVEL, started + FADE_AFTER);
  master.gain.linearRampToValueAtTime(0, started + FADE_AFTER + 60);
  const sleepTimer = window.setTimeout(() => api.stop(), (FADE_AFTER + 62) * 1000);

  const api: BedtimeMusic = {
    style: style.name,
    setMuted(m: boolean) {
      if (stopped) return;
      if (ctx.currentTime - started > FADE_AFTER) return;
      fadeTo(m ? 0 : LEVEL, 0.6);
      // Keep the sleep timer's fade on the calendar.
      master.gain.linearRampToValueAtTime(m ? 0 : LEVEL, started + FADE_AFTER);
      master.gain.linearRampToValueAtTime(0, started + FADE_AFTER + 60);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      window.clearTimeout(sleepTimer);
      fadeTo(0, 1.2);
      window.setTimeout(() => { rain?.stop(); void ctx.close(); }, 1400);
    },
  };
  return api;
}
