/**
 * Unified Luxury Volumetric Canvas 2D VFX Engine (100B Music V0.34).
 *
 * Provides cohesive atmospheric lighting, feathered volumetric god-ray curtains,
 * rising cinema-lens bokeh stardust, metallic embers, optical prism cross-flares,
 * caustic refraction rings, silk ribbons, aurora constellation filaments, and
 * obsidian-gold eclipse coronas across both the Trophy Theatre and Card Reveal stages.
 *
 * Strict performance & zero-GC-churn discipline:
 * - Pre-allocated fixed-size object pools (zero per-frame particle/ring allocations).
 * - Lazily cached offscreen radial-feathered & anamorphic flare sprites (zero per-frame
 *   gradient allocations in steady state, zero hard geometric polygon edges).
 * - Strict DPR cap <= 2 (`VFX_MAX_DPR`).
 * - Demand-driven RAF loop in `RevealVfxEngine` that stops automatically when idle
 *   or when `document.hidden` is true.
 * - Full `prefers-reduced-motion: reduce` graceful bypass / serene static fallback.
 */

import type { Rarity } from './game'
import type { TrophyTier } from './trophies'

export const VFX_MAX_DPR = 2

const TWO_PI = Math.PI * 2
const MAX_SPRITE_CACHE = 48

export type TrophyVfxPresetKey = 'locked' | 'bronze' | 'silver' | 'gold' | 'prismatic'

export type TrophyVfxPreset = {
  key: TrophyVfxPresetKey
  label: string
  coreHex: string
  midHex: string
  rimHex: string
  sparkHex: string
  palette: readonly string[]
  auraAlpha: number
  floorAlpha: number
  curtainCount: number
  curtainAlpha: number
  curtainWidth: number
  curtainLength: number
  curtainSpeed: number
  ambientCount: number
  ambientSpeed: number
  bokehRatio: number
  flareRatio: number
  burstCount: number
  ringCount: number
  iridescent: boolean
  causticRing: boolean
}

export type RarityVfxStyle =
  | 'dust'
  | 'gleam'
  | 'ribbon'
  | 'halo'
  | 'aurora'
  | 'bloom'
  | 'nebula'
  | 'eclipse'

export type RarityVfxPreset = {
  rarity: Rarity
  label: string
  style: RarityVfxStyle
  primaryHex: string
  secondaryHex: string
  accentHex: string
  palette: readonly string[]
  burstCount: number
  ringCount: number
  curtainCount: number
  ribbonCount: number
  constellation: boolean
  eclipse: boolean
  durationSec: number
  intensity: number
  ambientCount: number
}

export const TROPHY_VFX_PRESETS: Readonly<Record<TrophyVfxPresetKey, TrophyVfxPreset>> = {
  locked: {
    key: 'locked',
    label: 'Slate Mist',
    coreHex: '#7d85ac',
    midHex: '#596086',
    rimHex: '#adb6dc',
    sparkHex: '#cdd5f2',
    palette: ['#8a92ba', '#6f77a0', '#b4bce0'],
    auraAlpha: 0.17,
    floorAlpha: 0.14,
    curtainCount: 2,
    curtainAlpha: 0.065,
    curtainWidth: 0.25,
    curtainLength: 0.72,
    curtainSpeed: 0.26,
    ambientCount: 10,
    ambientSpeed: 9,
    bokehRatio: 0.78,
    flareRatio: 0.04,
    burstCount: 0,
    ringCount: 0,
    iridescent: false,
    causticRing: false,
  },
  bronze: {
    key: 'bronze',
    label: 'Warm Amber Embers',
    coreHex: '#e8a47c',
    midHex: '#c87042',
    rimHex: '#ffd7ae',
    sparkHex: '#ffebd0',
    palette: ['#e8a47c', '#ffbd7a', '#d87846', '#ffe4c4'],
    auraAlpha: 0.34,
    floorAlpha: 0.3,
    curtainCount: 4,
    curtainAlpha: 0.135,
    curtainWidth: 0.26,
    curtainLength: 0.86,
    curtainSpeed: 0.42,
    ambientCount: 20,
    ambientSpeed: 17,
    bokehRatio: 0.44,
    flareRatio: 0.18,
    burstCount: 22,
    ringCount: 1,
    iridescent: false,
    causticRing: false,
  },
  silver: {
    key: 'silver',
    label: 'Lunar Silk Beams',
    coreHex: '#b4dfff',
    midHex: '#7ab6f2',
    rimHex: '#edf7ff',
    sparkHex: '#ffffff',
    palette: ['#b4dfff', '#e4f4ff', '#8bc2ff', '#ccd9ff'],
    auraAlpha: 0.38,
    floorAlpha: 0.34,
    curtainCount: 4,
    curtainAlpha: 0.165,
    curtainWidth: 0.23,
    curtainLength: 0.94,
    curtainSpeed: 0.5,
    ambientCount: 26,
    ambientSpeed: 21,
    bokehRatio: 0.48,
    flareRatio: 0.24,
    burstCount: 28,
    ringCount: 2,
    iridescent: false,
    causticRing: true,
  },
  gold: {
    key: 'gold',
    label: 'Molten Champagne Aurora',
    coreHex: '#ffd87a',
    midHex: '#eea038',
    rimHex: '#fff3ca',
    sparkHex: '#fffae4',
    palette: ['#ffd87a', '#ffbe55', '#fff0bc', '#ffa63e'],
    auraAlpha: 0.45,
    floorAlpha: 0.42,
    curtainCount: 5,
    curtainAlpha: 0.2,
    curtainWidth: 0.25,
    curtainLength: 1.0,
    curtainSpeed: 0.58,
    ambientCount: 32,
    ambientSpeed: 25,
    bokehRatio: 0.4,
    flareRatio: 0.32,
    burstCount: 38,
    ringCount: 2,
    iridescent: false,
    causticRing: true,
  },
  prismatic: {
    key: 'prismatic',
    label: 'Liquid Rainbow Prism Flare',
    coreHex: '#dfb8ff',
    midHex: '#84eeff',
    rimHex: '#ffe8a6',
    sparkHex: '#ffffff',
    palette: ['#dfb8ff', '#84f0ff', '#ffe8a3', '#ff9cd6', '#9fb4ff'],
    auraAlpha: 0.5,
    floorAlpha: 0.46,
    curtainCount: 6,
    curtainAlpha: 0.22,
    curtainWidth: 0.24,
    curtainLength: 1.04,
    curtainSpeed: 0.68,
    ambientCount: 38,
    ambientSpeed: 29,
    bokehRatio: 0.36,
    flareRatio: 0.38,
    burstCount: 46,
    ringCount: 3,
    iridescent: true,
    causticRing: true,
  },
}

