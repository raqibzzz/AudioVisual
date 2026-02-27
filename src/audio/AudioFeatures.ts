export interface BandEnergies {
  sub: number;
  bass: number;
  lowMid: number;
  mid: number;
  high: number;
  air: number;
}

export interface AudioFeatures {
  timestamp: number;
  rms: number;
  rmsSmoothed: number;
  peak: number;
  spectrum: Float32Array;
  bands: BandEnergies;
  isBeat: boolean;
  beatStrength: number;
}

export const createBandEnergies = (): BandEnergies => ({
  sub: 0,
  bass: 0,
  lowMid: 0,
  mid: 0,
  high: 0,
  air: 0,
});

export const createAudioFeatures = (spectrumSize: number): AudioFeatures => ({
  timestamp: 0,
  rms: 0,
  rmsSmoothed: 0,
  peak: 0,
  spectrum: new Float32Array(spectrumSize),
  bands: createBandEnergies(),
  isBeat: false,
  beatStrength: 0,
});
