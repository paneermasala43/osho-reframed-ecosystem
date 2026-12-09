"use client";

/**
 * Final audio for one platform video:
 *  - the voice, cut cleanly at `contentEnd` with a short fade (never mid-word when
 *    contentEnd comes from a sentence boundary),
 *  - optional copyright-free tanpura-style drone generated right here in the browser,
 *    automatically ducked under the voice and lifted during the end card.
 */
export interface SoundtrackOptions {
  contentEnd: number;
  duration: number;
  music: boolean;
  musicVolume: number; // 0..1
  envelope: Float32Array;
  envFps: number;
}

export async function buildSoundtrack(voice: AudioBuffer, o: SoundtrackOptions): Promise<AudioBuffer> {
  const sr = voice.sampleRate;
  const length = Math.max(1, Math.ceil(o.duration * sr));
  const ctx = new OfflineAudioContext(2, length, sr);

  // ---- voice ----
  const v = ctx.createBufferSource();
  v.buffer = voice;
  const vg = ctx.createGain();
  const fadeStart = Math.max(0, o.contentEnd - 0.2);
  vg.gain.setValueAtTime(1, 0);
  vg.gain.setValueAtTime(1, fadeStart);
  vg.gain.linearRampToValueAtTime(0, o.contentEnd + 0.25);
  v.connect(vg).connect(ctx.destination);
  v.start(0);
  v.stop(Math.min(voice.duration, o.contentEnd + 0.3));

  // ---- music ----
  if (o.music && o.musicVolume > 0) {
    const master = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    master.connect(lp).connect(ctx.destination);

    // ducking curve from the voice loudness
    const step = 1 / o.envFps;
    const n = Math.max(2, Math.ceil(o.duration / step));
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i * step;
      const e = o.envelope[Math.min(o.envelope.length - 1, i)] ?? 0;
      let g = t < o.contentEnd ? o.musicVolume * (1 - 0.6 * Math.min(1, e * 1.4)) : o.musicVolume * 1.5;
      g *= Math.min(1, t / 1.5); // fade in
      g *= Math.min(1, Math.max(0, (o.duration - t) / 1.2)); // fade out
      curve[i] = Math.max(0, g);
    }
    master.gain.setValueCurveAtTime(curve, 0, o.duration);

    const f0 = 130.81; // Sa (C3)
    // drone pad
    for (const [mult, vol] of [
      [0.5, 0.22],
      [1, 0.12],
      [1.5, 0.05],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f0 * mult;
      const g = ctx.createGain();
      g.gain.value = vol;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.12 + mult * 0.03;
      const lfoG = ctx.createGain();
      lfoG.gain.value = vol * 0.35;
      lfo.connect(lfoG).connect(g.gain);
      osc.connect(g).connect(master);
      osc.start(0);
      lfo.start(0);
      osc.stop(o.duration);
      lfo.stop(o.duration);
    }
    // tanpura plucks: Pa – Sa' – Sa' – Sa, repeating
    const pattern = [1.5, 2, 2, 1];
    const gap = 0.75;
    for (let t = 0.2, i = 0; t < o.duration; t += gap, i++) {
      const freq = f0 * pattern[i % 4];
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = freq;
      const bp = ctx.createBiquadFilter();
      bp.type = "lowpass";
      bp.frequency.setValueAtTime(3200, t);
      bp.frequency.exponentialRampToValueAtTime(500, t + 2.4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
      osc.connect(bp).connect(g).connect(master);
      osc.start(t);
      osc.stop(Math.min(o.duration, t + 2.9));
    }
  }
  return ctx.startRendering();
}
