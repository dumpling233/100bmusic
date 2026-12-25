/**
 * True 360° procedural 3D sculpted trophy geometries — Set A:
 * - `buildOpenSculpture()`  (开包 — 3D 立体留声机水晶圣杯)
 * - `buildPackSculpture()`  (包种 — 3D 星环月桂典藏)
 *
 * Both sit solidly on the unified 8-sided museum pedestal (`y ∈ [-0.58, -0.32]`),
 * stay strictly bounded within `x, z ∈ [-0.50, +0.50]`, `y ∈ [-0.58, +0.58]` for `part = 0`,
 * and append optional `part = 2, 3` delicate orbital rings for Tier 3 Gold / Tier 4 Prismatic.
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
  vAdd,
  vCross,
  vLerp,
  vNorm,
  vScale,
  vSub,
  type MatTransform,
  type TrophyMatId,
  type TrophyMeshData,
  type Vec3,
} from './trophyPrimitives'

/**
 * 开包 — 3D 立体留声机水晶圣杯 (Gramophone Crystal Chalice)
 * - Unified 8-sided dark obsidian & polished metal pedestal (`y = -0.58..-0.32`)
 * - Faceted cut-crystal chalice goblet stem embraced by 8 slender curved 3D Gothic ribs
 * - Octagonal machined metal capital collar with inlaid luminous accent ring
 * - Sweeping 3D S-neck gramophone tone pipe with rear acoustic reproducer soundbox
 * - True double-walled hollow 12-petal scalloped gramophone bell horn + rolled chrome lip
 *   + faceted cut-crystal acoustic diamond floating inside the hollow horn throat
 */
