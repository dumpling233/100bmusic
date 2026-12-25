/**
 * Zero-dependency, persistent-pool WebGL 3D Sculpted Trophy Engine.
 * Built with the same architecture and craft as packMesh3d.ts:
 * - Watertight closed 3D geometry: chamfered crystal award monolith (front relief + solid beveled
 *   sides + engraved brushed-metal collector backplate), solid 3-tier octagonal metallic-obsidian
 *   pedestal, and twin 3D orbiting vinyl/starlight halo rings with depth-buffered occlusion.
 * - GPU GLSL metallic tier grading (Bronze / Silver / 24K Gold / Prismatic Iridescent / Locked
 *   Smoked Obsidian), luminance-derived Sobel relief normal lighting, 3-point studio speculars,
 *   luxury diagonal shimmer sweep, and Fresnel crystal edge refraction.
 * - Persistent pooled WebGL canvas+renderer slots ('trophy-focus', 'trophy-stage') preventing
 *   context exhaustion and shader recompilation across modal/tab switches.
 */

import { hexToRgb, mat4Model, mat4Perspective, projectLocalPoint } from './packMesh3d'
import {
  trophyArtworkUrl,
  type TrophySculptureKey,
  type TrophyVisualSpec,
} from './trophyVisual'

export { hexToRgb, mat4Model, mat4Perspective, projectLocalPoint }

const VERT_SRC = `
precision highp float;
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec2 aUv;
attribute float aSide; // +1 front, -1 back, 0 rim/pedestal/ring
attribute float aPart; // 0 crystal monolith, 1 stepped pedestal, 2 primary 3D ring, 3 secondary 3D ring

uniform mat4 uProj;
uniform mat4 uModel;
uniform float uTime;
uniform float uRingCount; // 0, 1, or 2

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying float vSide;
varying float vPart;
varying vec3 vLocal;

void main() {
  vec3 pos = aPos;
  vec3 norm = aNorm;

  if (aPart > 1.5) {
    float active = (aPart < 2.5) ? step(0.5, uRingCount) : step(1.5, uRingCount);
    if (active < 0.5) {
      // Collapse inactive rings cleanly to degenerate zero-area points off-axis
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vUv = aUv;
      vNormal = vec3(0.0, 0.0, 1.0);
      vViewPos = vec3(0.0, 0.0, 1.0);
      vSide = aSide;
      vPart = aPart;
      vLocal = pos;
      return;
    }
    // Live 3D orbital precession in local trophy space with true depth occlusion!
    float isSecond = step(2.5, aPart);
    float spin = uTime * (isSecond > 0.5 ? -0.62 : 0.48) + isSecond * 1.4;
    float tiltX = isSecond > 0.5 ? -0.46 : 0.38;
    float tiltZ = isSecond > 0.5 ? 0.42 : -0.28;
    float cs = cos(spin), ss = sin(spin);
    float cx = cos(tiltX), sx = sin(tiltX);
    float cz = cos(tiltZ), sz = sin(tiltZ);

    // Center rings around the upper trophy sculpture heart (y = 0.14)
    vec3 p = pos;
    vec3 n = norm;
    // Spin around local Y
    p = vec3(p.x * cs + p.z * ss, p.y, -p.x * ss + p.z * cs);
    n = vec3(n.x * cs + n.z * ss, n.y, -n.x * ss + n.z * cs);
    // Tilt around X
    p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
    n = vec3(n.x, n.y * cx - n.z * sx, n.y * sx + n.z * cx);
    // Tilt around Z
    p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);
    n = vec3(n.x * cz - n.y * sz, n.x * sz + n.y * cz, n.z);
    p.y += 0.14;
    pos = p;
    norm = n;
  }

  vec4 mvPos = uModel * vec4(pos, 1.0);
  gl_Position = uProj * mvPos;
  vViewPos = -mvPos.xyz;
  vNormal = normalize(mat3(uModel) * norm);
  vUv = aUv;
  vSide = aSide;
  vPart = aPart;
  vLocal = pos;
}
`

