/**
 * Zero-dependency, persistent-pool WebGL 1 Studio GGX PBR 3D Sculpture Engine.
 * - Lazily builds and caches GPU VBOs/IBOs for all 6 genuine full-360° solid 3D trophy sculptures
 *   (`open`, `pack`, `record`, `genre`, `melody`, `rarity`) for 0ms category switching and zero leaks.
 * - Evaluates an analytical Studio HDRI Softbox Environment Map + Cook-Torrance GGX specular &
 *   Schlick Fresnel lighting with 6 physically distinct material shaders:
 *     0 MAT_METAL    : 4-tier luxury metallurgy (Rose-Bronze, Sterling Silver, 24K Gold,
 *                      Liquid Diamond-Platinum w/ live rainbow iridescence, Locked Gunmetal)
 *     1 MAT_OBSIDIAN : Brushed dark CNC-lathed obsidian pedestal waist + crisp clearcoat rim
 *     2 MAT_CHROME   : Mirror-bright tier-tinted polished chrome trim & mechanical accents
 *     3 MAT_CRYSTAL  : Precision-cut refractive diamond/crystal with RGB dispersion & internal caustics
 *     4 MAT_VINYL    : Anisotropic concentric-grooved metallic vinyl with radial butterfly specular lobes
 *     5 MAT_ACCENT   : Luminous per-trophy gemstone / recessed pedestal light channel
 * - Uses ACES filmic tone-mapping + linear->sRGB gamma encoding so catchlights gleam richly without clipping.
 * - Supports true depth-occluded animated 3D orbital rings (Tier 3 Gold = 1 ring, Tier 4 Prismatic = 2 rings)
 *   and exports deterministic `renderTrophySnapshot` + shared camera framing constants for 1:1 shelf parity.
 */

import { hexToRgb, mat4Model, mat4Perspective, projectLocalPoint } from './packMesh3d'
import {
  MAT_ACCENT,
  MAT_CHROME,
  MAT_CRYSTAL,
  MAT_METAL,
  MAT_OBSIDIAN,
  MAT_VINYL,
  type TrophyMatId,
  type TrophyMeshData,
  type TrophyPartId,
} from './trophyPrimitives'
import { buildOpenSculpture, buildPackSculpture } from './trophySculptA'
import {
  buildGenreSculpture,
  buildMelodySculpture,
  buildRaritySculpture,
  buildRecordSculpture,
} from './trophySculptB'
import {
  trophyArtworkUrl,
  type TrophySculptureKey,
  type TrophyVisualSpec,
} from './trophyVisual'

export {
  hexToRgb,
  mat4Model,
  mat4Perspective,
  projectLocalPoint,
  MAT_METAL,
  MAT_OBSIDIAN,
  MAT_CHROME,
  MAT_CRYSTAL,
  MAT_VINYL,
  MAT_ACCENT,
  type TrophyMatId,
  type TrophyMeshData,
  type TrophyPartId,
}

export const ALL_TROPHY_SCULPTURES: readonly TrophySculptureKey[] = [
  'open',
  'pack',
  'record',
  'genre',
  'melody',
  'rarity',
]

/**
 * Shared 1:1 Studio Camera Framing Contract (used by both live Trophy3D and 0° shelf thumbnail baking).
 * Because live Trophy3D overscans `.trophy3d-gl-host` by `hostScale = 1.24` while keeping the EXACT
 * same `TROPHY_CAM_Z` and scaling `tan(fov/2)` by `hostScale`, every 3D vertex at every depth `z`
 * projects to the exact same subpixel as the 1.0x baked 768x768 shelf WebP!
 */
export const TROPHY_HALF_SIZE = 0.6
export const TROPHY_BASE_FOV_DEG = 28
export const TROPHY_BASE_FOV_RAD = (TROPHY_BASE_FOV_DEG * Math.PI) / 180
export const TROPHY_TAN_HALF_BASE_FOV = Math.tan(TROPHY_BASE_FOV_RAD / 2)
export const TROPHY_CAM_Z = 2.98
export const TROPHY_CENTER_Y = 0.025
export const TROPHY_DEFAULT_HOST_SCALE = 1.24

const TWO_PI = Math.PI * 2

export type TrophyPose = {
  yaw: number
  pitch: number
  roll: number
  floatY: number
}

/**
 * Deterministic per-trophy phase stagger (0..7.2s) so won trophies across the museum
 * grid sway with natural organic variety while allowing Focus Banner, Shelf, and
 * AwardStage to hand off the exact same live 3D angle seamlessly on open & close.
 */
export function trophyPhaseOffset(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0
  }
  return (Math.abs(h) % 720) / 100
}

/**
 * Shared museum showcase idle 3D sway pose evaluated from continuous clock time (seconds).
 */
export function trophyIdlePose(timeSec: number, phaseOffset = 0, blend = 1): TrophyPose {
  const t = timeSec + phaseOffset
  const yaw =
    (Math.sin((t * TWO_PI) / 7.2) * 0.21 + Math.sin((t * TWO_PI) / 12.1) * 0.034) * blend
  const pitch = (0.032 + Math.cos((t * TWO_PI) / 6.0) * 0.026) * blend
  const roll = Math.sin((t * TWO_PI) / 7.8) * 0.014 * blend
  const floatY = Math.sin((t * TWO_PI) / 4.0) * 0.018 * blend
  return { yaw, pitch, roll, floatY }
}

export function trophyFovRad(hostScale = 1): number {
  return 2 * Math.atan(TROPHY_TAN_HALF_BASE_FOV * hostScale)
}

export function trophyProjectionMatrix(
  aspect: number,
  hostScale = 1,
  out: Float32Array = new Float32Array(16),
): Float32Array {
  return mat4Perspective(trophyFovRad(hostScale), aspect, 0.1, 20, out)
}