export const RARITY_VFX_PRESETS: Readonly<Record<Rarity, RarityVfxPreset>> = {
  N: {
    rarity: 'N',
    label: 'Silver-Pearl Micro Dust',
    style: 'dust',
    primaryHex: '#cad0e1',
    secondaryHex: '#e4e8f4',
    accentHex: '#ffffff',
    palette: ['#cad0e1', '#e2e6f2', '#ffffff'],
    burstCount: 6,
    ringCount: 0,
    curtainCount: 0,
    ribbonCount: 0,
    constellation: false,
    eclipse: false,
    durationSec: 0.42,
    intensity: 0.24,
    ambientCount: 4,
  },
  UC: {
    rarity: 'UC',
    label: 'Mint-Jade Whisper',
    style: 'gleam',
    primaryHex: '#8fdcbf',
    secondaryHex: '#c6f5e3',
    accentHex: '#ecfff7',
    palette: ['#8fdcbf', '#b6f2db', '#eafff6'],
    burstCount: 9,
    ringCount: 1,
    curtainCount: 0,
    ribbonCount: 0,
    constellation: false,
    eclipse: false,
    durationSec: 0.48,
    intensity: 0.36,
    ambientCount: 6,
  },
  R: {
    rarity: 'R',
    label: 'Tactile Azure Gleam',
    style: 'gleam',
    primaryHex: '#8fcaff',
    secondaryHex: '#5ca9ff',
    accentHex: '#e6f5ff',
    palette: ['#8fcaff', '#60acff', '#d8f0ff', '#ffffff'],
    burstCount: 14,
    ringCount: 1,
    curtainCount: 2,
    ribbonCount: 0,
    constellation: false,
    eclipse: false,
    durationSec: 0.58,
    intensity: 0.5,
    ambientCount: 8,
  },
  SR: {
    rarity: 'SR',
    label: 'Violet Velvet Ribbon',
    style: 'ribbon',
    primaryHex: '#dab2ff',
    secondaryHex: '#9f6cff',
    accentHex: '#f6eaff',
    palette: ['#dab2ff', '#a876ff', '#f0d8ff', '#ffccf2'],
    burstCount: 20,
    ringCount: 1,
    curtainCount: 3,
    ribbonCount: 2,
    constellation: false,
    eclipse: false,
    durationSec: 0.74,
    intensity: 0.66,
    ambientCount: 12,
  },
  SSR: {
    rarity: 'SSR',
    label: 'Molten 24K Golden Halo',
    style: 'halo',
    primaryHex: '#ffce80',
    secondaryHex: '#ffa438',
    accentHex: '#fff4d2',
    palette: ['#ffce80', '#ffad42', '#fff0be', '#ffe29c'],
    burstCount: 28,
    ringCount: 2,
    curtainCount: 4,
    ribbonCount: 2,
    constellation: false,
    eclipse: false,
    durationSec: 0.88,
    intensity: 0.8,
    ambientCount: 14,
  },
  UR: {
    rarity: 'UR',
    label: 'Aurora Constellation Shockwave',
    style: 'aurora',
    primaryHex: '#e4d3ff',
    secondaryHex: '#7ef5eb',
    accentHex: '#fff0b5',
    palette: ['#e4d3ff', '#7ef5eb', '#fff0b5', '#c598ff', '#a6f9ff'],
    burstCount: 36,
    ringCount: 2,
    curtainCount: 4,
    ribbonCount: 3,
    constellation: true,
    eclipse: false,
    durationSec: 0.96,
    intensity: 0.88,
    ambientCount: 16,
  },
  SP: {
    rarity: 'SP',
    label: 'Imperial Crimson-Rose Bloom',
    style: 'bloom',
    primaryHex: '#ff8fb1',
    secondaryHex: '#e03e74',
    accentHex: '#ffe2ec',
    palette: ['#ff8fb1', '#e8497f', '#ffd2e2', '#ffbe9c', '#fff0f5'],
    burstCount: 42,
    ringCount: 2,
    curtainCount: 4,
    ribbonCount: 3,
    constellation: false,
    eclipse: false,
    durationSec: 1.0,
    intensity: 0.94,
    ambientCount: 18,
  },
  SSP: {
    rarity: 'SSP',
    label: 'Astral Indigo Nebula',
    style: 'nebula',
    primaryHex: '#aab3ff',
    secondaryHex: '#636cff',
    accentHex: '#9cf6ff',
    palette: ['#aab3ff', '#6a74ff', '#9cf6ff', '#d6d4ff', '#ffffff'],
    burstCount: 48,
    ringCount: 3,
    curtainCount: 5,
    ribbonCount: 4,
    constellation: true,
    eclipse: false,
    durationSec: 1.06,
    intensity: 1.0,
    ambientCount: 20,
  },
  SEC: {
    rarity: 'SEC',
    label: 'Obsidian-Gold Eclipse Corona',
    style: 'eclipse',
    primaryHex: '#ffe7a3',
    secondaryHex: '#ffb938',
    accentHex: '#fff9e5',
    palette: ['#ffe7a3', '#ffbd3f', '#fff7d6', '#e89d28', '#ffffff'],
    burstCount: 56,
    ringCount: 3,
    curtainCount: 5,
    ribbonCount: 4,
    constellation: true,
    eclipse: true,
    durationSec: 1.12,
    intensity: 1.08,
    ambientCount: 22,
  },
}

export function getTrophyVfxPreset(tier: TrophyTier | number, won: boolean): TrophyVfxPreset {
  if (!won) return TROPHY_VFX_PRESETS.locked
  if (tier >= 4) return TROPHY_VFX_PRESETS.prismatic
  if (tier === 3) return TROPHY_VFX_PRESETS.gold
  if (tier === 2) return TROPHY_VFX_PRESETS.silver
  return TROPHY_VFX_PRESETS.bronze
}

export function getRarityVfxPreset(rarity: Rarity): RarityVfxPreset {
  return RARITY_VFX_PRESETS[rarity]
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return !!window.matchMedia('(prefers-reduced-motion: reduce)')?.matches
}

export function clampVfxDpr(dpr?: number): number {
  const raw =
    typeof dpr === 'number' && Number.isFinite(dpr)
      ? dpr
      : typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
        ? window.devicePixelRatio
        : 1
  return Math.max(1, Math.min(VFX_MAX_DPR, raw))
}

export function isCapable2dContext(
  ctx: CanvasRenderingContext2D | null | undefined,
): ctx is CanvasRenderingContext2D {
  return !!(
    ctx &&
    typeof ctx.save === 'function' &&
    typeof ctx.restore === 'function' &&
    typeof ctx.beginPath === 'function' &&
    typeof ctx.clearRect === 'function'
  )
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean.slice(0, 6), 16)
  if (!Number.isFinite(n)) return [255, 255, 255]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgba(r: number, g: number, b: number, a: number): string {
  return `rgba(${r},${g},${b},${a.toFixed(4)})`
}

// ============================================================================
// Offscreen Feathered Sprite Cache (Zero per-frame gradient allocations!)
// ============================================================================

type SpriteKind = 'glow' | 'bokeh' | 'flare'

const spriteCache = new Map<string, HTMLCanvasElement | null>()
let offscreen2dChecked = false
let offscreen2dSupported = false

function canBuildOffscreenSprites(): boolean {
  if (offscreen2dChecked) return offscreen2dSupported
  offscreen2dChecked = true
  if (
    typeof document === 'undefined' ||
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    offscreen2dSupported = false
    return false
  }
  try {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 4
    const ctx = c.getContext('2d')
    offscreen2dSupported = !!(
      ctx &&
      typeof ctx.createRadialGradient === 'function' &&
      typeof ctx.fillRect === 'function' &&
      typeof ctx.beginPath === 'function'
    )
  } catch {
    offscreen2dSupported = false
  }
  return offscreen2dSupported
}

function getSprite(kind: SpriteKind, hex: string): HTMLCanvasElement | null {
  if (!canBuildOffscreenSprites()) return null
  const key = kind + ':' + hex
  const cached = spriteCache.get(key)
  if (cached !== undefined) return cached

  if (spriteCache.size >= MAX_SPRITE_CACHE) {
    const oldest = spriteCache.keys().next().value
    if (oldest !== undefined) spriteCache.delete(oldest)
  }

  const [r, g, b] = parseHexRgb(hex)
  const canvas = document.createElement('canvas')
  const size = kind === 'glow' ? 128 : kind === 'flare' ? 96 : 64
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    spriteCache.set(key, null)
    return null
  }
  const half = size * 0.5

  if (kind === 'glow') {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
    grad.addColorStop(0, rgba(r, g, b, 1))
    grad.addColorStop(0.22, rgba(r, g, b, 0.68))
    grad.addColorStop(0.46, rgba(r, g, b, 0.28))
    grad.addColorStop(0.72, rgba(r, g, b, 0.08))
    grad.addColorStop(0.9, rgba(r, g, b, 0.015))
    grad.addColorStop(1, rgba(r, g, b, 0))
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  } else if (kind === 'bokeh') {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
    grad.addColorStop(0, rgba(255, 255, 255, 0.32))
    grad.addColorStop(0.45, rgba(r, g, b, 0.22))
    grad.addColorStop(0.74, rgba(r, g, b, 0.62))
    grad.addColorStop(0.86, rgba(255, 255, 255, 0.42))
    grad.addColorStop(1, rgba(r, g, b, 0))
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  } else {
    // Anamorphic thin prism cross-flare: feathered halo + horizontal & vertical optical needles
    const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.44)
    core.addColorStop(0, 'rgba(255,255,255,0.96)')
    core.addColorStop(0.24, rgba(r, g, b, 0.58))
    core.addColorStop(0.65, rgba(r, g, b, 0.14))
    core.addColorStop(1, rgba(r, g, b, 0))
    ctx.fillStyle = core
    ctx.fillRect(0, 0, size, size)

    // Horizontal & vertical razor needles
    const drawNeedle = (sx: number, sy: number, alpha: number) => {
      ctx.save()
      ctx.translate(half, half)
      ctx.scale(sx, sy)
      const gNeedle = ctx.createRadialGradient(0, 0, 0, 0, 0, half)
      gNeedle.addColorStop(0, rgba(255, 255, 255, alpha))
      gNeedle.addColorStop(0.32, rgba(r, g, b, alpha * 0.58))
      gNeedle.addColorStop(0.75, rgba(r, g, b, alpha * 0.12))
      gNeedle.addColorStop(1, rgba(r, g, b, 0))
      ctx.fillStyle = gNeedle
      ctx.fillRect(-half, -half, size, size)
      ctx.restore()
    }
    drawNeedle(0.98, 0.055, 0.92)
    drawNeedle(0.055, 0.92, 0.86)
    ctx.save()
    ctx.translate(half, half)
    ctx.rotate(Math.PI * 0.25)
    ctx.translate(-half, -half)
    drawNeedle(0.42, 0.04, 0.45)
    drawNeedle(0.04, 0.42, 0.45)
    ctx.restore()
  }

  spriteCache.set(key, canvas)
  return canvas
}

function drawGlowStamp(
  ctx: CanvasRenderingContext2D,
  hex: string,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha: number,
  rotation = 0,
) {
  if (alpha <= 0.002 || rx <= 0.5 || ry <= 0.5) return
  const sprite = getSprite('glow', hex)
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.translate(x, y)
  if (rotation !== 0) ctx.rotate(rotation)
  if (sprite && typeof ctx.drawImage === 'function') {
    ctx.drawImage(sprite, -rx, -ry, rx * 2, ry * 2)
  } else {
    ctx.scale(1, ry / rx)
    ctx.fillStyle = hex
    ctx.beginPath()
    ctx.arc(0, 0, rx * 0.58, 0, TWO_PI)
    ctx.fill()
  }
  ctx.restore()
}