const FRAG_SRC = `
precision highp float;

uniform sampler2D uFrontTex;
uniform sampler2D uBackTex;
uniform vec3 uAccent;
uniform float uTier;     // 1 bronze, 2 silver, 3 gold, 4 prismatic
uniform float uWon;      // 1 earned, 0 locked
uniform vec2 uPointer;   // -1..1
uniform float uTime;
uniform float uHolo;
uniform float uFlash;    // 0..1 celebratory / switch glint sweep
uniform float uAlpha;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying float vSide;
varying float vPart;
varying vec3 vLocal;

vec3 rainbow(float t) {
  return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

// Physical 3-stop metallic grading curve on neutral studio platinum luminance
vec3 gradeMetal(float lum, float tier, float won, vec3 accent, float iridPhase) {
  if (won < 0.5) {
    // Smoked gunmetal & matte museum obsidian for un-earned sculptures
    vec3 lo = vec3(0.055, 0.055, 0.095);
    vec3 mid = vec3(0.18, 0.185, 0.27);
    vec3 hi = vec3(0.46, 0.47, 0.59);
    return lum < 0.55
      ? mix(lo, mid, lum / 0.55)
      : mix(mid, hi, (lum - 0.55) / 0.45);
  }
  if (tier < 1.5) {
    // Tier 1: Cast Rose-Bronze / Burnished Copper
    vec3 lo = vec3(0.14, 0.055, 0.035);
    vec3 mid = vec3(0.77, 0.43, 0.25);
    vec3 hi = vec3(1.00, 0.89, 0.77);
    return lum < 0.52
      ? mix(lo, mid, lum / 0.52)
      : mix(mid, hi, (lum - 0.52) / 0.48);
  }
  if (tier < 2.5) {
    // Tier 2: Mirror Sterling Silver / Cryo-Platinum
    vec3 lo = vec3(0.08, 0.12, 0.20);
    vec3 mid = vec3(0.67, 0.79, 0.93);
    vec3 hi = vec3(0.98, 1.00, 1.00);
    return lum < 0.54
      ? mix(lo, mid, lum / 0.54)
      : mix(mid, hi, (lum - 0.54) / 0.46);
  }
  if (tier < 3.5) {
    // Tier 3: 24K Championship Brushed Gold
    vec3 lo = vec3(0.19, 0.10, 0.02);
    vec3 mid = vec3(0.94, 0.67, 0.17);
    vec3 hi = vec3(1.00, 0.96, 0.78);
    return lum < 0.50
      ? mix(lo, mid, lum / 0.50)
      : mix(mid, hi, (lum - 0.50) / 0.50);
  }
  // Tier 4: Prismatic Diamond-Chrome with live iridescent dispersion
  vec3 lo = vec3(0.11, 0.08, 0.22);
  vec3 mid = mix(vec3(0.84, 0.82, 0.98), rainbow(iridPhase), 0.34);
  vec3 hi = mix(vec3(1.00, 0.99, 1.00), rainbow(iridPhase + 0.18), 0.22);
  vec3 base = lum < 0.52
    ? mix(lo, mid, lum / 0.52)
    : mix(mid, hi, (lum - 0.52) / 0.48);
  return mix(base, base * (0.85 + 0.30 * accent), 0.22);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewPos);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 2.4);

  // Studio 3-point museum lighting: interactive key light + warm rim + crisp top catchlight
  vec3 L1 = normalize(vec3(-0.34 + uPointer.x * 0.95 + sin(uTime * 0.7) * 0.16, 0.76 - uPointer.y * 0.72, 1.38));
  vec3 L2 = normalize(vec3(0.82, -0.22, 0.85));
  vec3 L3 = normalize(vec3(-0.56, 0.92, 0.55));

  float iridPhase = ndv * 2.3 + vLocal.x * 0.95 - vLocal.y * 0.65 + uTime * 0.18 + uPointer.x * 0.55;
  vec3 tierTint = gradeMetal(0.76, uTier, uWon, uAccent, iridPhase);
  vec3 holoCol = mix(uAccent, rainbow(iridPhase), uTier > 3.5 ? 0.82 : 0.45);

  // Luxury moving diagonal catchlight sweep + celebratory flash wave
  float sweepPos = mod(uTime * 0.34, 4.2) - 1.6;
  float diag = vLocal.x * 0.8 + vLocal.y * 0.46 - sweepPos;
  float sweepGlint = exp(-diag * diag * 26.0) * (uWon > 0.5 ? 0.34 : 0.12);

  float flashPos = (1.0 - uFlash) * 2.8 - 1.4;
  float flashDiag = vLocal.x * 0.85 - vLocal.y * 0.4 - flashPos;
  float flashGlint = uFlash * exp(-flashDiag * flashDiag * 20.0) * 0.95;

  // --- PART 2 & 3: Real 3D Orbiting Metallic / Prismatic Halo Rings ---
  if (vPart > 1.5) {
    float diff1 = max(dot(N, L1), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H3 = normalize(L3 + V);
    float spec = pow(max(dot(N, H1), 0.0), 32.0) * 0.95 + pow(max(dot(N, H3), 0.0), 18.0) * 0.48;
    vec3 ringBase = uTier > 3.5 ? mix(tierTint, rainbow(iridPhase + vPart * 0.35), 0.52) : mix(tierTint, uAccent, 0.24);
    vec3 lit = ringBase * (0.48 + diff1 * 0.58) + vec3(1.0) * spec * 0.72 + holoCol * fresnel * 0.68;
    gl_FragColor = vec4(lit, 0.92 * uAlpha);
    return;
  }

  // --- PART 1: Solid 3D Stepped Octagonal Obsidian & Metal Pedestal ---
  if (vPart > 0.5) {
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);
    float spec1 = pow(max(dot(N, H1), 0.0), 42.0);
    float spec2 = pow(max(dot(N, H2), 0.0), 18.0);
    float spec3 = pow(max(dot(N, H3), 0.0), 22.0);

    // Metallic collars at top bevel (y > -0.525) & base rim (y < -0.695); brushed dark obsidian waist in between
    float isTrim = max(smoothstep(-0.545, -0.515, vLocal.y), smoothstep(-0.685, -0.71, vLocal.y));
    // Luminous accent light channel inlaid right under the upper metal collar
    float lightChannel = exp(-pow((vLocal.y + 0.558) * 95.0, 2.0)) * (uWon > 0.5 ? 1.0 : 0.25);
    // Subtle horizontal brushed lathe grain
    float grain = 0.96 + 0.04 * sin(vLocal.y * 260.0 + vLocal.x * 18.0);

    vec3 obsidian = vec3(0.085, 0.082, 0.13) * grain;
    vec3 trimMetal = gradeMetal(0.72 * grain, uTier, uWon, uAccent, iridPhase);
    vec3 baseCol = mix(obsidian, trimMetal, isTrim);

    vec3 lit = baseCol * (0.48 + diff1 * 0.55 + diff2 * 0.18);
    lit += mix(vec3(1.0), tierTint, 0.35) * (spec1 * (0.45 + isTrim * 0.55) + spec3 * 0.32 + sweepGlint * 0.45);
    lit += uAccent * spec2 * 0.24;
    lit += mix(tierTint, uAccent, 0.55) * fresnel * (0.28 + isTrim * 0.35);
    lit += mix(uAccent, vec3(1.0), 0.32) * lightChannel * 1.15;
    lit += mix(vec3(1.0), tierTint, 0.3) * flashGlint * 0.5;

    gl_FragColor = vec4(lit, uAlpha);
    return;
  }

  // --- PART 0: Sculpted 3D Beveled Crystal Collector's Award Monolith ---
  if (vUv.x < 0.0) {
    // Solid beveled metallic-crystal side walls (watertight at 90-deg side inspection!)
    float diff1 = max(dot(N, L1), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H3 = normalize(L3 + V);
    float spec = pow(max(dot(N, H1), 0.0), 48.0) * 0.92 + pow(max(dot(N, H3), 0.0), 20.0) * 0.42;
    float spine = exp(-vSide * vSide * 26.0);
    vec3 rimBase = mix(tierTint * 0.72, uAccent, 0.22 + spine * 0.26);
    vec3 lit = rimBase * (0.52 + diff1 * 0.54) + vec3(1.0) * (spec + sweepGlint * 0.6) + holoCol * fresnel * 0.72;
    gl_FragColor = vec4(lit, (0.86 + 0.14 * fresnel) * uAlpha);
    return;
  }

  if (vSide > 0.0) {
    // FRONT FACE: High-detail sculpted 3D trophy artwork with GPU Sobel relief normal lighting!
    vec4 s = texture2D(uFrontTex, vUv);
    float tex = 1.0 / 512.0;
    float lL = dot(texture2D(uFrontTex, vUv + vec2(-tex, 0.0)).rgb, vec3(0.3, 0.59, 0.11));
    float lR = dot(texture2D(uFrontTex, vUv + vec2(tex, 0.0)).rgb, vec3(0.3, 0.59, 0.11));
    float lD = dot(texture2D(uFrontTex, vUv + vec2(0.0, tex)).rgb, vec3(0.3, 0.59, 0.11));
    float lU = dot(texture2D(uFrontTex, vUv + vec2(0.0, -tex)).rgb, vec3(0.3, 0.59, 0.11));

    // Perturb 3D surface normal by sculpture relief slope so moving light glides across grooves & facets
    vec3 reliefN = normalize(N + vec3((lL - lR) * 1.15, (lD - lU) * 1.15, 0.0) * s.a);
    float diff1 = max(dot(reliefN, L1), 0.0);
    float diff2 = max(dot(reliefN, L2), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);
    float ndh1 = max(dot(reliefN, H1), 0.0);
    float ndh2 = max(dot(reliefN, H2), 0.0);
    float ndh3 = max(dot(reliefN, H3), 0.0);

    float lum = dot(s.rgb, vec3(0.299, 0.587, 0.114));
    vec3 statueCol = gradeMetal(lum, uTier, uWon, uAccent, iridPhase);
    // Keep neutral cool diamond sparkle on brightest crystal facets
    float crystalSpark = smoothstep(0.86, 0.99, lum) * s.a;
    statueCol = mix(statueCol, vec3(1.0, 0.995, 1.0), crystalSpark * (uWon > 0.5 ? 0.34 : 0.10));

    float satBand = pow(ndh1, 18.0) * 0.28 + pow(ndh1, 76.0) * 0.56;
    float upperGlint = pow(ndh3, 28.0) * 0.30;
    float rimKick = pow(ndh2, 18.0) * 0.28;
    float reliefFresnel = pow(1.0 - max(dot(reliefN, V), 0.0), 2.5);

    vec3 statueLit = statueCol * (0.76 + diff1 * 0.34 + diff2 * 0.12);
    statueLit += mix(vec3(1.0), tierTint, 0.35) * (satBand + sweepGlint * 0.72 + upperGlint * 0.45) * (uWon > 0.5 ? 0.42 : 0.18);
    statueLit += mix(tierTint, uAccent, 0.55) * rimKick * (uWon > 0.5 ? 0.38 : 0.16);
    statueLit += holoCol * reliefFresnel * (0.18 + uHolo * 0.44);
    statueLit += mix(vec3(1.0), holoCol, 0.42) * flashGlint * 0.75;
    // Soft filmic highlight compression preserves micro-grooves & filigree without white clipping
    statueLit = statueLit / (vec3(1.0) + max(statueLit - vec3(0.82), vec3(0.0)) * 0.65);

    // Perimeter glass bevel border on the crystal monolith (delicate translucent museum prism!)
    float edgeDist = max(abs(vUv.x - 0.5) * 2.0, abs(vUv.y - 0.5) * 2.0);
    float bevelBorder = smoothstep(0.87, 0.985, edgeDist);
    vec3 glassCol = mix(vec3(0.16, 0.14, 0.30), tierTint, 0.38) * (0.52 + diff1 * 0.40)
      + holoCol * (fresnel * 0.78 + bevelBorder * 0.46)
      + vec3(1.0) * (pow(max(dot(N, H1), 0.0), 54.0) * 0.52 + sweepGlint * 0.65 + flashGlint * 0.7);
    float glassAlpha = clamp(0.025 + fresnel * 0.30 + bevelBorder * 0.44 + sweepGlint * 0.12, 0.0, 0.80);

    vec3 finalCol = mix(glassCol, statueLit, s.a);
    float finalAlpha = max(s.a, glassAlpha) * uAlpha;
    gl_FragColor = vec4(finalCol, finalAlpha);
    return;
  }

  // BACK FACE (vSide < 0): Engraved brushed metallic commemorative collector backplate!
  vec4 backSample = texture2D(uBackTex, vUv);
  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);
  vec3 H1 = normalize(L1 + V);
  vec3 H3 = normalize(L3 + V);
  float spec = pow(max(dot(N, H1), 0.0), 36.0) * 0.34 + pow(max(dot(N, H3), 0.0), 22.0) * 0.18;
  vec3 litBack = backSample.rgb * (0.76 + diff1 * 0.30 + diff2 * 0.10);
  litBack += mix(vec3(1.0), tierTint, 0.42) * (spec + sweepGlint * 0.32 + flashGlint * 0.5);
  litBack += holoCol * fresnel * (0.20 + uHolo * 0.36);
  litBack = litBack / (vec3(1.0) + max(litBack - vec3(0.84), vec3(0.0)) * 0.7);
  gl_FragColor = vec4(litBack, backSample.a * uAlpha);
}
`