/**
 * Museum turntable model matrix using `R = Rz * Rx * Ry`:
 * spins cleanly around the trophy's vertical Y axis (`yaw`) FIRST, then tilts
 * toward/away from the viewer (`pitch`) around screen horizontal X, so inspecting
 * top-down at any 360° yaw angle keeps the trophy upright without sideways roll!
 */
export function trophyModelMatrix(
  opts: {
    yaw?: number
    pitch?: number
    roll?: number
    scale?: number
    floatY?: number
    camZ?: number
  } = {},
  out: Float32Array = new Float32Array(16),
): Float32Array {
  const rx = opts.pitch ?? 0
  const ry = opts.yaw ?? 0
  const rz = opts.roll ?? 0
  const scale = opts.scale ?? 1
  const ty = TROPHY_CENTER_Y + (opts.floatY ?? 0)
  const tz = -(opts.camZ ?? TROPHY_CAM_Z)

  const cx = Math.cos(rx), sx = Math.sin(rx)
  const cy = Math.cos(ry), sy = Math.sin(ry)
  const cz = Math.cos(rz), sz = Math.sin(rz)

  // B = Rx * Ry
  const b00 = cy
  const b02 = sy
  const b10 = sx * sy
  const b11 = cx
  const b12 = -sx * cy
  const b20 = -cx * sy
  const b21 = sx
  const b22 = cx * cy

  // R = Rz * B
  const r00 = cz * b00 - sz * b10
  const r01 = -sz * b11
  const r02 = cz * b02 - sz * b12
  const r10 = sz * b00 + cz * b10
  const r11 = cz * b11
  const r12 = sz * b02 + cz * b12

  out[0] = r00 * scale
  out[1] = r10 * scale
  out[2] = b20 * scale
  out[3] = 0
  out[4] = r01 * scale
  out[5] = r11 * scale
  out[6] = b21 * scale
  out[7] = 0
  out[8] = r02 * scale
  out[9] = r12 * scale
  out[10] = b22 * scale
  out[11] = 0
  out[12] = 0
  out[13] = ty
  out[14] = tz
  out[15] = 1
  return out
}

const VERT_SRC = `
precision highp float;

attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec2 aUv;
attribute float aMat;
attribute float aPart;

uniform mat4 uProj;
uniform mat4 uModel;
uniform mat3 uRot;
uniform float uTime;
uniform float uRingCount; // 0, 1 (Gold), or 2 (Prismatic)

varying vec3 vNormal;
varying vec3 vLocalNorm;
varying vec3 vViewPos;
varying vec3 vLocal;
varying vec2 vUv;
varying float vMat;
varying float vPart;

void main() {
  vec3 pos = aPos;
  vec3 norm = aNorm;

  if (aPart > 1.5) {
    float active = (aPart < 2.5) ? step(0.5, uRingCount) : step(1.5, uRingCount);
    if (active < 0.5) {
      // Collapse inactive rings cleanly outside clip space
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vNormal = vec3(0.0, 0.0, 1.0);
      vLocalNorm = vec3(0.0, 0.0, 1.0);
      vViewPos = vec3(0.0, 0.0, 1.0);
      vLocal = pos;
      vUv = aUv;
      vMat = aMat;
      vPart = aPart;
      return;
    }
    // Live 3D orbital precession around sculpture heart (y = +0.08) with true depth occlusion
    float isSecond = step(2.5, aPart);
    float spin = uTime * (isSecond > 0.5 ? -0.58 : 0.44) + isSecond * 1.48;
    float tiltX = isSecond > 0.5 ? -0.44 : 0.36;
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
    p.y += 0.08;
    pos = p;
    norm = n;
  }

  vec4 mvPos = uModel * vec4(pos, 1.0);
  gl_Position = uProj * mvPos;
  vViewPos = -mvPos.xyz;
  vLocalNorm = normalize(norm);
  vNormal = normalize(uRot * vLocalNorm);
  vLocal = pos;
  vUv = aUv;
  vMat = aMat;
  vPart = aPart;
}
`

