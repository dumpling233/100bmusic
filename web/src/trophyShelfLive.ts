/**
 * Single-WebGL-Context Live 3D Shelf Controller for all won trophies in TrophyPage.
 *
 * Uses ONE persistent pooled offscreen WebGL 1 renderer (`trophy-shelf`) to render
 * every currently visible earned trophy in the museum grid at 60fps with the exact
 * same Studio GGX PBR shading, gentle 3D sculptural sway, and rotating 3D orbital
 * rings as the Hero Focus Banner — then blits each tile straight to its in-DOM 2D
 * `<canvas>`. This guarantees:
 *  - Zero WebGL context exhaustion (1 shared context for up to 64 won trophies)
 *  - Zero scroll lag, z-index collisions, or hover-tilt desync (canvases live inside cards)
 *  - Only viewport-intersecting won trophies draw each frame (via IntersectionObserver)
 *  - Exact live 3D pose capture on click & synchronous fresh paint right before close reveal
 */

import {
  TROPHY_DEFAULT_HOST_SCALE,
  acquireTrophyRenderer,
  releaseTrophyRenderer,
  trophyIdlePose,
  trophyModelMatrix,
  trophyPhaseOffset,
  trophyProjectionMatrix,
  type TrophyPose,
  type TrophyWebGLRenderer,
} from './trophyMesh3d'
import type { TrophyVisualSpec } from './trophyVisual'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const MIN_TILE_DIM = 128
const MAX_TILE_DIM = 320

type ShelfCardRecord = {
  id: string
  spec: TrophyVisualSpec
  hostEl: HTMLElement
  glHostEl: HTMLElement
  canvas: HTMLCanvasElement
  ctx2d: CanvasRenderingContext2D | null
  phaseOffset: number
  visible: boolean
  painted: boolean
  hoverX: number
  hoverY: number
  smoothHoverX: number
  smoothHoverY: number
  lastPose: TrophyPose
}

export class TrophyShelfLiveController {
  private entries = new Map<string, ShelfCardRecord>()
  private elToId = new WeakMap<Element, string>()
  private observer: IntersectionObserver | null = null
  private renderer: TrophyWebGLRenderer | null = null
  private glCanvas: HTMLCanvasElement | null = null
  private projBuf = new Float32Array(16)
  private modelBuf = new Float32Array(16)
  private raf = 0
  private lastTs = 0
  private paused = false
  private disposed = false
  private webglFailed = false

  private onVisibility = () => {
    if (document.hidden) {
      this.stopLoop()
    } else {
      this.lastTs = performance.now()
      this.ensureLoop()
    }
  }

  private onContextLost = (e: Event) => {
    e.preventDefault()
    this.stopLoop()
    this.renderer = null
    this.glCanvas = null
    for (const entry of this.entries.values()) {
      entry.painted = false
      entry.hostEl.dataset.gl = 'fallback'
    }
  }