export type TrophyGeometry = {
  positions: Float32Array<ArrayBuffer>
  normals: Float32Array<ArrayBuffer>
  uvs: Float32Array<ArrayBuffer>
  sides: Float32Array<ArrayBuffer>
  parts: Float32Array<ArrayBuffer>
  indices: Uint16Array<ArrayBuffer>
}

let cachedGeometry: TrophyGeometry | null = null

/**
 * Builds a 100% closed watertight 3D manifold mesh composed of:
 * 0) Chamfered octagonal-arch crystal collector's monolith (front + back + thick beveled side walls)
 * 1) Solid 3-tier 12-sided beveled obsidian-and-metal championship pedestal
 * 2-3) Twin closed 3D torus orbital rings animated in the vertex shader with true depth occlusion
 */
export function buildTrophyGeometry(): TrophyGeometry {
  if (cachedGeometry) return cachedGeometry

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const sides: number[] = []
  const parts: number[] = []
  const indices: number[] = []

  function pushVert(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    side: number,
    part: number,
  ) {
    const len = Math.hypot(nx, ny, nz) || 1
    const idx = positions.length / 3
    positions.push(x, y, z)
    normals.push(nx / len, ny / len, nz / len)
    uvs.push(u, v)
    sides.push(side)
    parts.push(part)
    return idx
  }

  function pushTri(a: number, b: number, c: number) {
    indices.push(a, b, c)
  }

  // Build opaque geometry FIRST (Pedestal -> 3D Orbital Rings) and semi-translucent
  // Crystal Award Monolith LAST so WebGL DEPTH_TEST + BLEND renders the front arc of the
  // orbital rings IN FRONT of the monolith and the back arc cleanly BEHIND/THROUGH clear crystal!

  // --- PART 1: Solid 3-Tier 12-Sided Beveled Octagonal Championship Pedestal (y in [-0.74, -0.50]) ---
  const segs = 12
  // Profile from top cap downward: [y, radiusX, radiusZ]
  const profile: [number, number, number][] = [
    [-0.50, 0.34, 0.22],
    [-0.525, 0.39, 0.25],
    [-0.545, 0.39, 0.25],
    [-0.562, 0.37, 0.235],
    [-0.675, 0.42, 0.27],
    [-0.695, 0.48, 0.305],
    [-0.74, 0.50, 0.32],
  ]
  const ringAngle = (k: number) => ((k + 0.5) / segs) * Math.PI * 2
  const ringPt = (pIdx: number, k: number): [number, number, number] => {
    const [y, rx, rz] = profile[pIdx]
    const a = ringAngle(k % segs)
    return [Math.cos(a) * rx, y, Math.sin(a) * rz]
  }

  // Pedestal top cap (facing +Y -> CCW from +Y is decreasing angle in XZ)
  const topCenter = pushVert(0, profile[0][0], 0, 0, 1, 0, 0.5, 0.5, 0, 1)
  const topRing: number[] = []
  for (let k = 0; k < segs; k++) {
    const [x, y, z] = ringPt(0, k)
    topRing.push(pushVert(x, y, z, 0, 1, 0, 0.5, 0.5, 0, 1))
  }
  for (let k = 0; k < segs; k++) {
    pushTri(topCenter, topRing[(k + 1) % segs], topRing[k])
  }

  // Pedestal faceted stepped bands (outward normal = (b - a) x (d - a))
  for (let p = 0; p < profile.length - 1; p++) {
    for (let k = 0; k < segs; k++) {
      const a = ringPt(p, k)
      const b = ringPt(p, (k + 1) % segs)
      const c = ringPt(p + 1, (k + 1) % segs)
      const d = ringPt(p + 1, k)
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2]
      const vx = d[0] - a[0],
        vy = d[1] - a[1],
        vz = d[2] - a[2]
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      const va = pushVert(a[0], a[1], a[2], nx, ny, nz, 0.5, 0.5, 0, 1)
      const vb = pushVert(b[0], b[1], b[2], nx, ny, nz, 0.5, 0.5, 0, 1)
      const vc = pushVert(c[0], c[1], c[2], nx, ny, nz, 0.5, 0.5, 0, 1)
      const vd = pushVert(d[0], d[1], d[2], nx, ny, nz, 0.5, 0.5, 0, 1)
      pushTri(va, vb, vc)
      pushTri(va, vc, vd)
    }
  }

  // Pedestal bottom cap (facing -Y -> CCW from -Y is increasing angle)
  const lastP = profile.length - 1
  const botCenter = pushVert(0, profile[lastP][0], 0, 0, -1, 0, 0.5, 0.5, 0, 1)
  const botRing: number[] = []
  for (let k = 0; k < segs; k++) {
    const [x, y, z] = ringPt(lastP, k)
    botRing.push(pushVert(x, y, z, 0, -1, 0, 0.5, 0.5, 0, 1))
  }
  for (let k = 0; k < segs; k++) {
    pushTri(botCenter, botRing[k], botRing[(k + 1) % segs])
  }

  // --- PART 2 & 3: Closed Watertight 3D Torus Orbital Rings ---
  function addTorusRing(majorR: number, minorR: number, partId: number) {
    const uSegs = 32
    const vSegs = 8
    const base = positions.length / 3
    for (let i = 0; i < uSegs; i++) {
      const u = (i / uSegs) * Math.PI * 2
      const cu = Math.cos(u),
        su = Math.sin(u)
      for (let j = 0; j < vSegs; j++) {
        const v = (j / vSegs) * Math.PI * 2
        const cv = Math.cos(v),
          sv = Math.sin(v)
        const r = majorR + minorR * cv
        const x = r * cu
        const y = minorR * sv
        const z = r * su
        const nx = cv * cu
        const ny = sv
        const nz = cv * su
        pushVert(x, y, z, nx, ny, nz, i / uSegs, j / vSegs, 0, partId)
      }
    }
    for (let i = 0; i < uSegs; i++) {
      const ni = (i + 1) % uSegs
      for (let j = 0; j < vSegs; j++) {
        const nj = (j + 1) % vSegs
        const v00 = base + i * vSegs + j
        const v10 = base + ni * vSegs + j
        const v11 = base + ni * vSegs + nj
        const v01 = base + i * vSegs + nj
        pushTri(v00, v01, v11)
        pushTri(v00, v11, v10)
      }
    }
  }

  addTorusRing(0.69, 0.015, 2)
  addTorusRing(0.75, 0.013, 3)

  // --- PART 0: Watertight 1:1 Chamfered Octagonal-Arch Crystal Monolith (y in [-0.50, +0.66]) ---
  // Exact 1:1 width/height (1.16 x 1.16) keeps vinyl discs & rings perfectly circular,
  // with sculpture baseline seated flush onto the 3D octagonal pedestal at y = -0.50.
  const minX = -0.58,
    maxX = 0.58,
    minY = -0.50,
    maxY = 0.66
  const contour: [number, number][] = [
    [-0.47, -0.50],
    [0.47, -0.50],
    [0.58, -0.39],
    [0.58, 0.50],
    [0.41, 0.66],
    [-0.41, 0.66],
    [-0.58, 0.50],
    [-0.58, -0.39],
  ]
  const nC = contour.length
  const halfZ = 0.068
  const bulgeZ = 0.092
  const cx0 = 0
  const cy0 = (minY + maxY) * 0.5

  // Map artwork bottom baseline (486/512 = 0.949) flush to y = minY (-0.50)
  const uvFront = (x: number, y: number): [number, number] => [
    (x - minX) / (maxX - minX),
    0.949 * (1 - (y - minY) / (maxY - minY)),
  ]
  const uvBack = (x: number, y: number): [number, number] => [
    1 - (x - minX) / (maxX - minX),
    1 - (y - minY) / (maxY - minY),
  ]

  // Front cap (fan from center with gentle convex lens normal)
  const frontCenter = pushVert(cx0, cy0, bulgeZ, 0, 0, 1, 0.5, 0.949 * 0.5, 1, 0)
  const frontRing: number[] = []
  for (let i = 0; i < nC; i++) {
    const [x, y] = contour[i]
    const [u, v] = uvFront(x, y)
    frontRing.push(pushVert(x, y, halfZ, x * 0.16, (y - cy0) * 0.14, 1, u, v, 1, 0))
  }
  for (let i = 0; i < nC; i++) {
    pushTri(frontCenter, frontRing[i], frontRing[(i + 1) % nC])
  }

  // Back cap (CW from +Z -> CCW from -Z, mirrored U so text reads left-to-right when spun 180deg!)
  const backCenter = pushVert(cx0, cy0, -bulgeZ, 0, 0, -1, 0.5, 0.5, -1, 0)
  const backRing: number[] = []
  for (let i = 0; i < nC; i++) {
    const [x, y] = contour[i]
    const [u, v] = uvBack(x, y)
    backRing.push(pushVert(x, y, -halfZ, x * 0.16, (y - cy0) * 0.14, -1, u, v, -1, 0))
  }
  for (let i = 0; i < nC; i++) {
    pushTri(backCenter, backRing[(i + 1) % nC], backRing[i])
  }

  // Thick solid beveled side walls joining frontRing and backRing cleanly (vUv.x = -1 -> metallic side shader)
  for (let i = 0; i < nC; i++) {
    const [x0, y0] = contour[i]
    const [x1, y1] = contour[(i + 1) % nC]
    const ex = x1 - x0
    const ey = y1 - y0
    const nx = ey
    const ny = -ex
    const f0 = pushVert(x0, y0, halfZ, nx, ny, 0, -1, 0, 1, 0)
    const f1 = pushVert(x1, y1, halfZ, nx, ny, 0, -1, 0, 1, 0)
    const b1 = pushVert(x1, y1, -halfZ, nx, ny, 0, -1, 0, -1, 0)
    const b0 = pushVert(x0, y0, -halfZ, nx, ny, 0, -1, 0, -1, 0)
    pushTri(f0, b0, b1)
    pushTri(f0, b1, f1)
  }

  cachedGeometry = {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    sides: new Float32Array(sides),
    parts: new Float32Array(parts),
    indices: new Uint16Array(indices),
  }
  return cachedGeometry
}

