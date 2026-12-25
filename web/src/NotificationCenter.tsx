import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Info,
  PackagePlus,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import {
  dismissNotification,
  pauseNotification,
  resumeNotification,
  useNotifications,
  type NotificationItem,
  type NotificationKind,
} from './notifications'
import './notifications.css'

const KIND_ICONS: Record<NotificationKind, typeof Info> = {
  xp: Zap,
  level: Sparkles,
  trophy: Trophy,
  medal: Award,
  pack: PackagePlus,
  success: CheckCircle2,
  info: Info,
  error: AlertCircle,
}

type PopoverHost = HTMLElement & {
  showPopover?: () => void
  hidePopover?: () => void
}

function NotificationPill({ item }: { item: NotificationItem }) {
  const Icon = KIND_ICONS[item.kind]
  const isError = item.kind === 'error'
  const cls =
    'notification-pill' +
    (isError ? ' toast is-error' : '') +
    (item.exiting ? ' is-exiting' : '')

  return (
    <div
      className={cls}
      data-kind={item.kind}
      data-revision={item.revision}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      title="点击关闭提示"
      onClick={() => dismissNotification(item.id)}
      onMouseEnter={() => pauseNotification(item.id)}
      onMouseLeave={() => resumeNotification(item.id)}
      onFocus={() => pauseNotification(item.id)}
      onBlur={() => resumeNotification(item.id)}
    >
      <span className="notification-icon" aria-hidden="true">
        <Icon size={15} strokeWidth={2.2} />
      </span>
      <span className="notification-body">
        <span className="notification-title">{item.title}</span>
        {item.detail && <span className="notification-detail">{item.detail}</span>}
      </span>
      {item.badge && <span className="notification-badge">{item.badge}</span>}
      {item.count > 1 && <span className="notification-count">×{item.count}</span>}
      {item.action && (
        <button
          type="button"
          className="notification-action"
          onClick={(e) => {
            e.stopPropagation()
            const fn = item.action?.onClick
            dismissNotification(item.id)
            fn?.()
          }}
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        className="notification-close"
        aria-label="关闭通知"
        onClick={(e) => {
          e.stopPropagation()
          dismissNotification(item.id)
        }}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  )
}

export function NotificationCenter() {
  const items = useNotifications((s) => s.items)
  const hostRef = useRef<HTMLElement>(null)
  const latestKey = items[0] ? `${items[0].id}:${items[0].revision}` : ''

  useLayoutEffect(() => {
    const el = hostRef.current as PopoverHost | null
    if (!el || typeof el.showPopover !== 'function' || typeof el.hidePopover !== 'function') return

    if (items.length === 0) {
      try {
        if (el.matches(':popover-open')) el.hidePopover()
      } catch {
        /* ignore unsupported pseudo-class or already hidden */
      }
      el.removeAttribute('popover')
      return
    }

    const hadModal = !!document.querySelector('dialog[open]')
    try {
      if (el.getAttribute('popover') !== 'manual') {
        el.setAttribute('popover', 'manual')
      }
      const isOpen = el.matches(':popover-open')
      if (!isOpen) {
        el.showPopover()
      } else if (hadModal) {
        // Re-promote above newly opened top-layer <dialog> modals (e.g. AwardStage celebrations).
        el.hidePopover()
        el.showPopover()
      }
    } catch {
      el.removeAttribute('popover')
    }
  }, [items.length, latestKey])

  if (typeof document === 'undefined') return null

  return createPortal(
    <section
      ref={hostRef}
      className="notification-hub"
      aria-label="系统通知"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {items.map((item) => (
        <NotificationPill key={item.id} item={item} />
      ))}
    </section>,
    document.body,
  )
}