function drawBokehStamp(
  ctx: CanvasRenderingContext2D,
  hex: string,
  x: number,
  y: number,
  radius: number,
  alpha: number,
) {
  if (alpha <= 0.002 || radius <= 0.4) return
  const sprite = getSprite('bokeh', hex)
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha)
  if (sprite && typeof ctx.drawImage === 'function') {
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2)
  } else {
    ctx.fillStyle = hex
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, TWO_PI)
    ctx.fill()
  }
  ctx.restore()
}

function drawFlareStamp(
  ctx: CanvasRenderingContext2D,
  hex: string,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  rotation = 0,
) {
  if (alpha <= 0.002 || radius <= 0.5) return
  const sprite = getSprite('flare', hex)
  ctx.save()
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.translate(x, y)
  if (rotation !== 0) ctx.rotate(rotation)
  if (sprite && typeof ctx.drawImage === 'function') {
    ctx.drawImage(sprite, -radius, -radius, radius * 2, radius * 2)
  } else {
    ctx.fillStyle = hex
    ctx.beginPath()
    ctx.arc(0, 0, radius * 0.35, 0, TWO_PI)
    ctx.fill()
  }
  ctx.restore()
}

function drawMetallicEmber(
  ctx: CanvasRenderingContext2D,
  hex: string,
  x: number,
  y: number,
  length: number,
  thickness: number,
  angle: number,
  alpha: number,
) {
  if (alpha <= 0.002 || length <= 0.4) return
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  // Soft warm bloom around the metallic flake
  drawGlowStamp(ctx, hex, 0, 0, length * 1.45, length * 1.1, alpha * 0.34, 0)
  ctx.globalAlpha = Math.min(1, alpha)
  ctx.fillStyle = hex
  ctx.beginPath()
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(0, 0, length, Math.max(0.7, thickness), 0, 0, TWO_PI)
  } else {
    ctx.arc(0, 0, length * 0.6, 0, TWO_PI)
  }
  ctx.fill()
  ctx.restore()
}

// ============================================================================
// Pre-allocated Pool Structs (Zero GC Churn in Animation Loops)
// ============================================================================

/** Particle archetypes: 0 = cinema bokeh orb, 1 = metallic ember fleck, 2 = optical prism cross-flare */
type ParticleKind = 0 | 1 | 2

interface AmbientMote {
  active: boolean
  /** Normalized x/y in [-1, 1] relative to stage center */
  nx: number
  ny: number
  speedY: number
  driftAmp: number
  driftFreq: number
  phase: number
  age: number
  life: number
  size: number
  kind: ParticleKind
  colorIdx: number
  foreground: boolean
  spin: number
}

interface BurstParticle {
  active: boolean
  burstId: number
  /** Coordinates in normalized [0..1] stage space */
  x: number
  y: number
  /** Velocity in normalized units per second (relative to minDim) */
  vx: number
  vy: number
  drag: number
  rise: number
  swirl: number
  age: number
  life: number
  size: number
  kind: ParticleKind
  color: string
  phase: number
  angle: number
  spin: number
}

interface CausticRing {
  active: boolean
  x: number
  y: number
  age: number
  life: number
  startR: number
  endR: number
  lineWidth: number
  color: string
  secondaryColor: string
  phase: number
  isEclipse: boolean
}

interface RibbonArc {
  active: boolean
  x: number
  y: number
  age: number
  life: number
  startR: number
  endR: number
  startAngle: number
  sweep: number
  angularVel: number
  lineWidth: number
  color: string
  secondaryColor: string
}

interface BurstFlash {
  active: boolean
  x: number
  y: number
  radiusPx: number
  age: number
  life: number
  curtainCount: number
  intensity: number
  primaryHex: string
  secondaryHex: string
  accentHex: string
  eclipse: boolean
  constellation: boolean
  burstId: number
  seed: number
}

function makeAmbientMote(): AmbientMote {
  return {
    active: false,
    nx: 0,
    ny: 0,
    speedY: 0.1,
    driftAmp: 0.04,
    driftFreq: 1,
    phase: 0,
    age: 0,
    life: 4,
    size: 4,
    kind: 0,
    colorIdx: 0,
    foreground: false,
    spin: 0,
  }
}

function makeBurstParticle(): BurstParticle {
  return {
    active: false,
    burstId: 0,
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    drag: 0.24,
    rise: 0.08,
    swirl: 0,
    age: 0,
    life: 0.8,
    size: 3,
    kind: 0,
    color: '#ffffff',
    phase: 0,
    angle: 0,
    spin: 0,
  }
}

function makeCausticRing(): CausticRing {
  return {
    active: false,
    x: 0.5,
    y: 0.5,
    age: 0,
    life: 0.8,
    startR: 12,
    endR: 120,
    lineWidth: 2,
    color: '#ffffff',
    secondaryColor: '#ffffff',
    phase: 0,
    isEclipse: false,
  }
}

function makeRibbonArc(): RibbonArc {
  return {
    active: false,
    x: 0.5,
    y: 0.5,
    age: 0,
    life: 0.9,
    startR: 28,
    endR: 120,
    startAngle: 0,
    sweep: 1.4,
    angularVel: 1.2,
    lineWidth: 2,
    color: '#ffffff',
    secondaryColor: '#ffffff',
  }
}

function makeBurstFlash(): BurstFlash {
  return {
    active: false,
    x: 0.5,
    y: 0.5,
    radiusPx: 140,
    age: 0,
    life: 1.0,
    curtainCount: 3,
    intensity: 0.8,
    primaryHex: '#ffffff',
    secondaryHex: '#ffffff',
    accentHex: '#ffffff',
    eclipse: false,
    constellation: false,
    burstId: 0,
    seed: 0,
  }
}

/** Deterministic lightweight PRNG so visual distribution is balanced and smooth */
class FastRng {
  private s: number
  constructor(seed = 0x9e3779b9) {
    this.s = seed >>> 0 || 1
  }
  next(): number {
    let x = this.s
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.s = x >>> 0
    return (this.s & 0x0fffffff) / 0x10000000
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }
}

// ============================================================================
// Shared Volumetric Drawing Primitives
// ============================================================================

function drawCausticRingItem(
  ctx: CanvasRenderingContext2D,
  ring: CausticRing,
  cx: number,
  cy: number,
  dpr: number,
  foregroundOverlay = false,
) {
  const t = Math.min(1, ring.age / ring.life)
  const ease = 1 - Math.pow(1 - t, 3)
  const r = (ring.startR + (ring.endR - ring.startR) * ease) * dpr
  if (r <= 1) return

  // Smooth fade-in then silky decay
  const env = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.75)
  if (env <= 0.004) return

  const alphaScale = foregroundOverlay ? 0.56 : 1.0

  ctx.save()
  if (ring.isEclipse) {
    // Obsidian-gold eclipse: crisp dark velvet contrast hairline right inside the golden corona rim
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = env * (foregroundOverlay ? 0.32 : 0.48)
    ctx.strokeStyle = '#090616'
    ctx.lineWidth = Math.max(1.5, ring.lineWidth * 2.8 * dpr * (1 - t * 0.35))
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.96, 0, TWO_PI)
    ctx.stroke()
  }

  ctx.globalCompositeOperation = 'lighter'

  // Soft wide outer glow halo
  ctx.globalAlpha = env * 0.22 * alphaScale
  ctx.strokeStyle = ring.secondaryColor
  ctx.lineWidth = Math.max(1.2, ring.lineWidth * (foregroundOverlay ? 2.6 : 3.8) * dpr * (1 - t * 0.4))
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, TWO_PI)
  ctx.stroke()

  // Crisp luminous caustic main thread
  ctx.globalAlpha = env * 0.58 * alphaScale
  ctx.strokeStyle = ring.color
  ctx.lineWidth = Math.max(0.75, ring.lineWidth * dpr * (1 - t * 0.45))
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, TWO_PI)
  ctx.stroke()

  // 3 gliding refractive caustic brilliance arcs along the circumference
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = Math.max(0.75, ring.lineWidth * 0.68 * dpr)
  ctx.lineCap = 'round'
  for (let i = 0; i < 3; i++) {
    const a0 = ring.phase + i * (TWO_PI / 3) + t * 1.15
    const arcLen = 0.38 + 0.2 * Math.sin(ring.phase + i * 2.1)
    ctx.globalAlpha = env * 0.5 * alphaScale
    ctx.beginPath()
    ctx.arc(cx, cy, r, a0, a0 + arcLen)
    ctx.stroke()
  }
  ctx.restore()
}

function drawRibbonArcItem(
  ctx: CanvasRenderingContext2D,
  rib: RibbonArc,
  cx: number,
  cy: number,
  dpr: number,
) {
  const t = Math.min(1, rib.age / rib.life)
  const ease = 1 - Math.pow(1 - t, 2.6)
  const r = (rib.startR + (rib.endR - rib.startR) * ease) * dpr
  if (r <= 1) return

  const env = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.7)
  if (env <= 0.004) return

  const a0 = rib.startAngle + rib.angularVel * ease
  const sweep = rib.sweep * (0.55 + 0.5 * Math.sin(t * Math.PI))
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'

  // Velvet glow veil (delicate translucency so underlying card art stays crisp)
  ctx.globalAlpha = env * 0.14
  ctx.strokeStyle = rib.secondaryColor
  ctx.lineWidth = Math.max(1.5, rib.lineWidth * 2.6 * dpr * (1 - t * 0.3))
  ctx.beginPath()
  ctx.arc(cx, cy, r, a0, a0 + sweep)
  ctx.stroke()

  // Silk core thread
  ctx.globalAlpha = env * 0.44
  ctx.strokeStyle = rib.color
  ctx.lineWidth = Math.max(0.85, rib.lineWidth * 0.9 * dpr * (1 - t * 0.35))
  ctx.beginPath()
  ctx.arc(cx, cy, r, a0 + sweep * 0.08, a0 + sweep * 0.92)
  ctx.stroke()
  ctx.restore()
}