const FRAG_SRC = `
precision highp float;

const float PI = 3.14159265;

uniform mat3 uRot;
uniform vec3 uAccent;
uniform float uTier;    // 1 bronze, 2 silver, 3 gold, 4 prismatic
uniform float uWon;     // 1 earned, 0 locked
uniform vec2 uPointer;  // -1..1
uniform float uTime;
uniform float uHolo;
uniform float uFlash;   // 0..1 tap / celebratory sheen sweep
uniform float uAlpha;

varying vec3 vNormal;
varying vec3 vLocalNorm;
varying vec3 vViewPos;
varying vec3 vLocal;
varying vec2 vUv;
varying float vMat;
varying float vPart;

vec3 toLinear(vec3 srgb) {
  return pow(max(srgb, vec3(0.0)), vec3(2.2));
}

vec3 toSrgb(vec3 lin) {
  return pow(max(lin, vec3(0.0)), vec3(1.0 / 2.2));
}

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 spectralRainbow(float t) {
  return 0.54 + 0.46 * cos(6.28318 * (t + vec3(0.00, 0.33, 0.67)));
}

// Cook-Torrance GGX Normal Distribution Function
float D_GGX(float ndh, float rough) {
  float a = max(rough * rough, 0.008);
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (PI * denom * denom + 1e-5);
}

// Schlick-GGX Geometry Term
float G_SchlickGGX(float ndx, float k) {
  return ndx / (ndx * (1.0 - k) + k + 1e-5);
}

float G_Smith(float ndv, float ndl, float rough) {
  float r = rough + 1.0;
  float k = (r * r) / 8.0;
  return G_SchlickGGX(ndv, k) * G_SchlickGGX(ndl, k);
}

// Schlick Fresnel
vec3 F_Schlick(float cosTheta, vec3 F0) {
  float f = pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
  return F0 + (1.0 - F0) * f;
}

vec3 F_SchlickRoughness(float cosTheta, vec3 F0, float rough) {
  float f = pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
  return F0 + (max(vec3(1.0 - rough), F0) - F0) * f;
}

// Analytical High-Contrast Luxury Studio HDRI Softbox Environment Map
// Uses deep dark velvet negative-fill walls separated by crisp architectural studio softbox
// strips so curved horns, beveled pedestals, chrome rings, and diamond facets gleam with
// authentic product-photography highlight ribbons and rich sculptural shadow depth!
vec3 sampleStudioEnv(vec3 R, vec3 accentLin, float tier, float won, float rough, vec2 ptr) {
  float rx = R.x - ptr.x * 0.24;
  float ry = R.y + ptr.y * 0.16;
  float rz = R.z;

  float edgeSoft = 0.045 + rough * 0.34;
  float stripGain = mix(1.0, 0.44, rough);

  // 1. Deep velvet museum gallery negative fill (essential for rich metallic contrast!)
  vec3 ceilCol = vec3(0.032, 0.036, 0.062);
  vec3 wallCol = vec3(0.018, 0.020, 0.036);
  vec3 floorCol = vec3(0.011, 0.010, 0.022);
  vec3 env = mix(wallCol, ceilCol, smoothstep(-0.08, 0.72, ry));
  env = mix(env, floorCol, smoothstep(0.02, -0.65, ry));

  // 2. Crisp Overhead Architectural Softbox Strip (elongated narrow luxury key light)
  float topY = smoothstep(0.42 - edgeSoft, 0.68 + edgeSoft * 0.4, ry);
  float topX = 1.0 - smoothstep(0.24, 0.52 + edgeSoft, abs(rx + 0.16));
  float topZ = smoothstep(-0.22 - edgeSoft, 0.32 + edgeSoft, rz);
  env += vec3(2.45, 2.48, 2.62) * topY * topX * topZ * stripGain;

  // 3. Sculpted Upper-Left Hero Key Catchlight (diagonal specular sweep on 0-deg hero view)
  float keyBlob = exp(-((rx + 0.30) * (rx + 0.30) * 6.8 + (ry - 0.34) * (ry - 0.34) * 6.5))
    * smoothstep(-0.05, 0.50, rz);
  env += vec3(1.55, 1.56, 1.62) * keyBlob * mix(1.0, 0.62, rough);

  // 4. Cool Left Vertical Rim Softbox Strip (sharp architectural edge separation)
  float leftPanel = smoothstep(-0.46 + edgeSoft * 0.4, -0.78 - edgeSoft * 0.2, rx)
    * (1.0 - smoothstep(0.46, 0.76 + edgeSoft, abs(ry - 0.10)));
  env += vec3(1.32, 1.56, 2.02) * leftPanel * stripGain;

  // 5. Warm Right Sculpting Fill Strip (warm champagne vs cool rim = museum depth!)
  float rightPanel = smoothstep(0.46 - edgeSoft * 0.4, 0.78 + edgeSoft * 0.2, rx)
    * (1.0 - smoothstep(0.42, 0.74 + edgeSoft, abs(ry - 0.02)));
  env += vec3(1.38, 1.15, 0.88) * rightPanel * stripGain;

  // 6. Sleek Razor Studio Horizon Reflection Ribbon (band separation across cylinders & chamfers)
  float horiz = exp(-pow((ry - 0.05) / (0.048 + rough * 0.11), 2.0));
  float horizMod = 0.25 + 0.75 * pow(0.5 + 0.5 * cos(rx * 3.4 + 0.85), 2.0);
  env += vec3(0.56, 0.60, 0.72) * horiz * horizMod * mix(1.0, 0.52, rough);

  // 7. Rear Upper Rim Halo Strip (keeps grazing silhouettes crisp at 90-deg side & 180-deg back)
  float rearKick = smoothstep(-0.22, -0.72, rz) * smoothstep(0.02, 0.58, ry);
  env += vec3(0.88, 0.94, 1.20) * rearKick * mix(0.88, 0.42, rough);

  // 8. Subtle Museum Plinth Accent Uplight Bounce on lower overhangs
  float underBounce = smoothstep(0.05, -0.58, ry);
  float accentAmt = won > 0.5 ? (tier > 3.5 ? 0.24 : 0.15) : 0.04;
  env += accentLin * underBounce * accentAmt;

  // Moody dimmed studio rig for Locked Smoked Obsidian trophies
  return env * (won > 0.5 ? 1.0 : 0.56);
}

// Evaluates one Cook-Torrance GGX direct light contribution
vec3 evalGGXLight(
  vec3 N,
  vec3 V,
  vec3 L,
  vec3 lightCol,
  vec3 albedo,
  vec3 F0,
  float metallic,
  float rough
) {
  float ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) return vec3(0.0);
  float ndv = max(dot(N, V), 0.001);
  vec3 H = normalize(L + V);
  float ndh = max(dot(N, H), 0.0);
  float vdh = max(dot(V, H), 0.0);

  float D = D_GGX(ndh, rough);
  float G = G_Smith(ndv, ndl, rough);
  vec3 F = F_Schlick(vdh, F0);

  vec3 spec = (D * G * F) / max(4.0 * ndv * ndl, 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
  vec3 diff = kD * albedo / PI;
  return (diff + spec) * lightCol * ndl;
}

// Tier base metallic reflectance F0 in linear space + roughness
vec3 getTierMetalF0(float tier, float won, vec3 accentLin, float iridPhase, float fresnel) {
  if (won < 0.5) {
    // Locked Smoked Brushed Gunmetal-Obsidian (#383a4e)
    return vec3(0.11, 0.125, 0.19);
  }
  if (tier < 1.5) {
    // Tier 1 Cast Rose-Bronze (#d98d62 -> rich warm copper-bronze in linear space)
    return vec3(0.86, 0.35, 0.16);
  }
  if (tier < 2.5) {
    // Tier 2 Mirror Sterling Silver / Platinum (#dcebff)
    return vec3(0.82, 0.88, 0.96);
  }
  if (tier < 3.5) {
    // Tier 3 24K Championship Brushed Gold (#ffcb57 -> rich royal molten 24K gold)
    return vec3(1.00, 0.64, 0.12);
  }
  // Tier 4 Liquid Diamond-Platinum + vivid animated thin-film rainbow Fresnel iridescence
  vec3 plat = vec3(0.88, 0.92, 1.00);
  vec3 prism = toLinear(spectralRainbow(iridPhase));
  vec3 iridTint = mix(prism, accentLin, 0.18);
  return mix(plat, mix(plat, iridTint, 0.78), 0.24 + 0.68 * fresnel);
}

float getTierMetalRough(float tier, float won) {
  if (won < 0.5) return 0.36;
  if (tier < 1.5) return 0.25;
  if (tier < 2.5) return 0.17;
  if (tier < 3.5) return 0.21;
  return 0.13;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewPos);
  // Safeguard grazing normals against back-facing artifacts on thin curves
  float ndvRaw = dot(N, V);
  if (ndvRaw < 0.0) {
    N = normalize(N - V * (ndvRaw * 1.05));
  }
  float ndv = max(dot(N, V), 0.001);
  float fresnel = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.8);

  vec3 accentLin = toLinear(uAccent);
  float iridPhase = ndv * 2.25 + vLocal.x * 0.96 - vLocal.y * 0.76 + vLocal.z * 0.58 + uTime * 0.24 + uPointer.x * 0.50;
  vec3 tierF0 = getTierMetalF0(uTier, uWon, accentLin, iridPhase, fresnel);
  float tierRough = getTierMetalRough(uTier, uWon);
  vec3 prismLin = toLinear(spectralRainbow(iridPhase));

  // 3 Studio Direct Key/Rim Lights + subtle plinth bounce fill
  vec3 L1 = normalize(vec3(-0.38 + uPointer.x * 0.55 + sin(uTime * 0.55) * 0.08, 0.78 - uPointer.y * 0.35, 1.12));
  vec3 L2 = normalize(vec3(0.88, 0.22, 0.38));
  vec3 L3 = normalize(vec3(-0.74, 0.62, -0.34));
  vec3 L4 = normalize(vec3(0.14, -0.82, 0.56));

  float lightScale = uWon > 0.5 ? 1.0 : 0.62;
  vec3 C1 = vec3(1.42, 1.38, 1.34) * lightScale;
  vec3 C2 = vec3(0.76, 0.88, 1.14) * lightScale;
  vec3 C3 = vec3(0.84, 0.76, 1.02) * lightScale;
  vec3 C4 = mix(vec3(0.12, 0.13, 0.20), accentLin * 0.32, uWon > 0.5 ? 0.50 : 0.15) * lightScale;

  // Subtle museum grounding gradient (heavier plinth foot, luminous crown)
  float verticalAO = mix(0.80, 1.05, smoothstep(-0.58, 0.42, vLocal.y));

  // Diagonal subtle gallery catchlight sweep + interactive tap shimmer wave
  float sweepPos = mod(uTime * 0.30, 4.6) - 1.8;
  float sweepDist = vLocal.x * 0.80 + vLocal.y * 0.48 - sweepPos;
  float sweepWave = exp(-sweepDist * sweepDist * 30.0) * (uWon > 0.5 ? 0.22 : 0.05);

  float flashPos = (1.0 - uFlash) * 2.8 - 1.4;
  float flashDist = vLocal.x * 0.84 - vLocal.y * 0.44 - flashPos;
  float flashWave = uFlash * exp(-flashDist * flashDist * 20.0) * 1.30;

  vec3 colorLin = vec3(0.0);

  if (vMat < 0.5) {
    // =========================================================================
    // MAT_METAL (0): 4-Tier Luxury Metallurgy + Micro-Brushed Lathe Grain
    // =========================================================================
    float brushGrain = sin(vLocal.y * 260.0 + (vLocal.x + vLocal.z) * 26.0);
    float rough = clamp(tierRough + brushGrain * 0.022, 0.10, 0.44);
    float metallic = uWon > 0.5 ? 0.96 : 0.72;
    vec3 albedo = uWon > 0.5 ? tierF0 * 0.14 : vec3(0.020, 0.022, 0.036);
    vec3 F0 = tierF0;

    vec3 R = reflect(-V, N);
    vec3 envSpec = sampleStudioEnv(R, accentLin, uTier, uWon, rough, uPointer);
    vec3 envDiff = sampleStudioEnv(N, accentLin, uTier, uWon, 0.85, uPointer);
    vec3 F_ibl = F_SchlickRoughness(ndv, F0, rough);
    vec3 kD_ibl = (vec3(1.0) - F_ibl) * (1.0 - metallic);

    colorLin = envSpec * F_ibl * 0.90 + envDiff * albedo * kD_ibl;
    colorLin += evalGGXLight(N, V, L1, C1, albedo, F0, metallic, rough);
    colorLin += evalGGXLight(N, V, L2, C2, albedo, F0, metallic, rough);
    colorLin += evalGGXLight(N, V, L3, C3, albedo, F0, metallic, rough);
    colorLin += evalGGXLight(N, V, L4, C4, albedo, F0, metallic, rough);

    // Vivid iridescent Fresnel edge brilliance on Tier 4 Prismatic & orbital rings
    if (uWon > 0.5 && (uTier > 3.5 || vPart > 1.5)) {
      float iridStrength = uTier > 3.5 ? 0.54 : 0.24;
      colorLin += mix(prismLin, accentLin, 0.24) * fresnel * iridStrength;
    }
    // Crisp dark-titanium edge catchlight on Locked so 3D form reads cleanly
    if (uWon < 0.5) {
      colorLin += vec3(0.18, 0.20, 0.32) * fresnel * 0.55;
    }
    colorLin += mix(vec3(1.0), tierF0, 0.45) * (sweepWave * (0.4 + 0.6 * fresnel) + flashWave);
    colorLin *= verticalAO;
  } else if (vMat < 1.5) {
    // =========================================================================
    // MAT_OBSIDIAN (1): Deep Jet-Black Brushed Obsidian Pedestal + Clearcoat
    // =========================================================================
    float latheGrain = sin(vLocal.y * 360.0);
    vec3 obN = normalize(N + uRot * vec3(0.0, latheGrain * 0.024, 0.0));
    float obNdv = max(dot(obN, V), 0.001);
    float obRough = clamp(0.28 + latheGrain * 0.030, 0.22, 0.36);
    float obMetal = 0.22;
    vec3 obAlbedo = vec3(0.009, 0.009, 0.018);
    vec3 obF0 = mix(vec3(0.04), vec3(0.075, 0.078, 0.12), obMetal);

    vec3 R = reflect(-V, obN);
    vec3 envBase = sampleStudioEnv(R, accentLin, uTier, uWon, obRough, uPointer);
    vec3 envCoat = sampleStudioEnv(R, accentLin, uTier, uWon, 0.08, uPointer);
    vec3 envDiff = sampleStudioEnv(obN, accentLin, uTier, uWon, 0.90, uPointer);

    vec3 F_base = F_SchlickRoughness(obNdv, obF0, obRough);
    vec3 F_coat = F_Schlick(obNdv, vec3(0.045));

    colorLin = envBase * F_base * 0.52 + envDiff * obAlbedo * (1.0 - obMetal);
    colorLin += evalGGXLight(obN, V, L1, C1 * 0.85, obAlbedo, obF0, obMetal, obRough);
    colorLin += evalGGXLight(obN, V, L2, C2 * 0.85, obAlbedo, obF0, obMetal, obRough);
    colorLin += evalGGXLight(obN, V, L3, C3 * 0.85, obAlbedo, obF0, obMetal, obRough);
    // Razor-crisp clearcoat specular rim gliding across octagonal obsidian facets
    colorLin += envCoat * F_coat * (uWon > 0.5 ? 0.52 : 0.32);
    colorLin += evalGGXLight(obN, V, L1, C1 * 0.55, vec3(0.0), vec3(0.055), 0.0, 0.08);
    colorLin += mix(vec3(0.65, 0.72, 0.92), tierF0, 0.32) * (sweepWave * 0.25 + flashWave * 0.45);
    colorLin *= verticalAO;
  } else if (vMat < 2.5) {
    // =========================================================================
    // MAT_CHROME (2): Mirror-Bright Polished Chrome (Lightly Tier-Tinted)
    // =========================================================================
    float rough = uWon > 0.5 ? 0.095 : 0.22;
    vec3 chromeF0;
    if (uWon < 0.5) {
      chromeF0 = vec3(0.22, 0.24, 0.34);
    } else if (uTier < 1.5) {
      // Bright mirror rose-copper trim on Bronze
      chromeF0 = mix(vec3(0.95, 0.92, 0.92), tierF0, 0.48);
    } else if (uTier < 2.5) {
      // Pure mirror platinum chrome on Silver
      chromeF0 = vec3(0.92, 0.96, 1.00);
    } else if (uTier < 3.5) {
      // Mirror 24K champagne-gold trim on Gold
      chromeF0 = mix(vec3(1.00, 0.95, 0.84), tierF0, 0.56);
    } else {
      // Diamond mirror chrome + prismatic edge shimmer on Prismatic
      chromeF0 = mix(vec3(0.94, 0.97, 1.00), prismLin, 0.46 * fresnel);
    }

    vec3 R = reflect(-V, N);
    vec3 envMirror = sampleStudioEnv(R, accentLin, uTier, uWon, rough, uPointer);
    vec3 F_ibl = F_SchlickRoughness(ndv, chromeF0, rough);

    colorLin = envMirror * F_ibl * 0.98;
    colorLin += evalGGXLight(N, V, L1, C1 * 1.10, vec3(0.0), chromeF0, 1.0, rough);
    colorLin += evalGGXLight(N, V, L2, C2 * 1.05, vec3(0.0), chromeF0, 1.0, rough);
    colorLin += evalGGXLight(N, V, L3, C3 * 1.00, vec3(0.0), chromeF0, 1.0, rough);
    colorLin += mix(vec3(1.0), chromeF0, 0.38) * (sweepWave * 0.80 + flashWave * 1.10);
    colorLin *= verticalAO;
  } else if (vMat < 3.5) {
    // =========================================================================
    // MAT_CRYSTAL (3): Precision-Cut Refractive Crystal / Diamond w/ Facet Depth
    // =========================================================================
    vec3 R = reflect(-V, N);
    // Chromatic RGB refraction rays (optical lead crystal / diamond dispersion)
    vec3 Tr = refract(-V, N, 1.0 / 1.46);
    vec3 Tg = refract(-V, N, 1.0 / 1.55);
    vec3 Tb = refract(-V, N, 1.0 / 1.65);
    if (dot(Tr, Tr) < 0.001) Tr = R;
    if (dot(Tg, Tg) < 0.001) Tg = R;
    if (dot(Tb, Tb) < 0.001) Tb = R;

    // Sample high-contrast studio env along dispersed refraction rays (sharp facet separation!)
    vec3 envR = sampleStudioEnv(Tr, accentLin, uTier, uWon, 0.06, uPointer);
    vec3 envG = sampleStudioEnv(Tg, accentLin, uTier, uWon, 0.06, uPointer);
    vec3 envB = sampleStudioEnv(Tb, accentLin, uTier, uWon, 0.06, uPointer);
    vec3 dispersedEnv = vec3(envR.r, envG.g, envB.b);

    // Translucent crystal optical depth: clear icy-blue glass tinted subtly by tier & per-trophy accent
    vec3 clearGlass = vec3(0.68, 0.86, 1.00);
    if (uWon > 0.5 && uTier < 1.5) clearGlass = vec3(0.95, 0.78, 0.66);
    else if (uWon > 0.5 && uTier > 2.5 && uTier < 3.5) clearGlass = vec3(1.00, 0.88, 0.62);

    vec3 bodyTint = uWon > 0.5
      ? mix(clearGlass, accentLin, 0.26)
      : vec3(0.16, 0.19, 0.30);

    // Internal back-facet diamond fire & caustic flashes (varies dramatically per facet!)
    float facetAngle = abs(dot(N, normalize(vec3(0.42, 0.58, 0.70))));
    float caustic1 = pow(abs(dot(R, L1)), 28.0) * 1.45 + pow(abs(dot(Tg, -L2)), 16.0) * 0.85;
    float caustic2 = pow(abs(dot(R, L3)), 22.0) * 0.90;
    vec3 prismFire = mix(vec3(0.92, 0.97, 1.00), prismLin, uWon > 0.5 ? (uTier > 3.5 ? 0.85 : 0.48) : 0.15);

    // Deep jewel-like core glow (darker translucent center so crisp facet edges POP!)
    vec3 deepCore = mix(vec3(0.05, 0.08, 0.16), accentLin * 0.38, uWon > 0.5 ? 0.55 : 0.15)
      * (0.35 + 0.65 * facetAngle);

    vec3 F_diamond = F_Schlick(ndv, vec3(0.15));
    vec3 envSurface = sampleStudioEnv(R, accentLin, uTier, uWon, 0.04, uPointer);

    vec3 refracted = deepCore
      + dispersedEnv * bodyTint * (uWon > 0.5 ? 0.72 : 0.42)
      + prismFire * (caustic1 + caustic2) * (uWon > 0.5 ? 0.88 : 0.24);
    vec3 reflected = envSurface * (uWon > 0.5 ? 1.05 : 0.58);
    colorLin = mix(refracted, reflected, F_diamond);

    // Razor-sharp diamond specular catchlights on individual flat facets
    colorLin += evalGGXLight(N, V, L1, C1 * 1.30, vec3(0.0), vec3(0.22), 0.0, 0.05);
    colorLin += evalGGXLight(N, V, L2, C2 * 1.15, vec3(0.0), vec3(0.20), 0.0, 0.06);
    colorLin += evalGGXLight(N, V, L3, C3 * 1.05, vec3(0.0), vec3(0.20), 0.0, 0.06);

    // Bright crystalline Fresnel glass rim + prismatic edge dispersion
    colorLin += prismFire * fresnel * (uWon > 0.5 ? (uTier > 3.5 ? 0.96 : 0.62) : 0.22);
    colorLin += mix(vec3(1.0), prismFire, 0.5) * (sweepWave * 0.72 + flashWave * 1.25);
  } else if (vMat < 4.5) {
    // =========================================================================
    // MAT_VINYL (4): Deep Jet-Onyx Anisotropic Radial Brushed Metallic Vinyl LP
    // =========================================================================
    vec2 dv = vUv - vec2(0.5);
    float rad = length(dv);
    vec2 radial2D = rad > 1e-4 ? (dv / rad) : vec2(1.0, 0.0);

    // Exact radial outward & concentric groove tangent matching addLathe cap UVs:
    // Horizontal disc (|N.y|>0.75): u->+X, v->+Z; Upright disc (rotateX +PI/2): u->+X, v->-Y.
    vec3 rawRad = abs(vLocalNorm.y) > 0.75
      ? vec3(radial2D.x, 0.0, radial2D.y)
      : vec3(radial2D.x, -radial2D.y, 0.0);
    vec3 projRad = rawRad - vLocalNorm * dot(rawRad, vLocalNorm);
    float projLen = length(projRad);
    vec3 fallbackAxis = abs(vLocalNorm.y) > 0.75 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 localRad = projLen > 1e-4 ? (projRad / projLen) : normalize(cross(fallbackAxis, vLocalNorm));
    vec3 localTan = normalize(cross(vLocalNorm, localRad));
    vec3 R_view = normalize(uRot * localRad);
    vec3 T_view = normalize(uRot * localTan);

    // Crisp concentric LP micro-grooves + track-band sheen transitions
    float microGroove = 0.5 + 0.5 * (0.65 * sin(rad * 310.0) + 0.35 * sin(rad * 690.0));
    float trackBands = 0.78 + 0.22 * smoothstep(0.012, 0.030, abs(mod(rad, 0.115) - 0.055));
    float flatFaceMask = smoothstep(0.55, 0.88, max(abs(vLocalNorm.z), abs(vLocalNorm.y)));
    float isDiscFace = smoothstep(0.07, 0.49, rad) * flatFaceMask;

    // Subtle radial groove slope normal perturbation for crisp metallic ring sparkle
    vec3 grooveN = normalize(N + R_view * (sin(rad * 310.0) * 0.085 * isDiscFace));
    float gNdv = max(dot(grooveN, V), 0.001);

    // Deep luxurious dark satin onyx-graphite LP platter so crystal spindle & butterfly sheen POP!
    vec3 vinylDark = vec3(0.010, 0.011, 0.019);
    vec3 vinylTint = uWon > 0.5
      ? mix(vinylDark, tierF0 * 0.065, 0.45)
      : vec3(0.008, 0.009, 0.015);
    vec3 vinylF0 = uWon > 0.5
      ? mix(vec3(0.08, 0.085, 0.11), tierF0 * 0.34, 0.52)
      : vec3(0.05, 0.055, 0.08);

    // Classic Anisotropic Radial Butterfly Specular Lobes (Ward / Kajiya-Kay cross-groove sheen!)
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    float ndh1 = max(dot(grooveN, H1), 0.01);
    float ndh2 = max(dot(grooveN, H2), 0.01);
    float tdh1 = dot(T_view, H1);
    float bdh1 = dot(R_view, H1);
    float tdh2 = dot(T_view, H2);
    float bdh2 = dot(R_view, H2);

    float aniso1 = exp(-(tdh1 * tdh1 / (0.085 * 0.085) + bdh1 * bdh1 / (0.52 * 0.52)) / max(ndh1 * ndh1, 0.08))
      * smoothstep(0.05, 0.45, dot(grooveN, L1));
    float aniso2 = exp(-(tdh2 * tdh2 / (0.10 * 0.10) + bdh2 * bdh2 / (0.55 * 0.55)) / max(ndh2 * ndh2, 0.08))
      * smoothstep(0.05, 0.45, dot(grooveN, L2));

    // Gleaming tier-tinted butterfly highlight fans (rainbow diffraction across grooves on Prismatic!)
    vec3 butterflyCol = uWon > 0.5
      ? (uTier > 3.5
          ? mix(vec3(0.95, 0.98, 1.0), toLinear(spectralRainbow(rad * 4.5 + tdh1 * 1.8 + uTime * 0.20)), 0.68)
          : mix(vec3(0.92, 0.95, 1.00), tierF0, 0.62))
      : vec3(0.28, 0.31, 0.42);

    vec3 R = reflect(-V, grooveN);
    vec3 envVinyl = sampleStudioEnv(R, accentLin, uTier, uWon, 0.24, uPointer);
    vec3 F_v = F_SchlickRoughness(gNdv, vinylF0, 0.24);

    colorLin = envVinyl * F_v * (0.42 + 0.24 * microGroove) + vinylTint * (0.30 + 0.55 * max(dot(grooveN, L1), 0.0));
    colorLin += butterflyCol * (aniso1 * 1.35 + aniso2 * 0.68) * (0.62 + 0.58 * microGroove) * trackBands * isDiscFace;
    colorLin += evalGGXLight(grooveN, V, L1, C1 * 0.42, vinylTint, vinylF0, 0.45, 0.24);
    colorLin += evalGGXLight(grooveN, V, L3, C3 * 0.42, vinylTint, vinylF0, 0.45, 0.28);
    colorLin += mix(vec3(1.0), butterflyCol, 0.45) * (sweepWave * 0.45 + flashWave * 0.80);
    colorLin *= verticalAO;
  } else {
    // =========================================================================
    // MAT_ACCENT (5): Luminous Per-Trophy Gemstone / Recessed Pedestal Light Channel
    // =========================================================================
    float pulse = uWon > 0.5 ? (0.90 + 0.10 * sin(uTime * 2.4 + vLocal.x * 3.0)) : 1.0;
    vec3 gemCol = uWon > 0.5
      ? (uTier > 3.5 ? mix(accentLin, prismLin, 0.46) : accentLin)
      : vec3(0.06, 0.07, 0.12);

    vec3 R = reflect(-V, N);
    vec3 envSpec = sampleStudioEnv(R, accentLin, uTier, uWon, 0.12, uPointer);
    vec3 F_gem = F_Schlick(ndv, vec3(0.10));

    float emitGain = uWon > 0.5 ? 1.48 : 0.16;
    colorLin = gemCol * emitGain * pulse * (0.72 + 0.36 * ndv);
    colorLin += envSpec * F_gem * 0.72;
    colorLin += evalGGXLight(N, V, L1, C1, gemCol * 0.30, vec3(0.10), 0.0, 0.12);
    colorLin += mix(vec3(1.0), gemCol, 0.4) * (fresnel * (uWon > 0.5 ? 0.52 : 0.10) + flashWave * 0.85);
  }

  // Soft ACES filmic tone-mapping + sRGB gamma output (rich metallic saturation, zero harsh clipping)
  vec3 mapped = acesToneMap(colorLin * 0.96);
  vec3 srgb = toSrgb(mapped);
  gl_FragColor = vec4(srgb, uAlpha);
}
`

