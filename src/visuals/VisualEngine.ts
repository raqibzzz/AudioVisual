import * as THREE from 'three';
import { AudioFeatures } from '../audio/AudioFeatures';
import { CursorState } from '../input/CursorController';
import { clamp } from '../utils/math';
import { smoothDamp } from '../utils/smoothing';
import commonVert from './shaders/common.vert?raw';
import { SceneFrameData, VisualScene } from './SceneTypes';
import { FluidWarpScene } from './scenes/FluidWarpScene';
import { ParticleFieldScene } from './scenes/ParticleFieldScene';
import { TunnelScene } from './scenes/TunnelScene';

export type RenderScale = 0.5 | 0.75 | 1;

export interface VisualFrameInput {
  dt: number;
  audio: AudioFeatures;
  cursor: CursorState;
  masterIntensity: number;
}

const POST_FRAGMENT = `
precision highp float;

varying vec2 v_uv;
uniform sampler2D u_from;
uniform sampler2D u_to;
uniform float u_mix;
uniform float u_blackout;
uniform float u_audioRMS;
uniform float u_masterIntensity;

void main() {
  vec3 fromColor = texture2D(u_from, v_uv).rgb;
  vec3 toColor = texture2D(u_to, v_uv).rgb;
  vec3 color = mix(fromColor, toColor, u_mix);
  float intensity = clamp(u_masterIntensity, 0.15, 3.0);
  float exposure = 0.86 + intensity * 0.82;
  color *= exposure;

  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float saturation = 1.0 + intensity * 0.32;
  color = mix(vec3(luma), color, saturation);

  float glow = smoothstep(0.35, 1.15, max(max(color.r, color.g), color.b));
  color += vec3(0.08, 0.11, 0.16) * glow * (0.2 + u_audioRMS * 0.8) * intensity;

  color *= (1.0 - clamp(u_blackout, 0.0, 1.0));
  color = pow(max(color, vec3(0.0)), vec3(0.95));
  gl_FragColor = vec4(color, 1.0);
}
`;

