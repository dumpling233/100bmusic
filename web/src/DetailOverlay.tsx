import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { X } from 'lucide-react'

export type DetailOrigin = { x: number; y: number }

export function originFromElement(el?: HTMLElement | null): DetailOrigin | null {
  if (!el || typeof window === 'undefined') return null
  const rect = el.getBoundingClientRect()
  if (!rect.width && !rect.height) return null
  const cx = rect.left + rect.width / 2 - window.innerWidth / 2
  const cy = rect.top + rect.height / 2 - window.innerHeight / 2
  return {
    x: Math.max(-96, Math.min(96, Math.round(cx * 0.28))),
    y: Math.max(-128, Math.min(128, Math.round(cy * 0.28))),
  }
}

type Phase = 'closed' | 'entering' | 'open' | 'closing'

export function DetailOverlay({
  open,
  title,
  close,
  keepMounted = false,
  origin = null,
  children,
}: {
  open: boolean
  title: string
  close: () => void
  keepMounted?: boolean
  origin?: DetailOrigin | null
  children: ReactNode
}) {
  const [phase, setPhase] = useState<Phase>(() => (open ? 'entering' : 'closed'))
  const closeBtn = useRef<HTMLButtonElement>(null)
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (open) {
      if (reduced) {
        setPhase('open')
        return
      }
      setPhase('entering')
      let raf2 = 0
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setPhase('open'))
      })
      return () => {
        window.cancelAnimationFrame(raf1)
        window.cancelAnimationFrame(raf2)
      }
    }
    if (phase === 'closed') return
    if (reduced) {
      setPhase('closed')
      return
    }
    setPhase('closing')
    const timer = window.setTimeout(() => setPhase('closed'), 210)
    return () => window.clearTimeout(timer)
  }, [open])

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
    if (phase === 'open') closeBtn.current?.focus({ preventScroll: true })
  }, [phase])

  if (!keepMounted && phase === 'closed') return null

  const active = phase === 'open' || phase === 'entering'
  const style = {
    '--from-x': (origin?.x ?? 0) + 'px',
    '--from-y': (origin?.y ?? 24) + 'px',
  } as CSSProperties

  return (
    <div
      className="detail-overlay"
      data-state={phase}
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
      <div className="detail-sheet modal-content">
        <button ref={closeBtn} className="icon-btn close" aria-label="关闭" onClick={close}>
          <X size={19} />
        </button>
        {children}
      </div>
    </div>
  )
}