// --- Lazy Per-Sculpture 3D Geometry Cache ---
const geometryCache = new Map<TrophySculptureKey, TrophyMeshData>()

const sculptureBuilders: Record<TrophySculptureKey, () => TrophyMeshData> = {
  open: buildOpenSculpture,
  pack: buildPackSculpture,
  record: buildRecordSculpture,
  genre: buildGenreSculpture,
  melody: buildMelodySculpture,
  rarity: buildRaritySculpture,
}

/**
 * Lazily builds and caches the full-360° solid 3D mesh for any of the 6 trophy sculptures.
 */
export function getTrophyGeometry(sculpture: TrophySculptureKey): TrophyMeshData {
  let hit = geometryCache.get(sculpture)
  if (!hit) {
    hit = sculptureBuilders[sculpture]()
    geometryCache.set(sculpture, hit)
  }
  return hit
}

/**
 * Convenience export matching test & legacy callers; defaults to `'open'` when omitted.
 */
export function buildTrophyGeometry(sculpture: TrophySculptureKey = 'open'): TrophyMeshData {
  return getTrophyGeometry(sculpture)
}

// --- Optional Static Shelf Thumbnail Loader (kept for fallback / preloading parity) ---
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

type SculptureGpuBuffers = {
  posBuf: WebGLBuffer
  normBuf: WebGLBuffer
  uvBuf: WebGLBuffer
  matBuf: WebGLBuffer
  partBuf: WebGLBuffer
  idxBuf: WebGLBuffer
  indexCount: number
}

