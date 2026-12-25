import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type PointerEvent,
} from 'react'
import { TrophyArt } from './TrophyArt'
import {
  TROPHY_DEFAULT_HOST_SCALE,
  acquireTrophyRenderer,
  hexToRgb,
  projectLocalPoint,
  releaseTrophyRenderer,
  trophyIdlePose,
  trophyModelMatrix,
  trophyPhaseOffset,
  trophyProjectionMatrix,
  type TrophyPoolSlot,
  type TrophyPose,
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

const TWO_PI = Math.PI * 2
const MAX_PITCH = (36 * Math.PI) / 180
const MAX_BACKING_DIM = 1440

function rgbaFromRgb(rgb: [number, number, number], alpha: number) {
  return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha.toFixed(3)})`
}

function layoutDim(el: HTMLElement): [number, number] {
  return [el.clientWidth || el.offsetWidth || 0, el.clientHeight || el.offsetHeight || 0]
}

function shortestAngleDelta(from: number, to: number): number {
  let d = (to - from) % TWO_PI
  if (d > Math.PI) d -= TWO_PI
  if (d < -Math.PI) d += TWO_PI
  return d
}

export function Trophy3D({
  item,
  won,
  slot,
  interactive = false,
  instant = false,
  celebrate = false,
  paused = false,
  returning = false,
  returnToLive = false,
  phaseOffset,
  initialPose = null,
  poseRef,
  onInteract,
}: {
  item: TrophyArtItem
  won: boolean
  slot: TrophyPoolSlot
  interactive?: boolean
  instant?: boolean
  celebrate?: boolean
  paused?: boolean
  returning?: boolean
  returnToLive?: boolean
  phaseOffset?: number
  initialPose?: TrophyPose | null
  poseRef?: MutableRefObject<TrophyPose | null>
  onInteract?: () => void
}) {
  const spec = useMemo(() => trophyVisualSpec(item, won), [item, won])
  const effectivePhase = phaseOffset ?? trophyPhaseOffset(item.id)
  const hostRef = useRef<HTMLDivElement>(null)
  const glHostRef = useRef<HTMLDivElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const [webglReady, setWebglReady] = useState(false)
  const [glEpoch, setGlEpoch] = useState(0)
  const [dragging, setDragging] = useState(false)

  const specRef = useRef(spec)
  specRef.current = spec
  const phaseRef = useRef(effectivePhase)
  phaseRef.current = effectivePhase
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const returningRef = useRef(returning)
  returningRef.current = returning
  const returnToLiveRef = useRef(returnToLive)
  returnToLiveRef.current = returnToLive
  const poseOutRef = useRef(poseRef)
  poseOutRef.current = poseRef
  const interactRef = useRef(onInteract)
  interactRef.current = onInteract
  const wakeRef = useRef<(() => void) | null>(null)
  const startPose = initialPose

  const phys = useRef({
    yaw: startPose ? startPose.yaw : celebrate ? -0.9 : 0,
    pitch: startPose ? startPose.pitch : celebrate ? 0.06 : 0,
    roll: startPose ? startPose.roll : 0,
    floatY: startPose ? startPose.floatY : 0,
    swayAge: startPose ? 1 : 0,
    targetYaw: startPose ? startPose.yaw : 0,
    targetPitch: startPose ? startPose.pitch : 0,
    vyaw: celebrate ? 5.6 : 0,
    vpitch: 0,
    inspectHold: 0,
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

  // Trigger physical 3D museum turntable twist-pop whenever the showcased trophy changes
  useEffect(() => {
    const p = phys.current
    const key = `${spec.id}:${spec.won ? 1 : 0}`
    if (key !== prevSpecKey.current) {
      prevSpecKey.current = key
      p.inspectHold = 0
      p.vyaw = 5.8
      p.vpitch = -0.55
      p.popScale = 0.92
      p.vScale = 2.4
      p.flash = 1.0
      p.pendingBurst = spec.won
    }
  }, [spec.id, spec.won])

  // Wake or synchronously refresh Frame 0 when paused toggles off (e.g. closing AwardStage back to Focus Banner)
  useLayoutEffect(() => {
    if (!paused) {
      wakeRef.current?.()
    }
  }, [paused])

  // Cancel active drag immediately when return-to-shelf animation begins
  useEffect(() => {
    if (!returning) return
    drag.current = null
    phys.current.dragging = false
    phys.current.inspectHold = 0
    phys.current.hoverX = 0
    phys.current.hoverY = 0
    setDragging(false)
  }, [returning])

  // Persistent Pooled WebGL 60fps Render Loop — renders true 3D geometry on Frame 0 (zero texture wait)
  useLayoutEffect(() => {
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
      host.dataset.gl = 'ready'
      setWebglReady(true)
    } catch {
      host.dataset.gl = 'fallback'
      setWebglReady(false)
      return
    }

    let alive = true
    const glSize = { w: 380, h: 380 }
    const fxSize = { w: 560, h: 560 }
    const glInFx = { x: 90, y: 90, w: 380, h: 380, dpr: 1, hostScale: TROPHY_DEFAULT_HOST_SCALE }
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
        glInFx.hostScale = TROPHY_DEFAULT_HOST_SCALE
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

    const scheduleNext = () => {
      if (!alive || document.hidden || pausedRef.current || raf) return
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
      host.dataset.gl = 'fallback'
      setWebglReady(false)
    }
    const onContextRestored = () => {
      if (alive) setGlEpoch((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisibility)
    glCanvas.addEventListener('webglcontextlost', onContextLost)
    glCanvas.addEventListener('webglcontextrestored', onContextRestored)

    const drawCurrentFrame = (ts: number, advancePhysics: boolean) => {
      if (!alive || !renderer) return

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

      const dt = advancePhysics ? Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000)) : 0
      lastTs = ts
      const timeSec = ts * 0.001
      const p = phys.current
      const curSpec = specRef.current
      const phase = phaseRef.current

      if (advancePhysics) {
        if (!p.dragging && p.inspectHold <= 0 && !returningRef.current) {
          p.swayAge = Math.min(1, p.swayAge + dt / 0.65)
        }

        // Spring-pop scale & specular flash decay
        p.vScale += ((1 - p.popScale) * 185 - p.vScale * 13.5) * dt
        p.popScale += p.vScale * dt
        if (p.flash > 0.002) p.flash = Math.max(0, p.flash - dt * 2.0)
        else p.flash = 0

        if (returningRef.current) {
          // Smoothly converge back onto the exact resting shelf pose (live sway or static 0°)
          // before touchdown so handoff back to the list has zero angular jump!
          const goal = returnToLiveRef.current
            ? trophyIdlePose(timeSec, phase, 1)
            : { yaw: 0, pitch: 0, roll: 0, floatY: 0 }
          const k = 1 - Math.exp(-dt * 15)
          p.yaw += shortestAngleDelta(p.yaw, goal.yaw) * k
          p.pitch += (goal.pitch - p.pitch) * k
          p.roll += (goal.roll - p.roll) * k
          p.floatY += (goal.floatY - p.floatY) * k
          p.popScale += (1 - p.popScale) * k
          p.vyaw = 0
          p.vpitch = 0
        } else if (p.dragging) {
          p.yaw += (p.targetYaw - p.yaw) * Math.min(1, dt * 18)
          p.pitch += (p.targetPitch - p.pitch) * Math.min(1, dt * 18)
          if (ts - p.lastDragTs > 45) {
            p.vyaw *= Math.pow(0.08, dt)
            p.vpitch *= Math.pow(0.08, dt)
          }
          const targetRoll = -Math.sin(p.yaw) * 0.018
          p.roll += (targetRoll - p.roll) * Math.min(1, dt * 10)
        } else if (p.inspectHold > 0) {
          // Free-coasting weighty turntable inertia so the user can admire side/back/top angles
          p.inspectHold = Math.max(0, p.inspectHold - dt)
          p.vyaw *= Math.pow(0.16, dt)
          p.vpitch *= Math.pow(0.10, dt)
          p.yaw += p.vyaw * dt
          p.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, p.pitch + p.vpitch * dt))
          const targetRoll = -Math.sin(p.yaw) * 0.018
          p.roll += (targetRoll - p.roll) * Math.min(1, dt * 10)
        } else {
          // Continuous clock-locked gentle sculptural sway matching all won shelf trophies
          const swayBlend = p.swayAge
          const idle = trophyIdlePose(timeSec, phase, swayBlend)
          const baseRestYaw = p.hoverX * 0.34 + idle.yaw
          const restPitch = -p.hoverY * 0.18 + idle.pitch
          // Return gracefully to the nearest 2π front-facing orientation (never snaps backward past 180°)
          const restYaw = Math.round((p.yaw - baseRestYaw) / TWO_PI) * TWO_PI + baseRestYaw
          const stiffness = 24
          const damping = 6.4
          p.vyaw += ((restYaw - p.yaw) * stiffness - p.vyaw * damping) * dt
          p.vpitch += ((restPitch - p.pitch) * stiffness - p.vpitch * damping) * dt
          p.yaw += p.vyaw * dt
          p.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, p.pitch + p.vpitch * dt))
          if (Math.abs(p.yaw) > Math.PI && Math.abs(p.vyaw) < 0.03 && Math.abs(restYaw - p.yaw) < 0.03) {
            p.yaw = ((p.yaw + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI
          }
          p.floatY += (idle.floatY - p.floatY) * Math.min(1, dt * 10)
          const targetRoll = idle.roll + p.hoverX * 0.016
          p.roll += (targetRoll - p.roll) * Math.min(1, dt * 10)
        }
      }

      if (poseOutRef.current) {
        poseOutRef.current.current = {
          yaw: p.yaw,
          pitch: p.pitch,
          roll: p.roll,
          floatY: p.floatY,
        }
      }

      const w = glSize.w
      const h = glSize.h
      const proj = trophyProjectionMatrix(w / h, glInFx.hostScale, projBuf)
      const model = trophyModelMatrix(
        {
          yaw: p.yaw,
          pitch: p.pitch,
          roll: p.roll,
          scale: p.popScale,
          floatY: p.floatY,
        },
        modelBuf,
      )
      renderer.beginFrame(w, h)
      renderer.drawTrophy({
        proj,
        model,
        spec: curSpec,
        pointerX: p.hoverX + Math.sin(p.yaw) * 0.38,
        pointerY: p.hoverY + Math.sin(p.pitch) * 0.35,
        time: timeSec,
        flash: p.flash,
        alpha: 1,
      })

      // Spawn projected starlight motes on celebratory entrance / trophy switch / tap
      if (p.pendingBurst && curSpec.won) {
        p.pendingBurst = false
        const pt = projectLocalPoint(0, 0.08, 0.22, proj, model)
        const cx = glInFx.x + (pt.ndcX * 0.5 + 0.5) * glInFx.w
        const cy = glInFx.y + (0.5 - pt.ndcY * 0.5) * glInFx.h
        const dpr = glInFx.dpr
        const count = curSpec.tier >= 3 ? 22 : 12
        for (let i = 0; i < count; i++) {
          const ang = (TWO_PI * i) / count + Math.random() * 0.4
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
        if (hasFx && advancePhysics) {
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

    const render = (ts: number) => {
      raf = 0
      if (!alive || !renderer || document.hidden || pausedRef.current) return
      raf = requestAnimationFrame(render)
      drawCurrentFrame(ts, true)
    }

    wakeRef.current = () => {
      if (!alive || !renderer || pausedRef.current || document.hidden) return
      const now = performance.now()
      const live = trophyIdlePose(now * 0.001, phaseRef.current, 1)
      phys.current.yaw = live.yaw
      phys.current.pitch = live.pitch
      phys.current.roll = live.roll
      phys.current.floatY = live.floatY
      phys.current.swayAge = 1
      phys.current.vyaw = 0
      phys.current.vpitch = 0
      lastTs = now
      const [curGlW, curGlH] = layoutDim(glHost)
      if (curGlW > 1 && curGlH > 1) {
        drawCurrentFrame(now, false)
      }
      scheduleNext()
    }

    // In real browsers with layout dimensions ready, paint Frame 0 synchronously BEFORE first paint
    // so AwardStage's one-shot open flight shows the live 3D sculpture immediately with zero fade flash.
    const [initGlW, initGlH] = layoutDim(glHost)
    if (initGlW > 1 && initGlH > 1 && !pausedRef.current) {
      drawCurrentFrame(performance.now(), false)
    }

    scheduleNext()
    return () => {
      alive = false
      wakeRef.current = null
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
    phys.current.targetYaw = phys.current.yaw
    phys.current.targetPitch = phys.current.pitch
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

    phys.current.vyaw = Math.max(
      -18,
      Math.min(18, phys.current.vyaw * 0.45 + ((stepDx * 0.0175) / stepDt) * 0.55),
    )
    phys.current.vpitch = Math.max(
      -7,
      Math.min(7, phys.current.vpitch * 0.45 + ((stepDy * 0.009) / stepDt) * 0.55),
    )

    // Unrestricted continuous 360° yaw inspection + +/-36° pitch inspection for top/bottom bevels
    phys.current.targetYaw = drag.current.startYaw + dx * 0.0175
    phys.current.targetPitch = Math.max(
      -MAX_PITCH,
      Math.min(MAX_PITCH, drag.current.startPitch + dy * 0.009),
    )
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    const wasMoved = drag.current.moved
    drag.current = null
    phys.current.dragging = false
    setDragging(false)
    if (wasMoved) {
      // Hold in smooth free-turntable inspection mode for 2.2s before gently gliding back to hero front
      phys.current.inspectHold = 2.2
    } else {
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
        (instant ? ' is-instant' : '') +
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