// ============================================================================
// TrophyVfxScene — Cohesive Volumetric Studio Lighting for Trophy3D
// ============================================================================

export type TrophyParallax = {
  yaw: number
  pitch: number
  pointerX: number
  pointerY: number
}

const TROPHY_MAX_AMBIENT = 42
const TROPHY_MAX_BURST = 56
const TROPHY_MAX_RINGS = 6

export class TrophyVfxScene {
  private preset: TrophyVfxPreset = TROPHY_VFX_PRESETS.bronze
  private accentHex: string = TROPHY_VFX_PRESETS.bronze.coreHex
  private intensity = 1
  private readonly rng = new FastRng(0x517cc1b7)
  private readonly ambient: AmbientMote[]
  private readonly burst: BurstParticle[]
  private readonly rings: CausticRing[]
  private burstCursor = 0
  private ringCursor = 0
  private burstSeq = 0
  private activeBurstParticles = 0
  private activeRingCount = 0
  private flashPulse = 0

  constructor(tier: TrophyTier | number = 1, won = true, accentHex?: string, intensity = 1) {
    this.ambient = Array.from({ length: TROPHY_MAX_AMBIENT }, makeAmbientMote)
    this.burst = Array.from({ length: TROPHY_MAX_BURST }, makeBurstParticle)
    this.rings = Array.from({ length: TROPHY_MAX_RINGS }, makeCausticRing)
    this.setProfile(tier, won, accentHex, intensity)
  }

  setProfile(tier: TrophyTier | number, won: boolean, accentHex?: string, intensity = 1): void {
    const nextPreset = getTrophyVfxPreset(tier, won)
    const changed = nextPreset.key !== this.preset.key
    this.preset = nextPreset
    this.accentHex = accentHex || nextPreset.coreHex
    this.intensity = Math.max(0.2, Math.min(1.3, intensity))

    const targetCount = Math.min(
      TROPHY_MAX_AMBIENT,
      Math.max(4, Math.round(nextPreset.ambientCount * (0.55 + 0.45 * this.intensity))),
    )
    for (let i = 0; i < TROPHY_MAX_AMBIENT; i++) {
      const m = this.ambient[i]
      if (i < targetCount) {
        if (!m.active || changed) {
          this.seedAmbientMote(m, true)
        }
      } else {
        m.active = false
      }
    }
  }

  private seedAmbientMote(m: AmbientMote, staggerAge: boolean): void {
    const p = this.preset
    m.active = true
    m.nx = this.rng.range(-0.74, 0.74)
    m.ny = staggerAge ? this.rng.range(-0.72, 0.72) : this.rng.range(0.45, 0.76)
    m.speedY = this.rng.range(0.08, 0.22) * (p.ambientSpeed / 20)
    m.driftAmp = this.rng.range(0.025, 0.085)
    m.driftFreq = this.rng.range(0.55, 1.35)
    m.phase = this.rng.range(0, TWO_PI)
    m.life = this.rng.range(3.2, 6.4)
    m.age = staggerAge ? this.rng.range(0, m.life) : 0
    m.spin = this.rng.range(-1.8, 1.8)
    m.colorIdx = Math.floor(this.rng.next() * (p.palette.length + 1))

    const roll = this.rng.next()
    if (roll < p.flareRatio) {
      m.kind = 2
      m.size = this.rng.range(5.5, 11.5)
      m.foreground = this.rng.next() < 0.72
    } else if (roll < p.flareRatio + p.bokehRatio) {
      m.kind = 0
      m.size = this.rng.range(3.2, 9.6)
      m.foreground = this.rng.next() < 0.22
    } else {
      m.kind = 1
      m.size = this.rng.range(2.0, 4.4)
      m.foreground = this.rng.next() < 0.55
    }
  }

  triggerBurst(originXNorm = 0.5, originYNorm = 0.48, strength = 1): boolean {
    if (prefersReducedMotion()) return false
    const p = this.preset
    if (p.burstCount <= 0) return false

    const count = Math.min(TROPHY_MAX_BURST, Math.round(p.burstCount * Math.max(0.4, strength)))
    this.burstSeq++
    this.flashPulse = Math.min(1.2, Math.max(this.flashPulse, 0.88 * strength))

    for (let i = 0; i < count; i++) {
      const slot = this.burst[this.burstCursor]
      this.burstCursor = (this.burstCursor + 1) % TROPHY_MAX_BURST
      if (!slot.active) this.activeBurstParticles++

      const ang = (TWO_PI * i) / count + this.rng.range(-0.22, 0.22)
      const spd = this.rng.range(0.18, 0.62) * (0.75 + 0.35 * strength)
      slot.active = true
      slot.burstId = this.burstSeq
      slot.x = originXNorm + this.rng.range(-0.03, 0.03)
      slot.y = originYNorm + this.rng.range(-0.035, 0.035)
      slot.vx = Math.cos(ang) * spd
      slot.vy = Math.sin(ang) * spd - 0.1
      slot.drag = 0.18
      slot.rise = 0.12
      slot.swirl = p.iridescent ? this.rng.range(-0.6, 0.6) : 0
      slot.age = 0
      slot.life = this.rng.range(0.62, 1.24)
      slot.phase = this.rng.range(0, TWO_PI)
      slot.angle = ang
      slot.spin = this.rng.range(-4.5, 4.5)

      const paletteLen = p.palette.length
      slot.color = i % 5 === 0 ? this.accentHex : p.palette[i % paletteLen]
      const r = this.rng.next()
      if (r < 0.34) {
        slot.kind = 2
        slot.size = this.rng.range(7.5, 14.5)
      } else if (r < 0.68) {
        slot.kind = 1
        slot.size = this.rng.range(2.2, 4.8)
      } else {
        slot.kind = 0
        slot.size = this.rng.range(3.5, 8.5)
      }
    }

    for (let r = 0; r < p.ringCount; r++) {
      const ring = this.rings[this.ringCursor]
      this.ringCursor = (this.ringCursor + 1) % TROPHY_MAX_RINGS
      if (!ring.active) this.activeRingCount++

      ring.active = true
      ring.x = originXNorm
      ring.y = originYNorm
      ring.age = -r * 0.11
      ring.life = 0.72 + r * 0.16
      ring.startR = 26 + r * 12
      ring.endR = 135 + r * 38
      ring.lineWidth = 1.65 - r * 0.25
      ring.color = r === 0 ? p.rimHex : p.palette[r % p.palette.length]
      ring.secondaryColor = r === 0 ? p.coreHex : this.accentHex
      ring.phase = this.rng.range(0, TWO_PI)
      ring.isEclipse = false
    }

    return true
  }

