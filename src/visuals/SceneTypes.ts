import * as THREE from 'three';

export interface SceneFrameData {
  dt: number;
  time: number;
  resolution: THREE.Vector2;
  mouse: THREE.Vector2;
  mouseVel: THREE.Vector2;
  cursorSpeed: number;
  cursorDown: number;
  cursorInfluence: number;
  invertCursor: number;
  dragDistance: number;
  audioRMS: number;
  bands: [number, number, number, number, number, number];
  beat: number;
  beatStrength: number;
  beatPulse: number;
  masterIntensity: number;
}

export interface VisualScene {
  readonly id: string;
  readonly name: string;
  init(renderer: THREE.WebGLRenderer): void;
  resize(width: number, height: number, pixelRatio: number): void;
  update(frame: SceneFrameData): void;
  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void;
  reset(): void;
  dispose(): void;
}
