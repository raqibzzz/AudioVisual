precision highp float;

varying vec2 v_uv;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform vec2 u_mouseVel;
uniform float u_audioRMS;
uniform float u_bands[6];
uniform float u_beat;
uniform float u_beatStrength;
uniform float u_beatPulse;
uniform float u_masterIntensity;
uniform float u_cursorDown;
uniform float u_cursorInfluence;

float hash(vec2 p) {
  p = fract(p * vec2(234.35, 175.71));
  p += dot(p, p + 34.45);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);

  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));

  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.52;
  float freq = 1.0;
  for (int i = 0; i < 5; i++) {
    value += amp * noise(p * freq);
    freq *= 2.03;
    amp *= 0.52;
  }
  return value;
}

mat2 rotate2d(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

void main() {
  float intensity = clamp(u_masterIntensity, 0.15, 3.0);
  float cursor = abs(u_cursorInfluence);
  float cursorSign = sign(u_cursorInfluence == 0.0 ? 1.0 : u_cursorInfluence);

  vec2 uv = v_uv * 2.0 - 1.0;
  uv.x *= u_resolution.x / max(u_resolution.y, 1.0);

  vec2 mouse = u_mouse * 2.0 - 1.0;
  mouse.x *= u_resolution.x / max(u_resolution.y, 1.0);

  float sub = u_bands[0];
  float bass = u_bands[1];
  float lowMid = u_bands[2];
  float mid = u_bands[3];
  float high = u_bands[4];

  vec2 d = uv - mouse;
  float r = length(d) + 1e-4;

  float pull = (0.18 + 1.05 * u_cursorDown) * cursor / (0.18 + r * 2.1);
  float spin = pull * cursorSign + (u_mouseVel.x - u_mouseVel.y) * 1.25 * cursor;
  vec2 p = rotate2d(spin) * d + mouse;

  float speed = 0.18 + bass * 0.9 * intensity;
  float t = u_time * speed;

  float warpA = fbm(p * (2.0 + mid * 2.8 * intensity) + vec2(t, -t));
  float warpB = fbm((p + vec2(3.1, -1.6)) * (4.0 + high * 3.6 * intensity) - vec2(t * 1.32, t * 0.82));

  vec2 q = p;
  q += vec2(warpA - 0.5, warpB - 0.5) * (0.32 + bass * 0.55 + u_beatPulse * 0.7) * intensity;

  float layers = fbm(q * (3.2 + lowMid * 2.0) + vec2(-t * 0.42, t * 0.6));
  float ribs = abs(sin((q.x + q.y * 0.7) * (7.5 + mid * 6.0) + t * (2.6 + high * 1.6)));

  float beatHit = u_beatPulse * 1.1 + u_beatStrength * 0.9 + u_beat * 0.2;
  float energy = layers * 0.8 + ribs * 0.45 + u_audioRMS * 1.0 + beatHit;
  float glow = smoothstep(0.45, 1.35, energy);

  vec3 dark = vec3(0.014, 0.022, 0.038);
  vec3 ocean = vec3(0.04, 0.66, 0.96);
  vec3 ember = vec3(1.0, 0.40, 0.11);

  float paletteMix = clamp(mid * 0.62 + beatHit * 0.78 + cursor * 0.2, 0.0, 1.0);
  vec3 neon = mix(ocean, ember, paletteMix);
  vec3 color = dark + neon * glow * (0.7 + intensity * 0.95);

  float core = exp(-r * (2.8 - bass * 1.7));
  color += vec3(0.14, 0.25, 0.33) * core * cursor * (0.35 + 0.85 * u_cursorDown);

  float ring = smoothstep(0.22 + bass * 0.24, 0.02, abs(r - (0.12 + sub * 0.4)));
  color += ring * vec3(0.32, 0.54, 0.78) * (0.2 + beatHit * 0.45);

  float vignette = smoothstep(2.3, 0.22, length(uv));
  color *= vignette;

  color = pow(max(color, vec3(0.0)), vec3(0.92));
  gl_FragColor = vec4(color, 1.0);
}