export function buildOpenSculpture(): TrophyMeshData {
  const b = new MeshBuilder()
  const octOffset = Math.PI / 8

  // 1. Unified museum pedestal (y = -0.58 .. -0.32)
  addOctagonalPedestal(b)

  // 2. Chalice base rosette collar seated into pedestal deck (-0.324 .. -0.282)
  b.addLathe(
    [
      [0.204, -0.324],
      [0.198, -0.308],
      [0.172, -0.292],
      [0.146, -0.282],
    ],
    8,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // 3. Sculpted 3D faceted cut-crystal chalice goblet stem (-0.292 .. +0.014)
  b.addLathe(
    [
      [0.154, -0.292],
      [0.118, -0.258],
      [0.068, -0.214],
      [0.048, -0.174],
      [0.084, -0.138], // classic faceted crystal chalice knop
      [0.052, -0.1],
      [0.108, -0.048],
      [0.156, 0.0],
      [0.134, 0.014],
    ],
    8,
    MAT_CRYSTAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // Machined chrome & luminous accent waist band cinching the crystal knop (y = -0.138)
  b.addLathe(
    [
      [0.078, -0.15],
      [0.095, -0.144],
      [0.095, -0.132],
      [0.078, -0.126],
    ],
    8,
    MAT_CHROME,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.093, -0.142],
      [0.1, -0.138],
      [0.093, -0.134],
    ],
    8,
    MAT_ACCENT,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )

  // 4. 8 slender 3D curved metallic Gothic lattice ribs embracing the crystal chalice
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    const ribPts = sampleCatmullRom(
      [
        [0.184 * c, -0.306, 0.184 * s],
        [0.136 * c, -0.244, 0.136 * s],
        [0.096 * c, -0.174, 0.096 * s],
        [0.146 * c, -0.104, 0.146 * s],
        [0.194 * c, -0.042, 0.194 * s],
        [0.166 * c, 0.012, 0.166 * s],
      ],
      2,
    )
    const ribRadii = ribPts.map((_, idx) => {
      const t = idx / (ribPts.length - 1)
      return 0.0115 - 0.0028 * Math.sin(t * Math.PI)
    })
    const ribMat: TrophyMatId = i % 2 === 0 ? MAT_METAL : MAT_CHROME
    b.addSweepTube(ribPts, ribRadii, 5, ribMat, { capStart: true, capEnd: true })

    // Faceted chrome diamond studs anchoring each rib into base collar & capital
    b.addFacetedCrystal([0.184 * c, -0.304, 0.184 * s], 0.014, 0.014, 0.022, 4, 0.5, 0.5, MAT_CHROME)
    b.addFacetedCrystal([0.176 * c, 0.018, 0.176 * s], 0.013, 0.013, 0.02, 4, 0.5, 0.5, MAT_CHROME)
  }

  // 5. Octagonal machined metal capital collar (+0.006 .. +0.058)
  b.addLathe(
    [
      [0.142, 0.006],
      [0.186, 0.018],
      [0.188, 0.03],
      [0.168, 0.042],
      [0.122, 0.052],
      [0.072, 0.058],
    ],
    8,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  // Capital luminous accent halo & chrome mounting socket
  b.addLathe(
    [
      [0.174, 0.032],
      [0.183, 0.037],
      [0.172, 0.042],
    ],
    8,
    MAT_ACCENT,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.078, 0.052],
      [0.066, 0.062],
      [0.048, 0.068],
    ],
    10,
    MAT_CHROME,
    { capBottom: true, capTop: true },
  )

  // 6. Graceful 3D curved S-neck gramophone tone pipe sweeping from capital into horn throat
  // Horn axis opens nobly at ~26° yaw right and ~19° upward elevation for dramatic 360° readability
  const hornAxis = vNorm([0.42, 0.33, 0.845])
  const throat: Vec3 = [-0.115, 0.204, -0.15]

  // Proud sweeping classical gooseneck arc (local radius of curvature >= 0.09 >> tube radius 0.024)
  const neckControl: Vec3[] = [
    [0, 0.044, 0],
    [-0.016, 0.104, -0.026],
    [-0.104, 0.124, -0.106],
    [-0.208, 0.132, -0.184],
    [-0.25, 0.154, -0.248],
    [-0.204, 0.182, -0.272],
    [-0.155, 0.188, -0.226],
    throat,
  ]
  const neckPts = sampleCatmullRom(neckControl, 3)
  const neckRadii = neckPts.map((_, idx) => {
    const t = idx / (neckPts.length - 1)
    return 0.026 - 0.0045 * Math.sin(t * Math.PI * 0.85) + 0.0125 * t * t * t
  })
  b.addSweepTube(neckPts, neckRadii, 8, MAT_METAL, { capStart: true, capEnd: true })

  // Rear vintage acoustic reproducer soundbox turret mounted on the gooseneck elbow (rich 90°/180° detail)
  b.addCylinder(
    [-0.242, 0.154, -0.246],
    [-0.28, 0.144, -0.284],
    0.031,
    0.036,
    10,
    MAT_CHROME,
    true,
  )
  b.addCylinder(
    [-0.278, 0.145, -0.282],
    [-0.292, 0.142, -0.296],
    0.024,
    0.016,
    10,
    MAT_ACCENT,
    true,
  )

  // 7. True 3D double-walled HOLLOW 12-petal scalloped gramophone bell horn (grand monumental flare!)
  const hornPitch = Math.acos(hornAxis[1])
  const hornYaw = Math.atan2(hornAxis[0], hornAxis[2])
  const hornXform: MatTransform = {
    rotateX: hornPitch,
    rotateY: hornYaw,
    translate: throat,
  }

  // Machined chrome throat ferrule collar joining S-neck to bell horn
  b.addLathe(
    [
      [0.042, -0.022],
      [0.053, -0.01],
      [0.055, 0.008],
      [0.047, 0.022],
    ],
    12,
    MAT_CHROME,
    { capBottom: true, capTop: true, transform: hornXform },
  )

  // Continuous closed double-walled morning-glory trumpet profile:
  // Exterior goes y = 0 -> 0.376 (+R outward), rolls smoothly over lip,
  // Interior descends y = 0.378 -> 0.024 (-R inward into the hollow cavity!)
  const hornLen = 0.376
  const outerRadius = (t: number) => 0.038 + 0.028 * t + 0.162 * Math.pow(t, 2.7)
  const hornProfile: Array<[number, number]> = []

  const extSteps = 6
  for (let i = 0; i <= extSteps; i++) {
    const t = i / extSteps
    hornProfile.push([outerRadius(t), t * hornLen])
  }
  // Rolled rim crest transitioning exterior -> interior
  hornProfile.push([0.236, hornLen + 0.005])
  hornProfile.push([0.23, hornLen + 0.013])
  hornProfile.push([0.217, hornLen + 0.006])

  // Hollow interior cavity descending back into throat (wall thickness ~0.014)
  const intTs = [0.85, 0.62, 0.38, 0.16, 0.06]
  for (const t of intTs) {
    const wall = 0.012 + 0.005 * t
    hornProfile.push([Math.max(0.024, outerRadius(t) - wall), Math.max(0.024, t * hornLen - 0.004)])
  }
  // Close interior throat floor cleanly (facing +Y_horn out of the bell)
  hornProfile.push([0, 0.02])

  b.addLathe(hornProfile, 48, MAT_METAL, {
    scallopAmp: 0.058,
    scallopFreq: 12,
    capBottom: true,
    transform: hornXform,
  })

  // Rolled mirror-chrome 12-petal scalloped lip trim ring crowning the bell opening
  b.addLathe(
    [
      [0.228, hornLen - 0.001],
      [0.239, hornLen + 0.006],
      [0.234, hornLen + 0.015],
      [0.221, hornLen + 0.012],
      [0.219, hornLen + 0.003],
    ],
    48,
    MAT_CHROME,
    {
      scallopAmp: 0.058,
      scallopFreq: 12,
      transform: hornXform,
    },
  )

  // Mid-horn ornate machined chrome reinforcing collar band (t ≈ 0.32)
  b.addLathe(
    [
      [0.054, 0.11],
      [0.066, 0.12],
      [0.058, 0.132],
    ],
    24,
    MAT_CHROME,
    {
      scallopAmp: 0.032,
      scallopFreq: 12,
      transform: hornXform,
    },
  )

  // 8. Faceted cut-crystal acoustic diamond nestled deep inside the hollow horn throat!
  b.addFacetedCrystal([0, 0, 0], 0.062, 0.062, 0.182, 8, 0.56, 0.44, MAT_CRYSTAL, {
    transform: {
      rotateX: hornPitch,
      rotateY: hornYaw,
      translate: vAdd(throat, vScale(hornAxis, 0.162)),
    },
  })

  // Delicate luminous acoustic resonator ring cradling the throat crystal base
  b.addTorus(0.042, 0.007, 16, 6, MAT_ACCENT, 0, {
    rotateX: hornPitch,
    rotateY: hornYaw,
    translate: vAdd(throat, vScale(hornAxis, 0.098)),
  })

  // 9. Optional Tier 3 (part=2) & Tier 4 (part=3) delicate 3D orbital rings
  addOrbitalRings(b)

  return b.build()
}