  step(dt: number, _timeSec: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt))
    if (safeDt <= 0) return

    if (this.flashPulse > 0.002) {
      this.flashPulse = Math.max(0, this.flashPulse - safeDt * 1.45)
    } else {
      this.flashPulse = 0
    }

    for (let i = 0; i < TROPHY_MAX_AMBIENT; i++) {
      const m = this.ambient[i]
      if (!m.active) continue
      m.age += safeDt
      m.ny -= m.speedY * safeDt
      if (m.age >= m.life || m.ny < -0.82) {
        this.seedAmbientMote(m, false)
      }
    }

    let burstAlive = 0
    const dragBase = Math.pow(0.22, safeDt)
    for (let i = 0; i < TROPHY_MAX_BURST; i++) {
      const b = this.burst[i]
      if (!b.active) continue
      b.age += safeDt
      if (b.age >= b.life) {
        b.active = false
        continue
      }
      b.vx *= dragBase
      b.vy = b.vy * dragBase - b.rise * safeDt
      if (b.swirl !== 0) {
        const vx = b.vx
        const vy = b.vy
        const s = b.swirl * safeDt
        b.vx = vx - vy * s
        b.vy = vy + vx * s
      }
      b.x += b.vx * safeDt
      b.y += b.vy * safeDt
      b.angle += b.spin * safeDt
      burstAlive++
    }
    this.activeBurstParticles = burstAlive

    let ringsAlive = 0
    for (let i = 0; i < TROPHY_MAX_RINGS; i++) {
      const r = this.rings[i]
      if (!r.active) continue
      r.age += safeDt
      if (r.age >= r.life) {
        r.active = false
        continue
      }
      ringsAlive++
    }
    this.activeRingCount = ringsAlive
  }

  renderBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    parallax: TrophyParallax,
    timeSec: number,
    dpr = 1,
  ): void {
    if (!isCapable2dContext(ctx) || width <= 1 || height <= 1) return
    ctx.clearRect(0, 0, width, height)

    const p = this.preset
    const minDim = Math.min(width, height)
    const cx = width * 0.5
    const cy = height * 0.49
    const shiftX = (Math.sin(parallax.yaw) * 0.045 + parallax.pointerX * 0.032) * minDim
    const shiftY = (Math.sin(parallax.pitch) * 0.03 + parallax.pointerY * 0.022) * minDim
    const breath = 0.92 + 0.08 * Math.sin(timeSec * 1.15)
    const inten = this.intensity

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'

    // 1. Soft Studio Backdrop Aura (layered core + accent halo, fading cleanly to 0 before canvas bounds)
    const auraR = minDim * 0.4 * breath
    drawGlowStamp(ctx, p.midHex, cx + shiftX * 0.4, cy + shiftY * 0.3, auraR * 1.06, auraR * 0.95, p.auraAlpha * 0.68 * inten)
    drawGlowStamp(
      ctx,
      this.accentHex,
      cx - shiftX * 0.32,
      cy - minDim * 0.04 + shiftY * 0.25,
      auraR * 0.72,
      auraR * 0.78,
      p.auraAlpha * 0.48 * inten,
    )
    drawGlowStamp(
      ctx,
      p.coreHex,
      cx + shiftX * 0.18,
      cy - minDim * 0.02,
      auraR * 0.48,
      auraR * 0.54,
      (p.auraAlpha * 0.62 + this.flashPulse * 0.32) * inten,
    )

    // 2. Layered Feathered Volumetric Breathing Light Curtains (NOT hard geometric triangles!)
    const curtainCount = p.curtainCount
    const anchorY = cy - minDim * 0.04
    for (let i = 0; i < curtainCount; i++) {
      const frac = curtainCount > 1 ? i / (curtainCount - 1) - 0.5 : 0
      const phase = i * 1.47 + 0.5
      const wave = 0.58 + 0.42 * Math.sin(timeSec * p.curtainSpeed + phase)
      const angle =
        frac * 0.78 +
        Math.sin(timeSec * (p.curtainSpeed * 0.55) + phase) * 0.075 +
        Math.sin(parallax.yaw) * 0.09 +
        parallax.pointerX * 0.06
      const curtainW = minDim * p.curtainWidth * (0.42 + 0.14 * Math.cos(phase))
      const curtainL = minDim * p.curtainLength * (0.36 + 0.06 * wave)
      const offsetX = frac * minDim * 0.15 + shiftX * 0.45
      const color = p.iridescent
        ? p.palette[(i + Math.floor(timeSec * 0.35)) % p.palette.length]
        : i % 2 === 0
          ? p.coreHex
          : i === 1
            ? this.accentHex
            : p.rimHex

      drawGlowStamp(
        ctx,
        color,
        cx + offsetX,
        anchorY + shiftY * 0.25,
        curtainW,
        curtainL,
        p.curtainAlpha * wave * (1 + this.flashPulse * 0.65) * inten,
        angle,
      )
    }

    // 3. Subtle Studio Floor Reflection Pool beneath the sculpture plinth
    const floorY = cy + minDim * 0.255
    drawGlowStamp(
      ctx,
      p.coreHex,
      cx + shiftX * 0.45,
      floorY,
      minDim * 0.29 * breath,
      minDim * 0.068,
      p.floorAlpha * inten,
    )
    drawGlowStamp(
      ctx,
      p.rimHex,
      cx + shiftX * 0.65,
      floorY,
      minDim * 0.15,
      minDim * 0.032,
      p.floorAlpha * 0.65 * inten,
    )

    // 4. Subtle Persistent Ambient Caustic Ring for Silver/Gold/Prismatic
    if (p.causticRing && inten >= 0.7) {
      const ringAlpha = (0.07 + 0.045 * Math.sin(timeSec * 1.4)) * inten
      ctx.save()
      ctx.globalAlpha = ringAlpha
      ctx.strokeStyle = p.iridescent ? p.palette[Math.floor(timeSec * 0.5) % p.palette.length] : p.rimHex
      ctx.lineWidth = Math.max(0.8, 1.15 * dpr)
      ctx.beginPath()
      ctx.ellipse(
        cx + shiftX * 0.35,
        floorY,
        minDim * 0.245,
        minDim * 0.056,
        0,
        0,
        TWO_PI,
      )
      ctx.stroke()
      ctx.restore()
    }

    // 5. Expanding Caustic Rings from celebrate/tap bursts
    for (let i = 0; i < TROPHY_MAX_RINGS; i++) {
      const ring = this.rings[i]
      if (!ring.active || ring.age < 0) continue
      drawCausticRingItem(ctx, ring, ring.x * width, ring.y * height, dpr)
    }

    // 6. Deep Background Rising Bokeh Stardust & Soft Embers
    for (let i = 0; i < TROPHY_MAX_AMBIENT; i++) {
      const m = this.ambient[i]
      if (!m.active || m.foreground) continue
      this.drawAmbientMote(ctx, m, cx, cy, minDim, shiftX, shiftY, timeSec, dpr, inten)
    }

    ctx.restore()
  }

  renderForeground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    dpr = 1,
  ): void {
    if (!isCapable2dContext(ctx) || width <= 1 || height <= 1) return
    ctx.clearRect(0, 0, width, height)

    const p = this.preset
    const minDim = Math.min(width, height)
    const cx = width * 0.5
    const cy = height * 0.49
    const inten = this.intensity

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'

    // 1. Foreground floating metallic embers & prism cross-flares
    for (let i = 0; i < TROPHY_MAX_AMBIENT; i++) {
      const m = this.ambient[i]
      if (!m.active || !m.foreground) continue
      this.drawAmbientMote(ctx, m, cx, cy, minDim, 0, 0, timeSec, dpr, inten * 0.92)
    }

    // 2. Celebratory / Tap Burst Particles (embers, bokeh, anamorphic cross-flares)
    if (this.activeBurstParticles > 0) {
      for (let i = 0; i < TROPHY_MAX_BURST; i++) {
        const b = this.burst[i]
        if (!b.active) continue
        const t = b.age / b.life
        const env = (t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 1.35))
        const twinkle = 0.72 + 0.28 * Math.sin(timeSec * 12 + b.phase)
        const alpha = env * twinkle
        const px = b.x * width
        const py = b.y * height
        const sz = b.size * dpr * (0.45 + 0.55 * (1 - t * 0.65))

        if (b.kind === 2) {
          drawFlareStamp(ctx, b.color, px, py, sz * 1.45, alpha * 0.95, b.angle * 0.25)
        } else if (b.kind === 1) {
          drawMetallicEmber(ctx, b.color, px, py, sz * 1.35, sz * 0.36, b.angle, alpha * 0.9)
        } else {
          drawBokehStamp(ctx, b.color, px, py, sz, alpha * 0.72)
        }
      }
    }

    // 3. Subtle specular prism cross-flare flash on celebrate / tap
    if (this.flashPulse > 0.04 && p.burstCount > 0) {
      const flareAlpha = Math.pow(this.flashPulse, 1.5) * 0.62 * inten
      drawFlareStamp(ctx, p.sparkHex, cx, cy - minDim * 0.04, minDim * 0.28, flareAlpha, timeSec * 0.2)
    }

    ctx.restore()
  }

  private drawAmbientMote(
    ctx: CanvasRenderingContext2D,
    m: AmbientMote,
    cx: number,
    cy: number,
    minDim: number,
    shiftX: number,
    shiftY: number,
    timeSec: number,
    dpr: number,
    inten: number,
  ): void {
    const p = this.preset
    const progress = m.age / m.life
    const env = Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI)
    if (env <= 0.01) return

    const twinkle = 0.66 + 0.34 * Math.sin(timeSec * (m.kind === 2 ? 4.2 : 2.1) + m.phase)
    const alpha = env * twinkle * (m.foreground ? 0.62 : 0.44) * inten
    const sway = Math.sin(timeSec * m.driftFreq + m.phase) * m.driftAmp
    const x = cx + (m.nx + sway) * minDim * 0.48 + shiftX * (m.foreground ? 0.25 : -0.35)
    const y = cy + m.ny * minDim * 0.48 + shiftY * (m.foreground ? 0.2 : -0.3)
    const color =
      m.colorIdx >= p.palette.length ? this.accentHex : p.palette[m.colorIdx]
    const sz = m.size * dpr

    if (m.kind === 2) {
      drawFlareStamp(ctx, color, x, y, sz * 1.15, alpha * 0.9, timeSec * 0.25 + m.phase)
    } else if (m.kind === 1) {
      drawMetallicEmber(ctx, color, x, y, sz, sz * 0.38, timeSec * m.spin + m.phase, alpha)
    } else {
      drawBokehStamp(ctx, color, x, y, sz, alpha * 0.78)
    }
  }

  renderReducedStatic(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    _dpr = 1,
  ): void {
    if (!isCapable2dContext(ctx) || width <= 1 || height <= 1) return
    ctx.clearRect(0, 0, width, height)
    const p = this.preset
    const minDim = Math.min(width, height)
    const cx = width * 0.5
    const cy = height * 0.49
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    drawGlowStamp(ctx, p.coreHex, cx, cy, minDim * 0.36, minDim * 0.36, p.auraAlpha * 0.65 * this.intensity)
    drawGlowStamp(ctx, p.rimHex, cx, cy + minDim * 0.25, minDim * 0.24, minDim * 0.055, p.floorAlpha * 0.75 * this.intensity)
    ctx.restore()
  }

  getPreset(): TrophyVfxPreset {
    return this.preset
  }

  hasActiveBurst(): boolean {
    return this.activeBurstParticles > 0 || this.activeRingCount > 0 || this.flashPulse > 0.002
  }

  activeBurstCount(): number {
    return this.activeBurstParticles
  }

  activeAmbientCount(): number {
    let n = 0
    for (let i = 0; i < TROPHY_MAX_AMBIENT; i++) if (this.ambient[i].active) n++
    return n
  }

  reset(): void {
    for (let i = 0; i < TROPHY_MAX_BURST; i++) this.burst[i].active = false
    for (let i = 0; i < TROPHY_MAX_RINGS; i++) this.rings[i].active = false
    this.activeBurstParticles = 0
    this.activeRingCount = 0
    this.flashPulse = 0
  }
}