// --- Shared Trophy Sculpture Artwork Loader & Cache ---
const artworkCache = new Map<TrophySculptureKey, HTMLImageElement>()
const artworkPromises = new Map<TrophySculptureKey, Promise<HTMLImageElement | null>>()

export function getLoadedTrophyArtwork(key: TrophySculptureKey): HTMLImageElement | null {
  return artworkCache.get(key) ?? null
}

export function loadTrophyArtwork(key: TrophySculptureKey): Promise<HTMLImageElement | null> {
  const existing = artworkCache.get(key)
  if (existing) return Promise.resolve(existing)
  let pending = artworkPromises.get(key)
  if (!pending) {
    pending = new Promise<HTMLImageElement | null>((resolve) => {
      if (typeof Image === 'undefined') {
        resolve(null)
        return
      }
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => {
        artworkCache.set(key, img)
        resolve(img)
      }
      img.onerror = () => {
        artworkPromises.delete(key)
        resolve(null)
      }
      img.src = trophyArtworkUrl(key)
    })
    artworkPromises.set(key, pending)
  }
  return pending
}

// --- Procedural Engraved Brushed-Metal Collector Backplate Generator ---
const backPlateCache = new Map<string, HTMLCanvasElement>()

function getTrophyBackCanvas(spec: TrophyVisualSpec): HTMLCanvasElement {
  const cacheKey = `${spec.id}:${spec.won ? 1 : 0}:${spec.tier}`
  const hit = backPlateCache.get(cacheKey)
  if (hit) return hit

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  // Metallic background gradient aligned with trophy tier
  const palettes: Record<number, [string, string, string]> = {
    1: ['#341b11', '#6b3b24', '#26120c'],
    2: ['#162133', '#3d5370', '#121a2a'],
    3: ['#302009', '#7d5617', '#241606'],
    4: ['#1e1638', '#4a3578', '#151029'],
  }
  const [c0, c1, c2] = spec.won ? palettes[spec.tier] : ['#11101d', '#222136', '#0d0c18']
  const bg = ctx.createLinearGradient(0, 0, 512, 512)
  bg.addColorStop(0, c0)
  bg.addColorStop(0.5, c1)
  bg.addColorStop(1, c2)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 512)

  // Subtle concentric vinyl lathe grooves
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)'
  ctx.lineWidth = 1.2
  for (let r = 42; r <= 230; r += 9) {
    ctx.beginPath()
    ctx.arc(256, 236, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Fine horizontal brushed-metal texture lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)'
  for (let y = 0; y < 512; y += 3) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(512, y)
    ctx.stroke()
  }

  // Ornate chamfered octagonal inner frame
  const ink = spec.won ? spec.metalColor : '#9490b3'
  ctx.strokeStyle = ink
  ctx.globalAlpha = 0.72
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(82, 42)
  ctx.lineTo(430, 42)
  ctx.lineTo(470, 82)
  ctx.lineTo(470, 430)
  ctx.lineTo(430, 470)
  ctx.lineTo(82, 470)
  ctx.lineTo(42, 430)
  ctx.lineTo(42, 82)
  ctx.closePath()
  ctx.stroke()

  ctx.globalAlpha = 0.34
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(92, 56)
  ctx.lineTo(420, 56)
  ctx.lineTo(456, 92)
  ctx.lineTo(456, 420)
  ctx.lineTo(420, 456)
  ctx.lineTo(92, 456)
  ctx.lineTo(56, 420)
  ctx.lineTo(56, 92)
  ctx.closePath()
  ctx.stroke()

  // Top 100B MUSIC collector crest
  ctx.globalAlpha = 0.92
  ctx.fillStyle = ink
  ctx.textAlign = 'center'
  ctx.font = '800 22px "Space Grotesk", sans-serif'
  ctx.fillText('100B MUSIC', 256, 108)
  ctx.globalAlpha = 0.62
  ctx.font = '600 13px "Space Grotesk", sans-serif'
  ctx.fillText('COLLECTOR TROPHY EDITION', 256, 130)

  // Engraved tier diamonds
  ctx.globalAlpha = 0.95
  ctx.fillStyle = spec.won ? spec.metalColor : '#7a7699'
  const count = spec.tier
  for (let i = 0; i < count; i++) {
    const dx = 256 + (i - (count - 1) / 2) * 26
    const dy = 166
    ctx.beginPath()
    ctx.moveTo(dx, dy - 9)
    ctx.lineTo(dx + 7, dy)
    ctx.lineTo(dx, dy + 9)
    ctx.lineTo(dx - 7, dy)
    ctx.closePath()
    ctx.fill()
  }

  // Engraved trophy Chinese title
  ctx.fillStyle = spec.won ? '#fffdf8' : '#c6c3dc'
  ctx.font = '700 40px "Space Grotesk", "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.fillText(spec.title, 256, 258, 370)

  // Category & Tier medal label
  ctx.fillStyle = ink
  ctx.globalAlpha = 0.88
  ctx.font = '600 20px "Space Grotesk", "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.fillText(`${spec.category} · ${spec.medalName}奖杯`, 256, 304)

  // Milestone note
  if (spec.note) {
    ctx.fillStyle = 'rgba(235, 230, 252, 0.78)'
    ctx.font = '500 17px "Space Grotesk", "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(spec.note, 256, 350, 368)
  }

  // Bottom horizontal hairline + serial stamp
  ctx.strokeStyle = ink
  ctx.globalAlpha = 0.38
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(136, 388)
  ctx.lineTo(376, 388)
  ctx.stroke()

  ctx.globalAlpha = 0.9
  ctx.fillStyle = ink
  ctx.font = '700 18px "Space Grotesk", monospace'
  ctx.fillText(`${spec.medalCode}  ·  ${spec.serial}`, 256, 424)

  if (backPlateCache.size >= 24) {
    const oldest = backPlateCache.keys().next().value
    if (oldest) backPlateCache.delete(oldest)
  }
  backPlateCache.set(cacheKey, canvas)
  return canvas
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)
  if (!sh) throw new Error('WebGL createShader failed')
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(sh) || 'shader compile error'
    gl.deleteShader(sh)
    throw new Error(msg)
  }
  return sh
}

