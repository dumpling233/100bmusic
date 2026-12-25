/**
 * Procedural full-360° solid 3D trophy sculptures (Part B):
 *  - `buildRecordSculpture`  (录音 — 3D 铂金黑胶唱片与立体机械唱臂)
 *  - `buildGenreSculpture`   (曲风 — 3D 复古广播电容麦与镂空水晶音芯)
 *  - `buildMelodySculpture`  (旋律 — 3D 星空天鹅颈竖琴与水晶高音谱号)
 *  - `buildRaritySculpture`  (稀有度 — 3D 星辉八棱水晶尖碑与 360° 金属冠翼)
 *
 * Every sculpture rests on the unified museum octagonal pedestal (`y ∈ [-0.58, -0.32]`),
 * stays within `x, z ∈ [-0.52, +0.52]`, `y ∈ [-0.58, +0.58]`, uses strictly outward CCW
 * normals, and appends `part=2` / `part=3` orbital rings for Gold / Prismatic tiers.
 */

import {
  MAT_ACCENT,
  MAT_CHROME,
  MAT_CRYSTAL,
  MAT_METAL,
  MAT_VINYL,
  MeshBuilder,
  addOctagonalPedestal,
  addOrbitalRings,
  sampleCatmullRom,
  type TrophyMeshData,
  type Vec3,
} from './trophyPrimitives'

const TAU = Math.PI * 2

/** Linearly sample a smooth taper array of length `count` from control values. */
function sampleTaper(values: ReadonlyArray<number>, count: number): number[] {
  if (count <= 1) return [values[0] ?? 0]
  const last = values.length - 1
  const out: number[] = new Array(count)
  for (let i = 0; i < count; i++) {
    const pos = (i / (count - 1)) * last
    const lo = Math.floor(pos)
    const hi = Math.min(last, lo + 1)
    const f = pos - lo
    out[i] = values[lo] * (1 - f) + values[hi] * f
  }
  return out
}

/**
 * 1. 录音 (record) — 3D Platinum Vinyl Record Platter & Mechanical Turntable Tonearm.
 * Features a thick beveled grooved vinyl disc (both front & back `MAT_VINYL` radial UVs),
 * double-sided brilliant-cut crystal center diamond spindle, sweeping 3D beveled crescent
 * cradle arch anchored solidly into the pedestal with 3 radial chrome standoff struts,
 * and a cantilevered 3D multi-part mechanical tonearm protruding forward in `+Z`.
 */
