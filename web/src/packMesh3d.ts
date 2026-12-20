/**
 * Zero-dependency, persistent-pool WebGL 3D Foil Booster Pack Engine.
 * - Maps ./pack.webp onto a closed foil pouch with serrated heat seals.
 * - Moves hue rotation, micro-ribbed silver foil crimps, organic foil crinkle lighting,
 *   and silhouette-matched metallic back shading 100% onto the GPU (0ms pack switch, zero CPU filter lag).
 * - Implements 100B VTubers tactile top-seal tear/curl and vt-snap-pack 3D launch physics.
 * - Pools reusable WebGL canvas+renderer instances to prevent context leaks and 0ms remounts.
 */

export const PACK_SEAM_Y = 0.651

export type PackVisualSpec = {
  key: string
  label: string
  hue: number
  tint: string
  size: number
  holo?: number // 0.25..1.0 holographic sheen strength
}

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec2 aUv;
attribute float aSide; // +1 front, -1 back
attribute float aSeal; // 1 top tear strip, 0 body

uniform mat4 uProj;
uniform mat4 uModel;
uniform float uTear;     // 0..1 interactive tear progress
uniform float uTearDir;  // -1 left-to-right or +1 right-to-left
uniform float uOpenAnim; // 0..1 post-tear vt-snap-pack launch animation
uniform float uTime;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying float vSide;
varying float vTearGlow;
varying float vSealAlpha;
varying vec2 vLocal;

void main() {
  vec3 pos = aPos;
  vec3 norm = aNorm;

  // Aligned with pack.webp top heat-crimp fold (splitV = 0.934 -> y = 0.651)
  const float SEAM_Y = 0.651;

  float sweepCoord = uTearDir >= 0.0 ? (aPos.x + 0.5) : (0.5 - aPos.x);
  float effectiveTear = max(uTear, smoothstep(0.0, 0.22, uOpenAnim));
  float localTear = clamp((effectiveTear * 1.42 - sweepCoord * 0.48), 0.0, 1.0);

  // Subtle foil tension vibration during active tear or opening charge
  float chargePhase = smoothstep(0.0, 0.16, uOpenAnim) * (1.0 - smoothstep(0.18, 0.34, uOpenAnim));
  float trembleAmt = uTear * 0.0045 + chargePhase * 0.011;
  pos.x += sin(uTime * 74.0 + aPos.y * 8.0) * trembleAmt;
  pos.y += cos(uTime * 61.0 + aPos.x * 7.0) * trembleAmt * 0.6;

  // Brief anticipation squeeze before snap-open (0..0.20)
  float squeezePrep = sin(clamp(uOpenAnim / 0.22, 0.0, 1.0) * 3.14159) * 0.048;
  pos.xy *= (1.0 - squeezePrep);

  if (aSeal > 0.5) {
    float peel = localTear * localTear;
    float curl = peel * 1.28;
    float dy = pos.y - SEAM_Y;
    // Bend the crimped top strip upward & forward like real peeling aluminum foil
    pos.y = SEAM_Y + dy * cos(curl) + peel * 0.125;
    pos.z += sin(curl) * (dy + 0.055) * 0.92 + peel * 0.11;
    pos.x += uTearDir * peel * 0.11;

    // vt-snap-pack phase: top crimped strip detaches cleanly and tumbles upward away
    if (uOpenAnim > 0.16) {
      float t = clamp((uOpenAnim - 0.16) / 0.84, 0.0, 1.0);
      float ease = t * t;
      pos.x += uTearDir * (t * 0.28 + ease * 0.78);
      pos.y += t * 0.36 + ease * 0.92;
      pos.z += t * 0.25 + ease * 0.42;
      float ang = uTearDir * (t * 0.55 + ease * 1.45);
      float ca = cos(ang), sa = sin(ang);
      vec2 pivot = vec2(0.0, SEAM_Y + 0.05);
      vec2 rel = pos.xy - pivot;
      pos.xy = vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca) + pivot;
    }
  } else {
    // Subtle organic pinch along the open lip while tearing
    float squeeze = effectiveTear * 0.028;
    pos.x *= (1.0 - squeeze * smoothstep(0.28, SEAM_Y, pos.y));
    // Mouth slightly opens forward/backward as seal detaches
    float mouthOpen = smoothstep(0.18, 0.48, uOpenAnim) * smoothstep(0.38, SEAM_Y, pos.y);
    pos.z += aSide * mouthOpen * 0.065;

    // In-place buoyant lift + 180-deg 3D flip handoff (zero fade-out/disappear feel)
    if (uOpenAnim > 0.18) {
      float flipT = clamp((uOpenAnim - 0.18) / 0.82, 0.0, 1.0);
      float ease = flipT < 0.5
        ? 4.0 * flipT * flipT * flipT
        : 1.0 - pow(-2.0 * flipT + 2.0, 3.0) * 0.5;
      float liftArc = sin(flipT * 3.14159);
      float yawFlip = uTearDir * 3.14159 * ease;
      float pitchTilt = liftArc * 0.14;
      float cy = cos(yawFlip), sy = sin(yawFlip);
      float cx = cos(pitchTilt), sx = sin(pitchTilt);
      vec3 p1 = vec3(pos.x, pos.y * cx - pos.z * sx, pos.y * sx + pos.z * cx);
      pos = vec3(p1.x * cy + p1.z * sy, p1.y, -p1.x * sy + p1.z * cy);
      vec3 n1 = vec3(norm.x, norm.y * cx - norm.z * sx, norm.y * sx + norm.z * cx);
      norm = vec3(n1.x * cy + n1.z * sy, n1.y, -n1.x * sy + n1.z * cy);
      pos.y += liftArc * 0.16;
      pos.z += liftArc * 0.28;
    }
  }

  // Incandescent cyan-white light spilling from the exact perforation seam y = SEAM_Y
  float seamDist = abs(aPos.y - SEAM_Y);
  float slitMask = smoothstep(-0.08, 0.14, effectiveTear * 1.32 - sweepCoord);
  float openPulse = smoothstep(0.02, 0.26, uOpenAnim) * (1.0 - smoothstep(0.68, 1.0, uOpenAnim));
  float tearGlow = exp(-seamDist * 56.0) * max(uTear * 1.15, openPulse * 1.85) * max(slitMask, openPulse);

  vec4 mvPos = uModel * vec4(pos, 1.0);
  gl_Position = uProj * mvPos;
  vViewPos = -mvPos.xyz;
  vNormal = normalize(mat3(uModel) * norm);
  vUv = aUv;
  vSide = aSide;
  vTearGlow = clamp(tearGlow, 0.0, 2.2);
  vSealAlpha = aSeal > 0.5 ? (1.0 - smoothstep(0.28, 0.72, uOpenAnim)) : 1.0;
  vLocal = aPos.xy;
}
`

const FRAG_SRC = `
uniform sampler2D uFrontTex;
uniform sampler2D uBackTex;
uniform vec3 uTint;
uniform float uHue;      // degrees for exact GPU CSS hue-rotate
uniform vec2 uPointer;   // -1..1
uniform float uTime;
uniform float uHolo;
uniform float uFlash;    // 0..1 pack-switch / tap specular flash sweep
uniform float uHover;    // 0..1 pointer hover presence for 3D-attached seam shimmer
uniform float uAlpha;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying float vSide;
varying float vTearGlow;
varying float vSealAlpha;
varying vec2 vLocal;