/**
 * 包种 — 3D 星环月桂典藏 (Armillary Laurel Vinyl Medallion)
 * - Unified 8-sided museum pedestal + machined metallic goblet stem collar (`-0.32..-0.17`)
 * - Central elevated 3D thick beveled grooved metallic vinyl medallion (`y = +0.16`, `r = 0.22`)
 *   with ornate 24-notched outer frame, faceted center diamond on both faces, & royal crown finial
 * - 3 intersecting tilted 3D machined metallic gyroscope/gimbal torus rings at distinct 3D tilts
 * - Twin symmetrical 3D curved laurel wreath branches rising from a sculpted bow clasp (`y = -0.175`)
 *   up to `y = +0.51`, each studded with 22 lush angled 3D diamond-faceted crystal & metal leaves
 */
export function buildPackSculpture(): TrophyMeshData {
  const b = new MeshBuilder()
  const octOffset = Math.PI / 8
  const medY = 0.16

  // 1. Unified museum pedestal (y = -0.58 .. -0.32)
  addOctagonalPedestal(b)

  // 2. Machined metallic goblet stem collar supporting the medallion & laurel clasp (-0.324 .. -0.150)
  b.addLathe(
    [
      [0.172, -0.324],
      [0.156, -0.302],
      [0.104, -0.278],
      [0.062, -0.252],
      [0.054, -0.22],
      [0.074, -0.194],
      [0.11, -0.172],
      [0.082, -0.154],
    ],
    12,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  // Chrome waist ring & luminous accent ring on goblet stem
  b.addLathe(
    [
      [0.058, -0.244],
      [0.074, -0.236],
      [0.074, -0.226],
      [0.058, -0.218],
    ],
    12,
    MAT_CHROME,
    { capBottom: true, capTop: true },
  )
  b.addLathe(
    [
      [0.072, -0.235],
      [0.079, -0.231],
      [0.072, -0.227],
    ],
    12,
    MAT_ACCENT,
    { capBottom: true, capTop: true },
  )

  // Sculpted 3D ribbon bow clasp & twin faceted ribbon tails on BOTH front (+Z) & back (-Z)
  for (const zSign of [1, -1] as const) {
    const zBase = zSign * 0.05
    for (const mirrorX of [false, true] as const) {
      const xf: MatTransform | undefined = mirrorX ? { scale: [-1, 1, 1] } : undefined
      // Sculpted bow wing blade sweeping outward with crisp 3D volume
      b.addBlade(
        [
          [0.008, -0.174, zBase],
          [0.05, -0.152, zBase + zSign * 0.028],
          [0.098, -0.168, zBase + zSign * 0.02],
          [0.114, -0.186, zBase + zSign * 0.005],
        ],
        [0.015, 0.044, 0.04, 0],
        [0.012, 0.02, 0.015, 0],
        MAT_CHROME,
        { widthAxis: [0, 1, 0], flat: true, transform: xf },
      )
      // Graceful descending ribbon tail
      b.addBlade(
        [
          [0.01, -0.182, zBase],
          [0.046, -0.226, zBase + zSign * 0.022],
          [0.074, -0.278, zBase + zSign * 0.01],
        ],
        [0.014, 0.026, 0],
        [0.009, 0.013, 0],
        MAT_METAL,
        { widthAxis: [1, 0, 0], flat: true, transform: xf },
      )
    }
    b.addFacetedCrystal([0, -0.174, zBase + zSign * 0.008], 0.03, 0.025, 0.046, 6, 0.5, 0.5, MAT_ACCENT)
  }

  // Bottom machined chrome finial post connecting clasp cleanly up into medallion bezel
  b.addLathe(
    [
      [0.036, -0.162],
      [0.022, -0.118],
      [0.032, -0.086],
      [0.046, -0.062],
    ],
    12,
    MAT_CHROME,
    { capBottom: true, capTop: true },
  )

  // 3. Central elevated 3D thick beveled grooved metallic vinyl medallion (center y = +0.16, r = 0.22)
  const discXform: MatTransform = {
    rotateX: Math.PI / 2,
    translate: [0, medY, 0],
  }

  // Grooved anisotropic MAT_VINYL platter faces (both front +Z & back -Z get radial disc UVs 0.5 ± 0.5!)
  b.addLathe(
    [
      [0.194, -0.022],
      [0.194, 0.022],
    ],
    32,
    MAT_VINYL,
    { capBottom: true, capTop: true, transform: discXform },
  )

  // Ornate 24-notched beveled metallic outer bezel frame cradling the vinyl platter
  b.addLathe(
    [
      [0.188, -0.024],
      [0.208, -0.029],
      [0.224, 0],
      [0.208, 0.029],
      [0.188, 0.024],
      [0.188, -0.024],
    ],
    48,
    MAT_METAL,
    { flat: true, scallopAmp: 0.02, scallopFreq: 24, transform: discXform },
  )

  // Inner mirror-chrome vinyl label collar framing the center diamond on BOTH front & back
  b.addLathe(
    [
      [0.086, -0.024],
      [0.072, -0.031],
      [0.056, -0.031],
      [0.056, 0.031],
      [0.072, 0.031],
      [0.086, 0.024],
    ],
    20,
    MAT_CHROME,
    { capBottom: true, capTop: true, transform: discXform },
  )

  // Protruding 8-sided brilliant-cut MAT_CRYSTAL center diamond visible from front, side, and back
  b.addFacetedCrystal([0, medY, 0], 0.066, 0.066, 0.136, 8, 0.5, 0.5, MAT_CRYSTAL, {
    transform: { rotateX: Math.PI / 2 },
  })

  // Top regal metallic crown finial & crystal diadem spire perched atop medallion bezel (+0.374 .. +0.542)
  b.addLathe(
    [
      [0.052, 0.374],
      [0.038, 0.396],
      [0.064, 0.426],
      [0.056, 0.448],
      [0.03, 0.462],
    ],
    8,
    MAT_METAL,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  // Crown luminous jewel collar + cathedral diamond spire tip framed cleanly by the twin laurel tips
  b.addLathe(
    [
      [0.048, 0.44],
      [0.054, 0.446],
      [0.046, 0.452],
    ],
    8,
    MAT_ACCENT,
    { flat: true, angleOffset: octOffset, capBottom: true, capTop: true },
  )
  b.addFacetedCrystal([0, 0.494, 0], 0.034, 0.034, 0.092, 8, 0.6, 0.4, MAT_CRYSTAL)

  // 4. Three intersecting tilted 3D machined metallic gyroscope / gimbal torus rings around the core
  b.addTorus(0.262, 0.011, 28, 6, MAT_CHROME, 0, {
    rotateX: 0.76,
    rotateZ: 0.52,
    rotateY: 0.24,
    translate: [0, medY, 0],
  })
  b.addTorus(0.296, 0.0125, 28, 6, MAT_METAL, 0, {
    rotateX: -0.7,
    rotateZ: -0.48,
    rotateY: -0.34,
    translate: [0, medY, 0],
  })
  b.addTorus(0.328, 0.01, 28, 6, MAT_CHROME, 0, {
    rotateX: 0.28,
    rotateZ: -0.22,
    rotateY: 0.12,
    translate: [0, medY, 0],
  })

  // Miniature horological gimbal pivot studs bridging inner ring & medallion bezel
  b.addCylinder([0.214, medY, 0], [0.264, medY, 0], 0.009, 0.009, 8, MAT_CHROME)
  b.addCylinder([-0.214, medY, 0], [-0.264, medY, 0], 0.009, 0.009, 8, MAT_CHROME)
  b.addFacetedCrystal([0.262, medY, 0], 0.016, 0.016, 0.028, 6, 0.5, 0.5, MAT_ACCENT)
  b.addFacetedCrystal([-0.262, medY, 0], 0.016, 0.016, 0.028, 6, 0.5, 0.5, MAT_ACCENT)

  // 5. Twin symmetrical 3D curved laurel wreath branches studded with 22 lush angled 3D faceted leaves each!
  const rightBranchControl: Vec3[] = [
    [0.036, -0.172, 0.012],
    [0.198, -0.135, 0.048],
    [0.344, -0.005, 0.02],
    [0.39, 0.175, -0.042],
    [0.334, 0.358, -0.018],
    [0.205, 0.474, 0.022],
    [0.098, 0.508, 0.03],
  ]
  const rightStem = sampleCatmullRom(rightBranchControl, 2)
  const stemRadii = rightStem.map((_, idx) => {
    const t = idx / (rightStem.length - 1)
    return 0.0155 * (1 - 0.58 * t)
  })

  // Build one full laurel side (stem + 22 individual lush 3D diamond-faceted blades) and mirror cleanly!
  const addLaurelBranch = (mirrorX: boolean) => {
    const xf: MatTransform | undefined = mirrorX ? { scale: [-1, 1, 1] } : undefined
    b.addSweepTube(rightStem, stemRadii, 6, MAT_METAL, {
      capStart: true,
      capEnd: true,
      transform: xf,
    })

    // 22 individual angled 3D diamond-faceted laurel leaves arranged in lush alternating pairs
    const leafPairs = 11
    for (let p = 0; p < leafPairs; p++) {
      const u = 0.08 + (p / (leafPairs - 1)) * 0.87
      const fIdx = u * (rightStem.length - 1)
      const i0 = Math.min(rightStem.length - 2, Math.floor(fIdx))
      const frac = fIdx - i0
      const root = vLerp(rightStem[i0], rightStem[i0 + 1], frac)
      const tang = vNorm(vSub(rightStem[i0 + 1], rightStem[i0]))

      // Outward vector in the sculptural plane away from medallion center (0, medY, 0)
      const radialRaw = vSub(root, [0, medY, 0])
      const radial = vNorm(vSub(radialRaw, vScale(tang, vDotSafe(radialRaw, tang))))
      const depthDir = vNorm(vCross(tang, radial))

      // Lush botanical sizing so every faceted leaf gleams clearly even at compact shelf thumbnail scale
      const sizeEnv = 0.76 + 0.32 * Math.sin(u * Math.PI)
      const leafLen = 0.104 * sizeEnv
      const leafW = 0.044 * sizeEnv
      const leafH = 0.019 * sizeEnv

      for (const sideIdx of [0, 1] as const) {
        const isOuter = sideIdx === 0
        const radialSign = isOuter ? 1 : -0.76
        const zTilt = (isOuter ? 1 : -1) * (p % 2 === 0 ? 0.54 : -0.46)
        const dir = vNorm(
          vAdd(
            vAdd(vScale(tang, 0.78), vScale(radial, 0.52 * radialSign)),
            vScale(depthDir, zTilt),
          ),
        )
        const archLift = vNorm(vAdd(vScale(radial, 0.42 * radialSign), vScale(depthDir, -zTilt * 0.55)))
        const p0 = root
        const p1 = vAdd(vAdd(root, vScale(dir, leafLen * 0.34)), vScale(archLift, leafLen * 0.08))
        const p2 = vAdd(vAdd(root, vScale(dir, leafLen * 0.7)), vScale(archLift, leafLen * 0.1))
        const p3 = vAdd(root, vScale(dir, leafLen))

        let leafMat: TrophyMatId
        if ((p + sideIdx) % 2 === 0) {
          leafMat = MAT_CRYSTAL
        } else {
          leafMat = p >= 8 ? MAT_CHROME : MAT_METAL
        }

        const widthAxis = vNorm(vAdd(vScale(depthDir, 0.65), vScale(radial, 0.76 * radialSign)))
        b.addBlade(
          [p0, p1, p2, p3],
          [0.005, leafW * 0.94, leafW * 0.72, 0],
          [0.005, leafH, leafH * 0.74, 0],
          leafMat,
          { widthAxis, twist: isOuter ? 0.22 : -0.22, flat: true, transform: xf },
        )
      }
    }

    // Terminal crown spear leaf framing the royal crown diamond spire
    const tipRoot = rightStem[rightStem.length - 1]
    const tipTang = vNorm(vSub(tipRoot, rightStem[rightStem.length - 2]))
    const tipDir = vNorm(vAdd(tipTang, [-0.2, 0.42, 0.12]))
    b.addBlade(
      [
        tipRoot,
        vAdd(tipRoot, vScale(tipDir, 0.03)),
        vAdd(tipRoot, vScale(tipDir, 0.066)),
        vAdd(tipRoot, vScale(tipDir, 0.096)),
      ],
      [0.006, 0.038, 0.026, 0],
      [0.006, 0.017, 0.012, 0],
      MAT_CRYSTAL,
      { widthAxis: [0, 0, 1], flat: true, transform: xf },
    )
  }

  addLaurelBranch(false)
  addLaurelBranch(true)

  // 6. Optional Tier 3 (part=2) & Tier 4 (part=3) delicate 3D orbital rings
  addOrbitalRings(b)

  return b.build()
}

function vDotSafe(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