export function buildRecordSculpture(): TrophyMeshData {
  const b = new MeshBuilder()
  addOctagonalPedestal(b)

  const discCenterY = 0.13
  const discR = 0.33
  const halfT = 0.022 // total thickness 0.044

  // --- Pedestal-to-Cradle Machined Saddle Mount (y = -0.322 .. -0.242) ---
  b.addLathe(
    [
      [0.148, -0.322],
      [0.148, -0.306],
      [0.126, -0.296],
      [0.104, -0.294],
    ],
    16,
    MAT_CHROME,
    { capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.112, -0.296],
      [0.098, -0.268],
      [0.072, -0.246],
    ],
    14,
    MAT_METAL,
    { rxScale: 1.25, rzScale: 0.72, capBottom: true, capTop: true },
  )
  b.addBox([0, -0.264, 0], [0.132, 0.042, 0.082], MAT_METAL)

  // --- Elevated 3D Thick Metallic Vinyl Platter (center = [0, +0.13, 0], R = 0.33, T = 0.044) ---
  // Outer beveled mirror-chrome platter rim (rotateX: +PI/2 maps local +Y -> world +Z)
  b.addLathe(
    [
      [0.312, -halfT],
      [0.326, -halfT],
      [discR, -0.013],
      [discR + 0.003, 0],
      [discR, 0.013],
      [0.326, halfT],
      [0.312, halfT],
    ],
    36,
    MAT_CHROME,
    {
      transform: { rotateX: Math.PI / 2, translate: [0, discCenterY, 0] },
    },
  )

  // Front (+Z) & Back (-Z) grooved MAT_VINYL faces with centered radial disc UVs (0.5, 0.5)
  b.addLathe(
    [
      [0.314, -0.021],
      [0.314, 0.021],
    ],
    36,
    MAT_VINYL,
    {
      capBottom: true,
      capTop: true,
      transform: { rotateX: Math.PI / 2, translate: [0, discCenterY, 0] },
    },
  )

  // Concentric label bezel chrome rings & luminous accent groove channel on BOTH front & back
  for (const sign of [1, -1] as const) {
    b.addTorus(0.123, 0.0055, 22, 5, MAT_CHROME, 0, {
      rotateX: Math.PI / 2,
      translate: [0, discCenterY, sign * (halfT + 0.001)],
    })
    b.addTorus(0.112, 0.0032, 18, 4, MAT_ACCENT, 0, {
      rotateX: Math.PI / 2,
      translate: [0, discCenterY, sign * (halfT + 0.0005)],
    })

    // Protruding multi-faceted 3D brilliant-cut MAT_CRYSTAL center diamond on BOTH faces
    // rotateX: +PI/2 puts +Y_local along +Z; -PI/2 puts +Y_local along -Z (both det = +1, outward)
    b.addLathe(
      [
        [0.108, 0.019],
        [0.095, 0.042],
        [0.064, 0.061],
        [0.024, 0.067],
      ],
      12,
      MAT_CRYSTAL,
      {
        flat: true,
        angleOffset: Math.PI / 12,
        capTop: true,
        transform: { rotateX: sign * (Math.PI / 2), translate: [0, discCenterY, 0] },
      },
    )

    // Protruding mirror-chrome center spindle cap pin
    b.addLathe(
      [
        [0.024, 0.064],
        [0.021, 0.072],
        [0.014, 0.081],
        [0.0, 0.086],
      ],
      10,
      MAT_CHROME,
      {
        transform: { rotateX: sign * (Math.PI / 2), translate: [0, discCenterY, 0] },
      },
    )
  }

  // --- Sweeping 3D Beveled Metallic Crescent Cradle Arch (left & bottom perimeter) ---
  // Note: upHint: [0, 0, 1] maps N -> +Z (rxScale) and B -> radial XY (rzScale)
  const archR = 0.392
  const archStartDeg = 112
  const archEndDeg = 318
  const archSteps = 18
  const archPts: Vec3[] = []
  const innerTrimPts: Vec3[] = []
  for (let i = 0; i <= archSteps; i++) {
    const t = i / archSteps
    const deg = archStartDeg + (archEndDeg - archStartDeg) * t
    const rad = (deg * Math.PI) / 180
    archPts.push([archR * Math.cos(rad), discCenterY + archR * Math.sin(rad), 0])
    innerTrimPts.push([(archR - 0.019) * Math.cos(rad), discCenterY + (archR - 0.019) * Math.sin(rad), 0])
  }
  const archRadii = sampleTaper([0.022, 0.026, 0.029, 0.031, 0.028, 0.024], archPts.length)
  b.addSweepTube(archPts, archRadii, 8, MAT_METAL, {
    flat: true,
    rxScale: 1.38,
    rzScale: 0.78,
    upHint: [0, 0, 1],
    capStart: true,
    capEnd: true,
  })
  // Mirror-chrome inner chamfer rail along the cradle arch
  b.addSweepTube(innerTrimPts, 0.0085, 5, MAT_CHROME, {
    rxScale: 1.45,
    rzScale: 0.72,
    upHint: [0, 0, 1],
    capStart: true,
    capEnd: true,
  })

  // 3 Machined Radial Chrome Standoff Struts connecting cradle arch solidly to vinyl disc
  const strutAnglesDeg = [128, 222, 304]
  for (const deg of strutAnglesDeg) {
    const rad = (deg * Math.PI) / 180
    const ca = Math.cos(rad)
    const sa = Math.sin(rad)
    const pInner: Vec3 = [0.324 * ca, discCenterY + 0.324 * sa, 0]
    const pOuter: Vec3 = [0.388 * ca, discCenterY + 0.388 * sa, 0]
    b.addCylinder(pInner, pOuter, 0.012, 0.015, 7, MAT_CHROME, true)
    // Machined flange collar at the arch socket
    const pColA: Vec3 = [0.362 * ca, discCenterY + 0.362 * sa, 0]
    const pColB: Vec3 = [0.376 * ca, discCenterY + 0.376 * sa, 0]
    b.addCylinder(pColA, pColB, 0.02, 0.02, 7, MAT_METAL, true)
  }

  // --- True 3D Multi-Part Mechanical Turntable Tonearm (Upper-Right, Protruding in +Z) ---
  const turretX = 0.324
  const turretY = 0.306

  // Solid machined mounting bridge anchoring gimbal turret cleanly to the upper-right platter rim
  b.addCylinder([0.246, 0.258, 0], [turretX, turretY, 0.004], 0.024, 0.028, 8, MAT_METAL, true)
  b.addCylinder([0.278, 0.278, 0.01], [turretX, turretY, 0.016], 0.016, 0.02, 6, MAT_CHROME, true)

  // Stepped cylindrical gimbal turret base drum (spanning z = -0.028 .. +0.056)
  b.addLathe(
    [
      [0.056, -0.028],
      [0.068, -0.02],
      [0.068, 0.014],
      [0.058, 0.044],
      [0.046, 0.056],
    ],
    12,
    MAT_METAL,
    {
      capBottom: true,
      capTop: true,
      transform: { rotateX: Math.PI / 2, translate: [turretX, turretY, 0] },
    },
  )
  // Polished chrome top ring on the gimbal turret
  b.addTorus(0.052, 0.006, 14, 5, MAT_CHROME, 0, {
    rotateX: Math.PI / 2,
    translate: [turretX, turretY, 0.046],
  })

  // Side machined anti-skate adjustment dial knob & shaft
  b.addCylinder([turretX + 0.052, turretY - 0.016, 0.022], [turretX + 0.088, turretY - 0.024, 0.036], 0.01, 0.01, 6, MAT_METAL, true)
  b.addLathe(
    [
      [0.026, -0.01],
      [0.028, 0.0],
      [0.026, 0.01],
    ],
    12,
    MAT_CHROME,
    {
      flat: true,
      scallopAmp: 0.09,
      scallopFreq: 8,
      capBottom: true,
      capTop: true,
      transform: { rotateX: Math.PI / 2, translate: [turretX + 0.082, turretY - 0.024, 0.042] },
    },
  )

  // Gimbal pivot yoke & bearing housing protruding forward to z = +0.078
  const pivotPos: Vec3 = [turretX - 0.004, turretY + 0.006, 0.078]
  b.addBox([pivotPos[0], pivotPos[1], 0.062], [0.058, 0.044, 0.044], MAT_METAL, {
    transform: { rotateZ: -0.45 },
  })
  // Gimbal bearing collar & horizontal bearing axle
  b.addCylinder([pivotPos[0] - 0.036, pivotPos[1] + 0.018, pivotPos[2]], [pivotPos[0] + 0.036, pivotPos[1] - 0.018, pivotPos[2]], 0.012, 0.012, 8, MAT_CHROME, true)
  b.addSphere(pivotPos, 0.022, 4, 8, MAT_CHROME)

  // Rear machined counterweight cylinder extending up-right along tonearm axis
  const cwAxisStart: Vec3 = [pivotPos[0] + 0.008, pivotPos[1] + 0.016, pivotPos[2] + 0.002]
  const cwAxisEnd: Vec3 = [pivotPos[0] + 0.068, pivotPos[1] + 0.132, pivotPos[2] + 0.018]
  b.addCylinder(cwAxisStart, cwAxisEnd, 0.011, 0.011, 7, MAT_CHROME, true)
  // Heavy cylindrical counterweight mass + chrome tracking-force dial collar
  const cwDrumA: Vec3 = [pivotPos[0] + 0.026, pivotPos[1] + 0.052, pivotPos[2] + 0.007]
  const cwDrumB: Vec3 = [pivotPos[0] + 0.06, pivotPos[1] + 0.116, pivotPos[2] + 0.016]
  b.addCylinder(cwDrumA, cwDrumB, 0.031, 0.031, 12, MAT_METAL, true)
  const cwRingA: Vec3 = [pivotPos[0] + 0.02, pivotPos[1] + 0.04, pivotPos[2] + 0.005]
  const cwRingB: Vec3 = [pivotPos[0] + 0.029, pivotPos[1] + 0.057, pivotPos[2] + 0.008]
  b.addCylinder(cwRingA, cwRingB, 0.034, 0.034, 12, MAT_CHROME, true)

  // Forward-sweeping 3D S-curved chrome tonearm tube protruding cleanly forward in +Z
  const armControlPts: Vec3[] = [
    pivotPos,
    [0.304, 0.228, 0.122],
    [0.284, 0.132, 0.132],
    [0.244, 0.058, 0.104],
    [0.186, 0.01, 0.074],
  ]
  const armPts = sampleCatmullRom(armControlPts, 3)
  const armRadii = sampleTaper([0.0135, 0.0125, 0.0115, 0.0108, 0.0105], armPts.length)
  b.addSweepTube(armPts, armRadii, 7, MAT_CHROME, {
    capStart: true,
    capEnd: true,
  })

  // Locking collar connecting S-arm tube to angled headshell
  b.addCylinder([0.194, 0.018, 0.078], [0.175, 0.0, 0.068], 0.0155, 0.0155, 8, MAT_METAL, true)

  // Angled machined rectangular headshell body & top chrome rail
  const hsCenter: Vec3 = [0.146, -0.028, 0.058]
  b.addBox(hsCenter, [0.038, 0.084, 0.025], MAT_METAL, {
    transform: { rotateX: 0.22, rotateZ: -0.74 },
  })
  b.addBox([0.149, -0.025, 0.07], [0.028, 0.074, 0.008], MAT_CHROME, {
    transform: { rotateX: 0.22, rotateZ: -0.74 },
  })

  // Curved chrome headshell finger lift protruding outward-right
  const liftPts = sampleCatmullRom([
    [0.158, -0.018, 0.068],
    [0.184, -0.034, 0.076],
    [0.204, -0.056, 0.084],
  ], 2)
  b.addSweepTube(liftPts, [0.0048, 0.0042, 0.0038, 0.0034, 0.003], 5, MAT_CHROME, {
    capStart: true,
    capEnd: true,
  })

  // Cartridge housing & glowing MAT_CRYSTAL + MAT_ACCENT stylus jewel poised on the vinyl grooves
  b.addBox([0.132, -0.04, 0.044], [0.028, 0.046, 0.024], MAT_METAL, {
    transform: { rotateX: 0.2, rotateZ: -0.74 },
  })
  b.addFacetedCrystal([0.118, -0.052, 0.032], 0.016, 0.016, 0.034, 6, 0.45, 0.45, MAT_CRYSTAL, {
    transform: { rotateX: Math.PI / 2, rotateZ: -0.74 },
  })
  b.addFacetedCrystal([0.126, -0.045, 0.052], 0.012, 0.012, 0.02, 6, 0.48, 0.48, MAT_ACCENT, {
    transform: { rotateX: Math.PI / 2 },
  })

  addOrbitalRings(b)
  return b.build()
}