export class TrophyWebGLRenderer {
  readonly gl: WebGLRenderingContext
  private program: WebGLProgram
  private meshCache = new Map<TrophySculptureKey, SculptureGpuBuffers>()
  private rotBuf = new Float32Array(9)
  private snapProjBuf = new Float32Array(16)
  private snapModelBuf = new Float32Array(16)
  private loc: Record<string, WebGLUniformLocation | null>
  private aPos: number
  private aNorm: number
  private aUv: number
  private aMat: number
  private aPart: number

  constructor(canvas: HTMLCanvasElement) {
    const gl =
      (canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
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

    this.aPos = gl.getAttribLocation(prog, 'aPos')
    this.aNorm = gl.getAttribLocation(prog, 'aNorm')
    this.aUv = gl.getAttribLocation(prog, 'aUv')
    this.aMat = gl.getAttribLocation(prog, 'aMat')
    this.aPart = gl.getAttribLocation(prog, 'aPart')

    this.loc = {
      uProj: gl.getUniformLocation(prog, 'uProj'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uRot: gl.getUniformLocation(prog, 'uRot'),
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
  }

  private getOrUploadMesh(sculpture: TrophySculptureKey): SculptureGpuBuffers {
    let entry = this.meshCache.get(sculpture)
    if (entry) return entry

    const gl = this.gl
    const geom = getTrophyGeometry(sculpture)
    const makeBuf = (target: number, data: BufferSource) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(target, b)
      gl.bufferData(target, data, gl.STATIC_DRAW)
      return b
    }

    entry = {
      posBuf: makeBuf(gl.ARRAY_BUFFER, geom.positions),
      normBuf: makeBuf(gl.ARRAY_BUFFER, geom.normals),
      uvBuf: makeBuf(gl.ARRAY_BUFFER, geom.uvs),
      matBuf: makeBuf(gl.ARRAY_BUFFER, geom.mats),
      partBuf: makeBuf(gl.ARRAY_BUFFER, geom.parts),
      idxBuf: makeBuf(gl.ELEMENT_ARRAY_BUFFER, geom.indices),
      indexCount: geom.indices.length,
    }
    this.meshCache.set(sculpture, entry)
    return entry
  }

  private bindMesh(mesh: SculptureGpuBuffers) {
    const gl = this.gl
    const bind = (loc: number, buf: WebGLBuffer, size: number) => {
      if (loc < 0) return
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
    }
    bind(this.aPos, mesh.posBuf, 3)
    bind(this.aNorm, mesh.normBuf, 3)
    bind(this.aUv, mesh.uvBuf, 2)
    bind(this.aMat, mesh.matBuf, 1)
    bind(this.aPart, mesh.partBuf, 1)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf)
  }

  isContextLost() {
    return this.gl.isContextLost()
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
  }

  drawTrophy(params: {
    proj: Float32Array
    model: Float32Array
    spec: TrophyVisualSpec
    pointerX: number
    pointerY: number
    time: number
    flash?: number
    alpha?: number
    ringCount?: number
  }) {
    const gl = this.gl
    const mesh = this.getOrUploadMesh(params.spec.sculpture)
    this.bindMesh(mesh)

    const [r, g, b] = hexToRgb(params.spec.accentHex)
    const defaultRingCount = params.spec.won
      ? params.spec.tier === 4
        ? 2
        : params.spec.tier === 3
          ? 1
          : 0
      : 0
    const ringCount = params.ringCount ?? defaultRingCount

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

    gl.uniformMatrix4fv(this.loc.uProj, false, params.proj)
    gl.uniformMatrix4fv(this.loc.uModel, false, params.model)
    gl.uniformMatrix3fv(this.loc.uRot, false, rot)
    gl.uniform3f(this.loc.uAccent, r, g, b)
    gl.uniform1f(this.loc.uTier, params.spec.tier)
    gl.uniform1f(this.loc.uWon, params.spec.won ? 1 : 0)
    gl.uniform2f(this.loc.uPointer, params.pointerX, params.pointerY)
    gl.uniform1f(this.loc.uTime, params.time)
    gl.uniform1f(this.loc.uHolo, params.spec.holo)
    gl.uniform1f(this.loc.uFlash, params.flash ?? 0)
    gl.uniform1f(this.loc.uAlpha, params.alpha ?? 1)
    gl.uniform1f(this.loc.uRingCount, ringCount)

    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0)
  }

