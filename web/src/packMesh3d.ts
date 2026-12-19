/**
 * Lightweight, zero-dependency WebGL 3D Foil Booster Pack Mesh & Metallic Shader.
 * Renders a closed 3D puffed pillow-pouch with vertical-ribbed heat-crimped seams,
 * true 3D thickness, procedural matching foil back, anisotropic metallic specular,
 * rainbow rim sheen, and interactive vertex-level top-seal tear/peel physics.
 */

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
uniform float uOpenAnim; // 0..1 post-tear launch animation
uniform float uTime;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying float vSide;
varying float vSeal;
varying float vTearGlow;
varying vec2 vLocal;

void main() {
  vec3 pos = aPos;
  vec3 norm = aNorm;

  // Interactive top-seal peel & curl along swipe direction
  float tearGlow = 0.0;
  float sweepCoord = uTearDir >= 0.0 ? (aPos.x + 0.5) : (0.5 - aPos.x);
  float localTear = clamp((uTear * 1.35 - sweepCoord * 0.45), 0.0, 1.0);

  if (aSeal > 0.5) {
    float peel = localTear * localTear;
    float curl = peel * 1.15;
    float dy = pos.y - 0.625;
    // Bend the crimped top strip upward & forward like peeling foil
    pos.y = 0.625 + dy * cos(curl) + peel * 0.14;
    pos.z += sin(curl) * (dy + 0.06) * 0.85 + peel * 0.09;
    pos.x += uTearDir * peel * 0.12;

    // Launch torn top strip diagonally away on open
    if (uOpenAnim > 0.001) {
      float t = uOpenAnim;
      float ease = t * t;
      pos.x += uTearDir * ease * 0.85;
      pos.y += ease * 0.95;
      pos.z += ease * 0.45;
      float ang = uTearDir * ease * 1.35;
      float ca = cos(ang), sa = sin(ang);
      vec2 rel = pos.xy - vec2(0.0, 0.68);
      pos.xy = vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca) + vec2(0.0, 0.68);
    }
  } else {
    // Subtle pouch squeeze when tearing / releasing
    float squeeze = uTear * 0.035;
    pos.x *= (1.0 - squeeze * smoothstep(0.2, 0.63, pos.y));
    if (uOpenAnim > 0.001) {
      float t = uOpenAnim;
      float drop = max(0.0, (t - 0.12) / 0.88);
      pos.y -= drop * drop * 0.48;
      pos.z -= drop * 0.18;
    }
  }

  // Incandescent glow right along the perforation seam y = 0.625
  float seamDist = abs(aPos.y - 0.625);
  tearGlow = exp(-seamDist * 52.0) * max(uTear, uOpenAnim * 1.4) * smoothstep(-0.08, 0.12, uTear * 1.25 - sweepCoord);

  vec4 mvPos = uModel * vec4(pos, 1.0);
  gl_Position = uProj * mvPos;
  vViewPos = -mvPos.xyz;
  vNormal = normalize(mat3(uModel) * norm);
  vUv = aUv;
  vSide = aSide;
  vSeal = aSeal;
  vTearGlow = clamp(tearGlow, 0.0, 1.8);
  vLocal = aPos.xy;
}
`

const FRAG_SRC = `
precision mediump float;

uniform sampler2D uFrontTex;
uniform sampler2D uBackTex;
uniform vec3 uTint;
uniform vec2 uPointer; // -1..1
uniform float uTime;
uniform float uHolo;
uniform float uAlpha;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewPos;
varying float vSide;
varying float vSeal;
varying float vTearGlow;
varying vec2 vLocal;