/**
 * 2. 曲风 (genre) — 3D Vintage Studio Broadcast Condenser Microphone & Hollow Crystal Core.
 * Features a stepped chrome mount flange, machined stand shaft & swivel clevis hinge,
 * sculpted 3D chrome U-yoke with knurled machined side tension thumb-screws, and a genuinely
 * HOLLOW Art-Deco rounded pill grille cage built from 9 spaced horizontal metallic louver rings
 * + vertical spine ribs revealing a suspended glowing faceted 3D diamond core at all 360°.
 */
export function buildGenreSculpture(): TrophyMeshData {
  const b = new MeshBuilder()
  addOctagonalPedestal(b)

  // --- Stepped Chrome Mount Flange & Stand Shaft (y = -0.322 .. -0.122) ---
  b.addLathe(
    [
      [0.172, -0.322],
      [0.172, -0.304],
      [0.146, -0.294],
      [0.14, -0.28],
      [0.11, -0.27],
      [0.068, -0.264],
    ],
    18,
    MAT_CHROME,
    { capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.058, -0.268],
      [0.046, -0.248],
      [0.036, -0.236],
      [0.036, -0.154],
      [0.046, -0.146],
      [0.046, -0.132],
      [0.038, -0.122],
    ],
    12,
    MAT_METAL,
    { capBottom: true, capTop: true },
  )
  // Subtle chrome collar accent ring on shaft
  b.addTorus(0.043, 0.0055, 12, 5, MAT_CHROME, 0, { translate: [0, -0.195, 0] })

  // --- Authentic 3D Swivel Tilt Clevis Hinge (y = -0.124 .. -0.046) ---
  b.addBox([-0.03, -0.094, 0], [0.018, 0.062, 0.048], MAT_METAL)
  b.addBox([0.03, -0.094, 0], [0.018, 0.062, 0.048], MAT_METAL)
  b.addBox([0, -0.072, 0], [0.036, 0.058, 0.044], MAT_CHROME)
  // Horizontal pivot bolt passing through clevis ears
  b.addCylinder([-0.056, -0.09, 0], [0.056, -0.09, 0], 0.014, 0.014, 8, MAT_CHROME, true)
  // Upper yoke mounting hub collar
  b.addLathe(
    [
      [0.042, -0.052],
      [0.048, -0.044],
      [0.048, -0.032],
      [0.038, -0.026],
    ],
    12,
    MAT_METAL,
    { capBottom: true, capTop: true },
  )

  // --- Sculpted 3D Chrome U-Yoke Suspension Frame & 3D Knurled Side Thumb-Screws ---
  // Note: upHint: [0, 0, 1] maps N -> +Z (rxScale) and B -> radial XY (rzScale)
  const yokeY = 0.27
  const yokeHalfControl: Vec3[] = [
    [0.0, -0.04, 0],
    [0.098, -0.032, 0],
    [0.184, 0.018, 0],
    [0.218, 0.104, 0],
    [0.222, 0.196, 0],
    [0.222, yokeY, 0],
  ]
  const yokePts = sampleCatmullRom(yokeHalfControl, 2)
  const yokeRadii = sampleTaper([0.018, 0.016, 0.0145, 0.0145, 0.0155], yokePts.length)
  for (const sx of [1, -1] as const) {
    b.addSweepTube(yokePts, yokeRadii, 6, MAT_CHROME, {
      rxScale: 1.48,
      rzScale: 0.68,
      upHint: [0, 0, 1],
      capStart: true,
      capEnd: true,
      transform: sx === -1 ? { scale: [-1, 1, 1] } : undefined,
    })

    // Yoke eyelet collar + axle connecting cleanly into the capsule side spine
    b.addCylinder([sx * 0.158, yokeY, 0], [sx * 0.262, yokeY, 0], 0.016, 0.016, 8, MAT_METAL, true)
    b.addLathe(
      [
        [0.028, -0.014],
        [0.033, -0.008],
        [0.033, 0.008],
        [0.028, 0.014],
      ],
      12,
      MAT_CHROME,
      {
        capBottom: true,
        capTop: true,
        transform: { rotateZ: -sx * (Math.PI / 2), translate: [sx * 0.222, yokeY, 0] },
      },
    )

    // 3D Knurled machined side tension thumb-screw wheel (scalloped radial flutes)
    b.addLathe(
      [
        [0.024, -0.016],
        [0.04, -0.016],
        [0.044, -0.01],
        [0.044, 0.01],
        [0.04, 0.016],
        [0.024, 0.016],
      ],
      16,
      MAT_CHROME,
      {
        flat: true,
        scallopAmp: 0.085,
        scallopFreq: 8,
        capBottom: true,
        capTop: true,
        transform: { rotateZ: -sx * (Math.PI / 2), translate: [sx * 0.268, yokeY, 0] },
      },
    )
    // Inner recessed chrome cap button on thumb-screw exterior
    b.addCylinder([sx * 0.282, yokeY, 0], [sx * 0.29, yokeY, 0], 0.02, 0.016, 8, MAT_METAL, true)
  }

  // --- Classic Art-Deco Rounded Pill 3D HOLLOW Condenser Microphone Grille Cage ---
  // Spans y = +0.016 .. +0.524, center y = +0.27, body radius ~0.166
  const capsuleCenterY = 0.27
  const bodyR = 0.166
  const straightHalfH = 0.122 // straight barrel y ∈ [0.148, 0.392]
  const domeH = 0.132 // rounded top & bottom domes to y = 0.524 & 0.016

  const pillRadius = (y: number): number => {
    const dy = Math.abs(y - capsuleCenterY)
    if (dy <= straightHalfH) {
      // Subtle luxurious Art-Deco barrel fullness (+0.004 at waist)
      return bodyR + 0.004 * Math.cos((dy / straightHalfH) * (Math.PI / 2))
    }
    const t = Math.min(1, (dy - straightHalfH) / domeH)
    return bodyR * Math.sqrt(Math.max(0, 1 - t * t))
  }

  // 9 Real Spaced 3D Horizontal Metallic Louver Grille Rings
  // Generous open air gaps (~0.032 between rings) expose the floating diamond core at every 360° angle!
  const ringYs = [0.068, 0.118, 0.168, 0.219, 0.27, 0.321, 0.372, 0.422, 0.472]
  for (let i = 0; i < ringYs.length; i++) {
    const ry = ringYs[i]
    const rOuter = pillRadius(ry)
    const rInner = Math.max(0.03, rOuter - 0.019)
    const halfBandH = i === 4 ? 0.0108 : 0.0084
    const mat = i === 4 || i === 0 || i === ringYs.length - 1 ? MAT_CHROME : MAT_METAL
    // Watertight closed-loop machined louver cross-section (outward-wound on all 4 faces!)
    b.addLathe(
      [
        [rInner, ry - halfBandH],
        [rOuter, ry - halfBandH],
        [rOuter, ry + halfBandH],
        [rInner, ry + halfBandH],
        [rInner, ry - halfBandH],
      ],
      16,
      mat,
    )
  }

  // 4 Full-Height Vertical Structural Spine Ribs (Front +Z, Back -Z, Left -X, Right +X)
  const ribSampleCount = 11
  const baseMeridian: Vec3[] = []
  for (let k = 0; k < ribSampleCount; k++) {
    const y = 0.022 + (k / (ribSampleCount - 1)) * 0.496
    baseMeridian.push([pillRadius(y) - 0.004, y, 0])
  }
  const mainRibRadii = sampleTaper([0.0105, 0.013, 0.014, 0.013, 0.0105], baseMeridian.length)
  for (let idx = 0; idx < 4; idx++) {
    const angle = (idx * Math.PI) / 2
    const mat = idx === 1 || idx === 3 ? MAT_CHROME : MAT_METAL
    b.addSweepTube(baseMeridian, mainRibRadii, 5, mat, {
      rxScale: 1.25,
      rzScale: 0.85,
      capStart: true,
      capEnd: true,
      transform: { rotateY: angle },
    })
  }

  // 4 Diagonal Art-Deco Dome Crown Ribs (top & bottom domes only, keeping midsection wide open!)
  const topDomePts: Vec3[] = []
  const botDomePts: Vec3[] = []
  for (let k = 0; k <= 4; k++) {
    const ty = 0.382 + (k / 4) * 0.136
    topDomePts.push([pillRadius(ty) - 0.003, ty, 0])
    const by = 0.158 - (k / 4) * 0.136
    botDomePts.push([pillRadius(by) - 0.003, by, 0])
  }
  for (let idx = 0; idx < 4; idx++) {
    const angle = Math.PI / 4 + (idx * Math.PI) / 2
    b.addSweepTube(topDomePts, 0.0085, 4, MAT_CHROME, {
      capStart: true,
      capEnd: true,
      transform: { rotateY: angle },
    })
    b.addSweepTube(botDomePts, 0.0085, 4, MAT_CHROME, {
      capStart: true,
      capEnd: true,
      transform: { rotateY: angle },
    })
  }

  // Top & Bottom Machined Capsule Crown Caps
  b.addLathe(
    [
      [0.044, 0.012],
      [0.082, 0.018],
      [0.098, 0.032],
      [0.086, 0.044],
    ],
    14,
    MAT_METAL,
    { capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.09, 0.496],
      [0.096, 0.506],
      [0.07, 0.522],
      [0.032, 0.531],
      [0.0, 0.536],
    ],
    14,
    MAT_CHROME,
    { capBottom: true },
  )

  // --- Suspended Glowing Faceted 3D MAT_CRYSTAL Diamond Acoustic Core Inside Hollow Cage ---
  // Centered at [0, 0.27, 0], clearly visible through the open louver gaps from every 360° angle!
  b.addFacetedCrystal([0, capsuleCenterY, 0], 0.108, 0.108, 0.36, 10, 0.34, 0.34, MAT_CRYSTAL)

  // Luminous MAT_ACCENT equatorial acoustic pickup prism band gleaming at center waist
  b.addFacetedCrystal([0, capsuleCenterY, 0], 0.115, 0.115, 0.054, 10, 0.46, 0.46, MAT_ACCENT, {
    angleOffset: 0,
  })
  // Twin delicate chrome suspension pins anchoring the crystal core vertically to top & bottom caps
  b.addCylinder([0, 0.04, 0], [0, 0.098, 0], 0.009, 0.007, 6, MAT_CHROME, true)
  b.addCylinder([0, 0.442, 0], [0, 0.502, 0], 0.007, 0.009, 6, MAT_CHROME, true)

  addOrbitalRings(b)
  return b.build()
}

