import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { packSizes, type StockPack } from './game'
import { stockInfo } from './packInfo'
import {
  loadPackArtwork,
  mat4Model,
  mat4Perspective,
  PackWebGLRenderer,
  type PackVisualSpec,
} from './packMesh3d'

export type ChestFlightJob = {
  id: number
  packs: StockPack[]
  fromX: number
  fromY: number
}

type FlyerState = {
  pack: StockPack
  spec: PackVisualSpec
  startX: number
  startY: number
  popX: number
  popY: number
  endX: number
  endY: number
  delay: number
  duration: number
  spinTurns: number
  tiltZ: number
  landed: boolean
}

type Spark = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
}

const chestVisualOrder: StockPack[] = [
  'gold',
  'studio',
  'mega',
  'album',
  'jpop',
  'asia',
  'mandarin',
  'global',
  'scores',
  'rock',
  'groove',
  'acoustic',
  'fresh',
  'retro',
  'rare',
  'mix',
  'basic',
]
const MAX_FLYERS = 12

function resolveTargetXY(pack: StockPack, fallbackX: number, fallbackY: number): [number, number] {
  const exact = document.querySelector<HTMLElement>(`[data-pack-slot="${pack}"]`)
  const el =
    exact ??
    document.querySelector<HTMLElement>('[data-chest-target="packs"]') ??
    document.querySelector<HTMLElement>('.pack-picker')
  if (!el) return [fallbackX, fallbackY]
  const r = el.getBoundingClientRect()
  if (!r.width && !r.height) return [fallbackX, fallbackY]
  return [r.left + r.width / 2, r.top + r.height / 2]
}

function makePackSpec(pack: StockPack): PackVisualSpec {
  const info = stockInfo[pack]
  const holo = info.frame === 'gold' ? 0.95 : info.frame === 'purple' ? 0.7 : 0.42
  return {
    key: pack,
    label: info.label,
    hue: info.hue,
    tint: info.tint,
    size: packSizes[pack],
    holo,
  }
}

