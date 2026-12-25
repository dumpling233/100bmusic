import {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react'
import type { Rarity } from './game'
import { RARITY_VFX_PRESETS, RevealVfxEngine } from './vfxEngine'
import './reveal-fx.css'

export type RevealBurstOrigin =
  | { x: number; y: number; radius?: number }
  | { clientX: number; clientY: number; radius?: number }
  | { element: HTMLElement | null; radius?: number }

export type RevealFxHandle = {
  /** Trigger a volumetric rarity burst at normalized (0..1), client px, or DOM element coordinates */
  triggerBurst: (rarity: Rarity, origin?: RevealBurstOrigin) => boolean
  /** Set subtle atmospheric shimmer/anticipation glow (ideal for Fan Mode top/active card) */
  setAmbient: (rarity: Rarity | null, origin?: RevealBurstOrigin) => void
  /** Clear all active particles, rings, ribbons & ambient shimmer immediately */
  clear: () => void
}

type StageBinding = {
  engine: RevealVfxEngine
  canvas: HTMLCanvasElement
  resolveOrigin: (origin?: RevealBurstOrigin) => { x: number; y: number; radius: number }
}

let activeStage: StageBinding | null = null

function normalizeOriginArgs(
  originOrX?: RevealBurstOrigin | number,
  originY?: number,
  radius?: number,
): RevealBurstOrigin | undefined {
  if (typeof originOrX === 'number') {
    return {
      x: originOrX,
      y: typeof originY === 'number' ? originY : 0.45,
      radius,
    }
  }
  return originOrX
}

function resolveStageOrigin(
  canvas: HTMLCanvasElement,
  origin?: RevealBurstOrigin,
): { x: number; y: number; radius: number } {
  const rect = canvas.getBoundingClientRect()
  const w = rect.width || canvas.clientWidth || window.innerWidth || 1
  const h = rect.height || canvas.clientHeight || window.innerHeight || 1
  const defaultRadius = Math.max(76, Math.min(165, Math.min(w, h) * 0.2))

  if (!origin) return { x: 0.5, y: 0.45, radius: defaultRadius }

  if ('element' in origin) {
    const el = origin.element
    if (!el || !el.isConnected) {
      return { x: 0.5, y: 0.45, radius: origin.radius ?? defaultRadius }
    }
    const er = el.getBoundingClientRect()
    if (er.width <= 0 || er.height <= 0) {
      return { x: 0.5, y: 0.45, radius: origin.radius ?? defaultRadius }
    }
    const cx = er.left + er.width * 0.5
    const cy = er.top + er.height * 0.5
    return {
      x: (cx - rect.left) / w,
      y: (cy - rect.top) / h,
      radius: origin.radius ?? Math.max(68, Math.min(172, Math.min(er.width, er.height) * 0.72)),
    }
  }

  if ('clientX' in origin) {
    return {
      x: (origin.clientX - rect.left) / w,
      y: (origin.clientY - rect.top) / h,
      radius: origin.radius ?? defaultRadius,
    }
  }

  return {
    x: origin.x,
    y: origin.y,
    radius: origin.radius ?? defaultRadius,
  }
}

/**
 * Imperative trigger targeting the currently mounted `<RevealFxStage />`.
 * Works seamlessly from both Fan Deck Mode and Spacious Grid Mode.
 *
 * Examples:
 * - `triggerRarityBurst('SSR', 0.5, 0.46)`
 * - `triggerRarityBurst('UR', { element: cardElement })`
 * - `triggerRarityBurst('SEC', { clientX: 400, clientY: 360, radius: 180 })`
 */
export function triggerRarityBurst(
  rarity: Rarity,
  originOrX?: RevealBurstOrigin | number,
  originY?: number,
  radius?: number,
): boolean {
  if (!activeStage) return false
  const resolved = activeStage.resolveOrigin(normalizeOriginArgs(originOrX, originY, radius))
  return activeStage.engine.triggerBurst(rarity, resolved.x, resolved.y, resolved.radius)
}

/**
 * Set or clear subtle atmospheric anticipation/spotlight glow on the active `<RevealFxStage />`.
 */
export function setRevealAmbient(
  rarity: Rarity | null,
  originOrX?: RevealBurstOrigin | number,
  originY?: number,
  radius?: number,
): void {
  if (!activeStage) return
  if (!rarity) {
    activeStage.engine.setAmbient(null)
    return
  }
  const resolved = activeStage.resolveOrigin(normalizeOriginArgs(originOrX, originY, radius))
  activeStage.engine.setAmbient(rarity, resolved.x, resolved.y, resolved.radius)
}

/**
 * Immediately clears all active card reveal particles/rings on the active `<RevealFxStage />`.
 */
export function clearRevealFx(): void {
  activeStage?.engine.clear()
}

/**
 * Single shared lightweight `<canvas>` volumetric VFX overlay for the Card Reveal stage.
 * Renders all 9 rarity tiers (`N` through `SEC`) on ONE GPU-friendly 2D canvas with
 * automatic DPR capping (<= 2), idle RAF shutdown, and `prefers-reduced-motion` bypass.
 */
export const RevealFxStage = forwardRef<
  RevealFxHandle,
  {
    className?: string
    mode?: 'fixed' | 'stage'
  }
>(function RevealFxStage({ className, mode = 'fixed' }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<RevealVfxEngine | null>(null)

  if (!engineRef.current) {
    engineRef.current = new RevealVfxEngine()
  }

  useImperativeHandle(
    ref,
    () => ({
      triggerBurst(rarity, origin) {
        const canvas = canvasRef.current
        const engine = engineRef.current
        if (!canvas || !engine) return false
        const resolved = resolveStageOrigin(canvas, origin)
        return engine.triggerBurst(rarity, resolved.x, resolved.y, resolved.radius)
      },
      setAmbient(rarity, origin) {
        const canvas = canvasRef.current
        const engine = engineRef.current
        if (!canvas || !engine) return
        if (!rarity) {
          engine.setAmbient(null)
          return
        }
        const resolved = resolveStageOrigin(canvas, origin)
        engine.setAmbient(rarity, resolved.x, resolved.y, resolved.radius)
      },
      clear() {
        engineRef.current?.clear()
      },
    }),
    [],
  )

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = engineRef.current ?? new RevealVfxEngine()
    engineRef.current = engine

    engine.attach(canvas)
    const binding: StageBinding = {
      engine,
      canvas,
      resolveOrigin: (origin) => resolveStageOrigin(canvas, origin),
    }
    activeStage = binding

    const syncSize = () => {
      const w = mode === 'fixed' ? window.innerWidth : canvas.clientWidth
      const h = mode === 'fixed' ? window.innerHeight : canvas.clientHeight
      if (w > 0 && h > 0) engine.resize(w, h)
    }
    syncSize()

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncSize)
      ro.observe(canvas)
    }
    window.addEventListener('resize', syncSize)

    return () => {
      window.removeEventListener('resize', syncSize)
      ro?.disconnect()
      if (activeStage === binding) activeStage = null
      engine.dispose()
      engineRef.current = null
    }
  }, [mode])

  const classes =
    'reveal-fx-stage' +
    (mode === 'stage' ? ' is-contained' : ' is-fixed') +
    (className ? ' ' + className : '')

  return <canvas ref={canvasRef} className={classes} aria-hidden="true" />
})