/**
 * 3. 旋律 (melody) — 3D Celestial Swan-Neck Lyre Harp & 3D Crystal Treble Clef.
 * Features a flared sculpted metallic lyre soundbox base, symmetrical sweeping scrolled
 * swan-neck arms curling into volute spirals with inner metallic filigree scroll arcs,
 * top chrome crossbar with 9 miniature 3D tuning pegs, 9 taut individual chrome harp strings,
 * and a 3D sculpted swept crystal treble-clef ribbon weaving with curved crystal acoustic waves.
 */
export function buildMelodySculpture(): TrophyMeshData {
  const b = new MeshBuilder()
  addOctagonalPedestal(b)

  // --- Flared Sculpted Metallic Lyre Soundbox Base (y = -0.322 .. -0.172) ---
  b.addLathe(
    [
      [0.142, -0.322],
      [0.138, -0.306],
      [0.106, -0.292],
      [0.094, -0.272],
      [0.132, -0.244],
      [0.174, -0.205],
      [0.168, -0.18],
      [0.146, -0.172],
    ],
    18,
    MAT_METAL,
    { rxScale: 1.18, rzScale: 0.62, capBottom: true, capTop: true },
  )
  // Polished chrome string bridge rail atop the soundbox
  b.addCylinder([-0.182, -0.174, 0], [0.182, -0.174, 0], 0.015, 0.015, 8, MAT_CHROME, true)

  // Front (+Z) & Back (-Z) sculptural soundbox center crest & glowing accent cabochon
  for (const sz of [1, -1] as const) {
    const crestSpine: Vec3[] = [
      [0, -0.278, sz * 0.068],
      [0, -0.232, sz * 0.096],
      [0, -0.178, sz * 0.088],
      [0, -0.148, sz * 0.062],
    ]
    b.addBlade(crestSpine, [0.022, 0.056, 0.038, 0], [0.018, 0.028, 0.022, 0], MAT_CHROME, {
      widthAxis: [1, 0, 0],
    })
    b.addFacetedCrystal([0, -0.228, sz * 0.104], 0.022, 0.016, 0.036, 6, 0.45, 0.45, MAT_ACCENT)
  }

  // --- Symmetrical 3D Sweeping Scrolled Swan-Neck Lyre Arms (Left & Right Mirrored) ---
  const armCtrl: Vec3[] = [
    [0.068, -0.22, 0],
    [0.188, -0.162, 0.004],
    [0.312, -0.044, 0.008],
    [0.348, 0.106, 0.005],
    [0.288, 0.268, 0],
    [0.224, 0.398, 0],
    [0.246, 0.494, 0],
    [0.318, 0.526, 0],
    [0.376, 0.486, 0],
    [0.368, 0.43, 0],
    [0.324, 0.422, 0],
    [0.312, 0.456, 0],
    [0.336, 0.466, 0],
  ]
  const armPts = sampleCatmullRom(armCtrl, 2)
  const armRadii = sampleTaper(
    [0.034, 0.032, 0.03, 0.028, 0.024, 0.021, 0.019, 0.016, 0.013, 0.01],
    armPts.length,
  )

  // Inner parallel sculpted chrome molding rib
  const innerRibCtrl: Vec3[] = [
    [0.102, -0.188, 0],
    [0.228, -0.106, 0],
    [0.292, 0.046, 0],
    [0.268, 0.214, 0],
    [0.206, 0.378, 0],
    [0.214, 0.432, 0],
  ]
  const innerRibPts = sampleCatmullRom(innerRibCtrl, 2)

  // Decorative inner metallic filigree scroll arcs at lower & mid belly
  const filigreeLowCtrl: Vec3[] = [
    [0.095, -0.192, 0],
    [0.148, -0.205, 0.01],
    [0.224, -0.15, 0.012],
    [0.278, -0.056, 0.004],
    [0.244, -0.024, -0.008],
    [0.21, -0.064, -0.01],
  ]
  const filigreeLowPts = sampleCatmullRom(filigreeLowCtrl, 2)
  const filigreeLowR = sampleTaper([0.012, 0.011, 0.01, 0.0085, 0.007], filigreeLowPts.length)

  const filigreeMidCtrl: Vec3[] = [
    [0.296, 0.018, 0],
    [0.312, 0.112, -0.012],
    [0.284, 0.196, -0.008],
    [0.256, 0.168, 0.008],
  ]
  const filigreeMidPts = sampleCatmullRom(filigreeMidCtrl, 2)
  const filigreeMidR = sampleTaper([0.01, 0.009, 0.0075, 0.006], filigreeMidPts.length)

  // Note: upHint: [0, 0, 1] maps N -> +Z (rxScale) and B -> radial XY (rzScale)
  for (const sx of [1, -1] as const) {
    const xf = sx === -1 ? { scale: [-1, 1, 1] as Vec3 } : undefined
    b.addSweepTube(armPts, armRadii, 7, MAT_METAL, {
      rxScale: 1.38,
      rzScale: 0.86,
      upHint: [0, 0, 1],
      capStart: true,
      capEnd: true,
      transform: xf,
    })
    b.addSweepTube(innerRibPts, 0.0105, 5, MAT_CHROME, {
      rxScale: 1.48,
      rzScale: 0.78,
      upHint: [0, 0, 1],
      capStart: true,
      capEnd: true,
      transform: xf,
    })
    b.addSweepTube(filigreeLowPts, filigreeLowR, 5, MAT_METAL, {
      capStart: true,
      capEnd: true,
      transform: xf,
    })
    b.addSweepTube(filigreeMidPts, filigreeMidR, 5, MAT_CHROME, {
      capStart: true,
      capEnd: true,
      transform: xf,
    })
    // Volute scroll pearl eye & shoulder finial orb
    b.addSphere([sx * 0.336, 0.456, 0], 0.018, 4, 7, MAT_CHROME)
    b.addCylinder([sx * 0.23, 0.428, 0], [sx * 0.264, 0.428, 0], 0.01, 0.009, 6, MAT_CHROME, true)
    b.addSphere([sx * 0.27, 0.428, 0], 0.016, 4, 7, MAT_CHROME)
  }

  // --- Machined Top Horizontal 3D Chrome Crossbar & 9 Miniature 3D Tuning Pegs ---
  const barY = 0.428
  b.addCylinder([-0.228, barY, 0], [0.228, barY, 0], 0.0135, 0.0135, 8, MAT_CHROME, true)
  // End mounting sleeves joining crossbar cleanly to the swan-neck arms
  b.addCylinder([-0.232, barY, 0], [-0.204, barY, 0], 0.02, 0.018, 7, MAT_METAL, true)
  b.addCylinder([0.204, barY, 0], [0.232, barY, 0], 0.018, 0.02, 7, MAT_METAL, true)

  // 9 Taut Individual 3D Metallic Cylindrical Harp Strings + 9 Top Tuning Pegs
  const stringCount = 9
  for (let i = 0; i < stringCount; i++) {
    const x = -0.152 + (i / (stringCount - 1)) * 0.304
    // Taut vertical chrome string spanning from crossbar down into soundbox bridge
    b.addCylinder([x, -0.172, 0], [x, barY, 0], 0.0036, 0.0036, 5, MAT_CHROME, false)
    // Miniature 3D cylindrical tuning peg atop crossbar
    b.addCylinder([x, barY + 0.008, 0], [x, barY + 0.036, 0], 0.0052, 0.0044, 5, MAT_CHROME, true)
    b.addSphere([x, barY + 0.04, 0], 0.0088, 3, 5, MAT_METAL)
  }

  // --- Floating 3D Sculpted Swept MAT_CRYSTAL Treble-Clef Ribbon (Weaving in True 3D Depth) ---
  const clefCtrl: Vec3[] = [
    [-0.044, -0.056, 0.038],
    [-0.012, -0.078, 0.046],
    [0.018, -0.05, 0.04],
    [0.012, 0.042, 0.014],
    [-0.005, 0.16, -0.02],
    [-0.008, 0.272, -0.034],
    [0.014, 0.34, 0.004],
    [0.046, 0.304, 0.036],
    [0.038, 0.234, 0.052],
    [-0.016, 0.168, 0.058],
    [-0.078, 0.106, 0.062],
    [-0.084, 0.036, 0.052],
    [-0.032, -0.006, 0.04],
    [0.048, 0.004, 0.036],
    [0.084, 0.056, 0.048],
    [0.068, 0.12, 0.06],
    [0.014, 0.138, 0.064],
    [-0.026, 0.106, 0.056],
    [-0.016, 0.066, 0.048],
    [0.018, 0.072, 0.048],
  ]
  const clefPts = sampleCatmullRom(clefCtrl, 2)
  const clefRadii = sampleTaper(
    [0.011, 0.014, 0.015, 0.016, 0.017, 0.019, 0.02, 0.019, 0.018, 0.016, 0.014, 0.011],
    clefPts.length,
  )
  b.addSweepTube(clefPts, clefRadii, 5, MAT_CRYSTAL, {
    flat: true,
    rxScale: 1.25,
    rzScale: 0.85,
    capStart: true,
    capEnd: true,
  })
  // Faceted crystal teardrop finial at the clef tail & glowing accent jewel in the G-spiral heart
  b.addFacetedCrystal([-0.048, -0.05, 0.04], 0.02, 0.02, 0.038, 6, 0.45, 0.45, MAT_CRYSTAL)
  b.addFacetedCrystal([0.016, 0.076, 0.048], 0.018, 0.018, 0.034, 6, 0.45, 0.45, MAT_ACCENT)

  // --- Graceful Curved 3D Crystal Acoustic Wave Arcs Weaving Front & Back Around the Strings ---
  const waveArc1Pts = sampleCatmullRom(
    [
      [-0.148, 0.154, -0.048],
      [-0.14, 0.052, 0.044],
      [-0.042, -0.016, 0.082],
      [0.076, -0.008, 0.074],
      [0.148, 0.068, 0.024],
      [0.14, 0.162, -0.056],
    ],
    2,
  )
  b.addBlade(
    waveArc1Pts,
    sampleTaper([0, 0.024, 0.034, 0.034, 0.024, 0], waveArc1Pts.length),
    sampleTaper([0, 0.014, 0.018, 0.018, 0.014, 0], waveArc1Pts.length),
    MAT_CRYSTAL,
    { widthAxis: [0, 1, 0], twist: 0.55 },
  )

  const waveArc2Pts = sampleCatmullRom(
    [
      [-0.136, 0.026, -0.072],
      [-0.062, 0.136, -0.084],
      [0.056, 0.168, -0.066],
      [0.142, 0.112, 0.016],
      [0.118, 0.018, 0.066],
      [0.038, -0.032, 0.07],
    ],
    2,
  )
  b.addBlade(
    waveArc2Pts,
    sampleTaper([0, 0.022, 0.032, 0.03, 0.02, 0], waveArc2Pts.length),
    sampleTaper([0, 0.012, 0.016, 0.016, 0.012, 0], waveArc2Pts.length),
    MAT_CRYSTAL,
    { widthAxis: [0, 1, 0], twist: -0.45 },
  )

  // Slender luminous MAT_ACCENT inner harmonic arc trailing the rear acoustic wave
  const accentWavePts = sampleCatmullRom(
    [
      [-0.122, 0.046, -0.062],
      [0.0, 0.146, -0.074],
      [0.124, 0.098, -0.018],
    ],
    3,
  )
  b.addSweepTube(
    accentWavePts,
    sampleTaper([0.002, 0.0065, 0.008, 0.0065, 0.002], accentWavePts.length),
    5,
    MAT_ACCENT,
    { capStart: true, capEnd: true },
  )

  addOrbitalRings(b)
  return b.build()
}