// ============================================================================
// RevealVfxEngine — Demand-Driven Single-Canvas Overlay for Card Reveal Stage
// ============================================================================

const REVEAL_MAX_BURST = 96
const REVEAL_MAX_RINGS = 3
const REVEAL_MAX_RIBBONS = 4
const REVEAL_MAX_FLASHES = 3
const REVEAL_MAX_AMBIENT = 24

export type RevealVfxStats = {
  burstParticles: number
  rings: number
  ribbons: number
  flashes: number
  ambientParticles: number
  running: boolean
  ambientRarity: Rarity | null
}

export class RevealVfxEngine {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private cssW = 0
  private cssH = 0
  private dpr = 1
  private raf = 0
  private lastTs = 0
  private clockSec = 0
  private dirty = false
  private disposed = false

  private ambientRarity: Rarity | null = null
  private ambientX = 0.5
  private ambientY = 0.45
  private ambientRadiusPx = 150

  private readonly rng = new FastRng(0x243f6a88)
  private readonly burst: BurstParticle[]
  private readonly rings: CausticRing[]
  private readonly ribbons: RibbonArc[]
  private readonly flashes: BurstFlash[]
  private readonly ambient: AmbientMote[]

  private burstCursor = 0
  private ringCursor = 0
  private ribbonCursor = 0
  private flashCursor = 0
  private burstSeq = 0

  private activeBurst = 0
  private activeRings = 0
  private activeRibbons = 0
  private activeFlashes = 0
  private activeAmbient = 0

  private readonly onVisibilityChange = () => {
    if (typeof document === 'undefined' || this.disposed) return
    if (document.hidden) {
      this.stopLoop()
    } else if (this.hasWork()) {
      this.lastTs = performance.now()
      this.ensureLoop()
    }
  }

  constructor() {
    this.burst = Array.from({ length: REVEAL_MAX_BURST }, makeBurstParticle)
    this.rings = Array.from({ length: REVEAL_MAX_RINGS }, makeCausticRing)
    this.ribbons = Array.from({ length: REVEAL_MAX_RIBBONS }, makeRibbonArc)
    this.flashes = Array.from({ length: REVEAL_MAX_FLASHES }, makeBurstFlash)
    this.ambient = Array.from({ length: REVEAL_MAX_AMBIENT }, makeAmbientMote)
  }

