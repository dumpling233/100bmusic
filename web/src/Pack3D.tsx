import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  PACK_SEAM_Y,
  acquirePackRenderer,
  computeOpenBodyPose,
  getLoadedPackArtwork,
  hexToRgb,
  loadPackArtwork,
  mat4Model,
  mat4Perspective,
  projectLocalPoint,
  releasePackRenderer,
  type PackWebGLRenderer,
  type PackVisualSpec,
} from './packMesh3d'
import './pack3d.css'

type Particle = {
  x: number // FX canvas physical pixels
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  sparkle: boolean
  tintMix: number
  phase: number
}

type OrbitHalo = {
  life: number
  maxLife: number
  maxRx: number // fraction of glHost width
  tilt: number
  white: boolean
}

function rgbaFromRgb(rgb: [number, number, number], alpha: number) {
  return `rgba(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}, ${alpha.toFixed(3)})`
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
  const [glEpoch, setGlEpoch] = useState(0)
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
    hovering: false,
    hoverWeight: 0,
    grabWeight: 0, // 0..1 tactile pickup lift when pressed
    currentY: 0, // live floating Y preserved smoothly into opening lift
    openStartY: 0,
    popScale: 1,
    vScale: 0,
    flash: 0,
    tear: 0,
    targetTear: 0,
    tearDir: 1,
    openAnim: 0,
    openStartedAt: 0,
    pendingOpenBurst: false,
    pendingSwapBurst: 0 as -1 | 0 | 1,
    mode: 'idle' as 'idle' | 'spin' | 'tear',
    particles: [] as Particle[],
    halos: [] as OrbitHalo[],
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
    p.pendingSwapBurst = dir
  }, [switchSeq, switchDir, spec.key])

  // Trigger opening choreography locked to live 3D projected coordinates (spawned inside rAF after projection)
  useEffect(() => {
    const p = phys.current
    if (busy) {
      p.openStartedAt = performance.now()
      p.openStartY = p.currentY
      p.targetTear = 1
      p.targetYaw = 0
      p.targetPitch = -0.04
      p.flash = 0.85
      p.pendingOpenBurst = true
    } else {
      p.openAnim = 0
      p.openStartedAt = 0
      p.pendingOpenBurst = false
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
    const fxSize = { w: 1080, h: 1200 }
    const glInFx = { x: 330, y: 310, w: 420, h: 580, dpr: 1 }
    const syncSizes = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      glInFx.dpr = dpr
      const gr = glHost.getBoundingClientRect()
      if (gr.width > 1 && gr.height > 1) {
        glSize.w = Math.max(2, Math.round(gr.width * dpr))
        glSize.h = Math.max(2, Math.round(gr.height * dpr))
      }
      const fr = fxCanvas.getBoundingClientRect()
      if (fr.width > 1 && fr.height > 1) {
        fxSize.w = Math.max(2, Math.round(fr.width * dpr))
        fxSize.h = Math.max(2, Math.round(fr.height * dpr))
      }
      if (gr.width > 1 && gr.height > 1 && fr.width > 1 && fr.height > 1) {
        glInFx.x = (gr.left - fr.left) * dpr
        glInFx.y = (gr.top - fr.top) * dpr
        glInFx.w = gr.width * dpr
        glInFx.h = gr.height * dpr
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
    const onContextLost = (e: Event) => {
      e.preventDefault()
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      setWebglReady(false)
    }
    const onContextRestored = () => {
      if (!alive) return
      // 上下文恢复后递增 glEpoch 重新向单例池申请并编译全新的着色器/纹理资源，杜绝复用已失效的 GL 句柄
      setGlEpoch((n) => n + 1)
    }
    document.addEventListener('visibilitychange', onVisibility)
    glCanvas.addEventListener('webglcontextlost', onContextLost)
    glCanvas.addEventListener('webglcontextrestored', onContextRestored)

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

      // Smooth grab pickup lift, 3D seam hover cue & switch recoil pop spring
      const targetGrab = isPressed && !isBusy ? 1 : 0
      p.grabWeight += (targetGrab - p.grabWeight) * Math.min(1, dt * 16)
      const targetHover = !isBusy && (p.hovering || p.mode === 'tear') ? 1 : 0
      p.hoverWeight += (targetHover - p.hoverWeight) * Math.min(1, dt * 10)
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

      // 3.4s buoyant levitation carried smoothly into opening lift (zero vertical jump on click!)
      const floatCycle = Math.sin((floatPhase * Math.PI * 2) / 3.4)
      if (isBusy) {
        const blend = p.openAnim * p.openAnim * (3 - 2 * p.openAnim)
        p.currentY = p.openStartY * (1 - blend)
      } else {
        const targetY = floatCycle * 0.042 * (1 - p.grabWeight * 0.65)
        p.currentY += (targetY - p.currentY) * Math.min(1, dt * 18)
      }
      const targetRoll = isBusy
        ? -p.tearDir * 0.035
        : p.mode === 'tear'
          ? -p.tearDir * p.tear * 0.065
          : p.mode === 'spin'
            ? -Math.sin(p.yaw) * 0.04
            : Math.sin((floatPhase * Math.PI * 2) / 6.8) * 0.026 + p.hoverX * 0.035
      p.roll += (targetRoll - p.roll) * Math.min(1, dt * 12)

      // Drive live elliptical floor shadow on pedestal in exact lockstep with 3D pouch!
      poseRef.current?.(floatCycle, p.yaw, p.openAnim)

      // Draw 3D WebGL Foil Pouch (zero per-frame typed-array allocations!)
      const w = glSize.w
      const h = glSize.h
      const proj = mat4Perspective((34 * Math.PI) / 180, w / h, 0.1, 20, projBuf)
      const zPos = -3.55 + p.grabWeight * 0.16
      const scale = p.popScale * (1 + p.grabWeight * 0.022)
      const model = mat4Model(0, p.currentY, zPos, p.pitch, p.yaw, p.roll, scale, modelBuf)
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
        hover: p.hoverWeight,
        alpha,
      })

      // Project exact 3D points (floating/tilting top seam & rising body center) into FX canvas pixels!
      const projectFx = (lx: number, ly: number, lz: number) => {
        const pt = projectLocalPoint(lx, ly, lz, proj, model)
        return {
          x: glInFx.x + (pt.ndcX * 0.5 + 0.5) * glInFx.w,
          y: glInFx.y + (0.5 - pt.ndcY * 0.5) * glInFx.h,
        }
      }
      const dpr = glInFx.dpr
      const bodyPose = computeOpenBodyPose(p.openAnim, p.tearDir)
      const cosFlip = Math.cos(bodyPose.yawFlip)
      const halfSpanX = 0.45 * Math.max(0.18, Math.abs(cosFlip))
      const seamLeft = projectFx(-halfSpanX, PACK_SEAM_Y + bodyPose.liftY, 0.03 + bodyPose.liftZ)
      const seamRight = projectFx(halfSpanX, PACK_SEAM_Y + bodyPose.liftY, 0.03 + bodyPose.liftZ)
      const seamMid = projectFx(0, PACK_SEAM_Y + bodyPose.liftY, 0.03 + bodyPose.liftZ)
      const bodyCenter = projectFx(0, bodyPose.liftY, 0.04 + bodyPose.liftZ)

      // Deferred pack-switch shimmer motes anchored to live 3D body center
      if (p.pendingSwapBurst !== 0) {
        const dir = p.pendingSwapBurst
        p.pendingSwapBurst = 0
        const rx = glInFx.w * 0.17
        const ry = glInFx.h * 0.22
        for (let i = 0; i < 9; i++) {
          const ang = (Math.PI * 2 * i) / 9 + Math.random() * 0.45
          const spd = (55 + Math.random() * 65) * dpr
          p.particles.push({
            x: bodyCenter.x + Math.cos(ang) * rx,
            y: bodyCenter.y + Math.sin(ang) * ry,
            vx: Math.cos(ang) * spd + dir * 32 * dpr,
            vy: Math.sin(ang) * spd - 24 * dpr,
            life: 0,
            maxLife: 0.3 + Math.random() * 0.18,
            size: (1.4 + Math.random() * 1.8) * dpr,
            sparkle: true,
            tintMix: 0.5,
            phase: Math.random() * 6.28,
          })
        }
      }

      // Deferred opening burst anchored to live projected 3D seam & rising body!
      if (p.pendingOpenBurst) {
        p.pendingOpenBurst = false
        p.halos.push(
          { life: 0, maxLife: 0.48, maxRx: 0.52, tilt: p.roll - 0.14, white: true },
          { life: -0.07, maxLife: 0.56, maxRx: 0.62, tilt: p.roll + 0.1, white: false },
        )
        for (let i = 0; i < 34; i++) {
          const u = Math.random()
          const sx0 = seamLeft.x + (seamRight.x - seamLeft.x) * u
          const sy0 = seamLeft.y + (seamRight.y - seamLeft.y) * u
          const spread = (u - 0.5) * 2.1 + (Math.random() - 0.5) * 0.65
          const speed = (110 + Math.random() * 210) * dpr
          p.particles.push({
            x: sx0,
            y: sy0 + (Math.random() - 0.5) * 6 * dpr,
            vx: spread * speed * 0.72,
            vy: -Math.abs(Math.cos(spread * 0.55)) * speed - 35 * dpr,
            life: 0,
            maxLife: 0.38 + Math.random() * 0.3,
            size: (1.3 + Math.random() * 2.4) * dpr,
            sparkle: i % 3 !== 2,
            tintMix: i % 2 === 0 ? 0.12 : 0.85,
            phase: Math.random() * 6.28,
          })
        }
      }

      // Spawn delicate sparks right at the moving tear point along the real 3D seam!
      if (p.mode === 'tear' && p.tear > 0.06 && Math.random() < 0.75) {
        const u = p.tearDir >= 0 ? p.tear : 1 - p.tear
        const tx = seamLeft.x + (seamRight.x - seamLeft.x) * u
        const ty = seamLeft.y + (seamRight.y - seamLeft.y) * u
        p.particles.push({
          x: tx + (Math.random() - 0.5) * 5 * dpr,
          y: ty + (Math.random() - 0.5) * 4 * dpr,
          vx: ((Math.random() - 0.5) * 75 + p.tearDir * 42) * dpr,
          vy: (-48 - Math.random() * 88) * dpr,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.2,
          size: (1.2 + Math.random() * 2.1) * dpr,
          sparkle: true,
          tintMix: Math.random() < 0.5 ? 0.12 : 0.78,
          phase: Math.random() * 6.28,
        })
      }

      // Idle-skip 2D FX canvas completely when no tear/cutscene/particles/halos are active!
      const hasFx =
        p.tear > 0.005 || p.openAnim > 0 || p.particles.length > 0 || p.halos.length > 0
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
          const tintRgb = hexToRgb(specRef.current.tint)
          fxCtx.save()
          // Additive optical blending: pure light without murky grey wash or rectangular clipping!
          fxCtx.globalCompositeOperation = 'lighter'

          // 1) Soft body-tracked optical aura rising & flipping with the 3D pack
          if (p.openAnim > 0.02) {
            const auraStrength = Math.sin(Math.min(1, p.openAnim) * Math.PI)
            const auraR = Math.min(glInFx.w, glInFx.h) * (0.42 + bodyPose.liftArc * 0.14)
            const ag = fxCtx.createRadialGradient(
              bodyCenter.x,
              bodyCenter.y,
              0,
              bodyCenter.x,
              bodyCenter.y,
              auraR,
            )
            ag.addColorStop(0, `rgba(255, 255, 255, ${(auraStrength * 0.22).toFixed(3)})`)
            ag.addColorStop(0.28, rgbaFromRgb(tintRgb, auraStrength * 0.26))
            ag.addColorStop(0.62, rgbaFromRgb(tintRgb, auraStrength * 0.07))
            ag.addColorStop(1, rgbaFromRgb(tintRgb, 0))
            fxCtx.fillStyle = ag
            fxCtx.beginPath()
            fxCtx.arc(bodyCenter.x, bodyCenter.y, auraR, 0, Math.PI * 2)
            fxCtx.fill()
          }

          // 2) Vinyl-orbit perspective-tilted luminous halos centered on the live rising 3D pack
          for (let i = p.halos.length - 1; i >= 0; i--) {
            const halo = p.halos[i]
            halo.life += dt
            if (halo.life >= halo.maxLife) {
              p.halos.splice(i, 1)
              continue
            }
            if (halo.life < 0) continue
            const progress = halo.life / halo.maxLife
            const eased = 1 - Math.pow(1 - progress, 3)
            const rx = glInFx.w * (0.16 + halo.maxRx * eased)
            const ry = rx * (0.3 + 0.08 * bodyPose.liftArc)
            const fade = Math.sin(Math.min(1, progress * 1.15) * Math.PI) * (1 - progress)

            fxCtx.save()
            fxCtx.translate(bodyCenter.x, bodyCenter.y)
            fxCtx.rotate(halo.tilt + p.tearDir * eased * 0.22)
            const hg = fxCtx.createLinearGradient(-rx, 0, rx, 0)
            const peakAlpha = halo.white ? fade * 0.72 : fade * 0.56
            const baseRgb: [number, number, number] = halo.white ? [0.92, 0.98, 1] : tintRgb
            hg.addColorStop(0, rgbaFromRgb(baseRgb, 0))
            hg.addColorStop(0.22, rgbaFromRgb(baseRgb, peakAlpha * 0.75))
            hg.addColorStop(0.5, `rgba(255, 255, 255, ${(peakAlpha * 1.1).toFixed(3)})`)
            hg.addColorStop(0.78, rgbaFromRgb(baseRgb, peakAlpha * 0.75))
            hg.addColorStop(1, rgbaFromRgb(baseRgb, 0))
            fxCtx.strokeStyle = hg
            fxCtx.lineWidth = (2.6 - 1.6 * progress) * dpr
            fxCtx.beginPath()
            fxCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
            fxCtx.stroke()
            fxCtx.restore()
          }

          // 3) 3D-aligned razor tear-seam light streak (locked to live seamLeft -> seamRight!)
          const openSeamPulse =
            p.openAnim > 0 && p.openAnim < 0.58
              ? Math.sin((p.openAnim / 0.58) * Math.PI) * 1.15
              : 0
          const seamPower = Math.max(p.tear * 0.95, openSeamPulse)
          if (seamPower > 0.03) {
            const dx = seamRight.x - seamLeft.x
            const dy = seamRight.y - seamLeft.y
            const span = Math.hypot(dx, dy)
            if (span > 4) {
              const ang = Math.atan2(dy, dx)
              const ext = span * (0.54 + Math.min(1, seamPower) * 0.22)

              fxCtx.save()
              fxCtx.translate(seamMid.x, seamMid.y)
              fxCtx.rotate(ang)

              // Tight vertical feather bloom right along the torn lip
              const bloomR = Math.min(span * 0.56, glInFx.w * 0.34)
              const bg = fxCtx.createRadialGradient(0, 0, 0, 0, 0, bloomR)
              bg.addColorStop(0, `rgba(255, 255, 255, ${(Math.min(0.78, seamPower * 0.55)).toFixed(3)})`)
              bg.addColorStop(0.32, rgbaFromRgb(tintRgb, Math.min(0.45, seamPower * 0.32)))
              bg.addColorStop(1, rgbaFromRgb(tintRgb, 0))
              fxCtx.save()
              fxCtx.scale(1.18, 0.36)
              fxCtx.fillStyle = bg
              fxCtx.beginPath()
              fxCtx.arc(0, 0, bloomR, 0, Math.PI * 2)
              fxCtx.fill()
              fxCtx.restore()

              // Razor-sharp anamorphic cyan-white slit aligned to the exact 3D seam
              const sg = fxCtx.createLinearGradient(-ext, 0, ext, 0)
              sg.addColorStop(0, 'rgba(180, 245, 255, 0)')
              sg.addColorStop(0.24, `rgba(168, 244, 255, ${(Math.min(0.85, seamPower * 0.72)).toFixed(3)})`)
              sg.addColorStop(0.5, `rgba(255, 255, 255, ${(Math.min(1, seamPower * 0.95)).toFixed(3)})`)
              sg.addColorStop(0.76, `rgba(168, 244, 255, ${(Math.min(0.85, seamPower * 0.72)).toFixed(3)})`)
              sg.addColorStop(1, 'rgba(180, 245, 255, 0)')
              fxCtx.strokeStyle = sg
              fxCtx.lineCap = 'round'
              fxCtx.lineWidth = (1.6 + seamPower * 1.8) * dpr
              fxCtx.beginPath()
              fxCtx.moveTo(-ext, 0)
              fxCtx.lineTo(ext, 0)
              fxCtx.stroke()
              fxCtx.restore()
            }
          }

          // 4) Delicate floating starlight motes with smooth air drag & upward buoyancy
          const dragDecay = Math.pow(0.18, dt)
          const nextParticles: Particle[] = []
          for (const pt of p.particles) {
            pt.life += dt
            if (pt.life >= pt.maxLife) continue
            pt.vx *= dragDecay
            pt.vy = pt.vy * dragDecay - 26 * dpr * dt
            pt.x += pt.vx * dt
            pt.y += pt.vy * dt
            const t = 1 - pt.life / pt.maxLife
            const twinkle = 0.72 + 0.28 * Math.sin(timeSec * 16 + pt.phase)
            const sz = pt.size * (0.38 + 0.62 * t)
            const a = Math.min(1, t * 1.35) * twinkle

            fxCtx.save()
            fxCtx.translate(pt.x, pt.y)
            if (pt.sparkle) {
              fxCtx.fillStyle =
                pt.tintMix < 0.4
                  ? `rgba(255, 255, 255, ${a.toFixed(3)})`
                  : rgbaFromRgb(tintRgb, a * 0.92)
              fxCtx.beginPath()
              fxCtx.moveTo(0, -sz * 2.1)
              fxCtx.quadraticCurveTo(sz * 0.22, -sz * 0.22, sz * 1.75, 0)
              fxCtx.quadraticCurveTo(sz * 0.22, sz * 0.22, 0, sz * 2.1)
              fxCtx.quadraticCurveTo(-sz * 0.22, sz * 0.22, -sz * 1.75, 0)
              fxCtx.quadraticCurveTo(-sz * 0.22, -sz * 0.22, 0, -sz * 2.1)
              fxCtx.fill()
            } else {
              const pg = fxCtx.createRadialGradient(0, 0, 0, 0, 0, sz * 2.2)
              pg.addColorStop(0, `rgba(255, 255, 255, ${(a * 0.9).toFixed(3)})`)
              pg.addColorStop(0.45, rgbaFromRgb(tintRgb, a * 0.45))
              pg.addColorStop(1, rgbaFromRgb(tintRgb, 0))
              fxCtx.fillStyle = pg
              fxCtx.beginPath()
              fxCtx.arc(0, 0, sz * 2.2, 0, Math.PI * 2)
              fxCtx.fill()
            }
            fxCtx.restore()
            nextParticles.push(pt)
          }
          p.particles = nextParticles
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
      releasePackRenderer('stage')
    }
  }, [glEpoch])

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
      onPointerEnter={() => {
        phys.current.hovering = true
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={(e) => {
        phys.current.hovering = false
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
    </button>
  )
}