vec3 rainbow(float t) {
  return 0.56 + 0.44 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

// Exact W3C SVG/CSS feColorMatrix hueRotate for 0ms GPU color variants
vec3 hueRotate(vec3 col, float deg) {
  float rad = deg * 0.017453292519943295;
  float c = cos(rad);
  float s = sin(rad);
  vec3 r0 = vec3(0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928);
  vec3 r1 = vec3(0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283);
  vec3 r2 = vec3(0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072);
  return clamp(vec3(dot(col, r0), dot(col, r1), dot(col, r2)), 0.0, 1.0);
}

void main() {
  // The mesh defines the silhouette. Transparent ink at the edge reveals foil, never the scene.
  vec3 foil = mix(vec3(0.56, 0.55, 0.68), uTint, 0.38);
  vec3 baseCol;
  if (vUv.x < 0.0) {
    // vSide runs from -1 to +1 across the thickness of the welded rim.
    baseCol = foil * (0.55 + 0.40 * abs(vSide) + 0.32 * exp(-vSide * vSide * 32.0));
  } else if (vSide > 0.0) {
    vec4 frontSample = texture2D(uFrontTex, vUv);
    baseCol = mix(foil, hueRotate(frontSample.rgb, uHue), frontSample.a);
  } else {
    vec4 backSample = texture2D(uBackTex, vUv);
    vec3 rotatedBack = hueRotate(backSample.rgb, uHue);
    // Keep neutral white text/barcode crisp on back face
    float sat = max(max(backSample.r, backSample.g), backSample.b) - min(min(backSample.r, backSample.g), backSample.b);
    baseCol = mix(backSample.rgb, rotatedBack, smoothstep(0.04, 0.24, sat));
  }

  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewPos);

  // Micro-ribbed metallic normal perturbation on top & bottom heat crimps (100B VTubers silver tooth glint!)
  float isCrimp = smoothstep(0.625, 0.665, abs(vLocal.y));
  float ribWave = sin(vLocal.x * 235.0);
  N.x += ribWave * 0.36 * isCrimp * vSide;

  // Subtle organic pillow-foil wrinkle micro-normal along edges so highlights bend realistically
  float edgeBand = smoothstep(0.32, 0.49, abs(vLocal.x)) * (1.0 - isCrimp);
  N.x += sin(vLocal.y * 24.0 + vLocal.x * 18.0) * 0.095 * edgeBand * vSide;
  N.y += cos(vLocal.y * 19.0 - vLocal.x * 15.0) * 0.065 * edgeBand * vSide;
  N = normalize(N);

  // Studio 3-point foil lighting: crisp upper-left catchlight + pointer-tracking sheen + rim kick
  vec3 L1 = normalize(vec3(-0.36 + uPointer.x * 0.92 + sin(uTime * 0.65) * 0.14, 0.72 - uPointer.y * 0.78, 1.32));
  vec3 L2 = normalize(vec3(0.78, -0.32, 0.95));
  vec3 L3 = normalize(vec3(-0.62, 0.85, 0.62));

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);

  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);
  vec3 H3 = normalize(L3 + V);
  float ndh1 = max(dot(N, H1), 0.0);
  float ndh2 = max(dot(N, H2), 0.0);
  float ndh3 = max(dot(N, H3), 0.0);

  // Anisotropic foil satin band + mirror-sharp specular hotspot
  float foilBand = pow(ndh1, 12.0) * 0.38 + pow(ndh1, 68.0) * 0.82;
  float upperGlint = pow(ndh3, 28.0) * 0.42;
  float rimSpec = pow(ndh2, 20.0) * 0.30;

  // Crisp silvery vertical teeth sparkle along top/bottom crimps
  float crimpSilver = step(0.0, vUv.x) * isCrimp * (0.24 + 0.78 * pow(ndh1, 16.0) + 0.45 * pow(ndh3, 22.0)) * (0.55 + 0.45 * ribWave);

  // Smooth luxury diagonal foil sweep + pack-switch flash wave
  float sweepPos = mod(uTime * 0.36, 3.8) - 1.4;
  float diag = vLocal.x * 0.78 + vLocal.y * 0.42 - sweepPos;
  float sweepGlint = exp(-diag * diag * 28.0) * 0.30;

  float flashPos = (1.0 - uFlash) * 2.6 - 1.3;
  float flashDiag = vLocal.x * 0.85 - vLocal.y * 0.35 - flashPos;
  float flashGlint = uFlash * exp(-flashDiag * flashDiag * 22.0) * 0.85;

  // Fresnel rim & iridescent holographic foil shimmer
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  float holoPhase = dot(N, V) * 2.1 + vLocal.x * 0.92 - vLocal.y * 0.58 + uTime * 0.14 + uPointer.x * 0.55;
  vec3 holoCol = mix(uTint, rainbow(holoPhase), 0.64);

  // Combine metallic shading while keeping rich artwork contrast and bright silver crimps
  vec3 lit = baseCol * (0.68 + diff1 * 0.42 + diff2 * 0.15);
  lit += mix(vec3(1.0), uTint, 0.28) * (foilBand + sweepGlint + upperGlint * 0.65) * 0.56;
  lit += uTint * rimSpec * 0.38;
  lit += vec3(0.96, 0.97, 1.0) * crimpSilver * 0.52;
  lit += holoCol * fresnel * (0.34 + uHolo * 0.44);
  lit += holoCol * pow(ndh1, 10.0) * uHolo * 0.22;
  lit += mix(vec3(1.0), uTint, 0.35) * flashGlint;

  // Subtle incandescent cyan-white perforation glow when tearing or snapping open
  vec3 seamLight = mix(vec3(0.75, 0.97, 1.0), uTint, 0.32) * vTearGlow * 1.55;
  lit += seamLight;

  // 3D-attached pearlescent tear-seam shimmer along y = 0.651 on front face
  // Moves/floats/tilts in exact 3D lockstep with the foil mesh (zero detached 2D overlay line!)
  float seamEdgeFade = smoothstep(0.49, 0.36, abs(vLocal.x));
  float seamBand = exp(-abs(vLocal.y - 0.651) * 180.0) * seamEdgeFade * step(0.0, vSide);
  float seamTravel = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(vLocal.x * 5.2 - uTime * 3.6), 2.0);
  float seamDots = 0.35 + 0.65 * smoothstep(0.05, 0.65, sin(vLocal.x * 110.0));
  lit += mix(vec3(0.86, 0.98, 1.0), uTint, 0.35) * seamBand * (0.09 * seamDots + uHover * 0.44 * seamTravel);

  gl_FragColor = vec4(lit, uAlpha * vSealAlpha);
}
`

const rgbCache = new Map<string, [number, number, number]>()

export function hexToRgb(hex: string): [number, number, number] {
  const hit = rgbCache.get(hex)
  if (hit) return hit
  const clean = hex.replace('#', '')
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16)
  const rgb: [number, number, number] = Number.isNaN(num)
    ? [0.76, 0.65, 1]
    : [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255]
  rgbCache.set(hex, rgb)
  return rgb
}

export function mat4Perspective(
  fovRad: number,
  aspect: number,
  near: number,
  far: number,
  out: Float32Array = new Float32Array(16),
): Float32Array {
  const f = 1 / Math.tan(fovRad / 2)
  const nf = 1 / (near - far)
  out[0] = f / aspect
  out[1] = 0
  out[2] = 0
  out[3] = 0
  out[4] = 0
  out[5] = f
  out[6] = 0
  out[7] = 0
  out[8] = 0
  out[9] = 0
  out[10] = (far + near) * nf
  out[11] = -1
  out[12] = 0
  out[13] = 0
  out[14] = 2 * far * near * nf
  out[15] = 0
  return out
}

export function mat4Model(
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  scale: number,
  out: Float32Array = new Float32Array(16),
): Float32Array {
  const cx = Math.cos(rx), sx = Math.sin(rx)
  const cy = Math.cos(ry), sy = Math.sin(ry)
  const cz = Math.cos(rz), sz = Math.sin(rz)

  // R = Rz * Ry * Rx
  const r00 = cz * cy
  const r01 = cz * sy * sx - sz * cx
  const r02 = cz * sy * cx + sz * sx
  const r10 = sz * cy
  const r11 = sz * sy * sx + cz * cx
  const r12 = sz * sy * cx - cz * sx
  const r20 = -sy
  const r21 = cy * sx
  const r22 = cy * cx

  out[0] = r00 * scale
  out[1] = r10 * scale
  out[2] = r20 * scale
  out[3] = 0
  out[4] = r01 * scale
  out[5] = r11 * scale
  out[6] = r21 * scale
  out[7] = 0
  out[8] = r02 * scale
  out[9] = r12 * scale
  out[10] = r22 * scale
  out[11] = 0
  out[12] = tx
  out[13] = ty
  out[14] = tz
  out[15] = 1
  return out
}

/**
 * Matches VERT_SRC body lift/flip kinematics so 2D optical effects lock 1:1 to the moving 3D pouch.
 */
export function computeOpenBodyPose(openAnim: number, tearDir: number) {
  if (openAnim <= 0.18) {
    return { flipT: 0, liftArc: 0, liftY: 0, liftZ: 0, yawFlip: 0, pitchTilt: 0 }
  }
  const flipT = Math.max(0, Math.min(1, (openAnim - 0.18) / 0.82))
  const ease =
    flipT < 0.5 ? 4 * flipT * flipT * flipT : 1 - Math.pow(-2 * flipT + 2, 3) * 0.5
  const liftArc = Math.sin(flipT * Math.PI)
  return {
    flipT,
    liftArc,
    liftY: liftArc * 0.16,
    liftZ: liftArc * 0.28,
    yawFlip: tearDir * Math.PI * ease,
    pitchTilt: liftArc * 0.14,
  }
}

/**
 * Projects a local 3D point on the pack mesh through model & projection matrices into WebGL NDC (-1..+1).
 */
export function projectLocalPoint(
  lx: number,
  ly: number,
  lz: number,
  proj: Float32Array,
  model: Float32Array,
): { ndcX: number; ndcY: number; depth: number } {
  const vx = model[0] * lx + model[4] * ly + model[8] * lz + model[12]
  const vy = model[1] * lx + model[5] * ly + model[9] * lz + model[13]
  const vz = model[2] * lx + model[6] * ly + model[10] * lz + model[14]
  const vw = model[3] * lx + model[7] * ly + model[11] * lz + model[15]

  const cx = proj[0] * vx + proj[4] * vy + proj[8] * vz + proj[12] * vw
  const cy = proj[1] * vx + proj[5] * vy + proj[9] * vz + proj[13] * vw
  const cz = proj[2] * vx + proj[6] * vy + proj[10] * vz + proj[14] * vw
  const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15] * vw
  const invW = Math.abs(cw) > 1e-5 ? 1 / cw : 1
  return { ndcX: cx * invW, ndcY: cy * invW, depth: cz * invW }
}

type PouchGeometry = {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  sides: Float32Array
  seals: Float32Array
  indices: Uint16Array
}

let cachedGeometry: PouchGeometry | null = null

/**
 * Body and tear strip meet at PACK_SEAM_Y. Each has its own side walls so
 * detaching the strip opens the mouth without pulling triangles off the sides.
 */
export function buildPouchGeometry(): PouchGeometry {
  if (cachedGeometry) return cachedGeometry
  // Match the 40 teeth and the narrow transparent margins of the 512 × 768 artwork.
  const nx = 40
  const stride = nx + 1
  const splitV = 0.5 + PACK_SEAM_Y / 1.5
  const toothBase = 8 / 768
  const toothTip = 2 / 768

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const sides: number[] = []
  const seals: number[] = []
  const indices: number[] = []

  function smoothstep(edge0: number, edge1: number, x: number) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)
  }

  function surfaceZ(u: number, v: number, side: number): number {
    const nxCoord = u * 2 - 1 // -1..1
    const nyCoord = v * 2 - 1 // -1..1
    const absY = Math.abs(nyCoord)

    // Sleek heat-crimped top & bottom borders (absY > 0.865)
    const bodyMaskY = 1 - smoothstep(0.76, 0.88, absY)
    const edgeMaskX = Math.pow(Math.max(0, Math.cos((nxCoord * Math.PI) / 2)), 0.68)
    const edgeMaskY = Math.pow(Math.max(0, Math.cos(((nyCoord / 0.88) * Math.PI) / 2)), 0.62)

    // Balanced realistic foil pillow belly (crisp profile when turned 90°)
    let z = 0.135 * edgeMaskX * (absY < 0.88 ? edgeMaskY : 0) * bodyMaskY

    // The embossed ribs end at the same thickness on both corner welds.
    const crimpMask = smoothstep(0.84, 0.885, absY)
    const crimpRib = Math.sin(nxCoord * 18 * Math.PI) * 0.0025 * crimpMask
    const crimpThickness = 0.0035 * crimpMask

    // Leave a finite thickness at the weld even where the pillow tapers to zero.
    const baseThick = 0.0055

    // Physical booster back center vertical fin seam
    let backFin = 0
    if (side < 0 && absY < 0.85) {
      const finDist = Math.abs(nxCoord)
      backFin = Math.exp(-finDist * finDist * 195) * 0.024 * bodyMaskY
    }

    z = (z + baseThick + crimpThickness + crimpRib + backFin) * side
    return z
  }

  function surfaceNormal(u: number, v: number, side: number): [number, number, number] {
    const eps = 0.005
    const u0 = Math.max(0, u - eps), u1 = Math.min(1, u + eps)
    const v0 = Math.max(0, v - eps), v1 = Math.min(1, v + eps)
    const dzdu = (surfaceZ(u1, v, side) - surfaceZ(u0, v, side)) / ((u1 - u0) * 1.0)
    const dzdv = (surfaceZ(u, v1, side) - surfaceZ(u, v0, side)) / ((v1 - v0) * 1.5)
    const nxV = -dzdu * side
    const nyV = -dzdv * side
    const nzV = side
    const len = Math.hypot(nxV, nyV, nzV) || 1
    return [nxV / len, nyV / len, nzV / len]
  }

  function addGrid(vMin: number, vMax: number, rows: number, side: number, seal: number) {
    const base = sides.length
    function vertex(u: number, v: number) {
      // The heat seals flare slightly wider than the two long folded edges.
      const margin = (18 - 9 * smoothstep(0.79, 0.93, Math.abs(v * 2 - 1))) / 512
      const x = (u - 0.5) * (1 - 2 * margin)
      const index = sides.length
      positions.push(x, (v - 0.5) * 1.5, surfaceZ(u, v, side))
      normals.push(...surfaceNormal(u, v, side))
      uvs.push(0.5 + side * x, 1 - v)
      sides.push(side)
      seals.push(seal)
      return index
    }
    function triangle(a: number, b: number, c: number) {
      if (side > 0) indices.push(a, b, c)
      else indices.push(a, c, b)
    }

    const left: number[] = []
    const right: number[] = []
    for (let j = 0; j <= rows; j++) {
      const v = vMin + (vMax - vMin) * (j / rows)
      const start = base + j * stride
      left.push(start)
      right.push(start + nx)
      for (let i = 0; i <= nx; i++) {
        const d = vertex(i / nx, v)
        if (!i || !j) continue
        const a = d - stride - 1
        triangle(a, a + 1, d)
        triangle(a, d, d - 1)
      }
    }

    // Trace each edge counterclockwise as seen from the front. Model the teeth
    // themselves so their tips and valleys have a matching edge even at 90°.
    const end = seal ? base + rows * stride : base
    const teeth = [end]
    for (let i = 0; i < nx; i++) {
      const tip = vertex((i + 0.5) / nx, seal ? 1 - toothTip : toothTip)
      const a = end + i
      if (seal) triangle(a, a + 1, tip)
      else triangle(a + 1, a, tip)
      teeth.push(tip, a + 1)
    }
    return { left: left.reverse(), right, teeth: seal ? teeth.reverse() : teeth }
  }

  function joinEdge(front: number[], back: number[], normalX: number, normalY: number) {
    // Duplicate only the attributes that need a sharp material/normal boundary.
    // Keep positions, side and seal identical for all GPU tear and flip transforms.
    const start = sides.length
    for (let i = 0; i < front.length; i++) {
      for (const source of [front[i], back[i]]) {
        const p = source * 3
        positions.push(positions[p], positions[p + 1], positions[p + 2])
        normals.push(normalX, normalY, 0)
        uvs.push(-1, 0) // Unprinted metallic rim, independent of the artwork alpha.
        sides.push(sides[source])
        seals.push(seals[source])
      }
      if (!i) continue
      const a = start + (i - 1) * 2
      indices.push(a, a + 1, a + 3, a, a + 3, a + 2)
    }
  }

  function addSection(vMin: number, vMax: number, rows: number, seal: number) {
    const front = addGrid(vMin, vMax, rows, 1, seal)
    const back = addGrid(vMin, vMax, rows, -1, seal)
    joinEdge(front.left, back.left, -1, 0)
    joinEdge(front.right, back.right, 1, 0)
    joinEdge(front.teeth, back.teeth, 0, seal ? 1 : -1)
  }

  addSection(toothBase, splitV, 24, 0)
  addSection(splitV, 1 - toothBase, 3, 1)

  cachedGeometry = {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    sides: new Float32Array(sides),
    seals: new Float32Array(seals),
    indices: new Uint16Array(indices),
  }
  return cachedGeometry
}

let sharedArtworkImg: HTMLImageElement | null = null
let sharedArtworkPromise: Promise<HTMLImageElement | null> | null = null

export function getLoadedPackArtwork(): HTMLImageElement | null {
  return sharedArtworkImg?.complete && sharedArtworkImg.naturalWidth > 0 ? sharedArtworkImg : null
}

export function loadPackArtwork(): Promise<HTMLImageElement | null> {
  const ready = getLoadedPackArtwork()
  if (ready) return Promise.resolve(ready)
  if (sharedArtworkPromise) return sharedArtworkPromise
  sharedArtworkPromise = new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    if ('fetchPriority' in img) {
      ;(img as HTMLImageElement & { fetchPriority: string }).fetchPriority = 'high'
    }
    const done = () => {
      sharedArtworkImg = img
      resolve(img)
    }
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(done, done)
      } else {
        done()
      }
    }
    img.onerror = () => {
      sharedArtworkPromise = null
      resolve(null)
    }
    img.src = './pack.webp'
  })
  return sharedArtworkPromise
}

let sharedFallbackFront: HTMLCanvasElement | null = null
let sharedBackCanvas: HTMLCanvasElement | null = null

function getFallbackFrontCanvas(): HTMLCanvasElement {
  if (sharedFallbackFront) return sharedFallbackFront
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 384
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createLinearGradient(0, 0, 256, 384)
  grad.addColorStop(0, '#3a246b')
  grad.addColorStop(0.5, '#1b1438')
  grad.addColorStop(1, '#44267a')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 384)
  sharedFallbackFront = canvas
  return canvas
}

/**
 * Single neutral cosmic metallic foil back texture (512×768) generated ONCE and hue-tinted on GPU.
 * Styled to match 100B VTubers' physical back foil (center fin seam, heartbeat/soundwave & barcode).
 */
function getSharedBackCanvas(): HTMLCanvasElement {
  if (sharedBackCanvas) return sharedBackCanvas
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 768
  const ctx = canvas.getContext('2d')!

  const bg = ctx.createLinearGradient(0, 0, 512, 768)
  bg.addColorStop(0, '#362368')
  bg.addColorStop(0.32, '#1a1333')
  bg.addColorStop(0.68, '#231947')
  bg.addColorStop(1, '#3c2570')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 768)

  // Concentric vinyl orbit rings
  ctx.strokeStyle = 'rgba(218, 194, 255, 0.25)'
  ctx.lineWidth = 2
  for (let r = 74; r <= 206; r += 26) {
    ctx.beginPath()
    ctx.arc(256, 340, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Metallic center vertical fin-seal flap (physical booster pouch detail)
  const fin = ctx.createLinearGradient(232, 0, 280, 0)
  fin.addColorStop(0, 'rgba(0,0,0,0.42)')
  fin.addColorStop(0.36, 'rgba(255,255,255,0.28)')
  fin.addColorStop(0.55, 'rgba(255,255,255,0.08)')
  fin.addColorStop(1, 'rgba(0,0,0,0.44)')
  ctx.fillStyle = fin
  ctx.fillRect(232, 52, 48, 664)

  // Top & bottom metallic silver heat-crimped bands
  ctx.fillStyle = 'rgba(225, 220, 245, 0.24)'
  ctx.fillRect(0, 0, 512, 52)
  ctx.fillRect(0, 716, 512, 52)
  ctx.strokeStyle = 'rgba(255,255,255,0.34)'
  ctx.lineWidth = 2
  for (let x = 8; x < 512; x += 10) {
    ctx.beginPath()
    ctx.moveTo(x, 4)
    ctx.lineTo(x, 48)
    ctx.moveTo(x, 720)
    ctx.lineTo(x, 764)
    ctx.stroke()
  }

  // Brand typography (neutral off-white stays pure regardless of GPU uHue)
  ctx.fillStyle = '#f8f5ff'
  ctx.font = 'italic 800 46px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('100B MUSIC', 256, 184)

  ctx.fillStyle = 'rgba(242, 236, 255, 0.82)'
  ctx.font = '600 18px "Space Grotesk", sans-serif'
  ctx.fillText('COLLECTOR FOIL EDITION · 9-TIER RARITY', 256, 224)
  ctx.fillStyle = 'rgba(226, 218, 255, 0.65)'
  ctx.font = '500 16px "Space Grotesk", sans-serif'
  ctx.fillText('N · UC · R · SR · SSR · UR · SP · SSP · SEC', 256, 256)

  // Acoustic waveform pulse emblem (parallel to 100B VTubers back heartbeat waveform)
  ctx.strokeStyle = '#d4b5ff'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  for (let i = -9; i <= 9; i++) {
    const h = 16 + Math.abs(Math.sin(i * 0.72) * Math.cos(i * 0.34)) * 62
    const x = 256 + i * 15
    ctx.beginPath()
    ctx.moveTo(x, 412 - h / 2)
    ctx.lineTo(x, 412 + h / 2)
    ctx.stroke()
  }

  // Crisp collector barcode panel
  ctx.fillStyle = '#f5f5f7'
  ctx.fillRect(154, 566, 204, 78)
  ctx.fillStyle = '#121218'
  for (let i = 0; i < 42; i++) {
    const w = (i * 7 + 3) % 3 === 0 ? 4 : 2
    ctx.fillRect(166 + i * 4.3, 576, w, 46)
  }
  ctx.font = '700 13px monospace'
  ctx.fillText('100B-MUSIC-FOIL-SERIES', 256, 636)

  sharedBackCanvas = canvas
  return canvas
}

export class PackWebGLRenderer {
  readonly gl: WebGLRenderingContext
  private program: WebGLProgram
  private indexCount: number
  private posBuf: WebGLBuffer
  private normBuf: WebGLBuffer
  private uvBuf: WebGLBuffer
  private sideBuf: WebGLBuffer
  private sealBuf: WebGLBuffer
  private idxBuf: WebGLBuffer
  private frontTex: WebGLTexture
  private backTex: WebGLTexture
  private uploadedArtwork: HTMLImageElement | null = null
  private loc: Record<string, WebGLUniformLocation | null>
  private attr: Record<string, number>

  constructor(canvas: HTMLCanvasElement) {
    if (typeof WebGLRenderingContext === 'undefined') throw new Error('WebGL unavailable')
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('WebGL unavailable')
    this.gl = gl

    const highp =
      (gl.getShaderPrecisionFormat?.(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) > 0
    const precisionHeader = highp ? 'precision highp float;\n' : 'precision mediump float;\n'
    const vs = this.compile(gl.VERTEX_SHADER, precisionHeader + VERT_SRC)
    const fs = this.compile(gl.FRAGMENT_SHADER, precisionHeader + FRAG_SRC)
    const prog = gl.createProgram()!
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('WebGL link error: ' + gl.getProgramInfoLog(prog))
    }
    this.program = prog
    gl.deleteShader(vs)
    gl.deleteShader(fs)

    const geom = buildPouchGeometry()
    this.indexCount = geom.indices.length
    this.posBuf = this.makeBuffer(gl.ARRAY_BUFFER, geom.positions)
    this.normBuf = this.makeBuffer(gl.ARRAY_BUFFER, geom.normals)
    this.uvBuf = this.makeBuffer(gl.ARRAY_BUFFER, geom.uvs)
    this.sideBuf = this.makeBuffer(gl.ARRAY_BUFFER, geom.sides)
    this.sealBuf = this.makeBuffer(gl.ARRAY_BUFFER, geom.seals)
    this.idxBuf = this.makeBuffer(gl.ELEMENT_ARRAY_BUFFER, geom.indices)

    this.attr = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      aUv: gl.getAttribLocation(prog, 'aUv'),
      aSide: gl.getAttribLocation(prog, 'aSide'),
      aSeal: gl.getAttribLocation(prog, 'aSeal'),
    }
    this.loc = {
      uProj: gl.getUniformLocation(prog, 'uProj'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uFrontTex: gl.getUniformLocation(prog, 'uFrontTex'),
      uBackTex: gl.getUniformLocation(prog, 'uBackTex'),
      uTint: gl.getUniformLocation(prog, 'uTint'),
      uHue: gl.getUniformLocation(prog, 'uHue'),
      uPointer: gl.getUniformLocation(prog, 'uPointer'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uHolo: gl.getUniformLocation(prog, 'uHolo'),
      uTear: gl.getUniformLocation(prog, 'uTear'),
      uTearDir: gl.getUniformLocation(prog, 'uTearDir'),
      uOpenAnim: gl.getUniformLocation(prog, 'uOpenAnim'),
      uFlash: gl.getUniformLocation(prog, 'uFlash'),
      uHover: gl.getUniformLocation(prog, 'uHover'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
    }

    const readyArt = getLoadedPackArtwork()
    this.frontTex = this.uploadTexture(readyArt ?? getFallbackFrontCanvas())
    this.uploadedArtwork = readyArt
    this.backTex = this.uploadTexture(getSharedBackCanvas())

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  }

  private compile(type: number, source: string) {
    const gl = this.gl
    const s = gl.createShader(type)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(s)
      gl.deleteShader(s)
      throw new Error('Shader compile failed: ' + msg)
    }
    return s
  }

  private makeBuffer(target: number, data: ArrayBufferView) {
    const gl = this.gl
    const buf = gl.createBuffer()!
    gl.bindBuffer(target, buf)
    gl.bufferData(target, data, gl.STATIC_DRAW)
    return buf
  }

  private uploadTexture(source: HTMLCanvasElement | HTMLImageElement): WebGLTexture {
    const gl = this.gl
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    return tex
  }

  syncArtwork(artwork: HTMLImageElement | null) {
    if (!artwork || artwork === this.uploadedArtwork || !artwork.complete || !artwork.naturalWidth) return
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, artwork)
    this.uploadedArtwork = artwork
  }

  isContextLost() {
    return this.gl.isContextLost?.() ?? false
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
    gl.useProgram(this.program)

    this.bindAttr(this.posBuf, this.attr.aPos, 3)
    this.bindAttr(this.normBuf, this.attr.aNorm, 3)
    this.bindAttr(this.uvBuf, this.attr.aUv, 2)
    this.bindAttr(this.sideBuf, this.attr.aSide, 1)
    this.bindAttr(this.sealBuf, this.attr.aSeal, 1)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf)
  }

  private bindAttr(buf: WebGLBuffer, loc: number, size: number) {
    if (loc < 0) return
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0)
  }

  drawPack(params: {
    proj: Float32Array
    model: Float32Array
    spec: PackVisualSpec
    artwork: HTMLImageElement | null
    pointerX: number
    pointerY: number
    time: number
    tear?: number
    tearDir?: number
    openAnim?: number
    flash?: number
    hover?: number
    alpha?: number
  }) {
    const gl = this.gl
    this.syncArtwork(params.artwork)
    const [r, g, b] = hexToRgb(params.spec.tint)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.frontTex)
    gl.uniform1i(this.loc.uFrontTex, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.backTex)
    gl.uniform1i(this.loc.uBackTex, 1)

    gl.uniformMatrix4fv(this.loc.uProj, false, params.proj)
    gl.uniformMatrix4fv(this.loc.uModel, false, params.model)
    gl.uniform3f(this.loc.uTint, r, g, b)
    gl.uniform1f(this.loc.uHue, params.spec.hue)
    gl.uniform2f(this.loc.uPointer, params.pointerX, params.pointerY)
    gl.uniform1f(this.loc.uTime, params.time)
    gl.uniform1f(this.loc.uHolo, params.spec.holo ?? 0.45)
    gl.uniform1f(this.loc.uTear, params.tear ?? 0)
    gl.uniform1f(this.loc.uTearDir, params.tearDir ?? 1)
    gl.uniform1f(this.loc.uOpenAnim, params.openAnim ?? 0)
    gl.uniform1f(this.loc.uFlash, params.flash ?? 0)
    gl.uniform1f(this.loc.uHover, params.hover ?? 0)
    gl.uniform1f(this.loc.uAlpha, params.alpha ?? 1)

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
    gl.deleteBuffer(this.sealBuf)
    gl.deleteBuffer(this.idxBuf)
    gl.deleteProgram(this.program)
  }
}

type PooledSlot = 'stage' | 'flight'
type PooledEntry = { canvas: HTMLCanvasElement; renderer: PackWebGLRenderer }
const rendererPool = new Map<PooledSlot, PooledEntry>()

/**
 * Reuses a persistent compiled WebGL canvas+renderer per slot across React mount/unmount cycles.
 * Zero shader recompilation on returning from Reveal/Gallery/Market, and zero WebGL context leaks.
 */
export function acquirePackRenderer(slot: PooledSlot, className: string): PooledEntry {
  const existing = rendererPool.get(slot)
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
    rendererPool.delete(slot)
  }
  const canvas = document.createElement('canvas')
  canvas.className = className
  canvas.setAttribute('aria-hidden', 'true')
  const renderer = new PackWebGLRenderer(canvas)
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault()
    rendererPool.delete(slot)
  })
  const entry = { canvas, renderer }
  rendererPool.set(slot, entry)
  return entry
}

export function releasePackRenderer(slot: PooledSlot) {
  const existing = rendererPool.get(slot)
  if (existing?.canvas.parentNode) {
    existing.canvas.parentNode.removeChild(existing.canvas)
  }
}
