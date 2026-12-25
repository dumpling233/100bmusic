import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { TrophyArt } from './TrophyArt'
import {
  TROPHY_HALF_DEPTH,
  TROPHY_HALF_SIZE,
  acquireTrophyRenderer,
  getLoadedTrophyArtwork,
  hexToRgb,
  loadTrophyArtwork,
  mat4Model,
  mat4Perspective,
  projectLocalPoint,
  releaseTrophyRenderer,
  type TrophyPoolSlot,
  type TrophyWebGLRenderer,
} from './trophyMesh3d'
import { trophyVisualSpec, type TrophyArtItem } from './trophyVisual'

type Mote = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  sparkle: boolean
  phase: number
}

const FOV_RAD = (30 * Math.PI) / 180
const TAN_HALF_FOV = Math.tan(FOV_RAD / 2)
const DEFAULT_HOST_SCALE = 1.24
const MAX_BACKING_DIM = 1440

function rgbaFromRgb(rgb: [number, number, number], alpha: number) {
  return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha.toFixed(3)})`
}

function layoutDim(el: HTMLElement): [number, number] {
  return [el.clientWidth || el.offsetWidth || 0, el.clientHeight || el.offsetHeight || 0]
}

export function Trophy3D({
  item,
  won,
  slot,
  interactive = false,
  celebrate = false,
  onInteract,
}: {
  item: TrophyArtItem
  won: boolean
  slot: TrophyPoolSlot
  interactive?: boolean
  celebrate?: boolean
  onInteract?: () => void
}) {
  const spec = useMemo(() => trophyVisualSpec(item, won), [item, won])
  const hostRef = useRef<HTMLDivElement>(null)
  const glHostRef = useRef<HTMLDivElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const [webglReady, setWebglReady] = useState(false)
  const [glEpoch, setGlEpoch] = useState(0)
  const [dragging, setDragging] = useState(false)

  const specRef = useRef(spec)
  specRef.current = spec
  const interactRef = useRef(onInteract)
  interactRef.current = onInteract

  const phys = useRef({
    yaw: celebrate ? -0.85 : 0,
    pitch: celebrate ? 0.05 : 0,
    roll: 0,
    targetYaw: 0,
    targetPitch: 0,
    vyaw: celebrate ? 5.4 : 0,
    vpitch: 0,
    lastDragX: 0,
    lastDragY: 0,
    lastDragTs: 0,
    hoverX: 0,
    hoverY: 0,
    dragging: false,
    popScale: celebrate ? 0.88 : 1,
    vScale: celebrate ? 3.0 : 0,
    flash: celebrate ? 1.0 : 0,
    pendingBurst: celebrate,
    motes: [] as Mote[],
    artwork: getLoadedTrophyArtwork(spec.sculpture),
    sculpture: spec.sculpture,
    fxDirty: false,
  })

  const drag = useRef<{
    id: number
    startX: number
    startY: number
    startYaw: number
    startPitch: number
    moved: boolean
  } | null>(null)
  const prevSpecKey = useRef(`${spec.id}:${spec.won ? 1 : 0}`)

  // Sync sculpture texture & trigger physical 3D twist-pop whenever the showcased trophy changes
  useEffect(() => {
    const p = phys.current
    const key = `${spec.id}:${spec.won ? 1 : 0}`
    let active = true
    const cached = getLoadedTrophyArtwork(spec.sculpture)
    if (cached) {
      p.artwork = cached
      p.sculpture = spec.sculpture
    } else {
      void loadTrophyArtwork(spec.sculpture).then((img) => {
        if (active && img && specRef.current.sculpture === spec.sculpture) {
          p.artwork = img
          p.sculpture = spec.sculpture
        }
      })
    }
    if (key !== prevSpecKey.current) {
      prevSpecKey.current = key
      p.vyaw = 5.6
      p.vpitch = -0.6
      p.popScale = 0.92
      p.vScale = 2.4
      p.flash = 1.0
      p.pendingBurst = spec.won
    }
    return () => {
      active = false
    }
  }, [spec.id, spec.won, spec.sculpture])

  // Persistent Pooled WebGL 60fps Render Loop (immune to WAAPI transform scaling, native 3x DPR)
  useEffect(() => {
    const host = hostRef.current
    const glHost = glHostRef.current
    const fxCanvas = fxRef.current
    if (!host || !glHost || !fxCanvas) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    let renderer: TrophyWebGLRenderer | null = null
    let glCanvas: HTMLCanvasElement | null = null
    try {
      const pooled = acquireTrophyRenderer(slot, 'trophy3d-gl')
      renderer = pooled.renderer
      glCanvas = pooled.canvas
      glHost.replaceChildren(glCanvas)
      setWebglReady(true)
    } catch {
      setWebglReady(false)
      return
    }

    let alive = true
    const initSculpture = specRef.current.sculpture
    if (!phys.current.artwork || phys.current.sculpture !== initSculpture) {
      const domImg = host.querySelector<HTMLImageElement>('img.trophy-art-img')
      if (domImg && domImg.complete && domImg.naturalWidth > 0) {
        phys.current.artwork = domImg
        phys.current.sculpture = initSculpture
        renderer.syncArtwork(domImg)
      } else {
        void loadTrophyArtwork(initSculpture).then((img) => {
          if (alive && img && specRef.current.sculpture === initSculpture) {
            phys.current.artwork = img
            phys.current.sculpture = initSculpture
            renderer?.syncArtwork(img)
          }
        })
      }
    }

    const glSize = { w: 380, h: 380 }
    const fxSize = { w: 560, h: 560 }
    const glInFx = { x: 90, y: 90, w: 380, h: 380, dpr: 1, hostScale: DEFAULT_HOST_SCALE }
    const lastLayout = { glW: -1, glH: -1, hostW: -1, fxW: -1, fxH: -1, dpr: -1 }

    // Measure strictly from CSS layout boxes (clientWidth/clientHeight), NEVER getBoundingClientRect()
    // which is shrunk by WAAPI transform: scale(...) during AwardStage's one-shot enter flight!
    const syncSizes = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const [glW, glH] = layoutDim(glHost)
      const [hostW] = layoutDim(host)
      const [fxW, fxH] = layoutDim(fxCanvas)

      lastLayout.glW = glW
      lastLayout.glH = glH
      lastLayout.hostW = hostW
      lastLayout.fxW = fxW
      lastLayout.fxH = fxH
      lastLayout.dpr = dpr
      glInFx.dpr = dpr

      if (glW > 1 && glH > 1) {
        glSize.w = Math.min(MAX_BACKING_DIM, Math.max(2, Math.round(glW * dpr)))
        glSize.h = Math.min(MAX_BACKING_DIM, Math.max(2, Math.round(glH * dpr)))
      } else {
        glSize.w = Math.min(MAX_BACKING_DIM, Math.round(380 * dpr))
        glSize.h = Math.min(MAX_BACKING_DIM, Math.round(380 * dpr))
      }

      if (fxW > 1 && fxH > 1) {
        fxSize.w = Math.min(MAX_BACKING_DIM, Math.max(2, Math.round(fxW * dpr)))
        fxSize.h = Math.min(MAX_BACKING_DIM, Math.max(2, Math.round(fxH * dpr)))
      } else {
        fxSize.w = Math.min(MAX_BACKING_DIM, Math.round(560 * dpr))
        fxSize.h = Math.min(MAX_BACKING_DIM, Math.round(560 * dpr))
      }

      if (hostW > 1 && glW > 1) {
        glInFx.hostScale = Math.max(1.0, Math.min(1.6, glW / hostW))
      } else {
        glInFx.hostScale = DEFAULT_HOST_SCALE
      }

      if (glW > 1 && glH > 1 && fxW > 1 && fxH > 1) {
        glInFx.x = (fxW - glW) * 0.5 * dpr
        glInFx.y = (fxH - glH) * 0.5 * dpr
        glInFx.w = glW * dpr
        glInFx.h = glH * dpr
      }
    }
    syncSizes()

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncSizes)
      ro.observe(host)
      ro.observe(glHost)
      ro.observe(fxCanvas)
    }

    const fxCtx = fxCanvas.getContext('2d')
    const projBuf = new Float32Array(16)
    const modelBuf = new Float32Array(16)
    let raf = 0
    let lastTs = performance.now()
    let floatPhase = 0

    const scheduleNext = () => {
      if (!alive || document.hidden || raf) return
      raf = requestAnimationFrame(render)
    }

    const onVisibility = () => {
      if (document.hidden) {
        if (raf) {
          cancelAnimationFrame(raf)
          raf = 0
        }
      } else {
        lastTs = performance.now()
        scheduleNext()
      }
    }
    const onContextLost = (e: Event) => {
      e.preventDefault()
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      setWebglReady(false)
    }
    const onContextRestored = () => {
      if (alive) setGlEpoch((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisibility)
    glCanvas.addEventListener('webglcontextlost', onContextLost)
    glCanvas.addEventListener('webglcontextrestored', onContextRestored)

    const render = (ts: number) => {
      raf = 0
      if (!alive || !renderer || document.hidden) return
      raf = requestAnimationFrame(render)

      // Self-heal layout dimensions if CSS layout or DPR changed after initial mount
      const [curGlW, curGlH] = layoutDim(glHost)
      const [curHostW] = layoutDim(host)
      const curDpr = Math.min(window.devicePixelRatio || 1, 3)
      if (
        curGlW !== lastLayout.glW ||
        curGlH !== lastLayout.glH ||
        curHostW !== lastLayout.hostW ||
        curDpr !== lastLayout.dpr
      ) {
        syncSizes()
      }

      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts
      const timeSec = ts * 0.001
      const p = phys.current
      const curSpec = specRef.current

      if (!p.dragging) floatPhase += dt

      // Spring-pop scale & specular flash decay
      p.vScale += ((1 - p.popScale) * 185 - p.vScale * 13.5) * dt
      p.popScale += p.vScale * dt
      if (p.flash > 0.002) p.flash = Math.max(0, p.flash - dt * 2.0)
      else p.flash = 0

      // Smoothly ramp idle sway in over first 0.55s so one-shot flight from shelf starts at exact 0 deg
      const swayBlend = Math.min(1, floatPhase / 0.55)

      // Sculptural 3D inertia & weighty museum-turntable spring return
      if (p.dragging) {
        p.yaw += (p.targetYaw - p.yaw) * Math.min(1, dt * 18)
        p.pitch += (p.targetPitch - p.pitch) * Math.min(1, dt * 18)
        if (ts - p.lastDragTs > 45) {
          p.vyaw *= Math.pow(0.08, dt)
          p.vpitch *= Math.pow(0.08, dt)
        }
      } else {
        // Dignified subtle sculptural sway (+/- 10 deg) revealing solid 3D metallic depth
        const idleYaw =
          (Math.sin((floatPhase * Math.PI * 2) / 6.8) * 0.15 +
            Math.sin((floatPhase * Math.PI * 2) / 11.4) * 0.025) *
          swayBlend
        const idlePitch = (0.028 + Math.cos((floatPhase * Math.PI * 2) / 5.8) * 0.022) * swayBlend
        const restYaw = p.hoverX * 0.30 + idleYaw
        const restPitch = -p.hoverY * 0.15 + idlePitch
        const stiffness = 46
        const damping = 7.4
        p.vyaw += ((restYaw - p.yaw) * stiffness - p.vyaw * damping) * dt
        p.vpitch += ((restPitch - p.pitch) * stiffness - p.vpitch * damping) * dt
        p.yaw += p.vyaw * dt
        p.pitch += p.vpitch * dt
      }

      const floatY = Math.sin((floatPhase * Math.PI * 2) / 3.8) * 0.02 * swayBlend
      const targetRoll = p.dragging
        ? -Math.sin(p.yaw) * 0.02
        : Math.sin((floatPhase * Math.PI * 2) / 7.4) * 0.012 * swayBlend + p.hoverX * 0.018
      p.roll += (targetRoll - p.roll) * Math.min(1, dt * 10)

      const w = glSize.w
      const h = glSize.h
      const camZ = TROPHY_HALF_DEPTH + (TROPHY_HALF_SIZE * glInFx.hostScale) / TAN_HALF_FOV
      const proj = mat4Perspective(FOV_RAD, w / h, 0.1, 20, projBuf)
      const model = mat4Model(0, floatY, -camZ, p.pitch, p.yaw, p.roll, p.popScale, modelBuf)
      renderer.beginFrame(w, h)
      renderer.drawTrophy({
        proj,
        model,
        spec: curSpec,
        artwork: p.artwork,
        pointerX: p.hoverX + Math.sin(p.yaw) * 0.72,
        pointerY: p.hoverY + Math.sin(p.pitch) * 0.65,
        time: timeSec,
        flash: p.flash,
        alpha: 1,
      })

      // Spawn projected starlight motes on celebratory entrance / trophy switch / tap
      if (p.pendingBurst && curSpec.won) {
        p.pendingBurst = false
        const pt = projectLocalPoint(0, 0.08, TROPHY_HALF_DEPTH, proj, model)
        const cx = glInFx.x + (pt.ndcX * 0.5 + 0.5) * glInFx.w
        const cy = glInFx.y + (0.5 - pt.ndcY * 0.5) * glInFx.h
        const dpr = glInFx.dpr
        const count = curSpec.tier >= 3 ? 22 : 12
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4
          const spd = (55 + Math.random() * 115) * dpr
          p.motes.push({
            x: cx + (Math.random() - 0.5) * 16 * dpr,
            y: cy + (Math.random() - 0.5) * 20 * dpr,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 28 * dpr,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.35,
            size: (1.5 + Math.random() * 2.2) * dpr,
            sparkle: i % 3 !== 2,
            phase: Math.random() * 6.28,
          })
        }
      }

      // Render additive starlight particles only while active
      const hasFx = p.motes.length > 0
      if (fxCtx && (hasFx || p.fxDirty)) {
        const fw = fxSize.w
        const fh = fxSize.h
        if (fxCanvas.width !== fw || fxCanvas.height !== fh) {
          fxCanvas.width = fw
          fxCanvas.height = fh
        }
        fxCtx.clearRect(0, 0, fw, fh)
        p.fxDirty = hasFx
        if (hasFx) {
          const metalRgb = hexToRgb(curSpec.metalColor)
          const accentRgb = hexToRgb(curSpec.accentHex)
          const dragDecay = Math.pow(0.22, dt)
          const dpr = glInFx.dpr
          fxCtx.save()
          fxCtx.globalCompositeOperation = 'lighter'
          const next: Mote[] = []
          for (const m of p.motes) {
            m.life += dt
            if (m.life >= m.maxLife) continue
            m.vx *= dragDecay
            m.vy = m.vy * dragDecay - 18 * dpr * dt
            m.x += m.vx * dt
            m.y += m.vy * dt
            const t = 1 - m.life / m.maxLife
            const a = Math.min(1, t * 1.4) * (0.72 + 0.28 * Math.sin(timeSec * 15 + m.phase))
            const sz = m.size * (0.4 + 0.6 * t)
            fxCtx.save()
            fxCtx.translate(m.x, m.y)
            fxCtx.fillStyle = m.sparkle
              ? rgbaFromRgb(metalRgb, a)
              : rgbaFromRgb(accentRgb, a * 0.85)
            fxCtx.beginPath()
            fxCtx.moveTo(0, -sz * 2.1)
            fxCtx.quadraticCurveTo(sz * 0.22, -sz * 0.22, sz * 1.7, 0)
            fxCtx.quadraticCurveTo(sz * 0.22, sz * 0.22, 0, sz * 2.1)
            fxCtx.quadraticCurveTo(-sz * 0.22, sz * 0.22, -sz * 1.7, 0)
            fxCtx.quadraticCurveTo(-sz * 0.22, -sz * 0.22, 0, -sz * 2.1)
            fxCtx.fill()
            fxCtx.restore()
            next.push(m)
          }
          p.motes = next
          fxCtx.restore()
        }
      }
    }

    scheduleNext()
    return () => {
      alive = false
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
      glCanvas?.removeEventListener('webglcontextlost', onContextLost)
      glCanvas?.removeEventListener('webglcontextrestored', onContextRestored)
      ro?.disconnect()
      releaseTrophyRenderer(slot)
    }
  }, [slot, glEpoch])

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!interactive || !webglReady || e.button !== 0 || !e.isPrimary) return
    e.stopPropagation()
    interactRef.current?.()
    drag.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startYaw: phys.current.yaw,
      startPitch: phys.current.pitch,
      moved: false,
    }
    phys.current.dragging = true
    phys.current.lastDragX = e.clientX
    phys.current.lastDragY = e.clientY
    phys.current.lastDragTs = performance.now()
    setDragging(true)
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
      phys.current.hoverX = Math.max(-1, Math.min(1, nx))
      phys.current.hoverY = Math.max(-1, Math.min(1, ny))
    }
    if (!interactive || drag.current?.id !== e.pointerId) return
    const dx = e.clientX - drag.current.startX
    const dy = e.clientY - drag.current.startY
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) drag.current.moved = true

    const now = performance.now()
    const stepDt = Math.max(0.008, (now - phys.current.lastDragTs) / 1000)
    const stepDx = e.clientX - phys.current.lastDragX
    const stepDy = e.clientY - phys.current.lastDragY
    phys.current.lastDragX = e.clientX
    phys.current.lastDragY = e.clientY
    phys.current.lastDragTs = now

    phys.current.vyaw = Math.max(-16, Math.min(16, phys.current.vyaw * 0.45 + ((stepDx * 0.017) / stepDt) * 0.55))
    phys.current.vpitch = Math.max(-6, Math.min(6, phys.current.vpitch * 0.45 + ((stepDy * 0.007) / stepDt) * 0.55))

    // Smooth 360-deg inspection (+/- 200 deg yaw, +/- 26 deg pitch)
    const maxYaw = (200 * Math.PI) / 180
    const maxPitch = (26 * Math.PI) / 180
    phys.current.targetYaw = Math.max(-maxYaw, Math.min(maxYaw, drag.current.startYaw + dx * 0.017))
    phys.current.targetPitch = Math.max(-maxPitch, Math.min(maxPitch, drag.current.startPitch + dy * 0.007))
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    const wasMoved = drag.current.moved
    drag.current = null
    phys.current.dragging = false
    setDragging(false)
    if (!wasMoved) {
      // Gentle tap shimmer & metallic flash wave
      phys.current.flash = 1.0
      phys.current.popScale = 0.96
      phys.current.vScale = 1.6
      if (specRef.current.won) phys.current.pendingBurst = true
    }
  }

  return (
    <div
      ref={hostRef}
      className={
        'trophy3d' +
        (webglReady ? ' is-webgl' : '') +
        (interactive ? ' is-interactive' : '') +
        (dragging ? ' is-dragging' : '')
      }
      data-gl={webglReady ? 'ready' : 'fallback'}
      data-tier={spec.tier}
      style={{ '--metal': spec.metalColor, '--trophy-accent': spec.accentHex } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={() => {
        if (!phys.current.dragging) {
          phys.current.hoverX = 0
          phys.current.hoverY = 0
        }
      }}
    >
      <div className="trophy3d-fallback">
        <TrophyArt item={item} won={won} large />
      </div>
      <div ref={glHostRef} className="trophy3d-gl-host" aria-hidden="true" />
      <canvas ref={fxRef} className="trophy3d-fx" aria-hidden="true" />
    </div>
  )
}
