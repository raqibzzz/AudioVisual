import * as THREE from 'three';
import { clamp } from '../../utils/math';
import { SceneFrameData, VisualScene } from '../SceneTypes';

const PARTICLE_VERTEX = `
attribute float a_seed;

uniform float u_time;
uniform float u_audioRMS;
uniform float u_beatPulse;
uniform float u_intensity;
uniform float u_sizeScale;

varying float v_energy;
varying float v_seed;

void main() {
  float intensity = clamp(u_intensity, 0.15, 3.0);
  vec3 p = position;

  float orbit = sin(u_time * (0.6 + intensity * 0.18) + a_seed * 19.0) * (0.04 + u_audioRMS * 0.08);
  p.xy += vec2(cos(a_seed * 34.0), sin(a_seed * 16.0)) * orbit;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float depth = max(0.22, -mvPosition.z);

  float pulse = 1.0 + u_beatPulse * (1.4 + intensity * 0.8);
  float baseSize = (0.8 + a_seed * 1.2) * u_sizeScale * (0.72 + intensity * 0.7);
  gl_PointSize = baseSize * pulse * (1.0 + u_audioRMS * 1.8) / depth;

  gl_Position = projectionMatrix * mvPosition;
  v_energy = clamp(u_audioRMS * 0.75 + u_beatPulse * 0.95 + a_seed * 0.3, 0.0, 1.0);
  v_seed = a_seed;
}
`;

const PARTICLE_FRAGMENT = `
precision highp float;

varying float v_energy;
varying float v_seed;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float radius = dot(p, p);
  if (radius > 1.0) {
    discard;
  }

  float glow = smoothstep(1.0, 0.0, radius);
  float core = smoothstep(0.22, 0.0, radius);

  vec3 cold = vec3(0.08, 0.72, 0.98);
  vec3 warm = vec3(1.0, 0.5, 0.14);
  vec3 tint = vec3(0.8 + v_seed * 0.5, 0.85, 1.0 - v_seed * 0.3);

  vec3 color = mix(cold, warm, v_energy) * tint;
  color += vec3(0.6, 0.7, 0.9) * core * 0.35;

  float alpha = glow * (0.48 + v_energy * 0.65);
  gl_FragColor = vec4(color, alpha);
}
`;

