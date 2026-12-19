import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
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
import './pack3d.css'

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  sparkle: boolean
  tintMix: number
}

type ShockRing = {
  x: number
  y: number
  life: number
  maxLife: number
  maxRadius: number
  color: string
}

type Props = {
  spec: PackVisualSpec
  busy: boolean
  disabled: boolean
  ariaLabel: string
  switchSeq?: number
  switchDir?: -1 | 1
  onPose?: (lift: number, yaw: number, openAnim: number) => void
  onOpen: () => void
}

const TEAR_THRESHOLD_PX = 55

export function Pack3D({
  spec,
  busy,
  disabled,
  ariaLabel,
  switchSeq = 0,
  switchDir = 1,
  onPose,
  onOpen,
}: Props) {
  const glHostRef = useRef<HTMLDivElement>(null)
  const fxCanvasRef = useRef<HTMLCanvasElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [webglReady, setWebglReady] = useState(false)
  const [dragging, setDragging] = useState<'none' | 'spin' | 'tear'>('none')
  const [grabbed, setGrabbed] = useState(false)

  const specRef = useRef(spec)
  specRef.current = spec
  const busyRef = useRef(busy)
  busyRef.current = busy
  const poseRef = useRef(onPose)
  poseRef.current = onPose

  // Continuous physics state stored in ref for 60fps zero-re-render animation loop
  const phys = useRef({
    yaw: 0,
    pitch: 0,
    roll: 0,
    targetYaw: 0,
    targetPitch: 0,
    vyaw: 0,
    vpitch: 0,
    lastDragX: 0,
    lastDragY: 0,
    lastDragTs: 0,
    hoverX: 0,
    hoverY: 0,
    grabWeight: 0, // 0..1 tactile pickup lift when pressed
    popScale: 1,
    vScale: 0,
    flash: 0,
    tear: 0,
    targetTear: 0,
    tearDir: 1,
    openAnim: 0,
    openStartedAt: 0,
    mode: 'idle' as 'idle' | 'spin' | 'tear',
    particles: [] as Particle[],
    rings: [] as ShockRing[],
    artwork: getLoadedPackArtwork() as HTMLImageElement | null,
    fxDirty: false,
  })

  const drag = useRef<{
    id: number
    startX: number
    startY: number
    mode: 'spin' | 'tear'
    startYaw: number
    startPitch: number
  } | null>(null)
  const dragged = useRef(false)
  const prevSwitchSeq = useRef(switchSeq)

  // Physical 3D twist-pop & chrome flash sweep when switching packs on the persistent canvas
  useEffect(() => {
    if (switchSeq === prevSwitchSeq.current) return
    prevSwitchSeq.current = switchSeq
    const p = phys.current
    if (busyRef.current) return
    const dir = switchDir >= 0 ? 1 : -1
    p.vyaw = dir * 6.4
    p.vpitch = -0.95
    p.popScale = 0.905
    p.vScale = 2.75
    p.flash = 1.0
    p.tear = 0
    p.targetTear = 0
    p.mode = 'idle'
    // Delicate swap shimmer particles around pack rim
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10 + Math.random() * 0.4
      const spd = 45 + Math.random() * 75
      p.particles.push({
        x: 0.5 + Math.cos(ang) * 0.16,
        y: 0.5 + Math.sin(ang) * 0.2,
        vx: Math.cos(ang) * spd + dir * 28,
        vy: Math.sin(ang) * spd - 20,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.18,
        size: 1.6 + Math.random() * 2.2,
        sparkle: true,
        tintMix: 0.5,
      })
    }
  }, [switchSeq, switchDir, spec.key])

  // Trigger 100B VTubers opening cutscene (shockwave ring + horizontal slice + vt-snap-pack eruption)
  useEffect(() => {
    const p = phys.current
    if (busy) {
      p.openStartedAt = performance.now()
      p.targetTear = 1
      p.targetYaw = 0
      p.targetPitch = -0.05
      p.flash = 1.0
      const cx = 0.5
      const cy = 0.255
      // Expanding shockwave rings right at top perforation seal
      p.rings.push(
        { x: cx, y: cy, life: 0, maxLife: 0.42, maxRadius: 0.36, color: '#ffffff' },
        { x: cx, y: cy, life: -0.06, maxLife: 0.52, maxRadius: 0.46, color: specRef.current.tint },
      )
      // Dramatic celebratory diamond star & foil shard eruption
      for (let i = 0; i < 48; i++) {
        const ang = (Math.PI * 2 * i) / 48 + (Math.random() - 0.5) * 0.32
        const speed = 115 + Math.random() * 265
        p.particles.push({
          x: cx + (Math.random() - 0.5) * 0.26,
          y: cy + (Math.random() - 0.5) * 0.035,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 82,
          life: 0,
          maxLife: 0.38 + Math.random() * 0.34,
          size: 2.0 + Math.random() * 4.6,
          sparkle: i % 3 !== 2,
          tintMix: i % 2 === 0 ? 0.15 : 0.85,
        })
      }
    } else {
      p.openAnim = 0
      p.openStartedAt = 0
      p.tear = 0
      p.targetTear = 0
      p.mode = 'idle'
    }
  }, [busy])

  // Persistent Pooled WebGL & Zero-Layout-Thrash ResizeObserver 60fps Loop
  useEffect(() => {
    const glHost = glHostRef.current
    const fxCanvas = fxCanvasRef.current
    if (!glHost || !fxCanvas) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    let renderer: PackWebGLRenderer | null = null
    let glCanvas: HTMLCanvasElement | null = null
    try {
      const pooled = acquirePackRenderer('stage', 'pack3d-gl')
      renderer = pooled.renderer
      glCanvas = pooled.canvas
      glHost.replaceChildren(glCanvas)
      setWebglReady(true)
    } catch {
      setWebglReady(false)
      return
    }

    let alive = true
    if (!phys.current.artwork) {
      void loadPackArtwork().then((img) => {
        if (alive && img) {
          phys.current.artwork = img
          renderer?.syncArtwork(img)
        }
      })
    }

    // Measure canvases ONLY via ResizeObserver (zero getBoundingClientRect inside rAF!)
    const glSize = { w: 420, h: 580 }
    const fxSize = { w: 540, h: 680, cssW: 270, cssH: 340 }
    const syncSizes = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const gr = glHost.getBoundingClientRect()
      if (gr.width > 1 && gr.height > 1) {
        glSize.w = Math.max(2, Math.round(gr.width * dpr))
        glSize.h = Math.max(2, Math.round(gr.height * dpr))
      }
      const fr = fxCanvas.getBoundingClientRect()
      if (fr.width > 1 && fr.height > 1) {
        fxSize.cssW = fr.width
        fxSize.cssH = fr.height
        fxSize.w = Math.max(2, Math.round(fr.width * dpr))
        fxSize.h = Math.max(2, Math.round(fr.height * dpr))
      }
    }
    syncSizes()
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncSizes)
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
    document.addEventListener('visibilitychange', onVisibility)

    const render = (ts: number) => {
      raf = 0
      if (!alive || !renderer || document.hidden) return
      raf = requestAnimationFrame(render)
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts
      const timeSec = ts * 0.001
      const p = phys.current
      const isBusy = busyRef.current
      const isPressed = p.mode !== 'idle'

      // Pause idle float phase seamlessly when user grabs the pack (matches 100B VTubers active:animation-play-state:paused!)
      if (!isPressed && !isBusy) {
        floatPhase += dt
      }

      // Smooth grab pickup lift & switch recoil pop spring
      const targetGrab = isPressed && !isBusy ? 1 : 0
      p.grabWeight += (targetGrab - p.grabWeight) * Math.min(1, dt * 16)
      p.vScale += ((1 - p.popScale) * 210 - p.vScale * 14.5) * dt
      p.popScale += p.vScale * dt
      if (p.flash > 0.002) p.flash = Math.max(0, p.flash - dt * 2.5)
      else p.flash = 0

      // Spring-damper 3D rotation physics with live momentum preservation!
      if (p.mode === 'spin') {
        p.yaw += (p.targetYaw - p.yaw) * Math.min(1, dt * 20)
        p.pitch += (p.targetPitch - p.pitch) * Math.min(1, dt * 20)
        // Gently dampen idle velocity while holding still
        if (ts - p.lastDragTs > 45) {
          p.vyaw *= Math.pow(0.05, dt)
          p.vpitch *= Math.pow(0.05, dt)
        }
      } else {
        // Under-damped spring back to natural upright buoyant hover/idle pose
        const stiffness = 152
        const damping = 10.8
        const idleYaw =
          Math.sin((floatPhase * Math.PI * 2) / 5.4) * 0.072 +
          Math.sin((floatPhase * Math.PI * 2) / 8.7) * 0.028
        const idlePitch =
          Math.cos((floatPhase * Math.PI * 2) / 4.6) * 0.038 +
          Math.sin((floatPhase * Math.PI * 2) / 7.3) * 0.016
        const restYaw = isBusy
          ? 0
          : p.mode === 'tear'
            ? p.tearDir * p.tear * 0.16
            : p.hoverX * 0.28 + idleYaw
        const restPitch = isBusy
          ? -0.04
          : p.mode === 'tear'
            ? -0.06
            : -p.hoverY * 0.18 + idlePitch
        p.vyaw += ((restYaw - p.yaw) * stiffness - p.vyaw * damping) * dt
        p.vpitch += ((restPitch - p.pitch) * stiffness - p.vpitch * damping) * dt
        p.yaw += p.vyaw * dt
        p.pitch += p.vpitch * dt
      }

      // Smooth progressive top-seal tear (snaps back elastically on release!)
      const tearSpeed = p.targetTear > p.tear ? 22 : 16
      p.tear += (p.targetTear - p.tear) * Math.min(1, dt * tearSpeed)
      if (p.targetTear === 0 && p.tear < 0.002) p.tear = 0

      // Opening lift-and-flip progression (0..620ms, solid presence right up to card handoff)
      let alpha = 1
      if (isBusy && p.openStartedAt > 0) {
        p.openAnim = Math.min(1, (ts - p.openStartedAt) / 620)
        if (p.openAnim > 0.9) {
          alpha = Math.max(0.2, 1 - ((p.openAnim - 0.9) / 0.1) * 0.8)
        }
      }

      // 100B VTubers exact 3.4s buoyant levitation + subtle organic roll
      const floatCycle = Math.sin((floatPhase * Math.PI * 2) / 3.4)
      const idleFloat = isBusy ? 0 : floatCycle * 0.042 * (1 - p.grabWeight * 0.65)
      const targetRoll = isBusy
        ? -p.tearDir * 0.04
        : p.mode === 'tear'
          ? -p.tearDir * p.tear * 0.065
          : p.mode === 'spin'
            ? -Math.sin(p.yaw) * 0.04
            : Math.sin((floatPhase * Math.PI * 2) / 6.8) * 0.026 + p.hoverX * 0.035
      p.roll += (targetRoll - p.roll) * Math.min(1, dt * 12)

      // Drive live elliptical floor shadow on pedestal in exact lockstep with 3D pouch!
      poseRef.current?.(floatCycle, p.yaw, p.openAnim)

      // Spawn glowing cyan-gold sparks along tear point while actively ripping top crimp
      if (p.mode === 'tear' && p.tear > 0.06 && Math.random() < 0.82) {
        const seamX = p.tearDir >= 0 ? 0.31 + p.tear * 0.38 : 0.69 - p.tear * 0.38
        p.particles.push({
          x: seamX + (Math.random() - 0.5) * 0.035,
          y: 0.255 + (Math.random() - 0.5) * 0.02,
          vx: (Math.random() - 0.5) * 105 + p.tearDir * 55,
          vy: -52 - Math.random() * 125,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.24,
          size: 1.8 + Math.random() * 3.4,
          sparkle: true,
          tintMix: Math.random() < 0.5 ? 0.1 : 0.75,
        })
      }

      // Draw 3D WebGL Foil Pouch (zero per-frame typed-array allocations!)
      const w = glSize.w
      const h = glSize.h
      const proj = mat4Perspective((34 * Math.PI) / 180, w / h, 0.1, 20, projBuf)
      const zPos = -3.55 + p.grabWeight * 0.16
      const scale = p.popScale * (1 + p.grabWeight * 0.022)
      const model = mat4Model(0, idleFloat, zPos, p.pitch, p.yaw, p.roll, scale, modelBuf)
      renderer.beginFrame(w, h)
      renderer.drawPack({
        proj,
        model,
        spec: specRef.current,
        artwork: p.artwork,
        pointerX: p.hoverX + Math.sin(p.yaw) * 0.72,
        pointerY: p.hoverY + Math.sin(p.pitch) * 0.68,
        time: timeSec,
        tear: p.tear,
        tearDir: p.tearDir,
        openAnim: p.openAnim,
        flash: p.flash,
        alpha,
      })

      // Idle-skip 2D FX canvas completely when no tear/cutscene/particles/rings are active!
      const hasFx =
        p.tear > 0.005 || p.openAnim > 0 || p.particles.length > 0 || p.rings.length > 0
      if (fxCtx && (hasFx || p.fxDirty)) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const fw = fxSize.w
        const fh = fxSize.h
        if (fxCanvas.width !== fw || fxCanvas.height !== fh) {
          fxCanvas.width = fw
          fxCanvas.height = fh
        }
        fxCtx.clearRect(0, 0, fw, fh)
        p.fxDirty = hasFx

        if (hasFx) {
          const sx = fw * 0.5
          const sy = fh * 0.255

          // 1) Expanding shockwave rings on open trigger
          for (let i = p.rings.length - 1; i >= 0; i--) {
            const ring = p.rings[i]
            ring.life += dt
            if (ring.life >= ring.maxLife) {
              p.rings.splice(i, 1)
              continue
            }
            if (ring.life < 0) continue
            const progress = ring.life / ring.maxLife
            const eased = 1 - Math.pow(1 - progress, 3)
            const rad = fw * (0.04 + ring.maxRadius * eased)
            fxCtx.save()
            fxCtx.globalAlpha = Math.max(0, (1 - progress) * 0.85)
            fxCtx.strokeStyle = ring.color
            fxCtx.lineWidth = (3.5 - 2.5 * progress) * dpr
            fxCtx.beginPath()
            fxCtx.arc(ring.x * fw, ring.y * fh, rad, 0, Math.PI * 2)
            fxCtx.stroke()
            fxCtx.restore()
          }

          // 2) Horizontal energy tear slit + upward volumetric god-rays
          const flare = Math.max(
            p.tear,
            p.openAnim > 0 ? Math.sin(Math.min(1, p.openAnim * 1.15) * Math.PI) * 1.65 : 0,
          )
          if (flare > 0.03) {
            // Core luminous halo
            const radius = fw * (0.14 + flare * 0.29)
            const g = fxCtx.createRadialGradient(sx, sy, 2, sx, sy, radius)
            g.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.98, flare * 0.86)})`)
            g.addColorStop(0.28, `${specRef.current.tint}bb`)
            g.addColorStop(1, 'rgba(255,255,255,0)')
            fxCtx.fillStyle = g
            fxCtx.beginPath()
            fxCtx.arc(sx, sy, radius, 0, Math.PI * 2)
            fxCtx.fill()

            // Crisp cyan-white jagged light slice across perforation
            const slitHalf = fw * (0.12 + Math.min(1, flare) * 0.16)
            const sg = fxCtx.createLinearGradient(sx - slitHalf, sy, sx + slitHalf, sy)
            sg.addColorStop(0, 'rgba(255,255,255,0)')
            sg.addColorStop(0.25, '#a8f8ff')
            sg.addColorStop(0.5, '#ffffff')
            sg.addColorStop(0.75, '#a8f8ff')
            sg.addColorStop(1, 'rgba(255,255,255,0)')
            fxCtx.save()
            fxCtx.globalAlpha = Math.min(1, flare * 0.95)
            fxCtx.strokeStyle = sg
            fxCtx.lineWidth = (2.2 + flare * 2.6) * dpr
            fxCtx.beginPath()
            fxCtx.moveTo(sx - slitHalf, sy)
            fxCtx.lineTo(sx + slitHalf, sy)
            fxCtx.stroke()
            fxCtx.restore()

            // Upward volumetric light rays erupting from torn foil mouth
            fxCtx.save()
            fxCtx.translate(sx, sy)
            const rayCount = p.openAnim > 0 ? 16 : 8
            for (let i = 0; i < rayCount; i++) {
              const ang =
                -Math.PI + (Math.PI * (i + 0.5)) / rayCount + Math.sin(timeSec * 3.4 + i) * 0.07
              const len = fw * (0.15 + flare * 0.27) * (0.68 + 0.32 * Math.sin(i * 2.4))
              const rg = fxCtx.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len)
              rg.addColorStop(0, `rgba(255,255,255,${Math.min(0.9, flare * 0.72)})`)
              rg.addColorStop(0.52, `${specRef.current.tint}77`)
              rg.addColorStop(1, 'rgba(255,255,255,0)')
              fxCtx.strokeStyle = rg
              fxCtx.lineWidth = (2.2 + flare * 3.1) * dpr
              fxCtx.lineCap = 'round'
              fxCtx.beginPath()
              fxCtx.moveTo(0, 0)
              fxCtx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len)
              fxCtx.stroke()
            }
            fxCtx.restore()
          }

          // 3) Diamond star sparkles & foil embers
          const nextParticles: Particle[] = []
          for (const pt of p.particles) {
            pt.life += dt
            if (pt.life >= pt.maxLife) continue
            pt.x += (pt.vx * dt) / Math.max(120, fxSize.cssW)
            pt.y += (pt.vy * dt) / Math.max(120, fxSize.cssH)
            pt.vy += 175 * dt
            const t = 1 - pt.life / pt.maxLife
            const px = pt.x * fw
            const py = pt.y * fh
            const sz = pt.size * dpr * (0.4 + 0.6 * t)

            fxCtx.save()
            fxCtx.globalAlpha = Math.min(1, t * 1.4)
            fxCtx.fillStyle = pt.tintMix < 0.4 ? '#ffffff' : specRef.current.tint
            if (pt.sparkle) {
              fxCtx.translate(px, py)
              fxCtx.beginPath()
              fxCtx.moveTo(0, -sz * 2.2)
              fxCtx.quadraticCurveTo(sz * 0.24, -sz * 0.24, sz * 1.85, 0)
              fxCtx.quadraticCurveTo(sz * 0.24, sz * 0.24, 0, sz * 2.2)
              fxCtx.quadraticCurveTo(-sz * 0.24, sz * 0.24, -sz * 1.85, 0)
              fxCtx.quadraticCurveTo(-sz * 0.24, -sz * 0.24, 0, -sz * 2.2)
              fxCtx.fill()
            } else {
              fxCtx.beginPath()
              fxCtx.arc(px, py, sz, 0, Math.PI * 2)
              fxCtx.fill()
            }
            fxCtx.restore()
            nextParticles.push(pt)
          }
          p.particles = nextParticles
        }
      }
    }

    scheduleNext()
    return () => {
      alive = false
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
      ro?.disconnect()
      releasePackRenderer('stage')
    }
  }, [])

  function handlePointerDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || !e.isPrimary || busy || disabled) return
    const rect = e.currentTarget.getBoundingClientRect()
    const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0
    // Top 34% (or jsdom fallback where height === 0) activates progressive foil top-seal tear; body drag activates 3D momentum spin!
    const mode: 'tear' | 'spin' = !webglReady || relY <= 0.34 ? 'tear' : 'spin'
    drag.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      mode,
      startYaw: phys.current.yaw,
      startPitch: phys.current.pitch,
    }
    dragged.current = false
    phys.current.mode = mode
    phys.current.lastDragX = e.clientX
    phys.current.lastDragY = e.clientY
    phys.current.lastDragTs = performance.now()
    setDragging(mode)
    setGrabbed(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1
      phys.current.hoverX = Math.max(-1, Math.min(1, nx))
      phys.current.hoverY = Math.max(-1, Math.min(1, ny))
    }

    if (drag.current?.id === e.pointerId) {
      const dx = e.clientX - drag.current.startX
      const dy = e.clientY - drag.current.startY
      if (Math.abs(dx) > 7 || Math.abs(dy) > 7) dragged.current = true

      if (drag.current.mode === 'tear') {
        const threshold =
          rect.width > 0 ? Math.max(TEAR_THRESHOLD_PX, rect.width * 0.34) : TEAR_THRESHOLD_PX
        const amount = Math.abs(dx) > Math.abs(dy) ? Math.min(1, Math.abs(dx) / threshold) : 0
        phys.current.targetTear = amount
        phys.current.tearDir = dx < 0 ? -1 : 1
        e.currentTarget.style.setProperty('--pull', String(amount))
        e.currentTarget.style.setProperty('--side', dx < 0 ? '-1' : '1')
        if (amount >= 1) {
          drag.current = null
          setDragging('none')
          setGrabbed(false)
          onOpen()
        }
      } else {
        // Track instantaneous angular velocity so releasing carries genuine inertial spin!
        const now = performance.now()
        const stepDt = Math.max(0.008, (now - phys.current.lastDragTs) / 1000)
        const stepDx = e.clientX - phys.current.lastDragX
        const stepDy = e.clientY - phys.current.lastDragY
        phys.current.lastDragX = e.clientX
        phys.current.lastDragY = e.clientY
        phys.current.lastDragTs = now

        const rawVyaw = (stepDx * 0.0155) / stepDt
        const rawVpitch = (stepDy * 0.0065) / stepDt
        phys.current.vyaw = Math.max(-16, Math.min(16, phys.current.vyaw * 0.45 + rawVyaw * 0.55))
        phys.current.vpitch = Math.max(-7, Math.min(7, phys.current.vpitch * 0.45 + rawVpitch * 0.55))

        const maxYaw = (178 * Math.PI) / 180
        const maxPitch = (28 * Math.PI) / 180
        phys.current.targetYaw = Math.max(-maxYaw, Math.min(maxYaw, drag.current.startYaw + dx * 0.0155))
        phys.current.targetPitch = Math.max(-maxPitch, Math.min(maxPitch, drag.current.startPitch + dy * 0.0065))
      }
      return
    }

    // CSS fallback tilt when WebGL is inactive
    if (!webglReady && e.pointerType === 'mouse' && rect.width > 0 && rect.height > 0) {
      const x = (e.clientX - rect.x) / rect.width
      const y = (e.clientY - rect.y) / rect.height
      e.currentTarget.style.setProperty('--rx', 5 - y * 10 + 'deg')
      e.currentTarget.style.setProperty('--ry', x * 14 - 7 + 'deg')
    }
  }

  function finishDrag(e: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const active = drag.current
    if (!active || active.id !== e.pointerId) return
    const dx = Math.abs(e.clientX - active.startX)
    const dy = Math.abs(e.clientY - active.startY)
    drag.current = null
    setDragging('none')
    setGrabbed(false)
    phys.current.mode = 'idle'
    e.currentTarget.style.removeProperty('--pull')
    e.currentTarget.style.removeProperty('--side')

    if (cancelled) {
      dragged.current = true
      phys.current.targetTear = 0
      return
    }

    if (dx > 7 || dy > 7) dragged.current = true
    if (active.mode === 'tear') {
      const rect = e.currentTarget.getBoundingClientRect()
      const threshold =
        rect.width > 0 ? Math.max(TEAR_THRESHOLD_PX, rect.width * 0.34) : TEAR_THRESHOLD_PX
      if (dx >= threshold && dx > dy) {
        onOpen()
      } else {
        phys.current.targetTear = 0
      }
    }
  }

  return (
    <button
      ref={btnRef}
      data-gl={webglReady ? 'ready' : 'fallback'}
      data-grabbed={grabbed ? 'true' : undefined}
      className={
        'foil pack3d-btn' +
        (webglReady ? ' is-webgl' : '') +
        (dragging !== 'none' ? ' is-dragging-' + dragging : '') +
        (busy ? ' tear' : '')
      }
      disabled={busy || disabled}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (!e.detail || !dragged.current) onOpen()
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={(e) => {
        phys.current.hoverX = 0
        phys.current.hoverY = 0
        e.currentTarget.style.removeProperty('--rx')
        e.currentTarget.style.removeProperty('--ry')
      }}
      onPointerCancel={(e) => finishDrag(e, true)}
      onLostPointerCapture={(e) => finishDrag(e, true)}
      onPointerUp={(e) => finishDrag(e, false)}
    >
      <div ref={glHostRef} className="pack3d-gl-host" aria-hidden="true" />
      <canvas ref={fxCanvasRef} className="pack3d-fx" aria-hidden="true" />
      {!webglReady && (
        <span className="wrapper">
          <span className="foil-body">
            <img src="./pack.webp" alt="" draggable="false" />
          </span>
          <span className="seal">
            <img src="./pack.webp" alt="" draggable="false" />
          </span>
          <i className="foil-light" />
          <i className="seam" aria-hidden="true" />
        </span>
      )}
      {webglReady && !busy && !disabled && (
        <span
          className="pack3d-seal-cue"
          aria-hidden="true"
          style={{ '--tint': spec.tint } as CSSProperties}
        />
      )}
    </button>
  )
}