  /**
   * Deterministic single-frame Studio PBR render helper using the exact shared camera framing
   * contract — used for baking 1:1 0° shelf WebP thumbnails and multi-angle headless QA sheets.
   */
  renderTrophySnapshot(params: {
    width: number
    height: number
    spec: TrophyVisualSpec
    yaw?: number
    pitch?: number
    roll?: number
    scale?: number
    floatY?: number
    pointerX?: number
    pointerY?: number
    time?: number
    flash?: number
    alpha?: number
    hostScale?: number
    ringCount?: number
  }) {
    const w = Math.max(2, Math.round(params.width))
    const h = Math.max(2, Math.round(params.height))
    const proj = trophyProjectionMatrix(w / h, params.hostScale ?? 1, this.snapProjBuf)
    const model = trophyModelMatrix(
      {
        yaw: params.yaw ?? 0,
        pitch: params.pitch ?? 0,
        roll: params.roll ?? 0,
        scale: params.scale ?? 1,
        floatY: params.floatY ?? 0,
      },
      this.snapModelBuf,
    )
    this.beginFrame(w, h)
    this.drawTrophy({
      proj,
      model,
      spec: params.spec,
      pointerX: params.pointerX ?? 0,
      pointerY: params.pointerY ?? 0,
      time: params.time ?? 0,
      flash: params.flash ?? 0,
      alpha: params.alpha ?? 1,
      ringCount: params.ringCount,
    })
  }

  dispose() {
    const gl = this.gl
    for (const mesh of this.meshCache.values()) {
      gl.deleteBuffer(mesh.posBuf)
      gl.deleteBuffer(mesh.normBuf)
      gl.deleteBuffer(mesh.uvBuf)
      gl.deleteBuffer(mesh.matBuf)
      gl.deleteBuffer(mesh.partBuf)
      gl.deleteBuffer(mesh.idxBuf)
    }
    this.meshCache.clear()
    gl.deleteProgram(this.program)
  }
}

export type TrophyPoolSlot = 'trophy-focus' | 'trophy-stage' | 'trophy-shelf'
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