const HIGH_RARITIES = new Set<Rarity>(['SR', 'SSR', 'UR', 'SP', 'SSP', 'SEC'])

/**
 * Lightweight declarative trigger for per-card reveal slots (backward-compatible with
 * `<RevealFx rarity={card.rarity} />`).
 *
 * Eliminates all legacy per-card SVG paths, CSS blur filters, and animated box-shadows:
 * - Dispatches a volumetric burst into the mounted `<RevealFxStage />` anchored to the card slot.
 * - For `SR` and above, renders a featherweight zero-paint `aria-hidden` rim marker (`data-grade`).
 * - For `N` / `UC` / `R`, renders `null` (still firing subtle canvas dust/gleam when stage is mounted).
 */
export const RevealFx = memo(function RevealFx({
  rarity,
  active = true,
}: {
  rarity: Rarity
  active?: boolean
}) {
  const markerRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!active || !activeStage) return
    const hostEl = markerRef.current?.parentElement ?? null
    triggerRarityBurst(rarity, hostEl ? { element: hostEl } : undefined)
  }, [rarity, active])

  if (!HIGH_RARITIES.has(rarity)) return null

  const preset = RARITY_VFX_PRESETS[rarity]
  return (
    <span
      ref={markerRef}
      className="reveal-fx"
      data-grade={rarity}
      data-style={preset.style}
      data-burst-count={preset.burstCount}
      aria-hidden="true"
    />
  )
})
