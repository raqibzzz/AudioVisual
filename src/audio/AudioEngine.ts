import { BeatDetector } from './BeatDetector';
import { AudioFeatures, createAudioFeatures } from './AudioFeatures';
import { clamp } from '../utils/math';
import { expSmoothing } from '../utils/smoothing';

export type AudioSourceType = 'microphone' | 'device' | 'test' | 'file';
export type AudioEngineState = 'idle' | 'running' | 'stopped' | 'error';

export interface AudioStartOptions {
  sourceType: AudioSourceType;
  deviceId?: string;
  fileData?: ArrayBuffer;
}

export interface FeatureOptions {
  sensitivity: number;
  beatSensitivity: number;
}

const DEFAULT_FEATURE_OPTIONS: FeatureOptions = {
  sensitivity: 1,
  beatSensitivity: 1.45,
};

export class AudioEngine {
  onError?: (message: string) => void;
  onStateChange?: (state: AudioEngineState) => void;
  onDevicesChanged?: () => void;

  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: AudioNode | null = null;
  private mediaStream: MediaStream | null = null;

  private oscillatorNode: OscillatorNode | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private fileNode: AudioBufferSourceNode | null = null;
  private monitorNode: GainNode | null = null;

  private fftSize = 2048;
  private smoothingTimeConstant = 0.8;

  private spectrumBytes = new Uint8Array(this.fftSize / 2);
  private timeDomain = new Float32Array(this.fftSize);
  private features = createAudioFeatures(this.fftSize / 2);

  private beatDetector = new BeatDetector(60, 150);
  private state: AudioEngineState = 'idle';
  private errorMessage: string | null = null;
  private rmsSmoothed = 0;
  private rmsFloor = 0.04;

  private deviceListenerAttached = false;
  private readonly deviceChangeHandler = (): void => {
    this.onDevicesChanged?.();
  };

