import { clamp } from '../utils/math';

export interface BeatDetectionResult {
  isBeat: boolean;
  beatStrength: number;
}

export class BeatDetector {
  private readonly history: number[] = [];
  private previousSpectrum: Float32Array | null = null;
  private lastBeatAt = 0;

  constructor(
    private readonly windowSize = 60,
    private readonly cooldownMs = 150,
  ) {}

  reset(): void {
    this.history.length = 0;
    this.previousSpectrum = null;
    this.lastBeatAt = 0;
  }

  update(
    energy: number,
    spectrum: Float32Array,
    nowMs: number,
    sensitivity: number,
  ): BeatDetectionResult {
    const spectralFlux = this.computeSpectralFlux(spectrum);
    const signal = energy * 0.72 + spectralFlux * 0.28;

    this.history.push(signal);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    if (this.history.length < 8) {
      return { isBeat: false, beatStrength: 0 };
    }

    const mean = this.history.reduce((sum, value) => sum + value, 0) / this.history.length;
    const variance =
      this.history.reduce((sum, value) => sum + (value - mean) * (value - mean), 0) /
      this.history.length;
    const std = Math.sqrt(Math.max(variance, 1e-8));
    const threshold = mean + sensitivity * std;
    const timeSinceBeat = nowMs - this.lastBeatAt;

    const isBeat = signal > threshold && timeSinceBeat > this.cooldownMs;
    if (isBeat) {
      this.lastBeatAt = nowMs;
    }

    const beatStrength = isBeat ? clamp((signal - threshold) / (threshold + 1e-6), 0, 1) : 0;
    return { isBeat, beatStrength };
  }

  private computeSpectralFlux(spectrum: Float32Array): number {
    if (!this.previousSpectrum || this.previousSpectrum.length !== spectrum.length) {
      this.previousSpectrum = spectrum.slice();
      return 0;
    }

    let flux = 0;
    for (let i = 0; i < spectrum.length; i += 1) {
      const delta = spectrum[i] - this.previousSpectrum[i];
      if (delta > 0) {
        flux += delta;
      }
      this.previousSpectrum[i] = spectrum[i];
    }

    return clamp(flux / spectrum.length, 0, 1);
  }
}