export class TrophyWebGLRenderer {
  readonly gl: WebGLRenderingContext
  private program: WebGLProgram
  private posBuf: WebGLBuffer
  private normBuf: WebGLBuffer
  private uvBuf: WebGLBuffer
  private sideBuf: WebGLBuffer
  private partBuf: WebGLBuffer
  private idxBuf: WebGLBuffer
  private indexCount: number
  private frontTex: WebGLTexture
  private backTex: WebGLTexture
  private uploadedFront: HTMLImageElement | null = null
  private uploadedBackKey = ''
  private loc: Record<string, WebGLUniformLocation | null>
  private aPos: number
  private aNorm: number
  private aUv: number
  private aSide: number
  private aPart: number

  constructor(canvas: HTMLCanvasElement) {
    const gl =
      (canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        powerPreference: 'high-performance',
      }) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null)
    if (!gl) throw new Error('WebGL unavailable')
    this.gl = gl

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
    const prog = gl.createProgram()!
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'program link error')
    }
    this.program = prog

    const geom = buildTrophyGeometry()
    this.indexCount = geom.indices.length

    const makeBuf = (target: number, data: BufferSource) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(target, b)
      gl.bufferData(target, data, gl.STATIC_DRAW)
      return b
    }
    this.posBuf = makeBuf(gl.ARRAY_BUFFER, geom.positions)
    this.normBuf = makeBuf(gl.ARRAY_BUFFER, geom.normals)
    this.uvBuf = makeBuf(gl.ARRAY_BUFFER, geom.uvs)
    this.sideBuf = makeBuf(gl.ARRAY_BUFFER, geom.sides)
    this.partBuf = makeBuf(gl.ARRAY_BUFFER, geom.parts)
    this.idxBuf = makeBuf(gl.ELEMENT_ARRAY_BUFFER, geom.indices)

    this.aPos = gl.getAttribLocation(prog, 'aPos')
    this.aNorm = gl.getAttribLocation(prog, 'aNorm')
    this.aUv = gl.getAttribLocation(prog, 'aUv')
    this.aSide = gl.getAttribLocation(prog, 'aSide')
    this.aPart = gl.getAttribLocation(prog, 'aPart')

    this.loc = {
      uProj: gl.getUniformLocation(prog, 'uProj'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uFrontTex: gl.getUniformLocation(prog, 'uFrontTex'),
      uBackTex: gl.getUniformLocation(prog, 'uBackTex'),
      uAccent: gl.getUniformLocation(prog, 'uAccent'),
      uTier: gl.getUniformLocation(prog, 'uTier'),
      uWon: gl.getUniformLocation(prog, 'uWon'),
      uPointer: gl.getUniformLocation(prog, 'uPointer'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uHolo: gl.getUniformLocation(prog, 'uHolo'),
      uFlash: gl.getUniformLocation(prog, 'uFlash'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
      uRingCount: gl.getUniformLocation(prog, 'uRingCount'),
    }

    this.frontTex = this.createPlaceholderTex(new Uint8Array([0, 0, 0, 0]))
    this.backTex = this.createPlaceholderTex(new Uint8Array([32, 26, 54, 255]))
  }

  private createPlaceholderTex(px: Uint8Array): WebGLTexture {
    const gl = this.gl
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px)
    return tex
  }

  isContextLost() {
    return this.gl.isContextLost()
  }

  syncArtwork(img: HTMLImageElement | null) {
    if (!img || this.uploadedFront === img) return
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    this.uploadedFront = img
  }

  syncBackplate(spec: TrophyVisualSpec) {
    const key = `${spec.id}:${spec.won ? 1 : 0}:${spec.tier}`
    if (this.uploadedBackKey === key) return
    const gl = this.gl
    const canvas = getTrophyBackCanvas(spec)
    gl.bindTexture(gl.TEXTURE_2D, this.backTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.generateMipmap(gl.TEXTURE_2D)
    this.uploadedBackKey = key
  }

  beginFrame(width: number, height: number) {
    const gl = this.gl
    if (gl.canvas.width !== width || gl.canvas.height !== height) {
      gl.canvas.width = width
      gl.canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.CULL_FACE)
    gl.cullFace(gl.BACK)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.useProgram(this.program)

    const bind = (loc: number, buf: WebGLBuffer, size: number) => {
      if (loc < 0) return
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
    }
    bind(this.aPos, this.posBuf, 3)
    bind(this.aNorm, this.normBuf, 3)
    bind(this.aUv, this.uvBuf, 2)
    bind(this.aSide, this.sideBuf, 1)
    bind(this.aPart, this.partBuf, 1)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf)
  }

  drawTrophy(params: {
    proj: Float32Array
    model: Float32Array
    spec: TrophyVisualSpec
    artwork: HTMLImageElement | null
    pointerX: number
    pointerY: number
    time: number
    flash?: number
    alpha?: number
  }) {
    const gl = this.gl
    this.syncArtwork(params.artwork)
    this.syncBackplate(params.spec)
    const [r, g, b] = hexToRgb(params.spec.accentHex)
    const ringCount = params.spec.won ? (params.spec.tier === 4 ? 2 : params.spec.tier >= 2 ? 1 : 0) : 0

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    gl.uniform1i(this.loc.uFrontTex, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.backTex)
    gl.uniform1i(this.loc.uBackTex, 1)

    gl.uniformMatrix4fv(this.loc.uProj, false, params.proj)
    gl.uniformMatrix4fv(this.loc.uModel, false, params.model)
    gl.uniform3f(this.loc.uAccent, r, g, b)
    gl.uniform1f(this.loc.uTier, params.spec.tier)
    gl.uniform1f(this.loc.uWon, params.spec.won ? 1 : 0)
    gl.uniform2f(this.loc.uPointer, params.pointerX, params.pointerY)
    gl.uniform1f(this.loc.uTime, params.time)
    gl.uniform1f(this.loc.uHolo, params.spec.holo)
    gl.uniform1f(this.loc.uFlash, params.flash ?? 0)
    gl.uniform1f(this.loc.uAlpha, params.alpha ?? 1)
    gl.uniform1f(this.loc.uRingCount, ringCount)

    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0)
  }

  dispose() {
    const gl = this.gl
    gl.deleteTexture(this.frontTex)
    gl.deleteTexture(this.backTex)
    gl.deleteBuffer(this.posBuf)
    gl.deleteBuffer(this.normBuf)
    gl.deleteBuffer(this.uvBuf)
    gl.deleteBuffer(this.sideBuf)
    gl.deleteBuffer(this.partBuf)
    gl.deleteBuffer(this.idxBuf)
    gl.deleteProgram(this.program)
  }
}

export type TrophyPoolSlot = 'trophy-focus' | 'trophy-stage'
type PooledEntry = { canvas: HTMLCanvasElement; renderer: TrophyWebGLRenderer }
const trophyPool = new Map<TrophyPoolSlot, PooledEntry>()

export function acquireTrophyRenderer(slot: TrophyPoolSlot, className: string): PooledEntry {
  const existing = trophyPool.get(slot)
  if (existing && !existing.renderer.isContextLost()) {
    existing.canvas.className = className
    return existing
  }
  if (existing) {
    try {
      existing.renderer.dispose()
    } catch {
      /* already lost */
    }
    trophyPool.delete(slot)
  }
  const canvas = document.createElement('canvas')
  canvas.className = className
  canvas.setAttribute('aria-hidden', 'true')
  const renderer = new TrophyWebGLRenderer(canvas)
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault()
    trophyPool.delete(slot)
  })
  const entry = { canvas, renderer }
  trophyPool.set(slot, entry)
  return entry
}

export function releaseTrophyRenderer(slot: TrophyPoolSlot) {
  const existing = trophyPool.get(slot)
  if (existing?.canvas.parentNode) {
    existing.canvas.parentNode.removeChild(existing.canvas)
  }
}