export function ChestFly3D({
  job,
  onPackLand,
  onComplete,
}: {
  job: ChestFlightJob
  onPackLand?: (pack: StockPack, index: number, total: number) => void
  onComplete: () => void
}) {
  const glRef = useRef<HTMLCanvasElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const [fallbackDom, setFallbackDom] = useState(false)
  const landRef = useRef(onPackLand)
  landRef.current = onPackLand
  const doneRef = useRef(onComplete)
  doneRef.current = onComplete

  const sorted = [...job.packs]
    .sort((a, b) => chestVisualOrder.indexOf(a) - chestVisualOrder.indexOf(b))
    .slice(0, MAX_FLYERS)

  useEffect(() => {
    const glCanvas = glRef.current
    const fxCanvas = fxRef.current
    if (!glCanvas || !fxCanvas) return

    let renderer: PackWebGLRenderer | null = null
    try {
      renderer = new PackWebGLRenderer(glCanvas)
    } catch {
      setFallbackDom(true)
      return
    }

    let alive = true
    let artwork: HTMLImageElement | null = null
    void loadPackArtwork().then((img) => {
      artwork = img
    })

    const count = sorted.length
    const mid = (count - 1) / 2
    const flyers: FlyerState[] = sorted.map((pack, i) => {
      const spread = count === 1 ? 0 : (i - mid) / Math.max(1, mid)
      const [endX, endY] = resolveTargetXY(pack, job.fromX - 96, job.fromY + 260)
      return {
        pack,
        spec: makePackSpec(pack),
        startX: job.fromX,
        startY: job.fromY,
        popX: job.fromX - 64 + spread * 78 + (i % 2 === 0 ? -12 : 12),
        popY: job.fromY + 54 + Math.abs(spread) * 30 + (i % 3) * 14,
        endX,
        endY,
        delay: i * 0.068,
        duration: 0.92,
        spinTurns: 2.5 + (i % 3) * 0.5,
        tiltZ: spread * 0.34,
        landed: false,
      }
    })

    const sparks: Spark[] = []
    // Initial chest burst sparkles
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * 2 * i) / 24 + Math.random() * 0.3
      const sp = 70 + Math.random() * 160
      sparks.push({
        x: job.fromX,
        y: job.fromY,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.28,
        size: 2.4 + Math.random() * 3.2,
        color: i % 2 === 0 ? '#ffffff' : '#ffe29c',
      })
    }

    const fxCtx = fxCanvas.getContext('2d')
    const startTs = performance.now()
    let lastTs = startTs
    let raf = 0

    const frame = (ts: number) => {
      if (!alive || !renderer) return
      const elapsed = (ts - startTs) / 1000
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts

      const vw = Math.max(1, window.innerWidth)
      const vh = Math.max(1, window.innerHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.round(vw * dpr)
      const h = Math.round(vh * dpr)

      // Match screen pixels directly at z = -depth!
      const fovRad = (40 * Math.PI) / 180
      const depth = 6.0
      const worldH = 2 * depth * Math.tan(fovRad / 2)
      const worldW = worldH * (vw / vh)
      const proj = mat4Perspective(fovRad, vw / vh, 0.1, 30)

      renderer.beginFrame(w, h)

      let anyActive = false
      flyers.forEach((f, idx) => {
        const local = elapsed - f.delay
        if (local < 0) {
          anyActive = true
          return
        }
        const t = local / f.duration
        if (t >= 1) {
          if (!f.landed) {
            f.landed = true
            landRef.current?.(f.pack, idx, job.packs.length)
            // Arrival burst sparkles at target slot!
            for (let s = 0; s < 10; s++) {
              const a = (Math.PI * 2 * s) / 10 + Math.random() * 0.4
              const spd = 45 + Math.random() * 90
              sparks.push({
                x: f.endX,
                y: f.endY,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                life: 0,
                maxLife: 0.28 + Math.random() * 0.18,
                size: 2 + Math.random() * 2.4,
                color: s % 2 === 0 ? '#ffffff' : f.spec.tint,
              })
            }
          }
          return
        }
        anyActive = true

        // 2-stage trajectory matching 100B VTubers:
        // Stage 1 (0..0.34): buoyant pop-out from chest with rapid spin
        // Stage 2 (0.34..1.0): graceful quadratic curve swooping into target slot!
        let px: number
        let py: number
        let scalePx: number
        let alpha = 1
        if (t < 0.34) {
          const u = 1 - Math.pow(1 - t / 0.34, 3)
          px = f.startX + (f.popX - f.startX) * u
          py = f.startY + (f.popY - f.startY) * u
          scalePx = (24 + 54 * u)
          alpha = Math.min(1, t / 0.08)
        } else {
          const u = (t - 0.34) / 0.66
          const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2
          const ctrlX = (f.popX + f.endX) / 2 + (idx % 2 === 0 ? -42 : 42)
          const ctrlY = Math.min(f.popY, f.endY) - 48
          const inv = 1 - ease
          px = inv * inv * f.popX + 2 * inv * ease * ctrlX + ease * ease * f.endX
          py = inv * inv * f.popY + 2 * inv * ease * ctrlY + ease * ease * f.endY
          scalePx = 78 - 44 * ease
          if (u > 0.84) alpha = Math.max(0, 1 - (u - 0.84) / 0.16)
        }

        // Convert screen pixel coordinates -> 3D world space at z = -depth
        const wx = ((px / vw) - 0.5) * worldW
        const wy = (0.5 - (py / vh)) * worldH
        const scaleWorld = (scalePx / vh) * worldH

        // Rapid 3D Y-axis tumble revealing front, puffed thickness, and foil back!
        const ry = t * Math.PI * 2 * f.spinTurns
        const rx = Math.sin(t * Math.PI * 2) * 0.32
        const rz = f.tiltZ * (1 - t)

        const model = mat4Model(wx, wy, -depth, rx, ry, rz, scaleWorld)
        renderer!.drawPack({
          proj,
          model,
          spec: f.spec,
          artwork,
          pointerX: Math.sin(ry),
          pointerY: Math.cos(ry) * 0.5,
          time: elapsed,
          alpha,
        })

        // Leave delicate sparkling stardust trail mid-flight
        if (Math.random() < 0.48) {
          sparks.push({
            x: px + (Math.random() - 0.5) * 14,
            y: py + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 24,
            vy: (Math.random() - 0.5) * 24 + 12,
            life: 0,
            maxLife: 0.28 + Math.random() * 0.18,
            size: 1.6 + Math.random() * 2.2,
            color: Math.random() < 0.5 ? '#ffffff' : f.spec.tint,
          })
        }
      })

      // Render 2D sparkle trails & landing bursts
      if (fxCtx) {
        if (fxCanvas.width !== w || fxCanvas.height !== h) {
          fxCanvas.width = w
          fxCanvas.height = h
        }
        fxCtx.clearRect(0, 0, w, h)
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]
          s.life += dt
          if (s.life >= s.maxLife) {
            sparks.splice(i, 1)
            continue
          }
          s.x += s.vx * dt
          s.y += s.vy * dt
          const a = 1 - s.life / s.maxLife
          const sz = s.size * dpr * (0.4 + 0.6 * a)
          fxCtx.save()
          fxCtx.globalAlpha = a
          fxCtx.fillStyle = s.color
          fxCtx.translate(s.x * dpr, s.y * dpr)
          fxCtx.beginPath()
          fxCtx.moveTo(0, -sz * 2)
          fxCtx.quadraticCurveTo(sz * 0.25, -sz * 0.25, sz * 1.7, 0)
          fxCtx.quadraticCurveTo(sz * 0.25, sz * 0.25, 0, sz * 2)
          fxCtx.quadraticCurveTo(-sz * 0.25, sz * 0.25, -sz * 1.7, 0)
          fxCtx.quadraticCurveTo(-sz * 0.25, -sz * 0.25, 0, -sz * 2)
          fxCtx.fill()
          fxCtx.restore()
        }
      }

      if (anyActive || sparks.length > 0) {
        raf = requestAnimationFrame(frame)
      } else {
        doneRef.current()
      }
    }

    raf = requestAnimationFrame(frame)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      renderer?.dispose()
    }
  }, [job.id])

  // Clean DOM fallback (used in jsdom tests or browsers without WebGL)
  useEffect(() => {
    if (!fallbackDom) return
    const arriveTimer = window.setTimeout(() => {
      landRef.current?.(sorted[0], 0, job.packs.length)
    }, 690)
    const endTimer = window.setTimeout(() => {
      doneRef.current()
    }, (sorted.length - 1) * 65 + 940)
    return () => {
      window.clearTimeout(arriveTimer)
      window.clearTimeout(endTimer)
    }
  }, [fallbackDom, job.id])

  const count = sorted.length
  const mid = (count - 1) / 2

  return createPortal(
    <div className="chest-fly-layer" aria-hidden="true">
      {!fallbackDom ? (
        <>
          <canvas ref={glRef} className="chest-fly-canvas" />
          <canvas ref={fxRef} className="chest-fly-canvas" />
        </>
      ) : (
        sorted.map((pack, i) => {
          const info = stockInfo[pack]
          const spread = count === 1 ? 0 : (i - mid) / Math.max(1, mid)
          const [endX, endY] = resolveTargetXY(pack, job.fromX - 96, job.fromY + 260)
          return (
            <div
              key={job.id + '-' + i}
              className="chest-fly-pack"
              style={
                {
                  left: job.fromX + 'px',
                  top: job.fromY + 'px',
                  '--pop-x': Math.round(-58 + spread * 46 + (i % 2 === 0 ? -6 : 6)) + 'px',
                  '--pop-y': Math.round(28 + Math.abs(spread) * 26 + (i % 3) * 8) + 'px',
                  '--pop-rot': Math.round(spread * 18 - 8) + 'deg',
                  '--to-x': Math.round(endX - job.fromX) + 'px',
                  '--to-y': Math.round(endY - job.fromY) + 'px',
                  '--fly-delay': i * 65 + 'ms',
                  '--pack-tint': info.tint,
                } as CSSProperties
              }
            >
              <img
                src="./pack.webp"
                alt=""
                draggable="false"
                style={{ filter: 'hue-rotate(' + info.hue + 'deg)' }}
              />
              {i === 0 && job.packs.length > MAX_FLYERS && (
                <span className="chest-fly-badge">×{job.packs.length}</span>
              )}
            </div>
          )
        })
      )}
    </div>,
    document.body,
  )
}
