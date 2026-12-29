import type { Weather } from './config';

export interface AudioTelemetry {
  active: boolean;
  throttle: number;
  rpmNorm: number;
  speedRatio: number;
  slip: number;
  offTrack: boolean;
  scrape: number;
  rain: boolean;
  inTunnel: boolean;
}

interface EngineGraph {
  ctx: AudioContext;
  master: GainNode;
  engineGain: GainNode;
  engineFilter: BiquadFilterNode;
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  oscC: OscillatorNode;
  intakeGain: GainNode;
  intakeFilter: BiquadFilterNode;
  windGain: GainNode;
  windFilter: BiquadFilterNode;
  tyreGain: GainNode;
  tyreFilter: BiquadFilterNode;
  scrapeGain: GainNode;
  rainGain: GainNode;
  noiseBuffer: AudioBuffer;
}

const MASTER_VOLUME = 0.6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

export class AudioEngine {
  muted = false;

  private graph: EngineGraph | null = null;
  private racing = false;
  private paused = false;
  private rainWeather = false;

  unlock(): void {
    try {
      this.ensureGraph();
      const ctx = this.graph?.ctx;
      if (ctx && ctx.state === 'suspended' && !this.paused) {
        void ctx.resume();
      }
    } catch (error) {
      console.warn('W1: audio unavailable.', error);
    }
  }

  startRace(weather: Weather): void {
    this.unlock();
    this.racing = true;
    this.rainWeather = weather === 'rain';
    this.paused = false;
    const ctx = this.graph?.ctx;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  }

