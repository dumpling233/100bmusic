import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { X } from 'lucide-react'

export type DetailOrigin = {
  left: number
  top: number
  width: number
  height: number
  isCard: boolean
  element?: HTMLElement | null
}

function clearCardInspection(el?: HTMLElement | null) {
  if (!el || !el.hasAttribute('data-inspecting')) return
  delete el.dataset.inspecting
  el.style.removeProperty('--light-x')
  el.style.removeProperty('--light-y')
}

function resolveCardElement(el?: HTMLElement | null): HTMLElement | null {
  if (!el) return null
  return el.querySelector<HTMLElement>('.music-card, .mel-card') ?? el
}

export function originFromElement(el?: HTMLElement | null): DetailOrigin | null {
  const target = resolveCardElement(el)
  if (!target || typeof window === 'undefined') return null
  const rect = target.getBoundingClientRect()
  if (!rect.width && !rect.height) return null
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    isCard:
      target.classList.contains('music-card') ||
      target.classList.contains('mel-card') ||
      rect.height / Math.max(1, rect.width) >= 0.85,
    element: target,
  }
}

let capturedOrigin: { origin: DetailOrigin; at: number } | null = null

export function captureDetailOrigin(el?: HTMLElement | null) {
  const origin = originFromElement(el)
  if (origin) capturedOrigin = { origin, at: Date.now() }
}

export function consumeCapturedOrigin(): DetailOrigin | null {
  const item = capturedOrigin
  capturedOrigin = null
  if (!item || Date.now() - item.at > 600) return null
  return item.origin
}

type Phase = 'closed' | 'entering' | 'flipping-in' | 'open' | 'closing-prep' | 'closing'

type FlipMetrics = {
  x: number
  y: number
  scale: number
  heroWidth: number
  isCard: boolean
}

const CARD_ASPECT = 0.699

function measureStageBox(stage: HTMLElement): { left: number; top: number; width: number; height: number } {
  const w = stage.offsetWidth
  const h = stage.offsetHeight
  const overlay = stage.parentElement
  // 必须以固定定位遮罩 .detail-overlay 的实际视口盒居中（不含 Windows 滚动条宽度），
  // 避免 window.innerWidth 包含 ~17px 滚动条导致飞回终点向左偏移约 8.5px。
  if (w > 0 && h > 0 && overlay) {
    const overlayRect = overlay.getBoundingClientRect()
    if (overlayRect.width > 0 && overlayRect.height > 0) {
      return {
        left: overlayRect.left + (overlayRect.width - w) / 2,
        top: overlayRect.top + (overlayRect.height - h) / 2,
        width: w,
        height: h,
      }
    }
  }
  const rect = stage.getBoundingClientRect()
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
}

function computeFlipMetrics(
  origin: DetailOrigin | null,
  stage: HTMLElement | null,
): FlipMetrics | null {
  if (!origin || !stage) return null
  const stageBox = measureStageBox(stage)
  if (!stageBox.width || !stageBox.height) return null
  // 优先读取元素实时坐标（关闭时即便窗口缩放或滚动也能精准原路飞回原卡牌位置）
  let rect: { left: number; top: number; width: number; height: number } = origin
  if (origin.element?.isConnected) {
    const live = origin.element.getBoundingClientRect()
    if (live.width > 0 && live.height > 0) {
      const vw = document.documentElement.clientWidth || window.innerWidth
      const vh = document.documentElement.clientHeight || window.innerHeight
      const inView =
        live.bottom > -240 &&
        live.top < vh + 240 &&
        live.right > -240 &&
        live.left < vw + 240
      if (inView) rect = live
    }
  }
  const dx = rect.left + rect.width / 2 - (stageBox.left + stageBox.width / 2)
  const dy = rect.top + rect.height / 2 - (stageBox.top + stageBox.height / 2)
  // 按卡牌真实宽高比与亚像素精度计算等比 heroWidth 与缩放，保证落点与原卡 0px 贴合
  const aspect = origin.isCard && rect.height > 0 ? rect.width / rect.height : CARD_ASPECT
  const heroWidth = Math.max(120, Math.min(stageBox.width * 0.92, stageBox.height * aspect))
  const scale = origin.isCard
    ? Math.max(0.12, Math.min(1.25, rect.width / heroWidth))
    : Math.max(0.28, Math.min(0.72, Math.min(rect.width / stageBox.width, 0.52)))
  return {
    x: Number(dx.toFixed(2)),
    y: Number(dy.toFixed(2)),
    scale: Number(scale.toFixed(5)),
    heroWidth: Number(heroWidth.toFixed(2)),
    isCard: origin.isCard,
  }
}

const OPEN_MS = 460
const CLOSE_HERO_MS = 390
const CLOSE_SIMPLE_MS = 210