/**
 * 4. 稀有度 (rarity) — 3D Starlight 8-Sided Crystal Obelisk & 360° Metallic Crown Wings.
 * Features a scalloped metallic calyx crown collar, a towering central 3D 8-sided cathedral
 * cut-crystal diamond obelisk monolith (`y = -0.26 .. +0.56`) with glowing `MAT_ACCENT`
 * crystal spire core & starlight flutes, embraced around all 360° by 6 layered radial
 * clusters of sweeping curved 3D metallic imperial crown wing blades (`addBlade`).
 */
export function buildRaritySculpture(): TrophyMeshData {
  const b = new MeshBuilder()
  addOctagonalPedestal(b)

  const octOffset = Math.PI / 8

  // --- Scalloped Metallic Calyx Crown Collar (y = -0.322 .. -0.236) ---
  b.addLathe(
    [
      [0.214, -0.322],
      [0.204, -0.304],
      [0.184, -0.288],
      [0.168, -0.276],
    ],
    8,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.162, -0.28],
      [0.192, -0.256],
      [0.184, -0.238],
      [0.15, -0.234],
    ],
    24,
    MAT_CHROME,
    { scallopAmp: 0.09, scallopFreq: 8, capBottom: true, capTop: true },
  )
  // Luminous octagonal MAT_ACCENT crown bezel collar hugging the obelisk root
  b.addLathe(
    [
      [0.136, -0.242],
      [0.152, -0.23],
      [0.146, -0.21],
      [0.128, -0.204],
    ],
    8,
    MAT_ACCENT,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // 8 Pointed Metallic Calyx Sepal Petals embracing the obelisk base around 360°
  const sepalSpine = sampleCatmullRom(
    [
      [0.136, -0.274, 0],
      [0.164, -0.23, 0],
      [0.154, -0.172, 0],
    ],
    2,
  )
  const sepalW = sampleTaper([0.044, 0.056, 0.036, 0], sepalSpine.length)
  const sepalH = sampleTaper([0.022, 0.026, 0.016, 0], sepalSpine.length)
  for (let i = 0; i < 8; i++) {
    const az = octOffset + (i / 8) * TAU
    b.addBlade(sepalSpine, sepalW, sepalH, i % 2 === 0 ? MAT_METAL : MAT_CHROME, {
      widthAxis: [0, 0, 1],
      transform: { rotateY: az },
    })
  }

  // --- Towering Central 3D 8-Sided Cathedral Cut-Crystal Diamond Obelisk Monolith ---
  // Spans y = -0.26 .. +0.56 (height = 0.82) with crisp flat diamond facets
  b.addFacetedCrystal([0, 0.15, 0], 0.128, 0.128, 0.82, 8, 0.23, 0.12, MAT_CRYSTAL, {
    angleOffset: octOffset,
  })
  // Upper star-cut faceted crystal bezel crown (rotated 22.5° to interlock diamond facets)
  b.addFacetedCrystal([0, 0.34, 0], 0.134, 0.134, 0.17, 8, 0.44, 0.44, MAT_CRYSTAL, {
    angleOffset: 0,
  })
  // Lower pavilion faceted crystal bezel collar
  b.addFacetedCrystal([0, -0.135, 0], 0.136, 0.136, 0.15, 8, 0.45, 0.45, MAT_CRYSTAL, {
    angleOffset: 0,
  })

  // Inner glowing MAT_ACCENT crystal spire core + 4 delicate luminous starlight calyx facets
  b.addFacetedCrystal([0, 0.145, 0], 0.086, 0.086, 0.72, 8, 0.25, 0.15, MAT_ACCENT, {
    angleOffset: octOffset,
  })
  const accentFinSpine = sampleCatmullRom(
    [
      [0.124, -0.222, 0],
      [0.134, -0.095, 0],
      [0.129, 0.045, 0],
      [0.118, 0.155, 0],
    ],
    2,
  )
  const accentFinW = sampleTaper([0.014, 0.018, 0.013, 0], accentFinSpine.length)
  const accentFinH = sampleTaper([0.012, 0.014, 0.01, 0], accentFinSpine.length)
  for (let i = 0; i < 4; i++) {
    const az = (i / 4) * TAU + Math.PI / 4
    b.addBlade(accentFinSpine, accentFinW, accentFinH, MAT_ACCENT, {
      widthAxis: [1, 0, 0],
      transform: { rotateY: az },
    })
  }

  // --- 6 Layered Sweeping Curved 3D Metallic Crown Wing Blade Clusters Around All 360° ---
  // Pure C6 symmetry at 0°, 60°, 120°, 180°, 240°, 300° frames left/right heroically at 0°
  // while leaving a clear front (+Z = 90°) and back (-Z = 270°) cathedral window onto the crystal!
  const primaryWingSpine = sampleCatmullRom(
    [
      [0.126, -0.285, 0],
      [0.194, -0.165, 0],
      [0.278, -0.005, 0],
      [0.308, 0.182, 0],
      [0.268, 0.358, 0],
      [0.196, 0.464, 0],
    ],
    2,
  )
  const primaryW = sampleTaper([0.068, 0.09, 0.09, 0.074, 0.046, 0], primaryWingSpine.length)
  const primaryH = sampleTaper([0.036, 0.046, 0.042, 0.032, 0.018, 0], primaryWingSpine.length)

  // Mid sweeping chrome feathered crown wing nested gracefully outside each primary wing
  const midWingSpine = sampleCatmullRom(
    [
      [0.152, -0.268, 0],
      [0.246, -0.13, 0],
      [0.34, 0.048, 0],
      [0.362, 0.218, 0],
      [0.314, 0.348, 0],
    ],
    2,
  )
  const midW = sampleTaper([0.056, 0.074, 0.072, 0.052, 0], midWingSpine.length)
  const midH = sampleTaper([0.028, 0.036, 0.032, 0.022, 0], midWingSpine.length)

  // Outer flaring metallic pinion feather blade for sculpted 360° laurel depth
  const outerPinionSpine = sampleCatmullRom(
    [
      [0.174, -0.242, 0],
      [0.288, -0.092, 0],
      [0.386, 0.07, 0],
      [0.412, 0.204, 0],
    ],
    2,
  )
  const outerW = sampleTaper([0.044, 0.062, 0.054, 0], outerPinionSpine.length)
  const outerH = sampleTaper([0.022, 0.028, 0.022, 0], outerPinionSpine.length)

  for (let i = 0; i < 6; i++) {
    const az = (i * Math.PI) / 3 // 0°, 60°, 120°, 180°, 240°, 300°
    const baseXf = { rotateY: az }

    b.addBlade(primaryWingSpine, primaryW, primaryH, MAT_METAL, {
      widthAxis: [0.92, 0, 0.38],
      twist: 0.22,
      transform: baseXf,
    })
    b.addBlade(midWingSpine, midW, midH, MAT_CHROME, {
      widthAxis: [0.9, 0, -0.42],
      twist: -0.2,
      transform: baseXf,
    })
    b.addBlade(outerPinionSpine, outerW, outerH, MAT_METAL, {
      widthAxis: [0.94, 0, 0.34],
      twist: 0.16,
      transform: baseXf,
    })
  }

  addOrbitalRings(b)
  return b.build()
}
