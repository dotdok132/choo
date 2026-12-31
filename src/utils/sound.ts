type AudioContextCtor = typeof AudioContext;

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function playNoiseBurst(
  ctx: AudioContext,
  duration: number,
  freqStart: number,
  freqEnd: number,
  gainPeak: number,
  startOffset = 0,
): void {
  const now = ctx.currentTime + startOffset;
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freqStart, now);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  filter.Q.setValueAtTime(1.4, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  source.start(now);
  source.stop(now + duration + 0.01);
}

function playTone(
  ctx: AudioContext,
  type: OscillatorType,
  freqStart: number,
  freqEnd: number,
  duration: number,
  gainPeak: number,
  startOffset = 0,
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.015);
}

function playWoodThock(ctx: AudioContext, startOffset = 0, gainScale = 1): void {
  playNoiseBurst(ctx, 0.028, 950, 500, 0.14 * gainScale, startOffset);
  playTone(ctx, 'triangle', 175, 75, 0.06, 0.16 * gainScale, startOffset);
}

export function playSelectSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 'triangle', 520, 420, 0.028, 0.05);
  } catch {
    // Ignore audio errors
  }
}

export function playMoveSound(isKnight = false): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (isKnight) {
      playNoiseBurst(ctx, 0.015, 1100, 650, 0.06, 0);
      playWoodThock(ctx, 0.045, 1);
    } else {
      playWoodThock(ctx, 0, 1);
    }
  } catch {
    // Ignore audio errors
  }
}

export function playCastleSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playWoodThock(ctx, 0, 0.95);
    playWoodThock(ctx, 0.09, 1.05);
  } catch {
    // Ignore audio errors
  }
}

export function playCaptureSound(count: number, isSelf = false): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (isSelf) {
      playTone(ctx, 'sine', 170, 65, 0.15, 0.14, 0.02);
      playNoiseBurst(ctx, 0.09, 900, 320, 0.09, 0.02);
      return;
    }

    playTone(ctx, 'sine', 220, 55, 0.16, 0.2, 0.02);
    playNoiseBurst(ctx, 0.11, 1500, 380, 0.15, 0.02);

    if (count >= 2) {
      playTone(ctx, 'triangle', 587, 880, 0.16, 0.09, 0.07);
    }
  } catch {
    // Ignore audio errors
  }
}

export function playPromoteSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      playTone(ctx, idx % 2 === 0 ? 'triangle' : 'sine', freq, freq, 0.14, 0.09, idx * 0.055);
    });
  } catch {
    // Ignore audio errors
  }
}

export function playAtariSound(delay = 0.09): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 'sine', 660, 660, 0.13, 0.07, delay);
  } catch {
    // Ignore audio errors
  }
}

export function playWinSound(delay = 0.12): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      playTone(ctx, 'triangle', freq, freq, 0.24, 0.11, delay + idx * 0.075);
    });
  } catch {
    // Ignore audio errors
  }
}

export function playLoseSound(delay = 0.12): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [392.0, 311.13, 261.63];
    notes.forEach((freq, idx) => {
      playTone(ctx, 'sine', freq, freq * 0.99, 0.26, 0.095, delay + idx * 0.11);
    });
  } catch {
    // Ignore audio errors
  }
}

export function playDrawSound(delay = 0.1): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 'triangle', 329.63, 329.63, 0.28, 0.075, delay);
    playTone(ctx, 'triangle', 493.88, 493.88, 0.28, 0.065, delay);
  } catch {
    // Ignore audio errors
  }
}

export function playUndoSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 'triangle', 320, 220, 0.045, 0.06);
  } catch {
    // Ignore audio errors
  }
}