  stopRace(): void {
    this.racing = false;
    const g = this.graph;
    if (!g) return;
    const now = g.ctx.currentTime;
    for (const param of [
      g.engineGain.gain,
      g.intakeGain.gain,
      g.windGain.gain,
      g.tyreGain.gain,
      g.scrapeGain.gain,
      g.rainGain.gain,
    ]) {
      param.setTargetAtTime(0, now, 0.08);
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    const ctx = this.graph?.ctx;
    if (!ctx) return;
    try {
      if (paused) {
        void ctx.suspend();
      } else if (this.racing) {
        void ctx.resume();
      }
    } catch (error) {
      console.warn('W1: could not toggle audio pause.', error);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const g = this.graph;
    if (!g) return;
    g.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, g.ctx.currentTime, 0.04);
  }

  update(state: AudioTelemetry): void {
    const g = this.graph;
    if (!g || !this.racing || this.paused) return;
    const now = g.ctx.currentTime;
    const active = state.active;
    const throttle = active ? clamp(state.throttle, 0, 1) : 0;
    const rpm = active ? clamp(state.rpmNorm, 0, 1.06) : 0.2;
    const speed = active ? clamp(state.speedRatio, 0, 1.2) : 0;
    const slip = active ? clamp(state.slip / 9, 0, 1) : 0;

    const base = 52 + rpm * 255;
    g.oscA.frequency.setTargetAtTime(base, now, 0.03);
    g.oscB.frequency.setTargetAtTime(base * 0.5, now, 0.03);
    g.oscC.frequency.setTargetAtTime(base * 1.498 + 2, now, 0.03);

    g.engineFilter.frequency.setTargetAtTime(320 + throttle * 1650 + rpm * 1100, now, 0.05);
    g.engineGain.gain.setTargetAtTime(active ? 0.1 + throttle * 0.12 + rpm * 0.04 : 0, now, 0.04);
    g.intakeGain.gain.setTargetAtTime(active ? throttle * 0.03 + rpm * 0.012 : 0, now, 0.05);
    g.intakeFilter.frequency.setTargetAtTime(420 + rpm * 900, now, 0.05);

    g.windGain.gain.setTargetAtTime(active ? speed * speed * 0.085 : 0, now, 0.09);
    g.windFilter.frequency.setTargetAtTime(700 + speed * 1300, now, 0.1);

    const grassNoise = state.offTrack && active ? Math.min(1, speed * 1.8) * 0.065 : 0;
    g.tyreGain.gain.setTargetAtTime(slip * 0.08 + grassNoise, now, 0.05);
    g.tyreFilter.frequency.setTargetAtTime(980 + slip * 500, now, 0.06);

    g.scrapeGain.gain.setTargetAtTime(active ? clamp(state.scrape, 0, 1) * 0.13 : 0, now, 0.03);
    g.rainGain.gain.setTargetAtTime(
      state.rain && this.rainWeather && !state.inTunnel ? 0.046 : 0,
      now,
      0.2,
    );
  }

  playShift(up: boolean): void {
    const g = this.graph;
    if (!g || !this.racing || this.paused) return;
    const now = g.ctx.currentTime;
    const osc = g.ctx.createOscillator();
    const gain = g.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(up ? 130 : 190, now);
    osc.frequency.exponentialRampToValueAtTime(up ? 260 : 82, now + 0.075);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain).connect(g.master);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playImpact(strength: number): void {
    const g = this.graph;
    if (!g || this.paused) return;
    const now = g.ctx.currentTime;
    const power = clamp(strength / 18, 0.3, 1.25);

    const noise = g.ctx.createBufferSource();
    noise.buffer = g.noiseBuffer;
    const filter = g.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.32);
    const gain = g.ctx.createGain();
    gain.gain.setValueAtTime(0.34 * power, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    noise.connect(filter).connect(gain).connect(g.master);
    noise.start(now);
    noise.stop(now + 0.45);

    const thump = g.ctx.createOscillator();
    const thumpGain = g.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(88, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.24);
    thumpGain.gain.setValueAtTime(0.4 * power, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    thump.connect(thumpGain).connect(g.master);
    thump.start(now);
    thump.stop(now + 0.3);
  }

  private ensureGraph(): void {
    if (this.graph) return;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : MASTER_VOLUME;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 16;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.2;
    master.connect(compressor).connect(ctx.destination);

    // White-noise bed shared by wind, tyres, rain and impacts.
    const bufferLength = Math.floor(ctx.sampleRate * 2);
    const noiseBuffer = ctx.createBuffer(1, bufferLength, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferLength; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const engineBus = ctx.createGain();
    engineBus.gain.value = 1;
    const shaper = ctx.createWaveShaper();
    shaper.curve = distortionCurve(5.5);
    shaper.oversample = '2x';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineFilter.Q.value = 1.1;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineBus.connect(shaper).connect(engineFilter).connect(engineGain).connect(master);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 100;
    const gainA = ctx.createGain();
    gainA.gain.value = 0.2;
    oscA.connect(gainA).connect(engineBus);

    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    oscB.frequency.value = 50;
    const gainB = ctx.createGain();
    gainB.gain.value = 0.16;
    oscB.connect(gainB).connect(engineBus);

    const oscC = ctx.createOscillator();
    oscC.type = 'sawtooth';
    oscC.frequency.value = 150;
    oscC.detune.value = 7;
    const gainC = ctx.createGain();
    gainC.gain.value = 0.12;
    oscC.connect(gainC).connect(engineBus);

    const intakeFilter = ctx.createBiquadFilter();
    intakeFilter.type = 'bandpass';
    intakeFilter.frequency.value = 620;
    intakeFilter.Q.value = 0.7;
    const intakeGain = ctx.createGain();
    intakeGain.gain.value = 0;
    noise.connect(intakeFilter).connect(intakeGain).connect(master);

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'highpass';
    windFilter.frequency.value = 900;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(master);

    const tyreFilter = ctx.createBiquadFilter();
    tyreFilter.type = 'bandpass';
    tyreFilter.frequency.value = 1100;
    tyreFilter.Q.value = 2;
    const tyreGain = ctx.createGain();
    tyreGain.gain.value = 0;
    noise.connect(tyreFilter).connect(tyreGain).connect(master);

    const scrapeFilter = ctx.createBiquadFilter();
    scrapeFilter.type = 'highpass';
    scrapeFilter.frequency.value = 1900;
    const scrapeGain = ctx.createGain();
    scrapeGain.gain.value = 0;
    noise.connect(scrapeFilter).connect(scrapeGain).connect(master);

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.value = 2600;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    noise.connect(rainFilter).connect(rainGain).connect(master);

    oscA.start();
    oscB.start();
    oscC.start();
    noise.start();

    this.graph = {
      ctx,
      master,
      engineGain,
      engineFilter,
      oscA,
      oscB,
      oscC,
      intakeGain,
      intakeFilter,
      windGain,
      windFilter,
      tyreGain,
      tyreFilter,
      scrapeGain,
      rainGain,
      noiseBuffer,
    };
  }
}
