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
  capturedOrigin = origin ? { origin, at: Date.now() } : null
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
  if (origin.element) {
    // 取消喜欢、翻页或跳转后，原卡可能已被移除。不要飞向另一张卡或空白处。
    if (!origin.element.isConnected) return null
    const live = origin.element.getBoundingClientRect()
    const vw = document.documentElement.clientWidth || window.innerWidth
    const vh = document.documentElement.clientHeight || window.innerHeight
    if (!live.width || !live.height || live.bottom <= 0 || live.top >= vh || live.right <= 0 || live.left >= vw) return null
    rect = live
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

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
// 优先以实际过渡结束为准。时间上限用于过渡被取消或浏览器未触发 transitionend 时兜底。
const OPEN_MS = 490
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
  const [phase, setPhase] = useState<Phase>(() => (open ? 'entering' : 'closed'))
  const [metrics, setMetrics] = useState<FlipMetrics | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)
  const closeRef = useRef(close)
  closeRef.current = close
  // 详情里切换录音版本时，返回动画仍使用入场时的卡面。
  const sourceFace = useRef(heroFront)
  const originRef = useRef<DetailOrigin | null>(origin)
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

  useLayoutEffect(() => () => restoreSource(), [])

  const finishClose = () => {
    restoreSource()
    setMetrics(null)
    setPhase('closed')
  }

  // 打开/关闭一镜到底 3D 翻面状态机
  useLayoutEffect(() => {
    const reduced = window.matchMedia?.(REDUCED_MOTION).matches
    if (open) {
      if (!wasOpenRef.current) {
        wasOpenRef.current = true
        const activeEl = document.activeElement
        prevFocusRef.current = origin?.element?.closest<HTMLElement>('button, a[href]') ??
          (activeEl instanceof HTMLElement && activeEl !== document.body ? activeEl : null)
      }
      sourceFace.current = heroFront
      originRef.current = origin
      if (reduced) {
        restoreSource()
        setMetrics(null)
        setPhase('open')
        return
      }
      setPhase('entering')
      return
    }
    if (phase === 'closed') return
    if (reduced || (phase === 'entering' && metrics)) {
      finishClose()
      return
    }
    const activeOrigin = originRef.current
    if (activeOrigin && sourceFace.current && stageRef.current) {
      const nextMetrics = computeFlipMetrics(activeOrigin, stageRef.current)
      if (nextMetrics) {
        setMetrics(nextMetrics)
        // 进入中直接反向过渡，只有已展平的详情才需要重建 180° 起手帧。
        setPhase(phase === 'flipping-in' ? 'closing' : 'closing-prep')
        return
      }
      restoreSource()
    }
    setMetrics(null)
    setPhase('closing')
  }, [open])

  const visible = phase !== 'closed'
  useEffect(() => {
    if (!visible) return
    const media = window.matchMedia?.(REDUCED_MOTION)
    const settle = () => {
      if (!media?.matches) return
      restoreSource()
      setMetrics(null)
      setPhase(open ? 'open' : 'closed')
    }
    media?.addEventListener?.('change', settle)
    return () => media?.removeEventListener?.('change', settle)
  }, [visible, open])

  // 测量并驱动进入动画：Frame 0 精准贴合原卡牌 -> Frame 1 放大至屏幕中央并 3D 翻面
  useLayoutEffect(() => {
    if (!open || phase !== 'entering' || window.matchMedia?.(REDUCED_MOTION).matches) return
    const activeOrigin = originRef.current
    const hasHero = Boolean(sourceFace.current)
    if (activeOrigin && hasHero) hideSource(activeOrigin)
    const measured = hasHero ? computeFlipMetrics(activeOrigin, stageRef.current) : null
    setMetrics(measured)
    if (!measured) restoreSource()

    let raf2 = 0
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setPhase(measured ? 'flipping-in' : 'open')
      })
    })
    return () => {
      window.cancelAnimationFrame(raf1)
      window.cancelAnimationFrame(raf2)
    }
  }, [phase, open])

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
  const isHero = !!metrics
  useEffect(() => {
    if (phase !== 'closing') return
    const duration = isHero ? CLOSE_HERO_MS : CLOSE_SIMPLE_MS
    const timer = window.setTimeout(finishClose, duration)
    return () => window.clearTimeout(timer)
  }, [phase, isHero])

  useEffect(() => {
    if (!visible) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape' && open) {
        e.preventDefault()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const stage = stageRef.current
      if (phase !== 'open' || !stage) {
        e.preventDefault()
        return
      }
      // 内层歌单弹窗使用原生 dialog；此处只处理详情自身的焦点边界。
      const controls = Array.from(stage.querySelectorAll<HTMLElement>(
        'button, a[href], iframe, input, select, textarea, [tabindex]',
      )).filter((el) =>
        el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[hidden], [inert]') &&
        el.getClientRects().length > 0,
      )
      const first = controls[0] ?? closeBtn.current
      const last = controls.at(-1) ?? first
      if (!stage.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault()
        const target = e.shiftKey ? last : first
        target?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visible, open, phase])

  useEffect(() => {
    if (open && phase === 'open') {
      if (!stageRef.current?.contains(document.activeElement) && !document.querySelector('dialog[open]')) {
        closeBtn.current?.focus({ preventScroll: true })
      }
      return
    }
    if (!open && phase === 'closed' && wasOpenRef.current) {
      wasOpenRef.current = false
      const target = prevFocusRef.current
      prevFocusRef.current = null
      if (target?.isConnected && !document.querySelector('dialog[open], [data-modal-open="true"]')) {
        target.focus({ preventScroll: true })
      }
    }
  }, [open, phase])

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
      data-modal-open={visible ? 'true' : undefined}
      role={phase === 'closed' ? undefined : 'dialog'}
      aria-modal={visible ? 'true' : undefined}
      aria-label={title}
      aria-hidden={phase === 'closed' || undefined}
      inert={phase === 'closed' ? true : undefined}
      style={style}
      onClick={(e) => {
        if (e.target === e.currentTarget && active) close()
      }}
    >
      <div
        ref={stageRef}
        className="detail-flip-stage"
        inert={!active}
        onTransitionEnd={(event) => {
          if (event.target !== event.currentTarget || event.propertyName !== 'transform') return
          if (phase === 'flipping-in' && open) setPhase('open')
          if (phase === 'closing' && !open) finishClose()
        }}
      >
        {showHeroFace && (
          <div className="detail-hero-front" aria-hidden="true">
            <div className="detail-hero-card">{sourceFace.current}</div>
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