export class ParticleFieldScene implements VisualScene {
  readonly id = 'particle-field';
  readonly name = 'Particle Field';

  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);

  private readonly particleCount = 2800;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  private readonly positions = new Float32Array(this.particleCount * 3);
  private readonly velocities = new Float32Array(this.particleCount * 3);
  private readonly seeds = new Float32Array(this.particleCount);

  private boundsX = 1.4;
  private boundsY = 1.3;

  constructor() {
    this.camera.position.set(0, 0, 3.2);

    this.material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      uniforms: {
        u_time: { value: 0 },
        u_audioRMS: { value: 0 },
        u_beatPulse: { value: 0 },
        u_intensity: { value: 1 },
        u_sizeScale: { value: 4.5 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });

    this.seedParticles();

    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('a_seed', new THREE.BufferAttribute(this.seeds, 1));

    this.points = new THREE.Points(this.geometry, this.material);
    this.scene.add(this.points);

    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 5),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#04060d'),
        transparent: true,
        opacity: 0.84,
      }),
    );
    haze.position.z = -2;
    this.scene.add(haze);
  }

  init(_renderer: THREE.WebGLRenderer): void {
    // no-op
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();

    this.boundsX = this.camera.aspect * 1.35;
    this.boundsY = 1.35;
  }

  update(frame: SceneFrameData): void {
    this.material.uniforms.u_time.value = frame.time;
    this.material.uniforms.u_audioRMS.value = frame.audioRMS;
    this.material.uniforms.u_beatPulse.value = frame.beatPulse;

    const intensity = clamp(frame.masterIntensity, 0.15, 3.0);
    this.material.uniforms.u_intensity.value = intensity;

    const bass = frame.bands[1];
    const high = frame.bands[4];
    const beatBurst = frame.beatPulse * (0.5 + intensity * 0.85);

    this.material.uniforms.u_sizeScale.value = 2.8 + intensity * 4.2 + bass * 6.2 + beatBurst * 2.6;

    const cursor = Math.abs(frame.cursorInfluence);
    const sign = Math.sign(frame.cursorInfluence || 1);

    const mouseX = (frame.mouse.x * 2 - 1) * this.boundsX * 0.92;
    const mouseY = (1 - frame.mouse.y * 2) * this.boundsY * 0.92;

    const dt = Math.min(frame.dt, 0.05);
    const baseMotion =
      (0.75 + bass * 4.0 + frame.audioRMS * 1.8 + beatBurst * 0.4) * (0.55 + intensity * 0.95);
    const dragBoost = frame.cursorDown > 0.5 ? 2.5 : 1;

    for (let i = 0; i < this.particleCount; i += 1) {
      const index = i * 3;
      const px = this.positions[index + 0];
      const py = this.positions[index + 1];

      let vx = this.velocities[index + 0];
      let vy = this.velocities[index + 1];

      const dx = mouseX - px;
      const dy = mouseY - py;
      const distSq = dx * dx + dy * dy + 0.05;

      const magnetStrength = sign * cursor * dragBoost * (0.42 + intensity * 0.9);
      vx += (dx / distSq) * magnetStrength * dt * 6.2;
      vy += (dy / distSq) * magnetStrength * dt * 6.2;

      const vortex = cursor * (0.09 + intensity * 0.15);
      vx += -dy * vortex * dt;
      vy += dx * vortex * dt;

      const seed = this.seeds[i];
      vx += Math.sin(frame.time * 0.55 + seed * 20.0) * dt * (0.09 + high * 0.24 + intensity * 0.05);
      vy += Math.cos(frame.time * 0.49 + seed * 16.0) * dt * (0.09 + high * 0.24 + intensity * 0.05);

      if (beatBurst > 0.02) {
        const outX = px + 1e-4;
        const outY = py + 1e-4;
        const outLen = Math.hypot(outX, outY) + 1e-5;
        const burst = beatBurst * (0.45 + seed * 1.05);
        vx += (outX / outLen) * burst;
        vy += (outY / outLen) * burst;
      }

      const damping = clamp(0.992 - bass * 0.02 - beatBurst * 0.012, 0.9, 0.995);
      vx *= damping;
      vy *= damping;

      let nextX = px + vx * dt * baseMotion;
      let nextY = py + vy * dt * baseMotion;

      if (nextX > this.boundsX) nextX = -this.boundsX;
      if (nextX < -this.boundsX) nextX = this.boundsX;
      if (nextY > this.boundsY) nextY = -this.boundsY;
      if (nextY < -this.boundsY) nextY = this.boundsY;

      this.positions[index + 0] = nextX;
      this.positions[index + 1] = nextY;
      this.positions[index + 2] = Math.sin(seed * 10.0 + frame.time * (0.35 + intensity * 0.08)) * 0.2;

      this.velocities[index + 0] = vx;
      this.velocities[index + 1] = vy;
    }

    const positionAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    positionAttr.needsUpdate = true;
  }

  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  reset(): void {
    this.seedParticles();
    const positionAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    positionAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();

    for (const object of this.scene.children) {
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
  }

  private seedParticles(): void {
    for (let i = 0; i < this.particleCount; i += 1) {
      const index = i * 3;
      const radius = Math.sqrt(Math.random()) * 1.24;
      const angle = Math.random() * Math.PI * 2;

      this.positions[index + 0] = Math.cos(angle) * radius;
      this.positions[index + 1] = Math.sin(angle) * radius;
      this.positions[index + 2] = (Math.random() * 2 - 1) * 0.25;

      this.velocities[index + 0] = (Math.random() * 2 - 1) * 0.08;
      this.velocities[index + 1] = (Math.random() * 2 - 1) * 0.08;
      this.velocities[index + 2] = 0;

      this.seeds[i] = Math.random();
    }
  }
}