  private onContextRestored = () => {
    if (this.disposed) return
    this.webglFailed = false
    this.ensureRenderer()
    this.ensureLoop()
  }

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility)
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.observer = new IntersectionObserver(
        (records) => {
          for (const rec of records) {
            const id = this.elToId.get(rec.target)
            if (!id) continue
            const entry = this.entries.get(id)
            if (!entry) continue
            entry.visible = rec.isIntersecting
            if (entry.visible && !this.paused && !document.hidden) {
              this.ensureLoop()
            }
          }
        },
        { rootMargin: '120px 0px' },
      )
    }
  }

  private isReducedMotion(): boolean {
    return typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED_MOTION).matches
  }

  private ensureRenderer(): boolean {
    if (this.disposed || this.webglFailed || this.isReducedMotion()) return false
    if (this.renderer && !this.renderer.isContextLost()) return true
    try {
      const pooled = acquireTrophyRenderer('trophy-shelf', 'trophy3d-shelf-offscreen')
      this.renderer = pooled.renderer
      this.glCanvas = pooled.canvas
      this.glCanvas.addEventListener('webglcontextlost', this.onContextLost)
      this.glCanvas.addEventListener('webglcontextrestored', this.onContextRestored)
      return true
    } catch {
      this.webglFailed = true
      return false
    }
  }

  register(
    id: string,
    spec: TrophyVisualSpec,
    hostEl: HTMLElement,
    glHostEl: HTMLElement,
    canvas: HTMLCanvasElement,
  ) {
    if (this.disposed) return
    const existing = this.entries.get(id)
    if (existing) {
      if (existing.hostEl !== hostEl) {
        this.observer?.unobserve(existing.hostEl)
        this.elToId.set(hostEl, id)
        this.observer?.observe(hostEl)
      }
      existing.spec = spec
      existing.hostEl = hostEl
      existing.glHostEl = glHostEl
      existing.canvas = canvas
      existing.ctx2d = canvas.getContext('2d')
      this.ensureLoop()
      return
    }

    const phaseOffset = trophyPhaseOffset(id)
    const nowSec = performance.now() * 0.001
    const record: ShelfCardRecord = {
      id,
      spec,
      hostEl,
      glHostEl,
      canvas,
      ctx2d: canvas.getContext('2d'),
      phaseOffset,
      // Default visible when IntersectionObserver is unavailable; otherwise let IO mark visibility
      visible: this.observer === null,
      painted: false,
      hoverX: 0,
      hoverY: 0,
      smoothHoverX: 0,
      smoothHoverY: 0,
      lastPose: trophyIdlePose(nowSec, phaseOffset, 1),
    }
    this.entries.set(id, record)
    this.elToId.set(hostEl, id)
    if (this.observer) {
      this.observer.observe(hostEl)
      // Synchronously check initial viewport visibility so above-the-fold won trophies paint on Frame 0
      const rect = hostEl.getBoundingClientRect()
      if (rect.width > 0 && rect.bottom >= -120 && rect.top <= window.innerHeight + 120) {
        record.visible = true
      }
    }
    if (this.ensureRenderer()) {
      this.ensureLoop()
    }
  }

  unregister(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    this.observer?.unobserve(entry.hostEl)
    this.entries.delete(id)
    if (this.entries.size === 0) {
      this.stopLoop()
    }
  }

  setHover(id: string, nx: number, ny: number) {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.hoverX = Math.max(-1, Math.min(1, nx))
    entry.hoverY = Math.max(-1, Math.min(1, ny))
  }

  clearHover(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    entry.hoverX = 0
    entry.hoverY = 0
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) return
    this.paused = paused
    if (paused) {
      this.stopLoop()
    } else {
      this.lastTs = performance.now()
      this.ensureLoop()
    }
  }

  /**
   * Returns the exact live 3D pose & phase of a won shelf trophy at the moment the user clicks it,
   * so AwardStage starts on Frame 0 at the exact same rotation angle with zero snap.
   */
  getLivePose(id: string): { pose: TrophyPose; phaseOffset: number; live: boolean } | null {
    const entry = this.entries.get(id)
    if (!entry) return null
    const nowSec = performance.now() * 0.001
    if (!entry.painted) {
      return { pose: trophyIdlePose(nowSec, entry.phaseOffset, 1), phaseOffset: entry.phaseOffset, live: false }
    }
    const base = trophyIdlePose(nowSec, entry.phaseOffset, 1)
    return {
      pose: {
        yaw: base.yaw + entry.smoothHoverX * 0.24,
        pitch: base.pitch - entry.smoothHoverY * 0.14,
        roll: base.roll + entry.smoothHoverX * 0.014,
        floatY: base.floatY,
      },
      phaseOffset: entry.phaseOffset,
      live: true,
    }
  }

  /**
   * Synchronously renders one fresh WebGL frame for a single card right before AwardStage
   * reveals it on close touchdown — eliminating any stale frame from before the modal opened.
   */
  paintNow(id: string, ts = performance.now()): boolean {
    const entry = this.entries.get(id)
    if (!entry || !entry.ctx2d) return false
    if (!this.ensureRenderer() || !this.renderer || !this.glCanvas) return false
    entry.hoverX = 0
    entry.hoverY = 0
    entry.smoothHoverX = 0
    entry.smoothHoverY = 0
    const dim = this.measureTileDim(entry)
    this.renderEntry(entry, ts * 0.001, 0.016, dim)
    return true
  }

  private measureTileDim(entry: ShelfCardRecord): number {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    const cssW = entry.glHostEl.clientWidth || entry.glHostEl.offsetWidth || 120
    return Math.max(MIN_TILE_DIM, Math.min(MAX_TILE_DIM, Math.round(cssW * dpr)))
  }

  private renderEntry(entry: ShelfCardRecord, timeSec: number, dt: number, dim: number) {
    const renderer = this.renderer
    const glCanvas = this.glCanvas
    const ctx2d = entry.ctx2d
    if (!renderer || !glCanvas || !ctx2d) return

    const hoverLerp = Math.min(1, dt * 10)
    entry.smoothHoverX += (entry.hoverX - entry.smoothHoverX) * hoverLerp
    entry.smoothHoverY += (entry.hoverY - entry.smoothHoverY) * hoverLerp

    const base = trophyIdlePose(timeSec, entry.phaseOffset, 1)
    const yaw = base.yaw + entry.smoothHoverX * 0.24
    const pitch = base.pitch - entry.smoothHoverY * 0.14
    const roll = base.roll + entry.smoothHoverX * 0.014
    const floatY = base.floatY
    entry.lastPose = { yaw, pitch, roll, floatY }

    const hostW = entry.hostEl.clientWidth || entry.hostEl.offsetWidth || 0
    const glW = entry.glHostEl.clientWidth || entry.glHostEl.offsetWidth || 0
    const hostScale =
      hostW > 1 && glW > 1 ? Math.max(1.0, Math.min(1.6, glW / hostW)) : TROPHY_DEFAULT_HOST_SCALE

    const proj = trophyProjectionMatrix(1, hostScale, this.projBuf)
    const model = trophyModelMatrix({ yaw, pitch, roll, scale: 1, floatY }, this.modelBuf)

    renderer.beginFrame(dim, dim)
    renderer.drawTrophy({
      proj,
      model,
      spec: entry.spec,
      pointerX: entry.smoothHoverX + Math.sin(yaw) * 0.38,
      pointerY: entry.smoothHoverY + Math.sin(pitch) * 0.35,
      time: timeSec,
      flash: 0,
      alpha: 1,
    })

    if (entry.canvas.width !== dim || entry.canvas.height !== dim) {
      entry.canvas.width = dim
      entry.canvas.height = dim
    }
    ctx2d.clearRect(0, 0, dim, dim)
    ctx2d.drawImage(glCanvas, 0, 0, dim, dim, 0, 0, dim, dim)

    if (!entry.painted) {
      entry.painted = true
      entry.hostEl.dataset.gl = 'ready'
    }
  }

  private tick = (ts: number) => {
    this.raf = 0
    if (this.disposed || this.paused || document.hidden) return
    if (!this.ensureRenderer()) return

    const dt = this.lastTs ? Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000)) : 0.016
    this.lastTs = ts
    const timeSec = ts * 0.001

    let sharedDim = 0
    let anyVisible = false
    for (const entry of this.entries.values()) {
      if (!entry.visible) continue
      anyVisible = true
      if (!sharedDim) sharedDim = this.measureTileDim(entry)
      this.renderEntry(entry, timeSec, dt, sharedDim)
    }

    if (anyVisible) {
      this.raf = requestAnimationFrame(this.tick)
    }
  }

  private ensureLoop() {
    if (this.disposed || this.paused || this.raf || this.entries.size === 0) return
    if (typeof document !== 'undefined' && document.hidden) return
    if (this.isReducedMotion() || this.webglFailed) return
    let anyVisible = false
    for (const entry of this.entries.values()) {
      if (entry.visible) {
        anyVisible = true
        break
      }
    }
    if (!anyVisible) return
    this.raf = requestAnimationFrame(this.tick)
  }

  private stopLoop() {
    if (this.raf) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
  }

  dispose() {
    this.disposed = true
    this.stopLoop()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility)
    }
    if (this.glCanvas) {
      this.glCanvas.removeEventListener('webglcontextlost', this.onContextLost)
      this.glCanvas.removeEventListener('webglcontextrestored', this.onContextRestored)
    }
    this.observer?.disconnect()
    this.observer = null
    this.entries.clear()
    this.renderer = null
    this.glCanvas = null
    releaseTrophyRenderer('trophy-shelf')
  }
}