vec3 rainbow(float t) {
  return 0.55 + 0.45 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vViewPos);

  vec4 tex = vSide > 0.0 ? texture2D(uFrontTex, vUv) : texture2D(uBackTex, vUv);
  vec3 baseCol = tex.rgb;

  // Two studio lights: soft orbiting key light + pointer-tracking specular light
  vec3 L1 = normalize(vec3(0.42 + uPointer.x * 0.85 + sin(uTime * 0.7) * 0.15, 0.68 - uPointer.y * 0.72, 1.25));
  vec3 L2 = normalize(vec3(-0.75, -0.35, 0.95));

  float diff1 = max(dot(N, L1), 0.0);
  float diff2 = max(dot(N, L2), 0.0);

  // Anisotropic metallic foil specular highlight
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);
  float ndh1 = max(dot(N, H1), 0.0);
  float ndh2 = max(dot(N, H2), 0.0);

  // Broad metallic satin sheen + sharp mirror highlight
  float foilBand = pow(ndh1, 14.0) * 0.42 + pow(ndh1, 72.0) * 0.72;
  float rimSpec = pow(ndh2, 22.0) * 0.28;

  // Extra crisp vertical-rib glint on crimped top & bottom seals
  float isCrimp = smoothstep(0.58, 0.635, abs(vLocal.y));
  float crimpGlint = isCrimp * (0.18 + 0.55 * pow(ndh1, 24.0)) * (0.6 + 0.4 * sin(vLocal.x * 160.0));

  // Diagonal animated foil sweep (subtle luxury gleam)
  float sweepPos = mod(uTime * 0.32, 3.6) - 1.3;
  float diag = vLocal.x * 0.75 + vLocal.y * 0.45 - sweepPos;
  float sweepGlint = exp(-diag * diag * 32.0) * 0.34;

  // Fresnel rim & iridescent holo foil shimmer
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  float holoPhase = dot(N, V) * 1.9 + vLocal.x * 0.85 - vLocal.y * 0.6 + uTime * 0.12 + uPointer.x * 0.5;
  vec3 holoCol = mix(uTint, rainbow(holoPhase), 0.62);

  // Combine metallic shading while keeping rich artwork contrast
  vec3 lit = baseCol * (0.64 + diff1 * 0.46 + diff2 * 0.16);
  lit += mix(vec3(1.0), uTint, 0.35) * (foilBand + sweepGlint) * 0.58;
  lit += uTint * rimSpec * 0.42;
  lit += vec3(0.95, 0.93, 1.0) * crimpGlint * 0.42;
  lit += holoCol * fresnel * (0.36 + uHolo * 0.42);
  lit += holoCol * pow(ndh1, 10.0) * uHolo * 0.22;

  // Glowing tear seam burst
  vec3 seamLight = mix(uTint, vec3(1.0, 0.98, 1.0), 0.68) * vTearGlow * 1.6;
  lit += seamLight;

  gl_FragColor = vec4(lit, tex.a * uAlpha);
}
`

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16)
  if (Number.isNaN(num)) return [0.76, 0.65, 1]
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255]
}

export function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fovRad / 2)
  const nf = 1 / (near - far)
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ])
}

export function mat4Model(
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  scale: number,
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

  return new Float32Array([
    r00 * scale, r10 * scale, r20 * scale, 0,
    r01 * scale, r11 * scale, r21 * scale, 0,
    r02 * scale, r12 * scale, r22 * scale, 0,
    tx, ty, tz, 1,
  ])
}

/**
 * Generates closed 3D pillow-pouch mesh (front + back + top-seal split at y = 0.625).
 * Width = 1.0 (-0.5..+0.5), Height = 1.5 (-0.75..+0.75) -> exact 2:3 ratio matching pack.webp!
 */
function buildPouchGeometry() {
  const nx = 26
  const nyBody = 30
  const nySeal = 6
  const splitV = 0.916 // top 8.4% is the tear strip (y = 0.624..0.75)

  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const sides: number[] = []
  const seals: number[] = []
  const indices: number[] = []

  function surfaceZ(u: number, v: number, side: number): number {
    // u in [0,1], v in [0,1] (v=0 bottom, v=1 top)
    const nxCoord = u * 2 - 1 // -1..1
    const nyCoord = v * 2 - 1 // -1..1
    const absY = Math.abs(nyCoord)

    // Heat-crimped top & bottom borders (absY > 0.84)
    const bodyMaskY = 1 - smoothstep(0.74, 0.86, absY)
    const edgeMaskX = Math.pow(Math.max(0, Math.cos((nxCoord * Math.PI) / 2)), 0.72)
    const edgeMaskY = Math.pow(Math.max(0, Math.cos(((nyCoord / 0.86) * Math.PI) / 2)), 0.65)

    // Puffed pillow belly + soft tension ripple
    let z = 0.145 * edgeMaskX * (absY < 0.86 ? edgeMaskY : 0) * bodyMaskY

    // Heat-crimp fine vertical foil ribs on top/bottom seals
    const crimpMask = smoothstep(0.81, 0.865, absY)
    const crimpRib = Math.sin(nxCoord * 52) * 0.0085 * crimpMask
    const crimpThickness = 0.011 * crimpMask

    // Subtle side edge gusset taper so silhouette stays sleek and sealed
    const edgeTaper = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI)
    const baseThick = 0.006 * Math.pow(edgeTaper, 0.35)

    // Real physical booster back center vertical fin seam
    let backFin = 0
    if (side < 0 && absY < 0.83) {
      const finDist = Math.abs(nxCoord)
      backFin = Math.exp(-finDist * finDist * 190) * 0.022 * bodyMaskY
    }

    z = (z + baseThick + crimpThickness + crimpRib + backFin) * side
    return z
  }

  function smoothstep(edge0: number, edge1: number, x: number) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)
  }

  function surfaceNormal(u: number, v: number, side: number): [number, number, number] {
    const eps = 0.005
    const u0 = Math.max(0, u - eps), u1 = Math.min(1, u + eps)
    const v0 = Math.max(0, v - eps), v1 = Math.min(1, v + eps)
    const dzdu = (surfaceZ(u1, v, side) - surfaceZ(u0, v, side)) / ((u1 - u0) * 1.0)
    const dzdv = (surfaceZ(u, v1, side) - surfaceZ(u, v0, side)) / ((v1 - v0) * 1.5)
    // Tangent X = (1, 0, dzdu), Tangent Y = (0, 1, dzdv) -> cross = (-dzdu, -dzdv, 1) * side
    let nxV = -dzdu * side
    let nyV = -dzdv * side
    let nzV = side
    const len = Math.hypot(nxV, nyV, nzV) || 1
    return [nxV / len, nyV / len, nzV / len]
  }

  function addGrid(vMin: number, vMax: number, rows: number, side: number, sealFlag: number) {
    const baseVertex = positions.length / 3
    for (let j = 0; j <= rows; j++) {
      const v = vMin + (vMax - vMin) * (j / rows)
      const y = (v - 0.5) * 1.5
      for (let i = 0; i <= nx; i++) {
        const u = i / nx
        const x = u - 0.5
        const z = surfaceZ(u, v, side)
        const [nnx, nny, nnz] = surfaceNormal(u, v, side)
        positions.push(x, y, z)
        normals.push(nnx, nny, nnz)
        // Flip horizontal UV on back face so text reads naturally when rotated 180°!
        uvs.push(side > 0 ? u : 1 - u, 1 - v)
        sides.push(side)
        seals.push(sealFlag)
      }
    }
    const stride = nx + 1
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < nx; i++) {
        const a = baseVertex + j * stride + i
        const b = a + 1
        const c = a + stride
        const d = c + 1
        if (side > 0) {
          indices.push(a, b, d, a, d, c)
        } else {
          indices.push(a, d, b, a, c, d)
        }
      }
    }
  }

  // Front body & front top tear strip
  addGrid(0, splitV, nyBody, 1, 0)
  addGrid(splitV, 1, nySeal, 1, 1)
  // Back body & back top tear strip
  addGrid(0, splitV, nyBody, -1, 0)
  addGrid(splitV, 1, nySeal, -1, 1)

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    sides: new Float32Array(sides),
    seals: new Float32Array(seals),
    indices: new Uint16Array(indices),
  }
}

let sharedArtworkImg: HTMLImageElement | null = null
let sharedArtworkPromise: Promise<HTMLImageElement | null> | null = null

export function loadPackArtwork(): Promise<HTMLImageElement | null> {
  if (sharedArtworkImg?.complete && sharedArtworkImg.naturalWidth > 0) {
    return Promise.resolve(sharedArtworkImg)
  }
  if (sharedArtworkPromise) return sharedArtworkPromise
  sharedArtworkPromise = new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      sharedArtworkImg = img
      resolve(img)
    }
    img.onerror = () => resolve(null)
    img.src = './pack.webp'
  })
  return sharedArtworkPromise
}

const frontCanvasCache = new Map<string, HTMLCanvasElement>()
const backCanvasCache = new Map<string, HTMLCanvasElement>()

export function createFrontPackCanvas(
  spec: PackVisualSpec,
  artwork: HTMLImageElement | null,
): HTMLCanvasElement {
  const cacheKey = `${spec.hue}|${artwork ? 'img' : 'fb'}`
  const hit = frontCanvasCache.get(cacheKey)
  if (hit) return hit

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 768
  const ctx = canvas.getContext('2d')!

  // Deep foil base
  const grad = ctx.createLinearGradient(0, 0, 512, 768)
  grad.addColorStop(0, '#2a1c4e')
  grad.addColorStop(0.5, '#191330')
  grad.addColorStop(1, '#312059')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 512, 768)

  if (artwork) {
    ctx.save()
    try {
      ctx.filter = `hue-rotate(${spec.hue}deg) saturate(1.08) contrast(1.04)`
    } catch {
      /* filter unsupported fallback */
    }
    ctx.drawImage(artwork, 0, 0, 512, 768)
    ctx.restore()
  }

  // Subtle foil crimp shading at top/bottom to match 3D ribs seamlessly
  const topCrimp = ctx.createLinearGradient(0, 0, 0, 68)
  topCrimp.addColorStop(0, 'rgba(255,255,255,0.22)')
  topCrimp.addColorStop(0.86, 'rgba(0,0,0,0.22)')
  topCrimp.addColorStop(1, 'rgba(255,255,255,0.28)')
  ctx.fillStyle = topCrimp
  ctx.fillRect(0, 0, 512, 68)

  // Perforation dotted tear guide line at y = 64px (matching splitV = 0.916!)
  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,0.36)'
  ctx.setLineDash([6, 6])
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(14, 64)
  ctx.lineTo(498, 64)
  ctx.stroke()
  ctx.restore()

  // Bottom crimp line
  const botCrimp = ctx.createLinearGradient(0, 704, 0, 768)
  botCrimp.addColorStop(0, 'rgba(0,0,0,0.22)')
  botCrimp.addColorStop(1, 'rgba(255,255,255,0.16)')
  ctx.fillStyle = botCrimp
  ctx.fillRect(0, 704, 512, 64)

  frontCanvasCache.set(cacheKey, canvas)
  return canvas
}

export function createBackPackCanvas(spec: PackVisualSpec): HTMLCanvasElement {
  const cacheKey = `${spec.key}|${spec.hue}|${spec.size}`
  const hit = backCanvasCache.get(cacheKey)
  if (hit) return hit

  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 768
  const ctx = canvas.getContext('2d')!

  // Matching hue-shifted cosmic metallic back
  ctx.save()
  try {
    ctx.filter = `hue-rotate(${spec.hue}deg)`
  } catch {
    /* ignore */
  }
  const bg = ctx.createLinearGradient(0, 0, 512, 768)
  bg.addColorStop(0, '#2a1d4f')
  bg.addColorStop(0.35, '#17112b')
  bg.addColorStop(0.68, '#1e1639')
  bg.addColorStop(1, '#312158')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 768)

  // Concentric vinyl orbit rings on back
  ctx.strokeStyle = 'rgba(216, 192, 255, 0.24)'
  ctx.lineWidth = 2
  for (let r = 80; r <= 200; r += 26) {
    ctx.beginPath()
    ctx.arc(256, 330, r, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // Metallic center vertical fin-seal flap (physical booster detail!)
  const fin = ctx.createLinearGradient(232, 0, 280, 0)
  fin.addColorStop(0, 'rgba(0,0,0,0.34)')
  fin.addColorStop(0.38, 'rgba(255,255,255,0.22)')
  fin.addColorStop(0.55, 'rgba(255,255,255,0.06)')
  fin.addColorStop(1, 'rgba(0,0,0,0.38)')
  ctx.fillStyle = fin
  ctx.fillRect(232, 64, 48, 640)

  // Top & bottom metallic crimps
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.fillRect(0, 0, 512, 64)
  ctx.fillRect(0, 704, 512, 64)
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'
  ctx.lineWidth = 2
  for (let x = 8; x < 512; x += 12) {
    ctx.beginPath()
    ctx.moveTo(x, 6)
    ctx.lineTo(x, 58)
    ctx.moveTo(x, 710)
    ctx.lineTo(x, 762)
    ctx.stroke()
  }

  // Brand emblem & edition specs
  ctx.fillStyle = '#f4ecff'
  ctx.font = 'italic 800 44px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('100B MUSIC', 256, 195)

  ctx.fillStyle = spec.tint
  ctx.font = '700 28px "Space Grotesk", sans-serif'
  ctx.fillText(`${spec.label}卡包 · ${spec.size} 张装`, 256, 250)

  ctx.fillStyle = 'rgba(225, 214, 255, 0.72)'
  ctx.font = '500 18px "Space Grotesk", sans-serif'
  ctx.fillText('EDITION FOIL BOOSTER · 9-TIER RARITY', 256, 290)
  ctx.fillText('N / UC / R / SR / SSR / UR / SP / SSP / SEC', 256, 322)

  // Stylized soundwave emblem
  ctx.strokeStyle = spec.tint
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  for (let i = -8; i <= 8; i++) {
    const h = 16 + Math.abs(Math.sin(i * 0.72) * Math.cos(i * 0.35)) * 56
    const x = 256 + i * 16
    ctx.beginPath()
    ctx.moveTo(x, 425 - h / 2)
    ctx.lineTo(x, 425 + h / 2)
    ctx.stroke()
  }

  // Collector barcode panel at bottom
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fillRect(156, 565, 200, 74)
  ctx.fillStyle = '#120f20'
  for (let i = 0; i < 42; i++) {
    const w = (i * 7 + 3) % 3 === 0 ? 4 : 2
    ctx.fillRect(168 + i * 4.2, 574, w, 44)
  }
  ctx.font = '600 13px monospace'
  ctx.fillText('100B-MUSIC-V012-FOIL', 256, 632)

  backCanvasCache.set(cacheKey, canvas)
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
  private textures = new Map<string, { front: WebGLTexture; back: WebGLTexture }>()
  private loc: Record<string, WebGLUniformLocation | null>
  private attr: Record<string, number>

  constructor(canvas: HTMLCanvasElement) {
    if (typeof WebGLRenderingContext === 'undefined') throw new Error('WebGL unavailable')
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('WebGL unavailable')
    this.gl = gl

    const vs = this.compile(gl.VERTEX_SHADER, VERT_SRC)
    const fs = this.compile(gl.FRAGMENT_SHADER, FRAG_SRC)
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
      uPointer: gl.getUniformLocation(prog, 'uPointer'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uHolo: gl.getUniformLocation(prog, 'uHolo'),
      uTear: gl.getUniformLocation(prog, 'uTear'),
      uTearDir: gl.getUniformLocation(prog, 'uTearDir'),
      uOpenAnim: gl.getUniformLocation(prog, 'uOpenAnim'),
      uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
    }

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

  private uploadTexture(source: HTMLCanvasElement): WebGLTexture {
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

  ensureTextures(spec: PackVisualSpec, artwork: HTMLImageElement | null) {
    const key = `${spec.key}|${spec.hue}|${spec.size}|${artwork ? 'img' : 'fb'}`
    const existing = this.textures.get(key)
    if (existing) return existing
    const front = this.uploadTexture(createFrontPackCanvas(spec, artwork))
    const back = this.uploadTexture(createBackPackCanvas(spec))
    const entry = { front, back }
    this.textures.set(key, entry)
    return entry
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
    alpha?: number
  }) {
    const gl = this.gl
    const { front, back } = this.ensureTextures(params.spec, params.artwork)
    const [r, g, b] = hexToRgb(params.spec.tint)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, front)
    gl.uniform1i(this.loc.uFrontTex, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, back)
    gl.uniform1i(this.loc.uBackTex, 1)

    gl.uniformMatrix4fv(this.loc.uProj, false, params.proj)
    gl.uniformMatrix4fv(this.loc.uModel, false, params.model)
    gl.uniform3f(this.loc.uTint, r, g, b)
    gl.uniform2f(this.loc.uPointer, params.pointerX, params.pointerY)
    gl.uniform1f(this.loc.uTime, params.time)
    gl.uniform1f(this.loc.uHolo, params.spec.holo ?? 0.45)
    gl.uniform1f(this.loc.uTear, params.tear ?? 0)
    gl.uniform1f(this.loc.uTearDir, params.tearDir ?? 1)
    gl.uniform1f(this.loc.uOpenAnim, params.openAnim ?? 0)
    gl.uniform1f(this.loc.uAlpha, params.alpha ?? 1)

    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0)
  }

  dispose() {
    const gl = this.gl
    for (const pair of this.textures.values()) {
      gl.deleteTexture(pair.front)
      gl.deleteTexture(pair.back)
    }
    this.textures.clear()
    gl.deleteBuffer(this.posBuf)
    gl.deleteBuffer(this.normBuf)
    gl.deleteBuffer(this.uvBuf)
    gl.deleteBuffer(this.sideBuf)
    gl.deleteBuffer(this.sealBuf)
    gl.deleteBuffer(this.idxBuf)
    gl.deleteProgram(this.program)
  }
}
