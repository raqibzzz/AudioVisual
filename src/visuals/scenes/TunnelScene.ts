import * as THREE from 'three';
import commonVert from '../shaders/common.vert?raw';
import tunnelFrag from '../shaders/tunnel.frag?raw';
import { SceneFrameData, VisualScene } from '../SceneTypes';

export class TunnelScene implements VisualScene {
  readonly id = 'tunnel';
  readonly name = 'Tunnel / Kaleidoscope';

  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: commonVert,
      fragmentShader: tunnelFrag,
      uniforms: {
        u_time: { value: 0 },
        u_resolution: { value: new THREE.Vector2(1, 1) },
        u_mouse: { value: new THREE.Vector2(0.5, 0.5) },
        u_mouseVel: { value: new THREE.Vector2(0, 0) },
        u_audioRMS: { value: 0 },
        u_bands: { value: [0, 0, 0, 0, 0, 0] },
        u_beat: { value: 0 },
        u_beatStrength: { value: 0 },
        u_beatPulse: { value: 0 },
        u_masterIntensity: { value: 1 },
        u_cursorDown: { value: 0 },
        u_cursorInfluence: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.mesh);
  }

  init(_renderer: THREE.WebGLRenderer): void {
    // no-op
  }

  resize(width: number, height: number): void {
    this.material.uniforms.u_resolution.value.set(width, height);
  }

  update(frame: SceneFrameData): void {
    this.material.uniforms.u_time.value = frame.time;
    this.material.uniforms.u_mouse.value.copy(frame.mouse);
    this.material.uniforms.u_mouseVel.value.copy(frame.mouseVel);
    this.material.uniforms.u_audioRMS.value = frame.audioRMS;
    this.material.uniforms.u_bands.value = frame.bands;
    this.material.uniforms.u_beat.value = frame.beat;
    this.material.uniforms.u_beatStrength.value = frame.beatStrength;
    this.material.uniforms.u_beatPulse.value = frame.beatPulse;
    this.material.uniforms.u_masterIntensity.value = frame.masterIntensity;
    this.material.uniforms.u_cursorDown.value = frame.cursorDown;
    this.material.uniforms.u_cursorInfluence.value = frame.cursorInfluence;
  }

  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  reset(): void {
    this.material.uniforms.u_time.value = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