export class VisualEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scenes: VisualScene[];

  private activeSceneIndex = 0;
  private previousSceneIndex: number | null = null;
  private transitionProgress = 1;
  private readonly transitionDuration = 0.45;

  private renderScale: RenderScale = 1;
  private width = 1;
  private height = 1;
  private resolution = new THREE.Vector2(1, 1);

  private time = 0;
  private beatPulse = 0;

  private blackoutTarget = 0;
  private blackoutValue = 0;

  private readonly renderTargetA = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    stencilBuffer: false,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
  });
  private readonly renderTargetB = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    stencilBuffer: false,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
  });

  private readonly postScene = new THREE.Scene();
  private readonly postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly postMaterial = new THREE.ShaderMaterial({
    vertexShader: commonVert,
    fragmentShader: POST_FRAGMENT,
    uniforms: {
      u_from: { value: this.renderTargetA.texture },
      u_to: { value: this.renderTargetB.texture },
      u_mix: { value: 1 },
      u_blackout: { value: 0 },
      u_audioRMS: { value: 0 },
      u_masterIntensity: { value: 1 },
    },
    depthWrite: false,
    depthTest: false,
  });

  private readonly frameData: SceneFrameData = {
    dt: 0,
    time: 0,
    resolution: this.resolution,
    mouse: new THREE.Vector2(0.5, 0.5),
    mouseVel: new THREE.Vector2(0, 0),
    cursorSpeed: 0,
    cursorDown: 0,
    cursorInfluence: 1,
    invertCursor: 0,
    dragDistance: 0,
    audioRMS: 0,
    bands: [0, 0, 0, 0, 0, 0],
    beat: 0,
    beatStrength: 0,
    beatPulse: 0,
    masterIntensity: 1,
  };

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.autoClear = true;
    this.renderer.setClearColor(0x000000, 1);

    this.scenes = [new FluidWarpScene(), new ParticleFieldScene(), new TunnelScene()];
    for (const scene of this.scenes) {
      scene.init(this.renderer);
    }

    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial));
  }

  getSceneNames(): string[] {
    return this.scenes.map((scene) => scene.name);
  }

  getActiveSceneName(): string {
    return this.scenes[this.activeSceneIndex]?.name ?? 'Unknown';
  }

  getSceneCount(): number {
    return this.scenes.length;
  }

  getRenderScale(): RenderScale {
    return this.renderScale;
  }

  resize(width: number, height: number): void {
    this.width = Math.max(width, 1);
    this.height = Math.max(height, 1);

    const dpr = Math.min(window.devicePixelRatio, 2) * this.renderScale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);

    this.renderer.getDrawingBufferSize(this.resolution);
    this.renderTargetA.setSize(this.resolution.x, this.resolution.y);
    this.renderTargetB.setSize(this.resolution.x, this.resolution.y);

    for (const scene of this.scenes) {
      scene.resize(this.resolution.x, this.resolution.y, dpr);
    }
  }

  setRenderScale(nextScale: RenderScale): void {
    if (this.renderScale === nextScale) {
      return;
    }
    this.renderScale = nextScale;
    this.resize(this.width, this.height);
  }

  setScene(index: number): void {
    if (index < 0 || index >= this.scenes.length || index === this.activeSceneIndex) {
      return;
    }

    this.previousSceneIndex = this.activeSceneIndex;
    this.activeSceneIndex = index;
    this.transitionProgress = 0;
  }

  setBlackout(enabled: boolean): void {
    this.blackoutTarget = enabled ? 1 : 0;
  }

  resetActiveScene(): void {
    this.scenes[this.activeSceneIndex]?.reset();
  }

  updateAndRender(input: VisualFrameInput): void {
    const dt = Math.min(Math.max(input.dt, 0), 0.1);
    this.time += dt;

    if (input.audio.isBeat) {
      this.beatPulse = Math.max(this.beatPulse, clamp(input.audio.beatStrength * 1.25 + 0.25, 0, 1));
    }
    this.beatPulse = Math.max(0, this.beatPulse - dt * 1.8);

    this.blackoutValue = smoothDamp(this.blackoutValue, this.blackoutTarget, 16, dt);

    if (this.previousSceneIndex !== null) {
      this.transitionProgress += dt / this.transitionDuration;
      if (this.transitionProgress >= 1) {
        this.transitionProgress = 1;
        this.previousSceneIndex = null;
      }
    }

    const frameData = this.frameData;
    frameData.dt = dt;
    frameData.time = this.time;
    frameData.mouse.set(input.cursor.x, input.cursor.y);
    frameData.mouseVel.set(input.cursor.vx, input.cursor.vy);
    frameData.cursorSpeed = input.cursor.speed;
    frameData.cursorDown = input.cursor.down ? 1 : 0;
    frameData.cursorInfluence = input.cursor.influence;
    frameData.invertCursor = input.cursor.invertInfluence ? 1 : 0;
    frameData.dragDistance = input.cursor.dragDistance;
    frameData.audioRMS = input.audio.rmsSmoothed;
    frameData.bands[0] = input.audio.bands.sub;
    frameData.bands[1] = input.audio.bands.bass;
    frameData.bands[2] = input.audio.bands.lowMid;
    frameData.bands[3] = input.audio.bands.mid;
    frameData.bands[4] = input.audio.bands.high;
    frameData.bands[5] = input.audio.bands.air;
    frameData.beat = input.audio.isBeat ? 1 : 0;
    frameData.beatStrength = input.audio.beatStrength;
    frameData.beatPulse = this.beatPulse;
    frameData.masterIntensity = Math.max(0.15, input.masterIntensity);

    this.scenes[this.activeSceneIndex]?.update(frameData);
    if (this.previousSceneIndex !== null) {
      this.scenes[this.previousSceneIndex]?.update(frameData);
    }

    this.render();
  }

  dispose(): void {
    for (const scene of this.scenes) {
      scene.dispose();
    }

    this.renderTargetA.dispose();
    this.renderTargetB.dispose();

    for (const object of this.postScene.children) {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) {
          for (const mat of material) mat.dispose();
        } else {
          material.dispose();
        }
      }
    }

    this.renderer.dispose();
  }

  private render(): void {
    const activeScene = this.scenes[this.activeSceneIndex];
    if (!activeScene) {
      return;
    }

    if (this.previousSceneIndex !== null) {
      const previousScene = this.scenes[this.previousSceneIndex];
      previousScene?.render(this.renderer, this.renderTargetA);
      activeScene.render(this.renderer, this.renderTargetB);

      this.postMaterial.uniforms.u_from.value = this.renderTargetA.texture;
      this.postMaterial.uniforms.u_to.value = this.renderTargetB.texture;
      this.postMaterial.uniforms.u_mix.value = clamp(this.transitionProgress, 0, 1);
    } else {
      activeScene.render(this.renderer, this.renderTargetB);
      this.postMaterial.uniforms.u_from.value = this.renderTargetB.texture;
      this.postMaterial.uniforms.u_to.value = this.renderTargetB.texture;
      this.postMaterial.uniforms.u_mix.value = 1;
    }

    this.postMaterial.uniforms.u_blackout.value = this.blackoutValue;
    this.postMaterial.uniforms.u_audioRMS.value = this.frameData.audioRMS;
    this.postMaterial.uniforms.u_masterIntensity.value = this.frameData.masterIntensity;

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