  async init(): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      this.fail('Audio device APIs are not available in this browser.');
      return;
    }

    if (!this.deviceListenerAttached) {
      navigator.mediaDevices.addEventListener('devicechange', this.deviceChangeHandler);
      this.deviceListenerAttached = true;
    }
  }

  getState(): AudioEngineState {
    return this.state;
  }

  getError(): string | null {
    return this.errorMessage;
  }

  async listInputDevices(): Promise<MediaDeviceInfo[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === 'audioinput');
  }

  async start(options: AudioStartOptions): Promise<void> {
    await this.stop();

    try {
      await this.ensureContext();
      const context = this.audioContext;
      if (!context) {
        throw new Error('Audio context could not be created.');
      }

      this.ensureAnalyser(context);
      this.beatDetector.reset();
      this.errorMessage = null;
      this.rmsSmoothed = 0;

      switch (options.sourceType) {
        case 'microphone':
          await this.startMicrophone(context);
          break;
        case 'device':
          await this.startMicrophone(context, options.deviceId);
          break;
        case 'test':
          this.startTestGenerator(context);
          break;
        case 'file':
          if (!options.fileData) {
            throw new Error('Select an audio file before starting file mode.');
          }
          await this.startFilePlayback(context, options.fileData);
          break;
        default:
          throw new Error('Unsupported audio source type.');
      }

      if (!this.sourceNode || !this.analyser) {
        throw new Error('Audio source pipeline was not created.');
      }

      this.sourceNode.connect(this.analyser);

      this.setState('running');
    } catch (error) {
      const message = this.formatAudioError(error);
      this.fail(message);
      await this.stop();
      this.setState('error');
    }
  }

  async stop(): Promise<void> {
    this.disconnectNode(this.sourceNode);
    this.sourceNode = null;

    this.disconnectNode(this.monitorNode);
    this.monitorNode = null;

    if (this.oscillatorNode) {
      try {
        this.oscillatorNode.stop();
      } catch {
        // oscillator may already be stopped
      }
      this.disconnectNode(this.oscillatorNode);
      this.oscillatorNode = null;
    }

    if (this.noiseNode) {
      try {
        this.noiseNode.stop();
      } catch {
        // noise source may already be stopped
      }
      this.disconnectNode(this.noiseNode);
      this.noiseNode = null;
    }

    if (this.fileNode) {
      try {
        this.fileNode.stop();
      } catch {
        // file source may already be stopped
      }
      this.disconnectNode(this.fileNode);
      this.fileNode = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.analyser) {
      this.disconnectNode(this.analyser);
      this.analyser = null;
    }

    if (this.audioContext) {
      const context = this.audioContext;
      this.audioContext = null;
      if (context.state !== 'closed') {
        await context.close();
      }
    }

    this.features = createAudioFeatures(this.fftSize / 2);
    this.rmsSmoothed = 0;
    this.rmsFloor = 0.04;

    if (this.state !== 'idle') {
      this.setState('stopped');
    }
  }

  async dispose(): Promise<void> {
    await this.stop();
    if (this.deviceListenerAttached) {
      navigator.mediaDevices.removeEventListener('devicechange', this.deviceChangeHandler);
      this.deviceListenerAttached = false;
    }
  }

  getFeatures(options?: Partial<FeatureOptions>): AudioFeatures {
    const analyser = this.analyser;
    const context = this.audioContext;

    if (!analyser || !context || this.state !== 'running') {
      this.features.timestamp = performance.now();
      this.features.isBeat = false;
      this.features.beatStrength = 0;
      this.features.rms = 0;
      this.features.rmsSmoothed = 0;
      this.features.peak = 0;
      this.features.spectrum.fill(0);
      this.features.bands.sub = 0;
      this.features.bands.bass = 0;
      this.features.bands.lowMid = 0;
      this.features.bands.mid = 0;
      this.features.bands.high = 0;
      this.features.bands.air = 0;
      return this.features;
    }

    const settings = { ...DEFAULT_FEATURE_OPTIONS, ...options };

    analyser.getByteFrequencyData(this.spectrumBytes);
    analyser.getFloatTimeDomainData(this.timeDomain);

    let sumSquares = 0;
    let peak = 0;

    for (let i = 0; i < this.timeDomain.length; i += 1) {
      const value = this.timeDomain[i];
      sumSquares += value * value;
      const abs = Math.abs(value);
      if (abs > peak) {
        peak = abs;
      }
    }

    const rawRms = Math.sqrt(sumSquares / this.timeDomain.length);
    this.rmsSmoothed = expSmoothing(this.rmsSmoothed, rawRms, 0.16);

    const sensitivity = Math.max(0.05, settings.sensitivity);
    this.rmsFloor = expSmoothing(this.rmsFloor, Math.max(rawRms, 0.003), 0.015);
    const adaptiveGain = clamp(0.13 / (this.rmsFloor + 0.002), 0.7, 5.5);
    const gain = sensitivity * adaptiveGain;

    this.features.rms = this.softClip(rawRms * gain * 4.2);
    this.features.rmsSmoothed = this.softClip(this.rmsSmoothed * gain * 4.2);
    this.features.peak = this.softClip(peak * gain * 2.8);

    for (let i = 0; i < this.spectrumBytes.length; i += 1) {
      const spectrumValue = this.spectrumBytes[i] / 255;
      this.features.spectrum[i] = this.softClip(spectrumValue * gain * 2.2);
    }

    const bandSub = this.computeBandEnergy(20, 60, context.sampleRate, gain);
    const bandBass = this.computeBandEnergy(60, 250, context.sampleRate, gain);
    const bandLowMid = this.computeBandEnergy(250, 500, context.sampleRate, gain);
    const bandMid = this.computeBandEnergy(500, 2000, context.sampleRate, gain);
    const bandHigh = this.computeBandEnergy(2000, 6000, context.sampleRate, gain);
    const bandAir = this.computeBandEnergy(6000, 16000, context.sampleRate, gain);

    this.features.bands.sub = bandSub;
    this.features.bands.bass = bandBass;
    this.features.bands.lowMid = bandLowMid;
    this.features.bands.mid = bandMid;
    this.features.bands.high = bandHigh;
    this.features.bands.air = bandAir;

    const now = performance.now();
    const beat = this.beatDetector.update(
      clamp(bandBass * 0.85 + bandSub * 0.35 + this.features.rmsSmoothed * 0.2, 0, 1),
      this.features.spectrum,
      now,
      settings.beatSensitivity,
    );

    this.features.isBeat = beat.isBeat;
    this.features.beatStrength = beat.beatStrength;
    this.features.timestamp = now;

    return this.features;
  }

  private computeBandEnergy(
    minHz: number,
    maxHz: number,
    sampleRate: number,
    gain: number,
  ): number {
    const nyquist = sampleRate / 2;
    const minBin = Math.floor((minHz / nyquist) * this.spectrumBytes.length);
    const maxBin = Math.ceil((maxHz / nyquist) * this.spectrumBytes.length);

    let sum = 0;
    let count = 0;

    for (let i = minBin; i <= maxBin; i += 1) {
      const value = this.spectrumBytes[i];
      if (value !== undefined) {
        sum += value / 255;
        count += 1;
      }
    }

    if (count === 0) {
      return 0;
    }

    return this.softClip((sum / count) * gain * 2.6);
  }

  private softClip(value: number): number {
    return clamp(1 - Math.exp(-Math.max(0, value)), 0, 1);
  }

  private async ensureContext(): Promise<void> {
    if (!this.audioContext) {
      this.audioContext = new AudioContext({ latencyHint: 'interactive' });
    }

    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  private ensureAnalyser(context: AudioContext): void {
    if (this.analyser) {
      return;
    }

    const analyser = context.createAnalyser();
    analyser.fftSize = this.fftSize;
    analyser.smoothingTimeConstant = this.smoothingTimeConstant;
    analyser.minDecibels = -95;
    analyser.maxDecibels = -10;

    this.analyser = analyser;
    this.spectrumBytes = new Uint8Array(analyser.frequencyBinCount);
    this.timeDomain = new Float32Array(analyser.fftSize);
    this.features = createAudioFeatures(analyser.frequencyBinCount);
  }

  private async startMicrophone(context: AudioContext, deviceId?: string): Promise<void> {
    const constraints: MediaStreamConstraints = {
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
      video: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.mediaStream = stream;

    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        this.fail('Audio device disconnected. Please select a device and restart audio.');
        void this.stop().then(() => {
          this.setState('error');
        });
      };
    }

    this.sourceNode = context.createMediaStreamSource(stream);
  }

  private startTestGenerator(context: AudioContext): void {
    const oscillator = context.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.value = 110;

    const toneGain = context.createGain();
    toneGain.gain.value = 0.24;

    const noiseSource = context.createBufferSource();
    noiseSource.buffer = this.createNoiseBuffer(context, 2);
    noiseSource.loop = true;

    const noiseGain = context.createGain();
    noiseGain.gain.value = 0.12;

    const bus = context.createGain();
    bus.gain.value = 1;

    oscillator.connect(toneGain);
    toneGain.connect(bus);

    noiseSource.connect(noiseGain);
    noiseGain.connect(bus);

    const monitor = context.createGain();
    monitor.gain.value = 0.18;
    bus.connect(monitor);
    monitor.connect(context.destination);

    oscillator.start();
    noiseSource.start();

    this.oscillatorNode = oscillator;
    this.noiseNode = noiseSource;
    this.monitorNode = monitor;
    this.sourceNode = bus;
  }

  private async startFilePlayback(context: AudioContext, fileData: ArrayBuffer): Promise<void> {
    const audioBuffer = await context.decodeAudioData(fileData.slice(0));

    const source = context.createBufferSource();
    source.buffer = audioBuffer;
    source.loop = true;

    const bus = context.createGain();
    bus.gain.value = 1;

    const monitor = context.createGain();
    monitor.gain.value = 0.35;

    source.connect(bus);
    bus.connect(monitor);
    monitor.connect(context.destination);

    source.start();

    this.fileNode = source;
    this.monitorNode = monitor;
    this.sourceNode = bus;
  }

  private createNoiseBuffer(context: AudioContext, durationSeconds: number): AudioBuffer {
    const sampleRate = context.sampleRate;
    const frameCount = Math.floor(sampleRate * durationSeconds);
    const buffer = context.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < frameCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }

    return buffer;
  }

  private disconnectNode(node: AudioNode | null): void {
    if (!node) {
      return;
    }

    try {
      node.disconnect();
    } catch {
      // no-op if node was already disconnected
    }
  }

  private fail(message: string): void {
    this.errorMessage = message;
    this.onError?.(message);
  }

  private setState(next: AudioEngineState): void {
    this.state = next;
    this.onStateChange?.(next);
  }

  private formatAudioError(error: unknown): string {
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError') {
        return 'Microphone permission denied. Allow access and try again.';
      }
      if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
        return 'Selected audio device not found. Choose another input and restart.';
      }
      return `Audio error: ${error.message}`;
    }

    if (error instanceof Error) {
      return error.message;
    }

    return 'Unknown audio error.';
  }
}
