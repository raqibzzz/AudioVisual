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

  vec2 center = u_mouse * 2.0 - 1.0;
  center.x *= u_resolution.x / max(u_resolution.y, 1.0);

  float sub = u_bands[0];
  float bass = u_bands[1];
  float lowMid = u_bands[2];
  float mid = u_bands[3];
  float high = u_bands[4];
  float air = u_bands[5];

  float beatHit = u_beatPulse * 1.1 + u_beatStrength * 0.9 + u_beat * 0.2;

  vec2 p = uv - center * (0.55 + 0.35 * cursor);
  p *= rotate2d((u_time * (0.22 + mid * 0.72) + u_mouseVel.x * 1.8 * cursor) * cursorSign);

  float dist = length(p) + 1e-4;
  float angle = atan(p.y, p.x);

  float zoom = beatHit * 0.46 + bass * 0.24;
  float radial = 1.0 / (dist + 0.12 + zoom);

  float segments = floor(6.0 + high * 7.0 + intensity * 3.0 + cursor * 3.0 + u_cursorDown * 2.0);
  float kalei = abs(fract((angle / 6.2831853) * segments + u_time * (0.08 + mid * 0.12) * cursorSign) - 0.5);

  float rings = sin(radial * (9.0 + bass * 8.0 + intensity * 4.0) - u_time * (2.2 + lowMid * 2.8));
  float spokes = sin(kalei * (26.0 + air * 30.0) + u_time * (1.6 + high * 2.5));
  float checker = sin((kalei + radial * 0.1) * 20.0 - u_time * 0.7);

  float mask = smoothstep(-0.52, 0.92, rings + spokes * 0.45 + checker * 0.25 + u_audioRMS * 1.05 + beatHit * 1.2);

  vec3 bg = vec3(0.012, 0.013, 0.032);
  vec3 cyan = vec3(0.0, 0.78, 0.98);
  vec3 amber = vec3(1.0, 0.47, 0.12);

  float hueMix = clamp(mid * 0.55 + beatHit * 0.85 + cursor * 0.22, 0.0, 1.0);
  vec3 hue = mix(cyan, amber, hueMix);

  vec3 color = mix(bg, hue, mask);

  float core = smoothstep(0.34 + sub * 0.2, 0.0, dist);
  color += core * vec3(0.15, 0.26, 0.46) * (0.25 + beatHit * 0.4 + cursor * 0.3);

  float fringe = smoothstep(0.18, 0.0, abs(kalei - 0.24)) * (0.25 + air * 0.5 + beatHit * 0.45);
  color += fringe * vec3(0.1, 0.22, 0.4);

  color *= 0.88 + intensity * 0.82;
  float vignette = smoothstep(1.95, 0.16, dist);
  color *= vignette;

  color = pow(max(color, vec3(0.0)), vec3(0.9));
  gl_FragColor = vec4(color, 1.0);
}