  attach(canvas: HTMLCanvasElement): void {
    this.detachListeners()
    this.canvas = canvas
    const rawCtx = canvas.getContext('2d')
    this.ctx = isCapable2dContext(rawCtx) ? rawCtx : null
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange)
    }
    this.resize(
      canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0),
      canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 0),
    )
    if (this.hasWork()) this.ensureLoop()
  }

  resize(cssWidth: number, cssHeight: number, dpr?: number): void {
    const clampedDpr = clampVfxDpr(dpr)
    const w = Math.max(0, Math.round(cssWidth))
    const h = Math.max(0, Math.round(cssHeight))
    this.cssW = w
    this.cssH = h
    this.dpr = clampedDpr
    if (this.canvas && w > 0 && h > 0) {
      const bw = Math.round(w * clampedDpr)
      const bh = Math.round(h * clampedDpr)
      if (this.canvas.width !== bw || this.canvas.height !== bh) {
        this.canvas.width = bw
        this.canvas.height = bh
      }
    }
  }

  triggerBurst(rarity: Rarity, xNorm = 0.5, yNorm = 0.45, radiusPx = 128): boolean {
    if (this.disposed || prefersReducedMotion()) return false

    const preset = RARITY_VFX_PRESETS[rarity]
    const cx = Math.max(0.02, Math.min(0.98, xNorm))
    const cy = Math.max(0.02, Math.min(0.98, yNorm))
    const baseR = Math.max(48, Math.min(180, radiusPx))
    this.burstSeq++

    // 1. Volumetric Rim Flash & Coalescing (dampen/coalesce overlapping flashes so rapid flips never white-out!)
    if (preset.curtainCount > 0 || preset.intensity >= 0.34) {
      let targetFlash: BurstFlash | null = null
      for (let i = 0; i < REVEAL_MAX_FLASHES; i++) {
        const existing = this.flashes[i]
        if (!existing.active) continue
        const dx = existing.x - cx
        const dy = existing.y - cy
        if (dx * dx + dy * dy < 0.045) {
          // Coalesce overlapping burst at same card/deck position in-place
          targetFlash = existing
          break
        }
        // Dampen concurrent flashes elsewhere on screen to prevent additive white stacking
        existing.intensity *= 0.45
        existing.age = Math.max(existing.age, existing.life * 0.48)
      }

      if (!targetFlash) {
        targetFlash = this.flashes[this.flashCursor]
        this.flashCursor = (this.flashCursor + 1) % REVEAL_MAX_FLASHES
        if (!targetFlash.active) this.activeFlashes++
      }

      targetFlash.active = true
      targetFlash.x = cx
      targetFlash.y = cy
      targetFlash.radiusPx = baseR
      targetFlash.age = 0
      targetFlash.life = Math.min(0.76, preset.durationSec * 0.68)
      targetFlash.curtainCount = preset.curtainCount
      targetFlash.intensity = preset.intensity
      targetFlash.primaryHex = preset.primaryHex
      targetFlash.secondaryHex = preset.secondaryHex
      targetFlash.accentHex = preset.accentHex
      targetFlash.eclipse = preset.eclipse
      targetFlash.constellation = preset.constellation
      targetFlash.burstId = this.burstSeq
      targetFlash.seed = this.rng.range(0, TWO_PI)
    }

    // 2. Perimeter Caustic / Eclipse Corona Rings (strictly capped at <= 3 concurrent rings!)
    for (let r = 0; r < preset.ringCount; r++) {
      const ring = this.rings[this.ringCursor]
      this.ringCursor = (this.ringCursor + 1) % REVEAL_MAX_RINGS
      if (!ring.active) this.activeRings++
      ring.active = true
      ring.x = cx
      ring.y = cy
      ring.age = -r * 0.08
      ring.life = Math.min(0.72, preset.durationSec * (0.56 + r * 0.1))
      ring.startR = baseR * (0.56 + r * 0.08)
      ring.endR = baseR * (1.16 + r * 0.2)
      ring.lineWidth = (preset.eclipse ? 1.75 : 1.45) - r * 0.2
      ring.color = r === 0 ? preset.accentHex : preset.primaryHex
      ring.secondaryColor = r === 0 ? preset.primaryHex : preset.secondaryHex
      ring.phase = this.rng.range(0, TWO_PI)
      ring.isEclipse = preset.eclipse && r === 0
    }

    // 3. Rim-Framing Silk Ribbons (SR+, capped at <= 4 concurrent ribbons!)
    for (let k = 0; k < preset.ribbonCount; k++) {
      const rib = this.ribbons[this.ribbonCursor]
      this.ribbonCursor = (this.ribbonCursor + 1) % REVEAL_MAX_RIBBONS
      if (!rib.active) this.activeRibbons++
      rib.active = true
      rib.x = cx
      rib.y = cy
      rib.age = -k * 0.045
      rib.life = Math.min(0.76, preset.durationSec * 0.68)
      rib.startR = baseR * (0.64 + (k % 2) * 0.1)
      rib.endR = baseR * (1.14 + k * 0.1)
      rib.startAngle = (TWO_PI * k) / preset.ribbonCount + this.rng.range(-0.25, 0.25)
      rib.sweep = this.rng.range(1.05, 1.75)
      rib.angularVel = (k % 2 === 0 ? 1 : -1) * this.rng.range(1.0, 1.95)
      rib.lineWidth = preset.intensity >= 0.95 ? 1.65 : 1.35
      rib.color = k % 2 === 0 ? preset.primaryHex : preset.accentHex
      rib.secondaryColor = preset.secondaryHex
    }

    // 4. Perimeter-Distributed Particles (keeps album artwork & title crisp & unoccluded!)
    if (this.activeBurst > 48) {
      // Gently accelerate older particles during rapid multi-flips so canvas stays crisp & fast
      for (let i = 0; i < REVEAL_MAX_BURST; i++) {
        const old = this.burst[i]
        if (old.active && old.age < old.life * 0.55) {
          old.age = old.life * 0.55
        }
      }
    }

    const count = preset.burstCount
    const stageW = Math.max(320, this.cssW || 640)
    const stageH = Math.max(320, this.cssH || 640)
    const refDim = Math.min(stageW, stageH)
    const speedScale = (baseR / refDim) * 1.95
    const rimRx = (baseR * 0.58) / stageW
    const rimRy = (baseR * 0.8) / stageH

    for (let i = 0; i < count; i++) {
      const p = this.burst[this.burstCursor]
      this.burstCursor = (this.burstCursor + 1) % REVEAL_MAX_BURST
      if (!p.active) this.activeBurst++

      const ang = (TWO_PI * i) / count + this.rng.range(-0.22, 0.22)
      const rimScale = this.rng.range(0.84, 1.08)
      const radialFactor = preset.style === 'eclipse' || preset.style === 'aurora' ? 1.15 : 0.95
      const spd = this.rng.range(0.18, 0.68) * speedScale * radialFactor

      p.active = true
      p.burstId = this.burstSeq
      p.x = cx + Math.cos(ang) * rimRx * rimScale
      p.y = cy + Math.sin(ang) * rimRy * rimScale
      p.vx = Math.cos(ang) * spd
      p.vy = Math.sin(ang) * spd - 0.035 * speedScale
      p.drag = preset.style === 'nebula' ? 0.24 : 0.19
      p.rise = preset.style === 'halo' || preset.style === 'eclipse' ? 0.085 : 0.055
      p.swirl =
        preset.style === 'nebula'
          ? (i % 2 === 0 ? 1.45 : -1.25)
          : preset.style === 'bloom'
            ? (i % 2 === 0 ? 0.78 : -0.78)
            : 0
      p.age = 0
      p.life = preset.durationSec * this.rng.range(0.55, 0.96)
      p.phase = this.rng.range(0, TWO_PI)
      p.angle = ang
      p.spin = this.rng.range(-4.5, 4.5)
      p.color = preset.palette[i % preset.palette.length]

      const roll = this.rng.next()
      if (preset.intensity >= 0.65 && roll < 0.34) {
        p.kind = 2
        p.size = this.rng.range(5.4, 10.6) * (0.75 + preset.intensity * 0.22)
      } else if (roll < 0.68) {
        p.kind = 1
        p.size = this.rng.range(1.9, 4.2) * (0.75 + preset.intensity * 0.2)
      } else {
        p.kind = 0
        p.size = this.rng.range(2.6, 6.8) * (0.7 + preset.intensity * 0.22)
      }
    }

    this.dirty = true
    this.ensureLoop()
    return true
  }

  setAmbient(rarity: Rarity | null, xNorm = 0.5, yNorm = 0.45, radiusPx = 136): void {
    if (this.disposed) return
    if (rarity && prefersReducedMotion()) {
      this.ambientRarity = null
      this.clearAmbientPool()
      return
    }
    const prevRarity = this.ambientRarity
    this.ambientRarity = rarity
    this.ambientX = Math.max(0.05, Math.min(0.95, xNorm))
    this.ambientY = Math.max(0.05, Math.min(0.95, yNorm))
    this.ambientRadiusPx = Math.max(60, Math.min(180, radiusPx))

    if (!rarity) {
      this.clearAmbientPool()
      return
    }

    const preset = RARITY_VFX_PRESETS[rarity]
    const target = Math.min(REVEAL_MAX_AMBIENT, preset.ambientCount)
    let count = 0
    for (let i = 0; i < REVEAL_MAX_AMBIENT; i++) {
      const m = this.ambient[i]
      if (i < target) {
        if (!m.active || prevRarity !== rarity) {
          m.active = true
          // Orbit/drift softly along the card perimeter (keep center artwork clean)
          const side = i % 2 === 0 ? -1 : 1
          m.nx = side * this.rng.range(0.62, 1.06)
          m.ny = this.rng.range(-0.92, 0.92)
          m.speedY = this.rng.range(0.14, 0.34)
          m.driftAmp = this.rng.range(0.03, 0.09)
          m.driftFreq = this.rng.range(0.7, 1.5)
          m.phase = this.rng.range(0, TWO_PI)
          m.life = this.rng.range(2.0, 4.0)
          m.age = this.rng.range(0, m.life)
          m.size = this.rng.range(2.2, 5.4)
          m.kind = this.rng.next() < 0.3 ? 2 : this.rng.next() < 0.65 ? 0 : 1
          m.colorIdx = i % preset.palette.length
          m.foreground = false
          m.spin = this.rng.range(-2.0, 2.0)
        }
        count++
      } else {
        m.active = false
      }
    }
    this.activeAmbient = count
    this.dirty = true
    this.ensureLoop()
  }

  private clearAmbientPool(): void {
    for (let i = 0; i < REVEAL_MAX_AMBIENT; i++) this.ambient[i].active = false
    this.activeAmbient = 0
  }

  hasWork(): boolean {
    return (
      this.activeBurst > 0 ||
      this.activeRings > 0 ||
      this.activeRibbons > 0 ||
      this.activeFlashes > 0 ||
      this.ambientRarity !== null
    )
  }

  /** Advance simulation by `dt` seconds. Returns true if visual elements remain active. */
  step(dt: number, nowSec?: number): boolean {
    const safeDt = Math.min(0.05, Math.max(0, dt))
    this.clockSec = typeof nowSec === 'number' ? nowSec : this.clockSec + safeDt
    if (safeDt <= 0) return this.hasWork()

    let flashesAlive = 0
    for (let i = 0; i < REVEAL_MAX_FLASHES; i++) {
      const f = this.flashes[i]
      if (!f.active) continue
      f.age += safeDt
      if (f.age >= f.life) {
        f.active = false
        continue
      }
      flashesAlive++
    }
    this.activeFlashes = flashesAlive

    let ringsAlive = 0
    for (let i = 0; i < REVEAL_MAX_RINGS; i++) {
      const r = this.rings[i]
      if (!r.active) continue
      r.age += safeDt
      if (r.age >= r.life) {
        r.active = false
        continue
      }
      ringsAlive++
    }
    this.activeRings = ringsAlive

    let ribbonsAlive = 0
    for (let i = 0; i < REVEAL_MAX_RIBBONS; i++) {
      const rib = this.ribbons[i]
      if (!rib.active) continue
      rib.age += safeDt
      if (rib.age >= rib.life) {
        rib.active = false
        continue
      }
      ribbonsAlive++
    }
    this.activeRibbons = ribbonsAlive

    let burstAlive = 0
    for (let i = 0; i < REVEAL_MAX_BURST; i++) {
      const p = this.burst[i]
      if (!p.active) continue
      p.age += safeDt
      if (p.age >= p.life) {
        p.active = false
        continue
      }
      const drag = Math.pow(p.drag, safeDt)
      p.vx *= drag
      p.vy = p.vy * drag - p.rise * safeDt
      if (p.swirl !== 0) {
        const vx = p.vx
        const vy = p.vy
        const s = p.swirl * safeDt
        p.vx = vx - vy * s
        p.vy = vy + vx * s
      }
      p.x += p.vx * safeDt
      p.y += p.vy * safeDt
      p.angle += p.spin * safeDt
      burstAlive++
    }
    this.activeBurst = burstAlive

    if (this.ambientRarity) {
      for (let i = 0; i < REVEAL_MAX_AMBIENT; i++) {
        const m = this.ambient[i]
        if (!m.active) continue
        m.age += safeDt
        m.ny -= m.speedY * safeDt
        if (m.age >= m.life || m.ny < -1.05) {
          m.age = 0
          const side = i % 2 === 0 ? -1 : 1
          m.nx = side * this.rng.range(0.62, 1.06)
          m.ny = this.rng.range(0.55, 1.02)
        }
      }
    }

    return this.hasWork()
  }

  render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dpr = this.dpr,
  ): void {
    if (!isCapable2dContext(ctx) || width <= 1 || height <= 1) return
    ctx.clearRect(0, 0, width, height)

    if (!this.hasWork()) {
      this.dirty = false
      return
    }
    this.dirty = true

    const timeSec = this.clockSec

    // 1. Ultra-Delicate Perimeter Ambient Shimmer (Fan Mode top card — keeps card face 100% legible!)
    if (this.ambientRarity) {
      const preset = RARITY_VFX_PRESETS[this.ambientRarity]
      const ax = this.ambientX * width
      const ay = this.ambientY * height
      const ar = this.ambientRadiusPx * dpr
      const pulse = 0.75 + 0.25 * Math.sin(timeSec * 2.1)
      const capInten = Math.min(1, preset.intensity)

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      // Soft halo displaced gracefully to upper & lower card rim edges (<= 0.055 alpha)
      drawGlowStamp(ctx, preset.secondaryHex, ax, ay - ar * 0.62, ar * 0.92, ar * 0.42, 0.048 * capInten * pulse)
      drawGlowStamp(ctx, preset.primaryHex, ax, ay + ar * 0.62, ar * 0.86, ar * 0.36, 0.042 * capInten * pulse)

      if (preset.curtainCount >= 2) {
        // Two whisper-soft side perimeter light ribbons
        for (let side = -1; side <= 1; side += 2) {
          const ang = side * 0.22 + Math.sin(timeSec * 0.75 + side) * 0.08
          drawGlowStamp(
            ctx,
            side < 0 ? preset.primaryHex : preset.accentHex,
            ax + side * ar * 0.72,
            ay,
            ar * 0.2,
            ar * 0.92,
            0.036 * capInten * pulse,
            ang,
          )
        }
      }

      for (let i = 0; i < REVEAL_MAX_AMBIENT; i++) {
        const m = this.ambient[i]
        if (!m.active) continue
        const env = Math.sin(Math.min(1, m.age / m.life) * Math.PI)
        const tw = 0.68 + 0.32 * Math.sin(timeSec * 4.2 + m.phase)
        const alpha = env * tw * 0.34 * capInten
        const mx = ax + (m.nx + Math.sin(timeSec * m.driftFreq + m.phase) * m.driftAmp) * ar * 0.9
        const my = ay + m.ny * ar * 1.02
        const color = preset.palette[m.colorIdx % preset.palette.length]
        const sz = m.size * dpr
        if (m.kind === 2) drawFlareStamp(ctx, color, mx, my, sz * 1.05, alpha, timeSec * 0.3 + m.phase)
        else if (m.kind === 1) drawMetallicEmber(ctx, color, mx, my, sz * 0.92, sz * 0.3, timeSec * m.spin + m.phase, alpha)
        else drawBokehStamp(ctx, color, mx, my, sz, alpha * 0.62)
      }
      ctx.restore()
    }

    // 2. Translucent Rim-Framed Volumetric Flashes & Curtains (ZERO center white-out!)
    for (let i = 0; i < REVEAL_MAX_FLASHES; i++) {
      const f = this.flashes[i]
      if (!f.active) continue
      const t = Math.min(1, f.age / f.life)
      const env = t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 2.3)
      if (env <= 0.004) continue

      // Ultra-crisp ~260ms catchlight flash at core, fading rapidly so album artwork pops immediately
      const coreT = Math.min(1, f.age / 0.26)
      const coreEnv = coreT < 0.22 ? coreT / 0.22 : Math.pow(Math.max(0, 1 - (coreT - 0.22) / 0.78), 2.4)
      const fx = f.x * width
      const fy = f.y * height
      const rad = f.radiusPx * dpr * (0.86 + 0.28 * (1 - Math.pow(1 - t, 2)))
      const capInten = Math.min(1.08, f.intensity)

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'

      // Translucent brief center sheen (strictly capped <= 0.18 combined peak!)
      if (coreEnv > 0.005) {
        drawGlowStamp(ctx, f.secondaryHex, fx, fy, rad * 1.12, rad * 1.18, coreEnv * 0.075 * capInten)
        drawGlowStamp(ctx, f.primaryHex, fx, fy, rad * 0.68, rad * 0.78, coreEnv * 0.105 * capInten)
      }

      // Feathered volumetric light curtains anchored around the card PERIMETER (0.045–0.068 alpha each)
      for (let c = 0; c < f.curtainCount; c++) {
        const theta = (TWO_PI * c) / Math.max(1, f.curtainCount) + f.seed * 0.4 + t * 0.28
        const rimX = fx + Math.cos(theta) * rad * 0.66
        const rimY = fy + Math.sin(theta) * rad * 0.84
        const col = c % 2 === 0 ? f.primaryHex : f.accentHex
        drawGlowStamp(
          ctx,
          col,
          rimX,
          rimY,
          rad * 0.24,
          rad * 0.74,
          env * 0.056 * capInten,
          theta + Math.PI * 0.5,
        )
      }

      // Crisp optical anamorphic rim catchlight at upper-right card corner for SSR+ & SEC
      if (f.intensity >= 0.78 && coreEnv > 0.01) {
        drawFlareStamp(
          ctx,
          f.accentHex,
          fx + rad * 0.42,
          fy - rad * 0.62,
          rad * (f.eclipse ? 0.92 : 0.7),
          coreEnv * (f.eclipse ? 0.42 : 0.3),
          f.seed * 0.08,
        )
      }
      ctx.restore()
    }

    // 3. Perimeter Caustic & Eclipse Rings (foreground translucent mode)
    for (let i = 0; i < REVEAL_MAX_RINGS; i++) {
      const ring = this.rings[i]
      if (!ring.active || ring.age < 0) continue
      drawCausticRingItem(ctx, ring, ring.x * width, ring.y * height, dpr, true)
    }

    // 4. Rim-Framing Silk Ribbons
    for (let i = 0; i < REVEAL_MAX_RIBBONS; i++) {
      const rib = this.ribbons[i]
      if (!rib.active || rib.age < 0) continue
      drawRibbonArcItem(ctx, rib, rib.x * width, rib.y * height, dpr)
    }

    // 5. Aurora Constellation Filaments (UR / SSP / SEC) — delicate starlight links along perimeter
    if (this.activeBurst > 2) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (let fIdx = 0; fIdx < REVEAL_MAX_FLASHES; fIdx++) {
        const f = this.flashes[fIdx]
        if (!f.active || !f.constellation) continue
        const ft = f.age / f.life
        if (ft < 0.06 || ft > 0.78) continue
        const linkEnv = Math.sin(((ft - 0.06) / 0.72) * Math.PI) * 0.24
        ctx.strokeStyle = f.accentHex
        ctx.lineWidth = Math.max(0.55, 0.75 * dpr)
        const maxDistSq = Math.pow(f.radiusPx * 0.68 * dpr, 2)
        let prevX = -1
        let prevY = -1
        let linked = 0
        for (let i = 0; i < REVEAL_MAX_BURST && linked < 12; i++) {
          const p = this.burst[i]
          if (!p.active || p.burstId !== f.burstId || p.kind !== 2) continue
          const px = p.x * width
          const py = p.y * height
          if (prevX >= 0) {
            const dx = px - prevX
            const dy = py - prevY
            if (dx * dx + dy * dy <= maxDistSq) {
              ctx.globalAlpha = linkEnv * (1 - p.age / p.life)
              ctx.beginPath()
              ctx.moveTo(prevX, prevY)
              ctx.lineTo(px, py)
              ctx.stroke()
              linked++
            }
          }
          prevX = px
          prevY = py
        }
      }
      ctx.restore()
    }

    // 6. Foreground Rim Bokeh Stardust, Metallic Embers & Optical Cross-Flares
    if (this.activeBurst > 0) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < REVEAL_MAX_BURST; i++) {
        const p = this.burst[i]
        if (!p.active) continue
        const t = p.age / p.life
        const env = t < 0.1 ? t / 0.1 : Math.pow(1 - (t - 0.1) / 0.9, 1.55)
        const twinkle = 0.74 + 0.26 * Math.sin(timeSec * 14 + p.phase)
        const alpha = env * twinkle
        const px = p.x * width
        const py = p.y * height
        const sz = p.size * dpr * (0.45 + 0.55 * (1 - t * 0.58))

        if (p.kind === 2) {
          drawFlareStamp(ctx, p.color, px, py, sz * 1.25, alpha * 0.72, p.angle * 0.2)
        } else if (p.kind === 1) {
          drawMetallicEmber(ctx, p.color, px, py, sz * 1.25, sz * 0.34, p.angle, alpha * 0.7)
        } else {
          drawBokehStamp(ctx, p.color, px, py, sz, alpha * 0.54)
        }
      }
      ctx.restore()
    }
  }

  clear(): void {
    for (let i = 0; i < REVEAL_MAX_BURST; i++) this.burst[i].active = false
    for (let i = 0; i < REVEAL_MAX_RINGS; i++) this.rings[i].active = false
    for (let i = 0; i < REVEAL_MAX_RIBBONS; i++) this.ribbons[i].active = false
    for (let i = 0; i < REVEAL_MAX_FLASHES; i++) this.flashes[i].active = false
    this.clearAmbientPool()
    this.activeBurst = 0
    this.activeRings = 0
    this.activeRibbons = 0
    this.activeFlashes = 0
    this.ambientRarity = null
    this.stopLoop()
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    }
    this.dirty = false
  }

  dispose(): void {
    this.disposed = true
    this.clear()
    this.detachListeners()
    this.canvas = null
    this.ctx = null
  }

  isRunning(): boolean {
    return this.raf !== 0
  }

  getStats(): RevealVfxStats {
    return {
      burstParticles: this.activeBurst,
      rings: this.activeRings,
      ribbons: this.activeRibbons,
      flashes: this.activeFlashes,
      ambientParticles: this.activeAmbient,
      running: this.raf !== 0,
      ambientRarity: this.ambientRarity,
    }
  }

  private detachListeners(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
    }
  }

  private stopLoop(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.raf)
    }
    this.raf = 0
  }

  private ensureLoop(): void {
    if (
      this.disposed ||
      this.raf !== 0 ||
      prefersReducedMotion() ||
      (typeof document !== 'undefined' && document.hidden) ||
      typeof requestAnimationFrame !== 'function'
    ) {
      return
    }
    this.lastTs = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  private readonly tick = (ts: number) => {
    this.raf = 0
    if (this.disposed || (typeof document !== 'undefined' && document.hidden)) return

    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000))
    this.lastTs = ts
    const stillActive = this.step(dt, ts * 0.001)

    if (this.ctx && this.canvas) {
      // Self-heal sizing if viewport changed without ResizeObserver firing
      const targetW = this.canvas.clientWidth || this.cssW
      const targetH = this.canvas.clientHeight || this.cssH
      const curDpr = clampVfxDpr()
      if (targetW > 0 && targetH > 0 && (targetW !== this.cssW || targetH !== this.cssH || curDpr !== this.dpr)) {
        this.resize(targetW, targetH, curDpr)
      }
      if (stillActive || this.dirty) {
        this.render(this.ctx, this.canvas.width, this.canvas.height, this.dpr)
      }
    }

    if (stillActive) {
      this.raf = requestAnimationFrame(this.tick)
    }
  }
}
