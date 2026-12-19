import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  loadPackArtwork,
  mat4Model,
  mat4Perspective,
  PackWebGLRenderer,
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
}

type Props = {
  spec: PackVisualSpec
  busy: boolean
  disabled: boolean
  ariaLabel: string
  onOpen: () => void
}

const TEAR_THRESHOLD_PX = 55

export function Pack3D({ spec, busy, disabled, ariaLabel, onOpen }: Props) {
  const glCanvasRef = useRef<HTMLCanvasElement>(null)
  const fxCanvasRef = useRef<HTMLCanvasElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [webglReady, setWebglReady] = useState(false)
  const [dragging, setDragging] = useState<'none' | 'spin' | 'tear'>('none')

  const specRef = useRef(spec)
  specRef.current = spec
  const busyRef = useRef(busy)
  busyRef.current = busy

  // Continuous physics state stored in ref for 60fps zero-re-render animation loop
  const phys = useRef({
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    vyaw: 0,
    vpitch: 0,
    hoverX: 0,
    hoverY: 0,
    tear: 0,
    targetTear: 0,
    tearDir: 1,
    openAnim: 0,
    openStartedAt: 0,
    mode: 'idle' as 'idle' | 'spin' | 'tear',
    particles: [] as Particle[],
    artwork: null as HTMLImageElement | null,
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

  // Trigger open launch animation & radial burst when `busy` flips true
  useEffect(() => {
    const p = phys.current
    if (busy) {
      p.openStartedAt = performance.now()
      p.targetTear = 1
      p.targetYaw = 0
      p.targetPitch = -0.06
      // Spawn dramatic celebratory foil burst particles from the top tear seam
      const cx = 0.5
      const cy = 0.27
      for (let i = 0; i < 42; i++) {
        const ang = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.35
        const speed = 110 + Math.random() * 240
        p.particles.push({
          x: cx + (Math.random() - 0.5) * 0.28,
          y: cy + (Math.random() - 0.5) * 0.04,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 65,
          life: 0,
          maxLife: 0.38 + Math.random() * 0.36,
          size: 2 + Math.random() * 4.5,
          sparkle: i % 2 === 0,
        })
      }
    } else {
      p.openAnim = 0
      p.openStartedAt = 0
      p.tear = 0
      p.targetTear = 0
      p.mode = 'idle'
    }
  }, [busy, spec.key])

  // WebGL & 2D Particle Loop
  useEffect(() => {
    const glCanvas = glCanvasRef.current
    const fxCanvas = fxCanvasRef.current
    if (!glCanvas || !fxCanvas) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    let renderer: PackWebGLRenderer | null = null
    try {
      renderer = new PackWebGLRenderer(glCanvas)
      setWebglReady(true)
    } catch {
      setWebglReady(false)
      return
    }

    let alive = true
    void loadPackArtwork().then((img) => {
      if (alive) phys.current.artwork = img
    })

    const fxCtx = fxCanvas.getContext('2d')
    let raf = 0
    let lastTs = performance.now()

    const render = (ts: number) => {
      if (!alive || !renderer) return
      raf = requestAnimationFrame(render)
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts
      const timeSec = ts * 0.001
      const p = phys.current

      // Resize canvases crisply to devicePixelRatio
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = glCanvas.getBoundingClientRect()
      const w = Math.max(2, Math.round(rect.width * dpr))
      const h = Math.max(2, Math.round(rect.height * dpr))

      // Spring-damper physics for rotation (feels weighty & crisp like 100B VTubers!)
      if (p.mode === 'spin') {
        // Track user's finger directly with responsive smoothing
        p.yaw += (p.targetYaw - p.yaw) * Math.min(1, dt * 18)
        p.pitch += (p.targetPitch - p.pitch) * Math.min(1, dt * 18)
        p.vyaw = 0
        p.vpitch = 0
      } else {
        // Under-damped spring back to gentle hover/idle pose
        const stiffness = 130
        const damping = 14
        const restYaw = p.mode === 'tear' ? p.tearDir * p.tear * 0.14 : p.hoverX * 0.24 + Math.sin(timeSec * 1.15) * 0.085
        const restPitch = p.mode === 'tear' ? -0.05 : -p.hoverY * 0.16 + Math.cos(timeSec * 0.92) * 0.045
        p.vyaw += ((restYaw - p.yaw) * stiffness - p.vyaw * damping) * dt
        p.vpitch += ((restPitch - p.pitch) * stiffness - p.vpitch * damping) * dt
        p.yaw += p.vyaw * dt
        p.pitch += p.vpitch * dt
      }

      // Smooth tear progress
      p.tear += (p.targetTear - p.tear) * Math.min(1, dt * 20)

      // Open launch progression
      let alpha = 1
      if (busyRef.current && p.openStartedAt > 0) {
        p.openAnim = Math.min(1, (ts - p.openStartedAt) / 560)
        if (p.openAnim > 0.65) {
          alpha = Math.max(0, 1 - (p.openAnim - 0.65) / 0.35)
        }
      }

      // Gentle 3.4s idle floating bob + subtle tilt roll
      const idleFloat = p.mode === 'idle' && !busyRef.current ? Math.sin((timeSec * Math.PI * 2) / 3.4) * 0.035 : 0
      const roll = p.mode === 'idle' ? 0.06 + Math.sin(timeSec * 0.85) * 0.025 : p.mode === 'tear' ? -p.tearDir * p.tear * 0.05 : 0.02

      // Spawn glowing sparks along tear seam while actively tearing
      if (p.mode === 'tear' && p.tear > 0.08 && Math.random() < 0.75) {
        const seamX = p.tearDir >= 0 ? 0.32 + p.tear * 0.36 : 0.68 - p.tear * 0.36
        p.particles.push({
          x: seamX + (Math.random() - 0.5) * 0.04,
          y: 0.28 + (Math.random() - 0.5) * 0.02,
          vx: (Math.random() - 0.5) * 90 + p.tearDir * 45,
          vy: -40 - Math.random() * 110,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.24,
          size: 1.8 + Math.random() * 3.2,
          sparkle: true,
        })
      }

      // Draw 3D Foil Pack
      const proj = mat4Perspective((34 * Math.PI) / 180, w / h, 0.1, 20)
      const model = mat4Model(0, idleFloat, -3.55, p.pitch, p.yaw, roll, 1.0)
      renderer.beginFrame(w, h)
      renderer.drawPack({
        proj,
        model,
        spec: specRef.current,
        artwork: p.artwork,
        pointerX: p.hoverX + Math.sin(p.yaw) * 0.65,
        pointerY: p.hoverY + Math.sin(p.pitch) * 0.65,
        time: timeSec,
        tear: p.tear,
        tearDir: p.tearDir,
        openAnim: p.openAnim,
        alpha,
      })

      // Draw 2D Light Rays & Sparkle Particles Canvas
      if (fxCtx) {
        const fxRect = fxCanvas.getBoundingClientRect()
        const fw = Math.max(2, Math.round(fxRect.width * dpr))
        const fh = Math.max(2, Math.round(fxRect.height * dpr))
        if (fxCanvas.width !== fw || fxCanvas.height !== fh) {
          fxCanvas.width = fw
          fxCanvas.height = fh
        }
        fxCtx.clearRect(0, 0, fw, fh)

        // Glowing tear-seam light flare
        const flare = Math.max(p.tear, p.openAnim > 0 ? Math.sin(p.openAnim * Math.PI) * 1.45 : 0)
        if (flare > 0.04) {
          const sx = fw * 0.5
          const sy = fh * 0.27
          const radius = fw * (0.14 + flare * 0.28)
          const g = fxCtx.createRadialGradient(sx, sy, 2, sx, sy, radius)
          g.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.95, flare * 0.82)})`)
          g.addColorStop(0.32, `${specRef.current.tint}99`)
          g.addColorStop(1, 'rgba(255,255,255,0)')
          fxCtx.fillStyle = g
          fxCtx.beginPath()
          fxCtx.arc(sx, sy, radius, 0, Math.PI * 2)
          fxCtx.fill()

          // Volumetric light rays shooting out of opening tear seam
          fxCtx.save()
          fxCtx.translate(sx, sy)
          const rayCount = p.openAnim > 0 ? 14 : 7
          for (let i = 0; i < rayCount; i++) {
            const ang = -Math.PI + (Math.PI * (i + 0.5)) / rayCount + Math.sin(timeSec * 3 + i) * 0.08
            const len = fw * (0.14 + flare * 0.24) * (0.7 + 0.3 * Math.sin(i * 2.3))
            const rg = fxCtx.createLinearGradient(0, 0, Math.cos(ang) * len, Math.sin(ang) * len)
            rg.addColorStop(0, `rgba(255,255,255,${Math.min(0.85, flare * 0.7)})`)
            rg.addColorStop(0.55, `${specRef.current.tint}66`)
            rg.addColorStop(1, 'rgba(255,255,255,0)')
            fxCtx.strokeStyle = rg
            fxCtx.lineWidth = (2 + flare * 3) * dpr
            fxCtx.lineCap = 'round'
            fxCtx.beginPath()
            fxCtx.moveTo(0, 0)
            fxCtx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len)
            fxCtx.stroke()
          }
          fxCtx.restore()
        }

        // Update & render sparkle particles
        const nextParticles: Particle[] = []
        for (const pt of p.particles) {
          pt.life += dt
          if (pt.life >= pt.maxLife) continue
          pt.x += (pt.vx * dt) / Math.max(120, fxRect.width)
          pt.y += (pt.vy * dt) / Math.max(120, fxRect.height)
          pt.vy += 180 * dt // soft gravity
          const t = 1 - pt.life / pt.maxLife
          const px = pt.x * fw
          const py = pt.y * fh
          const sz = pt.size * dpr * (0.4 + 0.6 * t)

          fxCtx.save()
          fxCtx.globalAlpha = Math.min(1, t * 1.4)
          fxCtx.fillStyle = pt.sparkle ? '#ffffff' : specRef.current.tint
          if (pt.sparkle) {
            // 4-point diamond star glint
            fxCtx.translate(px, py)
            fxCtx.beginPath()
            fxCtx.moveTo(0, -sz * 2.1)
            fxCtx.quadraticCurveTo(sz * 0.25, -sz * 0.25, sz * 1.8, 0)
            fxCtx.quadraticCurveTo(sz * 0.25, sz * 0.25, 0, sz * 2.1)
            fxCtx.quadraticCurveTo(-sz * 0.25, sz * 0.25, -sz * 1.8, 0)
            fxCtx.quadraticCurveTo(-sz * 0.25, -sz * 0.25, 0, -sz * 2.1)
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

    raf = requestAnimationFrame(render)
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      renderer?.dispose()
    }
  }, [])

  function handlePointerDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || !e.isPrimary || busy || disabled) return
    const rect = e.currentTarget.getBoundingClientRect()
    const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0
    // Top 34% (or jsdom fallback where height === 0) activates direct foil top-seal tear; body drag activates 3D spin inspect!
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
    setDragging(mode)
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
        const threshold = rect.width > 0 ? Math.max(TEAR_THRESHOLD_PX, rect.width * 0.34) : TEAR_THRESHOLD_PX
        const amount = Math.abs(dx) > Math.abs(dy) ? Math.min(1, Math.abs(dx) / threshold) : 0
        phys.current.targetTear = amount
        phys.current.tearDir = dx < 0 ? -1 : 1
        e.currentTarget.style.setProperty('--pull', String(amount))
        e.currentTarget.style.setProperty('--side', dx < 0 ? '-1' : '1')
        if (amount >= 1) {
          drag.current = null
          setDragging('none')
          onOpen()
        }
      } else {
        // 3D free spin around Y-axis (±172 deg) + pitch (±26 deg)
        const maxYaw = (172 * Math.PI) / 180
        const maxPitch = (26 * Math.PI) / 180
        phys.current.targetYaw = Math.max(-maxYaw, Math.min(maxYaw, drag.current.startYaw + dx * 0.0145))
        phys.current.targetPitch = Math.max(-maxPitch, Math.min(maxPitch, drag.current.startPitch + dy * 0.006))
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
      const threshold = rect.width > 0 ? Math.max(TEAR_THRESHOLD_PX, rect.width * 0.34) : TEAR_THRESHOLD_PX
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
      <canvas ref={glCanvasRef} className="pack3d-gl" aria-hidden="true" />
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
        <span className="pack3d-seal-cue" aria-hidden="true" style={{ '--tint': spec.tint } as CSSProperties} />
      )}
    </button>
  )
}
