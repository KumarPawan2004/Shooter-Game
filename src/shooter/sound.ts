// Tiny WebAudio synth for game SFX — no asset files needed.
let ctx: AudioContext | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function setMuted(m: boolean) {
  muted = m;
}

export function isMuted() {
  return muted;
}

export function unlockAudio() {
  ac();
}

function tone(opts: {
  freq: number;
  endFreq?: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  delay?: number;
}) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = opts.type ?? 'square';
  osc.frequency.setValueAtTime(opts.freq, t0);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFreq), t0 + opts.dur);
  }
  const v = (opts.vol ?? 0.15) * 0.5;
  gain.gain.setValueAtTime(v, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + opts.dur + 0.02);
}

function noise(opts: { dur: number; vol?: number; lowpass?: number; delay?: number }) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const len = Math.max(1, Math.floor(c.sampleRate * opts.dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  gain.gain.setValueAtTime((opts.vol ?? 0.2) * 0.5, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = opts.lowpass ?? 1200;
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  shoot() {
    tone({ freq: 880, endFreq: 220, dur: 0.08, type: 'square', vol: 0.05 });
  },
  shootBig() {
    tone({ freq: 520, endFreq: 140, dur: 0.12, type: 'sawtooth', vol: 0.07 });
  },
  enemyShoot() {
    tone({ freq: 300, endFreq: 150, dur: 0.1, type: 'sawtooth', vol: 0.05 });
  },
  hit() {
    tone({ freq: 200, endFreq: 80, dur: 0.06, type: 'triangle', vol: 0.08 });
  },
  kill() {
    noise({ dur: 0.15, vol: 0.15, lowpass: 900 });
    tone({ freq: 300, endFreq: 60, dur: 0.15, type: 'sawtooth', vol: 0.06 });
  },
  bigKill() {
    noise({ dur: 0.4, vol: 0.25, lowpass: 600 });
    tone({ freq: 160, endFreq: 40, dur: 0.4, type: 'sawtooth', vol: 0.1 });
  },
  hurt() {
    tone({ freq: 200, endFreq: 60, dur: 0.25, type: 'sawtooth', vol: 0.12 });
    noise({ dur: 0.2, vol: 0.12, lowpass: 500 });
  },
  coin() {
    tone({ freq: 1200, dur: 0.06, type: 'sine', vol: 0.06 });
    tone({ freq: 1600, dur: 0.08, type: 'sine', vol: 0.06, delay: 0.05 });
  },
  dash() {
    tone({ freq: 200, endFreq: 700, dur: 0.15, type: 'sine', vol: 0.09 });
    noise({ dur: 0.12, vol: 0.05, lowpass: 2000 });
  },
  bomb() {
    noise({ dur: 0.6, vol: 0.3, lowpass: 400 });
    tone({ freq: 100, endFreq: 30, dur: 0.6, type: 'sawtooth', vol: 0.15 });
  },
  pickup() {
    tone({ freq: 600, endFreq: 1200, dur: 0.15, type: 'sine', vol: 0.1 });
  },
  waveClear() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => tone({ freq: f, dur: 0.15, type: 'square', vol: 0.08, delay: i * 0.09 }));
  },
  upgrade() {
    tone({ freq: 700, endFreq: 1400, dur: 0.2, type: 'sine', vol: 0.1 });
  },
  gameover() {
    const notes = [400, 320, 250, 160];
    notes.forEach((f, i) => tone({ freq: f, dur: 0.3, type: 'sawtooth', vol: 0.09, delay: i * 0.18 }));
  },
  bossWarn() {
    tone({ freq: 220, dur: 0.3, type: 'sawtooth', vol: 0.1 });
    tone({ freq: 220, dur: 0.3, type: 'sawtooth', vol: 0.1, delay: 0.4 });
  },
};
