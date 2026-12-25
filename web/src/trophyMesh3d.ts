/**
 * Zero-dependency, persistent-pool WebGL 3D Freestanding Volumetric Sculpted Trophy Engine.
 * - Renders ONLY the exact sculpted 3D trophy silhouette directly in 3D space (ZERO glass slab,
 *   ZERO duplicate pedestal): subtle convex-domed front & back sculpted faces + tightly spaced
 *   XY & YZ volumetric extrusion slices that discard transparent pixels cleanly so the solid
 *   metallic thickness of every horn, vinyl disc, microphone, harp, laurel vault, and sculpted
 *   pedestal gleams seamlessly at every angle (0° -> 35° -> 88°/90° -> 180°).
 * - Exact W3C CSS-filter-equivalent 4-tier GPU metallic grading (Bronze / Silver / 24K Gold /
 *   Prismatic Iridescent / Locked Smoked Obsidian) for 1:1 visual parity with shelf TrophyArt.
 * - Back face renders the sculpted solid metallic back with a silhouette-clipped collector
 *   engraving (100B MUSIC, title, serial NO. XX / 64) inlaid strictly onto the solid metal.
 * - Delicate optional 3D orbiting metallic torus rings with true depth occlusion for earned
 *   Tier 3 Gold (1 ring) and Tier 4 Prismatic (2 rings) trophies.
 * - WebGL 1 NPOT-safe LINEAR + CLAMP_TO_EDGE filtering works natively on both 512x512 and
 *   768x768 WebP assets without mipmap blackouts, and preserves highp precision across ANGLE.
 */

import { hexToRgb, mat4Model, mat4Perspective, projectLocalPoint } from './packMesh3d'
import {
  trophyArtworkUrl,
  type TrophySculptureKey,
  type TrophyVisualSpec,
} from './trophyVisual'

export { hexToRgb, mat4Model, mat4Perspective, projectLocalPoint }

export const TROPHY_HALF_SIZE = 0.6
export const TROPHY_HALF_DEPTH = 0.072
export const TROPHY_XY_SLICES = 40
export const TROPHY_YZ_SLICES = 64

