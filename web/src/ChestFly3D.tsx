import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { packSizes, type StockPack } from './game'
import { stockInfo } from './packInfo'
import {
  acquirePackRenderer,
  getLoadedPackArtwork,
  loadPackArtwork,
  mat4Model,
  mat4Perspective,
  releasePackRenderer,
  type PackWebGLRenderer,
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

type Ring = {
  x: number
  y: number
  life: number
  maxLife: number
  maxRadius: number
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
  const holo = info.frame === 'gold' ? 0.95 : info.frame === 'purple' ? 0.72 : 0.44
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
  const glHostRef = useRef<HTMLDivElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const [fallbackDom, setFallbackDom] = useState(false)
  const landedAnyRef = useRef(false)
  const landRef = useRef(onPackLand)
  landRef.current = onPackLand
  const doneRef = useRef(onComplete)
  doneRef.current = onComplete

  const sorted = [...job.packs]
    .sort((a, b) => chestVisualOrder.indexOf(a) - chestVisualOrder.indexOf(b))
    .slice(0, MAX_FLYERS)

  useEffect(() => {
    landedAnyRef.current = false
    const glHost = glHostRef.current
    const fxCanvas = fxRef.current
    if (!glHost || !fxCanvas) return

    let renderer: PackWebGLRenderer | null = null
    let glCanvas: HTMLCanvasElement | null = null
    try {
      const pooled = acquirePackRenderer('flight', 'chest-fly-canvas')
      renderer = pooled.renderer
      glCanvas = pooled.canvas
      glHost.replaceChildren(pooled.canvas)
    } catch {
      setFallbackDom(true)
      return
    }

    let alive = true
    let raf = 0
    const onContextLost = (e: Event) => {
      e.preventDefault()
      alive = false
      cancelAnimationFrame(raf)
      setFallbackDom(true)
    }
    glCanvas.addEventListener('webglcontextlost', onContextLost)
    let artwork: HTMLImageElement | null = getLoadedPackArtwork()
    if (!artwork) {
      void loadPackArtwork().then((img) => {
        if (alive && img) {
          artwork = img
          renderer?.syncArtwork(img)
        }
      })
    }

    const vw0 = Math.max(1, document.documentElement.clientWidth || window.innerWidth)
    const count = sorted.length
    const mid = (count - 1) / 2
    const stageCenterX = vw0 * 0.5
    const flyers: FlyerState[] = sorted.map((pack, i) => {
      const spread = count === 1 ? 0 : (i - mid) / Math.max(1, mid)
      const [endX, endY] = resolveTargetXY(pack, stageCenterX, job.fromY + 260)
      // 100B VTubers choreography: erupt into an upper-stage fountain near chest -> arc down across stage into matching rail slots
      const popCenterX = job.fromX * 0.45 + stageCenterX * 0.55
      return {
        pack,
        spec: makePackSpec(pack),
        startX: job.fromX,
        startY: job.fromY,
        popX: popCenterX + spread * Math.min(115, vw0 * 0.28) + (i % 2 === 0 ? -10 : 10),
        popY: job.fromY + 46 + Math.abs(spread) * 26 + (i % 3) * 12,
        endX,
        endY,
        delay: i * 0.058,
        duration: 0.9,
        spinTurns: 2.5 + (i % 3) * 0.5,
        tiltZ: spread * 0.32,
        landed: false,
      }
    })

    const sparks: Spark[] = []
    const rings: Ring[] = [
      { x: job.fromX, y: job.fromY, life: 0, maxLife: 0.36, maxRadius: 56, color: '#ffe9aa' },
    ]
    // Golden celebratory chest burst
    for (let i = 0; i < 28; i++) {
      const a = (Math.PI * 2 * i) / 28 + Math.random() * 0.25
      const sp = 75 + Math.random() * 175
      sparks.push({
        x: job.fromX,
        y: job.fromY,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.26,
        size: 2.3 + Math.random() * 3.3,
        color: i % 2 === 0 ? '#ffffff' : '#ffe29c',
      })
    }

    const fxCtx = fxCanvas.getContext('2d')
    const projBuf = new Float32Array(16)
    const modelBuf = new Float32Array(16)
    const startTs = performance.now()
    let lastTs = startTs

    const frame = (ts: number) => {
      if (!alive || !renderer) return
      const elapsed = (ts - startTs) / 1000
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts

      const vw = Math.max(1, document.documentElement.clientWidth || window.innerWidth)
      const vh = Math.max(1, document.documentElement.clientHeight || window.innerHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = Math.round(vw * dpr)
      const h = Math.round(vh * dpr)

      const fovRad = (40 * Math.PI) / 180
      const depth = 6.0
      const worldH = 2 * depth * Math.tan(fovRad / 2)
      const worldW = worldH * (vw / vh)
      const proj = mat4Perspective(fovRad, vw / vh, 0.1, 30, projBuf)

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
            landedAnyRef.current = true
            landRef.current?.(f.pack, idx, job.packs.length)
            rings.push({
              x: f.endX,
              y: f.endY,
              life: 0,
              maxLife: 0.3,
              maxRadius: 42,
              color: f.spec.tint,
            })
            for (let s = 0; s < 12; s++) {
              const a = (Math.PI * 2 * s) / 12 + Math.random() * 0.35
              const spd = 48 + Math.random() * 98
              sparks.push({
                x: f.endX,
                y: f.endY,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                life: 0,
                maxLife: 0.28 + Math.random() * 0.18,
                size: 2.0 + Math.random() * 2.5,
                color: s % 2 === 0 ? '#ffffff' : f.spec.tint,
              })
            }
          }
          return
        }
        anyActive = true

        // 2-stage 100B VTubers chest trajectory:
        // Stage 1 (0..0.32): energetic pop-out & momentary hover-display with fast 3D spin
        // Stage 2 (0.32..1.0): accelerating curved dive across the stage right into the rail slot!
        let px: number
        let py: number
        let scalePx: number
        let alpha = 1
        if (t < 0.32) {
          const u = 1 - Math.pow(1 - t / 0.32, 3)
          px = f.startX + (f.popX - f.startX) * u
          py = f.startY + (f.popY - f.startY) * u - Math.sin(u * Math.PI) * 18
          scalePx = 22 + 62 * u
          alpha = Math.min(1, t / 0.07)
        } else {
          const u = (t - 0.32) / 0.68
          const ease = u < 0.45 ? 2.4 * u * u : 1 - Math.pow(-1.82 * u + 1.82, 2.2) / 2
          const clamped = Math.max(0, Math.min(1, ease))
          const ctrlX = (f.popX + f.endX) / 2 + (idx % 2 === 0 ? -46 : 46)
          const ctrlY = Math.min(f.popY, f.endY) - 52
          const inv = 1 - clamped
          px = inv * inv * f.popX + 2 * inv * clamped * ctrlX + clamped * clamped * f.endX
          py = inv * inv * f.popY + 2 * inv * clamped * ctrlY + clamped * clamped * f.endY
          scalePx = 84 - 48 * clamped
          if (u > 0.85) alpha = Math.max(0, 1 - (u - 0.85) / 0.15)
        }

        const wx = (px / vw - 0.5) * worldW
        const wy = (0.5 - py / vh) * worldH
        const scaleWorld = (scalePx / vh) * worldH

        const ry = t * Math.PI * 2 * f.spinTurns
        const rx = Math.sin(t * Math.PI * 2) * 0.34
        const rz = f.tiltZ * (1 - t)

        const model = mat4Model(wx, wy, -depth, rx, ry, rz, scaleWorld, modelBuf)
        renderer!.drawPack({
          proj,
          model,
          spec: f.spec,
          artwork,
          pointerX: Math.sin(ry),
          pointerY: Math.cos(ry) * 0.5,
          time: elapsed,
          flash: t < 0.25 ? 1 - t * 4 : 0,
          alpha,
        })

        // Sparkling diamond trail mid-flight
        if (Math.random() < 0.52) {
          sparks.push({
            x: px + (Math.random() - 0.5) * 14,
            y: py + (Math.random() - 0.5) * 14,
            vx: (Math.random() - 0.5) * 26,
            vy: (Math.random() - 0.5) * 26 + 14,
            life: 0,
            maxLife: 0.26 + Math.random() * 0.18,
            size: 1.7 + Math.random() * 2.2,
            color: Math.random() < 0.55 ? '#ffffff' : f.spec.tint,
          })
        }
      })

      // Render 2D burst rings & diamond stardust trails with additive optical blending
      if (fxCtx) {
        if (fxCanvas.width !== w || fxCanvas.height !== h) {
          fxCanvas.width = w
          fxCanvas.height = h
        }
        fxCtx.clearRect(0, 0, w, h)
        fxCtx.save()
        fxCtx.globalCompositeOperation = 'lighter'

        for (let i = rings.length - 1; i >= 0; i--) {
          const r = rings[i]
          r.life += dt
          if (r.life >= r.maxLife) {
            rings.splice(i, 1)
            continue
          }
          const prog = r.life / r.maxLife
          const rad = (6 + r.maxRadius * (1 - Math.pow(1 - prog, 3))) * dpr
          fxCtx.save()
          fxCtx.globalAlpha = (1 - prog) * 0.78
          fxCtx.strokeStyle = r.color
          fxCtx.lineWidth = (2.8 - 1.8 * prog) * dpr
          fxCtx.beginPath()
          fxCtx.arc(r.x * dpr, r.y * dpr, rad, 0, Math.PI * 2)
          fxCtx.stroke()
          fxCtx.restore()
        }

        const drag = Math.pow(0.28, dt)
        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i]
          s.life += dt
          if (s.life >= s.maxLife) {
            sparks.splice(i, 1)
            continue
          }
          s.vx *= drag
          s.vy *= drag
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
        fxCtx.restore()
      }

      if (anyActive || sparks.length > 0 || rings.length > 0) {
        raf = requestAnimationFrame(frame)
      } else {
        doneRef.current()
      }
    }

    raf = requestAnimationFrame(frame)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      glCanvas?.removeEventListener('webglcontextlost', onContextLost)
      releasePackRenderer('flight')
    }
  }, [job.id])

  // Clean DOM fallback (used in jsdom tests or browsers without WebGL)
  useEffect(() => {
    if (!fallbackDom) return
    const arriveTimer = window.setTimeout(() => {
      if (!landedAnyRef.current) {
        landedAnyRef.current = true
        landRef.current?.(sorted[0], 0, job.packs.length)
      }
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
          <div ref={glHostRef} className="chest-fly-gl-host" />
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