export function DetailOverlay({
  open,
  title,
  close,
  keepMounted = false,
  origin = null,
  heroFront,
  children,
}: {
  open: boolean
  title: string
  close: () => void
  keepMounted?: boolean
  origin?: DetailOrigin | null
  heroFront?: ReactNode
  children: ReactNode
}) {
  const hasHero = Boolean(heroFront)
  const [phase, setPhase] = useState<Phase>(() => (open ? 'entering' : 'closed'))
  const [metrics, setMetrics] = useState<FlipMetrics | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)
  const closeRef = useRef(close)
  closeRef.current = close
  const hasHeroRef = useRef(hasHero)
  hasHeroRef.current = hasHero
  const originRef = useRef<DetailOrigin | null>(origin)
  if (origin) originRef.current = origin
  const hiddenElRef = useRef<HTMLElement | null>(null)

  const restoreSource = () => {
    const el = hiddenElRef.current
    if (el) {
      delete el.dataset.heroSource
      hiddenElRef.current = null
    }
  }

  const hideSource = (orig: DetailOrigin | null) => {
    restoreSource()
    if (orig?.isCard && orig.element?.isConnected) {
      clearCardInspection(orig.element)
      orig.element.dataset.heroSource = 'hidden'
      hiddenElRef.current = orig.element
    }
  }

  useEffect(() => () => restoreSource(), [])

  // 打开/关闭一镜到底 3D 翻面状态机
  useLayoutEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (open) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true
        const activeEl = document.activeElement
        prevFocusRef.current =
          activeEl instanceof HTMLElement && activeEl !== document.body ? activeEl : null
      }
      originRef.current = origin
      if (reduced) {
        setMetrics(null)
        setPhase('open')
        return
      }
      setPhase('entering')
      return
    }
    if (phase === 'closed') return
    if (reduced) {
      restoreSource()
      setPhase('closed')
      return
    }
    const activeOrigin = originRef.current
    if (activeOrigin && hasHeroRef.current && stageRef.current) {
      hideSource(activeOrigin)
      const nextMetrics = computeFlipMetrics(activeOrigin, stageRef.current)
      if (nextMetrics) {
        setMetrics(nextMetrics)
        setPhase('closing-prep')
        return
      }
      restoreSource()
    }
    setMetrics(null)
    setPhase('closing')
  }, [open])

  // 测量并驱动进入动画：Frame 0 精准贴合原卡牌 -> Frame 1 放大至屏幕中央并 3D 翻面
  useLayoutEffect(() => {
    if (phase !== 'entering') return
    const activeOrigin = originRef.current
    if (activeOrigin && hasHero) hideSource(activeOrigin)
    const measured = computeFlipMetrics(activeOrigin, stageRef.current)
    setMetrics(measured)
    if (!measured || !hasHero) restoreSource()

    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase(measured && hasHero ? 'flipping-in' : 'open')
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [phase, hasHero])

  // 3D 翻面落地后切换为扁平静止态（保证 Apple Music iframe 与文字 100% 锐利）
  useEffect(() => {
    if (phase !== 'flipping-in') return
    const timer = window.setTimeout(() => {
      setPhase('open')
    }, OPEN_MS)
    return () => window.clearTimeout(timer)
  }, [phase])

  // 关闭第一帧：从展平态无缝还原为 3D 180° 态并挂载原卡牌背面，下一帧原路 3D 翻回并飞回原位
  useLayoutEffect(() => {
    if (phase !== 'closing-prep') return
    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase('closing')
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [phase])

  // 等待关闭动画落地后卸载并恢复原卡牌可见
  const isHero = !!metrics && hasHero
  useEffect(() => {
    if (phase !== 'closing') return
    const duration = isHero ? CLOSE_HERO_MS : CLOSE_SIMPLE_MS
    const timer = window.setTimeout(() => {
      restoreSource()
      setMetrics(null)
      setPhase('closed')
    }, duration)
    return () => window.clearTimeout(timer)
  }, [phase, isHero])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      e.preventDefault()
      closeRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    if (phase === 'open') {
      closeBtn.current?.focus({ preventScroll: true })
      return
    }
    if (phase === 'closed' && wasOpenRef.current) {
      wasOpenRef.current = false
      const target = prevFocusRef.current
      prevFocusRef.current = null
      if (target?.isConnected && !document.querySelector('dialog[open], [data-modal-open="true"]')) {
        target.focus({ preventScroll: true })
      }
    }
  }, [phase])

  if (!keepMounted && phase === 'closed') return null

  const active = phase === 'open' || phase === 'entering' || phase === 'flipping-in'
  const showHeroFace = isHero && phase !== 'open' && phase !== 'closed'

  const style = {
    '--flip-x': (metrics?.x ?? 0) + 'px',
    '--flip-y': (metrics?.y ?? 20) + 'px',
    '--flip-scale': String(metrics?.scale ?? 0.86),
    '--hero-w': metrics ? metrics.heroWidth + 'px' : undefined,
  } as CSSProperties

  return (
    <div
      className={'detail-overlay' + (isHero ? ' is-hero-flip' : '')}
      data-state={phase}
      data-origin={metrics ? (metrics.isCard ? 'card' : 'row') : undefined}
      data-modal-open={active ? 'true' : undefined}
      role={phase === 'closed' ? undefined : 'dialog'}
      aria-modal={active ? 'true' : undefined}
      aria-label={title}
      aria-hidden={phase === 'closed' || undefined}
      inert={phase === 'closed' ? true : undefined}
      style={style}
      onClick={(e) => {
        if (e.target === e.currentTarget && active) close()
      }}
    >
      <div ref={stageRef} className="detail-flip-stage">
        {showHeroFace && (
          <div className="detail-hero-front" aria-hidden="true">
            <div className="detail-hero-card">{heroFront}</div>
          </div>
        )}
        <div className="detail-sheet modal-content">
          <button ref={closeBtn} className="icon-btn close" aria-label="关闭" onClick={close}>
            <X size={19} />
          </button>
          {children}
        </div>
      </div>
    </div>
  )
}