const VERT_SRC = `
precision highp float;
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec2 aUv;
attribute float aSide; // +1 front cap, -1 back cap, 0 volumetric extrusion slices & 3D rings
attribute float aPart; // 0 front/back sculpted caps, 1 volumetric extrusion core, 2 primary ring, 3 secondary ring

uniform mat4 uProj;
uniform mat4 uModel;
uniform mat3 uRot;
uniform float uTime;
uniform float uRingCount; // 0, 1 (Gold), or 2 (Prismatic)

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vLocalNorm;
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
      // Collapse inactive rings cleanly outside clip space
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vUv = aUv;
      vNormal = vec3(0.0, 0.0, 1.0);
      vLocalNorm = vec3(0.0, 0.0, 1.0);
      vViewPos = vec3(0.0, 0.0, 1.0);
      vSide = aSide;
      vPart = aPart;
      vLocal = pos;
      return;
    }
    // Live 3D orbital precession around sculpture heart (y = +0.07) with true depth occlusion
    float isSecond = step(2.5, aPart);
    float spin = uTime * (isSecond > 0.5 ? -0.58 : 0.44) + isSecond * 1.45;
    float tiltX = isSecond > 0.5 ? -0.42 : 0.36;
    float tiltZ = isSecond > 0.5 ? 0.38 : -0.30;
    float cs = cos(spin), ss = sin(spin);
    float cx = cos(tiltX), sx = sin(tiltX);
    float cz = cos(tiltZ), sz = sin(tiltZ);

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
    p.y += 0.07;
    pos = p;
    norm = n;
  }

  vec4 mvPos = uModel * vec4(pos, 1.0);
  gl_Position = uProj * mvPos;
  vViewPos = -mvPos.xyz;
  vLocalNorm = normalize(norm);
  vNormal = normalize(uRot * vLocalNorm);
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
uniform mat3 uRot;
uniform vec2 uTexel;
uniform vec3 uAccent;
uniform float uTier;     // 1 bronze, 2 silver, 3 gold, 4 prismatic
uniform float uWon;      // 1 earned, 0 locked
uniform vec2 uPointer;   // -1..1
uniform float uTime;
uniform float uHolo;
uniform float uFlash;    // 0..1 tap / celebratory metallic flash sweep
uniform float uAlpha;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vLocalNorm;
varying vec3 vViewPos;
varying float vSide;
varying float vPart;
varying vec3 vLocal;

vec3 rainbow(float t) {
  return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

// Exact W3C Filter Effects Level 1 matrices for 1:1 color parity with shelf TrophyArt CSS
vec3 cssSepia(vec3 c, float p) {
  float q = 1.0 - p;
  return clamp(vec3(
    dot(c, vec3(0.393 + 0.607 * q, 0.769 - 0.769 * q, 0.189 - 0.189 * q)),
    dot(c, vec3(0.349 - 0.349 * q, 0.686 + 0.314 * q, 0.168 - 0.168 * q)),
    dot(c, vec3(0.272 - 0.272 * q, 0.534 - 0.534 * q, 0.131 + 0.869 * q))
  ), 0.0, 1.0);
}

vec3 cssSaturate(vec3 c, float s) {
  return clamp(vec3(
    dot(c, vec3(0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s)),
    dot(c, vec3(0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s)),
    dot(c, vec3(0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s))
  ), 0.0, 1.0);
}

vec3 cssHueRotate(vec3 c, float deg) {
  float rad = deg * 0.017453292519943295;
  float cs = cos(rad);
  float sn = sin(rad);
  return clamp(vec3(
    dot(c, vec3(0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928)),
    dot(c, vec3(0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283)),
    dot(c, vec3(0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072))
  ), 0.0, 1.0);
}

vec3 cssContrast(vec3 c, float k) {
  return clamp((c - 0.5) * k + 0.5, 0.0, 1.0);
}

// 1:1 CSS metallic grading chain applied directly to studio sculpture RGB
vec3 gradeSculpture(vec3 rgb, float tier, float won, vec3 accent, float iridPhase) {
  if (won < 0.5) {
    vec3 locked = cssSaturate(cssContrast(clamp(rgb * 0.46, 0.0, 1.0), 1.16), 0.22);
    // Subtle cool museum obsidian shadow depth
    return locked * vec3(0.95, 0.96, 1.05);
  }
  if (tier < 1.5) {
    // Tier 1 Bronze: sepia(0.84) saturate(1.78) hue-rotate(-18deg) brightness(0.98) contrast(1.08)
    vec3 c = cssSepia(rgb, 0.84);
    c = cssSaturate(c, 1.78);
    c = cssHueRotate(c, -18.0);
    c = clamp(c * 0.98, 0.0, 1.0);
    return cssContrast(c, 1.08);
  }
  if (tier < 2.5) {
    // Tier 2 Silver: sepia(0.18) saturate(1.42) hue-rotate(176deg) brightness(1.09) contrast(1.08)
    vec3 c = cssSepia(rgb, 0.18);
    c = cssSaturate(c, 1.42);
    c = cssHueRotate(c, 176.0);
    c = clamp(c * 1.09, 0.0, 1.0);
    return cssContrast(c, 1.08);
  }
  if (tier < 3.5) {
    // Tier 3 24K Gold: sepia(0.95) saturate(2.55) hue-rotate(4deg) brightness(1.09) contrast(1.10)
    vec3 c = cssSepia(rgb, 0.95);
    c = cssSaturate(c, 2.55);
    c = cssHueRotate(c, 4.0);
    c = clamp(c * 1.09, 0.0, 1.0);
    return cssContrast(c, 1.10);
  }
  // Tier 4 Prismatic Diamond-Chrome: brightness(1.13) contrast(1.10) saturate(1.22) + live dispersion
  vec3 c = cssSaturate(cssContrast(clamp(rgb * 1.13, 0.0, 1.0), 1.10), 1.22);
  float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
  vec3 prism = mix(rainbow(iridPhase), accent, 0.24);
  float prismMask = smoothstep(0.18, 0.88, lum);
  return mix(c, clamp(c * (0.86 + 0.36 * prism) + prism * 0.12, 0.0, 1.0), 0.38 * prismMask);
}

vec3 tierMetalKey(float tier, float won, vec3 accent, float iridPhase) {
  if (won < 0.5) return vec3(0.46, 0.48, 0.62);
  if (tier < 1.5) return vec3(0.91, 0.64, 0.49);
  if (tier < 2.5) return vec3(0.76, 0.88, 0.99);
  if (tier < 3.5) return vec3(1.00, 0.84, 0.44);
  return mix(vec3(0.90, 0.82, 1.00), rainbow(iridPhase), 0.45);
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewPos);
  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 2.5);

  // Studio 3-point museum lighting: interactive key light + warm rim + crisp top catchlight
  vec3 L1 = normalize(vec3(-0.30 + uPointer.x * 0.92 + sin(uTime * 0.65) * 0.14, 0.74 - uPointer.y * 0.68, 1.44));
  vec3 L2 = normalize(vec3(0.84, -0.18, 0.82));
  vec3 L3 = normalize(vec3(-0.54, 0.92, 0.56));

  float iridPhase = ndv * 2.1 + vLocal.x * 0.95 - vLocal.y * 0.65 + uTime * 0.20 + uPointer.x * 0.55;
  vec3 tierTint = tierMetalKey(uTier, uWon, uAccent, iridPhase);
  vec3 holoCol = mix(uAccent, rainbow(iridPhase), uTier > 3.5 ? 0.80 : 0.42);

  // Luxury moving diagonal metallic catchlight sweep + celebratory / tap flash wave
  float sweepPos = mod(uTime * 0.32, 4.4) - 1.7;
  float diag = vLocal.x * 0.82 + vLocal.y * 0.46 - sweepPos;
  float sweepGlint = exp(-diag * diag * 26.0) * (uWon > 0.5 ? 0.30 : 0.10);

  float flashPos = (1.0 - uFlash) * 2.8 - 1.4;
  float flashDiag = vLocal.x * 0.85 - vLocal.y * 0.42 - flashPos;
  float flashGlint = uFlash * exp(-flashDiag * flashDiag * 20.0) * 0.92;

  // --- PART 2 & 3: Delicate 3D Orbiting Metallic / Prismatic Torus Rings (Tier 3 & Tier 4) ---
  if (vPart > 1.5) {
    float diff1 = max(dot(N, L1), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H3 = normalize(L3 + V);
    float spec = pow(max(dot(N, H1), 0.0), 34.0) * 0.95 + pow(max(dot(N, H3), 0.0), 18.0) * 0.46;
    vec3 ringBase = uTier > 3.5
      ? mix(tierTint, rainbow(iridPhase + vPart * 0.35), 0.52)
      : mix(tierTint, uAccent, 0.20);
    vec3 lit = ringBase * (0.48 + diff1 * 0.58)
      + vec3(1.0) * (spec * 0.74 + flashGlint * 0.45)
      + holoCol * fresnel * 0.68;
    gl_FragColor = vec4(lit, uAlpha);
    return;
  }

  // --- PART 1: Solid Volumetric Extrusion Slices (40 XY depth slices + 64 recessed YZ side-profile ribs) ---
  if (vPart > 0.5) {
    vec4 s = texture2D(uFrontTex, vUv);
    float zSign = clamp(vLocal.z / 0.072, -1.0, 1.0);
    float zNorm = abs(zSign);
    float isYzRib = step(0.5, abs(vLocalNorm.x));
    // Recessed YZ ribs sit strictly inside the 40 XY slices so only ultra-smooth XY contours show at 0-84 deg,
    // while YZ ribs seamlessly bridge exact 85-95 deg edge-on views with zero gaps or waffle steps
    float cutoff = isYzRib > 0.5 ? 0.52 : mix(0.45, 0.48, smoothstep(0.90, 1.0, zNorm));
    if (s.a < cutoff) discard;

    // Unified multi-scale alpha-gradient outward side-wall normal (identical across XY & YZ slices -> zero waffle!)
    vec2 t1 = uTexel * 3.5;
    vec2 t2 = uTexel * 11.0;
    float aL1 = texture2D(uFrontTex, clamp(vUv + vec2(-t1.x, 0.0), 0.0, 1.0)).a;
    float aR1 = texture2D(uFrontTex, clamp(vUv + vec2( t1.x, 0.0), 0.0, 1.0)).a;
    float aU1 = texture2D(uFrontTex, clamp(vUv + vec2(0.0, -t1.y), 0.0, 1.0)).a;
    float aD1 = texture2D(uFrontTex, clamp(vUv + vec2(0.0,  t1.y), 0.0, 1.0)).a;

    float aL2 = texture2D(uFrontTex, clamp(vUv + vec2(-t2.x, 0.0), 0.0, 1.0)).a;
    float aR2 = texture2D(uFrontTex, clamp(vUv + vec2( t2.x, 0.0), 0.0, 1.0)).a;
    float aU2 = texture2D(uFrontTex, clamp(vUv + vec2(0.0, -t2.y), 0.0, 1.0)).a;
    float aD2 = texture2D(uFrontTex, clamp(vUv + vec2(0.0,  t2.y), 0.0, 1.0)).a;

    vec2 grad = vec2(
      (aL1 - aR1) * 0.58 + (aL2 - aR2) * 0.42,
      (aD1 - aU1) * 0.58 + (aD2 - aU2) * 0.42
    );
    float gradLen = length(grad);
    vec2 radialXY = vec2(vLocal.x, vLocal.y * 0.35);
    float radLen = length(radialXY);
    vec2 fallbackXY = radLen > 0.01 ? radialXY / radLen : vec2(1.0, 0.0);
    vec2 outXY = mix(fallbackXY, grad / max(gradLen, 0.001), smoothstep(0.015, 0.16, gradLen));
    vec3 localSideN = normalize(vec3(outXY, zSign * 0.42));
    vec3 sideN = normalize(uRot * localSideN);

    float diff1 = max(dot(sideN, L1), 0.0);
    float diff2 = max(dot(sideN, L2), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H3 = normalize(L3 + V);
    float spec1 = pow(max(dot(sideN, H1), 0.0), 42.0);
    float spec3 = pow(max(dot(sideN, H3), 0.0), 20.0);
    float sideFresnel = pow(1.0 - max(dot(sideN, V), 0.0), 2.3);

    // Smooth solid cast-metal rim with rounded bevel crown along Z (zero filigree striping / zero zebra lines)
    float baseShadow = smoothstep(0.70, 0.90, vUv.y);
    float crown = 0.84 + 0.16 * cos(zSign * 1.570796);
    vec3 castMetal = uWon > 0.5
      ? mix(tierTint * 0.62, tierTint * 0.36, baseShadow)
      : mix(vec3(0.20, 0.21, 0.29), vec3(0.12, 0.125, 0.18), baseShadow);
    vec3 graded = gradeSculpture(s.rgb, uTier, uWon, uAccent, iridPhase);
    vec3 sideBase = mix(castMetal, graded * 0.72, 0.14) * crown;
    float wonScale = uWon > 0.5 ? 1.0 : 0.34;

    vec3 sideLit = sideBase * (0.54 + diff1 * 0.58 + diff2 * 0.18);
    sideLit += mix(vec3(1.0), tierTint, 0.36) * (spec1 * 0.80 + spec3 * 0.34 + sweepGlint * 0.52) * wonScale;
    sideLit += holoCol * sideFresnel * (0.24 + uHolo * 0.42) * (uWon > 0.5 ? 1.0 : 0.40);
    sideLit += mix(vec3(1.0), tierTint, 0.32) * flashGlint * 0.62;
    sideLit = sideLit / (vec3(1.0) + max(sideLit - vec3(0.90), vec3(0.0)) * 0.55);

    gl_FragColor = vec4(sideLit, uAlpha);
    return;
  }

  // --- PART 0 (vSide > 0): FRONT SCULPTED FACE (100% freestanding, ZERO glass overlay!) ---
  vec4 s = texture2D(uFrontTex, vUv);
  if (s.a < 0.04) discard;

  float lL = dot(texture2D(uFrontTex, clamp(vUv + vec2(-uTexel.x, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lR = dot(texture2D(uFrontTex, clamp(vUv + vec2( uTexel.x, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lU = dot(texture2D(uFrontTex, clamp(vUv + vec2(0.0, -uTexel.y), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
  float lD = dot(texture2D(uFrontTex, clamp(vUv + vec2(0.0,  uTexel.y), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));

  float lum = dot(s.rgb, vec3(0.299, 0.587, 0.114));
  vec3 graded = gradeSculpture(s.rgb, uTier, uWon, uAccent, iridPhase);
  float wonScale = uWon > 0.5 ? 1.0 : 0.30;

  if (vSide > 0.0) {
    // Gentle Sobel micro-relief (~0.42) keeps fine grooves, filigree & strings 100% tack-sharp
    vec3 localReliefN = normalize(vLocalNorm + vec3((lL - lR) * 0.42, (lD - lU) * 0.42, 0.0) * s.a);
    vec3 reliefN = normalize(uRot * localReliefN);

    float diff1 = max(dot(reliefN, L1), 0.0);
    float diff2 = max(dot(reliefN, L2), 0.0);
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);
    float ndh1 = max(dot(reliefN, H1), 0.0);
    float ndh2 = max(dot(reliefN, H2), 0.0);
    float ndh3 = max(dot(reliefN, H3), 0.0);
    float reliefFresnel = pow(1.0 - max(dot(reliefN, V), 0.0), 2.7);

    // Neutral front illumination centered around 1.0 for 1:1 visual parity with list TrophyArt
    vec3 statueLit = graded * (0.78 + diff1 * 0.22 + diff2 * 0.06);
    float specMask = smoothstep(0.10, 0.78, lum);
    float specBand = pow(ndh1, 22.0) * 0.20 + pow(ndh1, 82.0) * 0.44;
    float upperGlint = pow(ndh3, 28.0) * 0.20;
    float rimKick = pow(ndh2, 18.0) * 0.22;

    statueLit += mix(vec3(1.0), tierTint, 0.36) * (specBand + upperGlint) * (0.35 + 0.65 * specMask) * 0.42 * wonScale;
    statueLit += mix(vec3(1.0), tierTint, 0.38) * sweepGlint * (0.38 + 0.62 * specMask) * wonScale;
    statueLit += mix(tierTint, uAccent, 0.52) * rimKick * 0.28 * wonScale;
    statueLit += holoCol * reliefFresnel * (0.14 + uHolo * 0.34) * (uWon > 0.5 ? 1.0 : 0.40);
    statueLit += mix(vec3(1.0), holoCol, 0.38) * flashGlint * 0.72;
    statueLit = statueLit / (vec3(1.0) + max(statueLit - vec3(0.90), vec3(0.0)) * 0.55);

    gl_FragColor = vec4(statueLit, s.a * uAlpha);
    return;
  }

  // --- PART 0 (vSide < 0): BACK SCULPTED METALLIC FACE + SILHOUETTE-CLIPPED COLLECTOR ENGRAVING ---
  vec3 localBackN = normalize(vLocalNorm + vec3((lL - lR) * 0.28, (lD - lU) * 0.28, 0.0) * s.a);
  vec3 backN = normalize(uRot * localBackN);

  float diff1 = max(dot(backN, L1), 0.0);
  float diff2 = max(dot(backN, L2), 0.0);
  vec3 H1 = normalize(L1 + V);
  vec3 H3 = normalize(L3 + V);
  float spec1 = pow(max(dot(backN, H1), 0.0), 34.0);
  float spec3 = pow(max(dot(backN, H3), 0.0), 20.0);
  float backFresnel = pow(1.0 - max(dot(backN, V), 0.0), 2.5);

  // Gleaming cast & brushed solid metallic back matching the exact trophy silhouette
  float brush = 0.94 + 0.06 * sin(vLocal.y * 280.0 + vLocal.x * 16.0);
  vec3 backMetal = mix(graded * 0.66, tierTint * (0.24 + 0.44 * lum), 0.42) * brush;

  // Collector stamp mirrored horizontally in U so lettering reads left-to-right from behind (180 deg)
  vec2 stampUv = vec2(1.0 - vUv.x, vUv.y);
  vec4 stamp = texture2D(uBackTex, stampUv);
  float interiorMask = smoothstep(0.65, 0.96, s.a);
  float inlay = stamp.a * interiorMask;
  vec3 backBase = mix(backMetal, stamp.rgb, inlay * 0.90);

  vec3 backLit = backBase * (0.68 + diff1 * 0.36 + diff2 * 0.14);
  backLit += mix(vec3(1.0), tierTint, 0.40) * (spec1 * (0.42 + inlay * 0.25) + spec3 * 0.24 + sweepGlint * 0.42) * wonScale;
  backLit += holoCol * backFresnel * (0.20 + uHolo * 0.36) * (uWon > 0.5 ? 1.0 : 0.40);
  backLit += mix(vec3(1.0), holoCol, 0.40) * flashGlint * 0.58;
  backLit = backLit / (vec3(1.0) + max(backLit - vec3(0.90), vec3(0.0)) * 0.55);

  gl_FragColor = vec4(backLit, s.a * uAlpha);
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
 * Builds a freestanding, silhouette-accurate 3D volumetric trophy mesh (ZERO glass slab,
 * ZERO duplicate pedestal):
 * 2-3) Optional closed watertight 3D torus orbital rings (Tier 3 Gold / Tier 4 Prismatic)
 * 1) Volumetric 3D extruded metallic core: 24 double-sided XY depth slices + 36 double-sided YZ
 *    side-profile ribs spanning z in [-0.070, +0.070] for gap-free solid 3D thickness at every angle
 * 0) Subtle convex-domed front (+1) & back (-1) sculpted faces mapped 1:1 to [0..1] UV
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

  // Draw order:
  // 1. Opaque 3D orbiting rings (part 2, 3) so front arcs occlude sculpture & back arcs show through holes
  // 2. Opaque alpha-tested volumetric extrusion core (part 1) for solid depth thickness
  // 3. Anti-aliased front & back sculpted faces (part 0) LAST for razor-sharp fringe-free edges

  // --- PART 2 & 3: Closed Watertight 3D Torus Orbital Rings ---
  function addTorusRing(majorR: number, minorR: number, partId: number) {
    const uSegs = 32
    const vSegs = 8
    const base = positions.length / 3
    for (let i = 0; i < uSegs; i++) {
      const u = (i / uSegs) * Math.PI * 2
      const cu = Math.cos(u)
      const su = Math.sin(u)
      for (let j = 0; j < vSegs; j++) {
        const v = (j / vSegs) * Math.PI * 2
        const cv = Math.cos(v)
        const sv = Math.sin(v)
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

  addTorusRing(0.58, 0.011, 2)
  addTorusRing(0.62, 0.0095, 3)

  const H = TROPHY_HALF_SIZE
  const uvFromXY = (x: number, y: number): [number, number] => [
    (x + H) / (2 * H),
    1 - (y + H) / (2 * H),
  ]

  // --- PART 1A: 40 Tightly Spaced Double-Sided XY Volumetric Extrusion Slices ---
  const xySpan = TROPHY_HALF_DEPTH - 0.003 // +/- 0.069 (tightly meets caps)
  for (let s = 0; s < TROPHY_XY_SLICES; s++) {
    const t = (s / (TROPHY_XY_SLICES - 1)) * 2 - 1
    const z = t * xySpan
    // +Z facing quad
    const f0 = pushVert(-H, -H, z, 0, 0, 1, 0, 1, 0, 1)
    const f1 = pushVert(H, -H, z, 0, 0, 1, 1, 1, 0, 1)
    const f2 = pushVert(H, H, z, 0, 0, 1, 1, 0, 0, 1)
    const f3 = pushVert(-H, H, z, 0, 0, 1, 0, 0, 0, 1)
    pushTri(f0, f1, f2)
    pushTri(f0, f2, f3)
    // -Z facing quad (allows CULL_FACE to stay enabled while viewing from behind)
    const b0 = pushVert(-H, -H, z, 0, 0, -1, 0, 1, 0, 1)
    const b1 = pushVert(H, -H, z, 0, 0, -1, 1, 1, 0, 1)
    const b2 = pushVert(H, H, z, 0, 0, -1, 1, 0, 0, 1)
    const b3 = pushVert(-H, H, z, 0, 0, -1, 0, 0, 0, 1)
    pushTri(b0, b2, b1)
    pushTri(b0, b3, b2)
  }

  // --- PART 1B: 64 Recessed Double-Sided YZ Side-Profile Ribs (gap-free even at exact 88-90 deg!) ---
  const yzHalfZ = TROPHY_HALF_DEPTH - 0.005 // +/- 0.067 (slightly recessed behind XY slices)
  const yzMaxX = H * 0.92
  for (let r = 0; r < TROPHY_YZ_SLICES; r++) {
    const t = (r / (TROPHY_YZ_SLICES - 1)) * 2 - 1
    const x = t * yzMaxX
    const u = (x + H) / (2 * H)
    // +X facing quad: (-H,+Z) -> (-H,-Z) -> (+H,-Z) -> (+H,+Z)
    const p0 = pushVert(x, -H, yzHalfZ, 1, 0, 0, u, 1, 0, 1)
    const p1 = pushVert(x, -H, -yzHalfZ, 1, 0, 0, u, 1, 0, 1)
    const p2 = pushVert(x, H, -yzHalfZ, 1, 0, 0, u, 0, 0, 1)
    const p3 = pushVert(x, H, yzHalfZ, 1, 0, 0, u, 0, 0, 1)
    pushTri(p0, p1, p2)
    pushTri(p0, p2, p3)
    // -X facing quad
    const n0 = pushVert(x, -H, yzHalfZ, -1, 0, 0, u, 1, 0, 1)
    const n1 = pushVert(x, -H, -yzHalfZ, -1, 0, 0, u, 1, 0, 1)
    const n2 = pushVert(x, H, -yzHalfZ, -1, 0, 0, u, 0, 0, 1)
    const n3 = pushVert(x, H, yzHalfZ, -1, 0, 0, u, 0, 0, 1)
    pushTri(n0, n2, n1)
    pushTri(n0, n3, n2)
  }

  // --- PART 0: Subtle Convex-Domed Sculpted Front (+1) & Back (-1) Caps ---
  const gridN = 8
  const stride = gridN + 1
  const domeBulge = 0.012

  function addSculptCap(side: 1 | -1) {
    const base = positions.length / 3
    for (let j = 0; j <= gridN; j++) {
      const ty = j / gridN
      const y = -H + ty * 2 * H
      const nyCoord = y / H
      for (let i = 0; i <= gridN; i++) {
        const tx = i / gridN
        const x = -H + tx * 2 * H
        const nxCoord = x / H
        const r2 = Math.min(1, 0.5 * (nxCoord * nxCoord + nyCoord * nyCoord))
        const z = side * (TROPHY_HALF_DEPTH + domeBulge * (1 - r2))
        // Analytical outward normal matching convex dome curvature
        const gx = (domeBulge * x) / (H * H)
        const gy = (domeBulge * y) / (H * H)
        const [u, v] = uvFromXY(x, y)
        pushVert(x, y, z, gx, gy, side, u, v, side, 0)
      }
    }
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const v00 = base + j * stride + i
        const v10 = v00 + 1
        const v01 = v00 + stride
        const v11 = v01 + 1
        if (side > 0) {
          pushTri(v00, v10, v11)
          pushTri(v00, v11, v01)
        } else {
          pushTri(v00, v11, v10)
          pushTri(v00, v01, v11)
        }
      }
    }
  }

  addSculptCap(1)
  addSculptCap(-1)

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
  const img = artworkCache.get(key)
  return img && img.complete && img.naturalWidth > 0 ? img : null
}

export function loadTrophyArtwork(key: TrophySculptureKey): Promise<HTMLImageElement | null> {
  const existing = getLoadedTrophyArtwork(key)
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
      const finish = () => {
        artworkCache.set(key, img)
        resolve(img)
      }
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(finish, finish)
        } else {
          finish()
        }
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

// --- Silhouette-Clipped Metallic Collector Stamp Generator (Transparent Canvas, NO Box!) ---
const backStampCache = new Map<string, HTMLCanvasElement>()

function getTrophyBackCanvas(spec: TrophyVisualSpec): HTMLCanvasElement {
  const cacheKey = `${spec.id}:${spec.won ? 1 : 0}:${spec.tier}:${spec.sculpture}`
  const hit = backStampCache.get(cacheKey)
  if (hit) return hit

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  ctx.clearRect(0, 0, 512, 512)

  // Center horizontally on the solid sculpted octagonal base of each trophy back
  // (gramophone base sits slightly off-center on the mirrored back)
  const cx = spec.sculpture === 'open' ? 236 : 256
  const ink = spec.won ? spec.metalColor : '#9fa4c4'
  const brightInk = spec.won ? '#fff8e8' : '#d6d9ec'

  // Subtle metallic emblem diamonds at top edge of base
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = ink
  ctx.globalAlpha = 0.86
  const count = spec.tier
  for (let i = 0; i < count; i++) {
    const dx = cx + (i - (count - 1) / 2) * 14
    const dy = 403
    ctx.beginPath()
    ctx.moveTo(dx, dy - 4.5)
    ctx.lineTo(dx + 3.8, dy)
    ctx.lineTo(dx, dy + 4.5)
    ctx.lineTo(dx - 3.8, dy)
    ctx.closePath()
    ctx.fill()
  }

  // Fine engraved hairline framing the collector stamp on the pedestal back
  ctx.strokeStyle = ink
  ctx.globalAlpha = 0.52
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(cx - 64, 413)
  ctx.lineTo(cx + 64, 413)
  ctx.moveTo(cx - 56, 474)
  ctx.lineTo(cx + 56, 474)
  ctx.stroke()

  // Engraved "100B MUSIC" crest
  ctx.globalAlpha = 0.88
  ctx.fillStyle = ink
  ctx.font = '800 12px "Space Grotesk", sans-serif'
  ctx.fillText('100B MUSIC', cx, 424, 132)

  // Engraved trophy title
  ctx.globalAlpha = 0.96
  ctx.fillStyle = brightInk
  ctx.font = '700 20px "Space Grotesk", "PingFang SC", "Microsoft YaHei", sans-serif'
  ctx.fillText(spec.title, cx, 445, 146)

  // Engraved serial number
  ctx.globalAlpha = 0.88
  ctx.fillStyle = ink
  ctx.font = '700 12.5px "Space Grotesk", monospace'
  ctx.fillText(spec.serial, cx, 464, 132)

  if (backStampCache.size >= 24) {
    const oldest = backStampCache.keys().next().value
    if (oldest) backStampCache.delete(oldest)
  }
  backStampCache.set(cacheKey, canvas)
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
  private frontTexW = 768
  private frontTexH = 768
  private rotBuf = new Float32Array(9)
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
      uRot: gl.getUniformLocation(prog, 'uRot'),
      uFrontTex: gl.getUniformLocation(prog, 'uFrontTex'),
      uBackTex: gl.getUniformLocation(prog, 'uBackTex'),
      uTexel: gl.getUniformLocation(prog, 'uTexel'),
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
    this.backTex = this.createPlaceholderTex(new Uint8Array([0, 0, 0, 0]))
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
    if (!img || this.uploadedFront === img || !img.complete || !img.naturalWidth) return
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    // NPOT-safe WebGL 1 setup (supports 512x512 & 768x768 natively without generateMipmap errors)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    this.frontTexW = img.naturalWidth || 768
    this.frontTexH = img.naturalHeight || 768
    this.uploadedFront = img
  }

  syncBackplate(spec: TrophyVisualSpec) {
    const key = `${spec.id}:${spec.won ? 1 : 0}:${spec.tier}:${spec.sculpture}`
    if (this.uploadedBackKey === key) return
    const gl = this.gl
    const canvas = getTrophyBackCanvas(spec)
    gl.bindTexture(gl.TEXTURE_2D, this.backTex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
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
    // Tier 3 Gold = 1 ring, Tier 4 Prismatic = 2 rings; Bronze, Silver & Locked stay pure freestanding
    const ringCount = params.spec.won ? (params.spec.tier === 4 ? 2 : params.spec.tier === 3 ? 1 : 0) : 0

    // Extract normalized pure 3x3 rotation matrix from column-major model matrix
    const m = params.model
    const invScale = 1 / (Math.hypot(m[0], m[1], m[2]) || 1)
    const rot = this.rotBuf
    rot[0] = m[0] * invScale
    rot[1] = m[1] * invScale
    rot[2] = m[2] * invScale
    rot[3] = m[4] * invScale
    rot[4] = m[5] * invScale
    rot[5] = m[6] * invScale
    rot[6] = m[8] * invScale
    rot[7] = m[9] * invScale
    rot[8] = m[10] * invScale

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    gl.uniform1i(this.loc.uFrontTex, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.backTex)
    gl.uniform1i(this.loc.uBackTex, 1)

    gl.uniformMatrix4fv(this.loc.uProj, false, params.proj)
    gl.uniformMatrix4fv(this.loc.uModel, false, params.model)
    gl.uniformMatrix3fv(this.loc.uRot, false, rot)
    gl.uniform2f(this.loc.uTexel, 1 / this.frontTexW, 1 / this.frontTexH)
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
