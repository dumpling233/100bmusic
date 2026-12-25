import { create } from 'zustand'

export type NotificationKind =
  | 'xp'
  | 'level'
  | 'trophy'
  | 'medal'
  | 'pack'
  | 'success'
  | 'info'
  | 'error'

export type NotificationAction = {
  label: string
  onClick: () => void
}

export type NotifyInput = {
  kind: NotificationKind
  title: string
  detail?: string
  badge?: string
  duration?: number
  dedupeKey?: string
  action?: NotificationAction
  onDismiss?: () => void
}

export type NotificationItem = {
  id: string
  kind: NotificationKind
  title: string
  detail?: string
  badge?: string
  duration: number
  dedupeKey?: string
  action?: NotificationAction
  onDismiss?: () => void
  count: number
  createdAt: number
  updatedAt: number
  revision: number
  exiting: boolean
}

type NotificationsState = {
  items: NotificationItem[]
}

export const MAX_VISIBLE_NOTIFICATIONS = 3

export const DEFAULT_NOTIFICATION_DURATIONS: Readonly<Record<NotificationKind, number>> = {
  info: 3200,
  xp: 3200,
  success: 3200,
  pack: 3200,
  medal: 4200,
  trophy: 4200,
  level: 4200,
  error: 5500,
}

const EXIT_ANIMATION_MS = 200
const MIN_RESUME_MS = 450

type TimerEntry = {
  fadeTimer?: ReturnType<typeof setTimeout>
  removeTimer?: ReturnType<typeof setTimeout>
  startedAt: number
  remainingMs: number
  paused: boolean
}

let seq = 0
const timers = new Map<string, TimerEntry>()

export const useNotifications = create<NotificationsState>(() => ({
  items: [],
}))

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function clearItemTimers(id: string) {
  const entry = timers.get(id)
  if (!entry) return
  if (entry.fadeTimer !== undefined) clearTimeout(entry.fadeTimer)
  if (entry.removeTimer !== undefined) clearTimeout(entry.removeTimer)
  timers.delete(id)
}

function finalizeRemove(id: string) {
  clearItemTimers(id)
  let removed: NotificationItem | undefined
  useNotifications.setState((state) => {
    const idx = state.items.findIndex((item) => item.id === id)
    if (idx === -1) return state
    removed = state.items[idx]
    const next = state.items.slice()
    next.splice(idx, 1)
    return { items: next }
  })
  if (removed?.onDismiss) {
    try {
      removed.onDismiss()
    } catch {
      /* ignore callback errors */
    }
  }
}

function scheduleAutoDismiss(id: string, durationMs: number) {
  clearItemTimers(id)
  if (durationMs <= 0) return

  const exitMs = prefersReducedMotion() ? 0 : EXIT_ANIMATION_MS
  const fadeDelay = durationMs > exitMs ? durationMs - exitMs : 0
  const entry: TimerEntry = {
    startedAt: Date.now(),
    remainingMs: durationMs,
    paused: false,
  }

  if (fadeDelay > 0 && exitMs > 0) {
    entry.fadeTimer = setTimeout(() => {
      entry.fadeTimer = undefined
      useNotifications.setState((state) => {
        if (!state.items.some((item) => item.id === id && !item.exiting)) return state
        return {
          items: state.items.map((item) => (item.id === id ? { ...item, exiting: true } : item)),
        }
      })
    }, fadeDelay)
  }

  entry.removeTimer = setTimeout(() => {
    finalizeRemove(id)
  }, durationMs)

  timers.set(id, entry)
}

function pickEvictionIndex(items: NotificationItem[]): number {
  // Items are ordered newest-first; evict the oldest non-error item first, else the oldest item.
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].kind !== 'error') return i
  }
  return items.length - 1
}

export function notify(input: NotifyInput): string {
  const title = input.title.trim()
  if (!title) return ''
  const detail = input.detail?.trim() || undefined
  const badge = input.badge?.trim() || undefined
  const duration = input.duration ?? DEFAULT_NOTIFICATION_DURATIONS[input.kind]
  const now = Date.now()

  const current = useNotifications.getState().items
  const matchIdx = current.findIndex((item) => {
    if (input.dedupeKey && item.dedupeKey === input.dedupeKey) return true
    return (
      !item.exiting &&
      item.kind === input.kind &&
      item.title === title &&
      (item.detail ?? undefined) === detail &&
      (item.badge ?? undefined) === badge
    )
  })

  if (matchIdx !== -1) {
    const existing = current[matchIdx]
    const sameContent =
      existing.kind === input.kind &&
      existing.title === title &&
      (existing.detail ?? undefined) === detail &&
      (existing.badge ?? undefined) === badge
    const nextCount = sameContent && input.kind !== 'error' ? existing.count + 1 : 1
    const updated: NotificationItem = {
      ...existing,
      kind: input.kind,
      title,
      detail,
      badge,
      duration,
      dedupeKey: input.dedupeKey ?? existing.dedupeKey,
      action: input.action,
      onDismiss: input.onDismiss,
      count: nextCount,
      updatedAt: now,
      revision: existing.revision + 1,
      exiting: false,
    }
    const next = current.slice()
    next.splice(matchIdx, 1)
    next.unshift(updated)
    useNotifications.setState({ items: next })
    scheduleAutoDismiss(updated.id, duration)
    return updated.id
  }

  const id = 'ntf-' + ++seq
  const item: NotificationItem = {
    id,
    kind: input.kind,
    title,
    detail,
    badge,
    duration,
    dedupeKey: input.dedupeKey,
    action: input.action,
    onDismiss: input.onDismiss,
    count: 1,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    exiting: false,
  }

  const next = current.slice()
  const evicted: NotificationItem[] = []
  while (next.length >= MAX_VISIBLE_NOTIFICATIONS) {
    const idx = pickEvictionIndex(next)
    const [victim] = next.splice(idx, 1)
    if (victim) {
      clearItemTimers(victim.id)
      evicted.push(victim)
    }
  }
  next.unshift(item)
  useNotifications.setState({ items: next })
  scheduleAutoDismiss(id, duration)

  for (const victim of evicted) {
    if (victim.onDismiss) {
      try {
        victim.onDismiss()
      } catch {
        /* ignore callback errors */
      }
    }
  }

  return id
}

export function dismissNotification(id: string): void {
  finalizeRemove(id)
}

export function dismissNotificationByKey(dedupeKey: string): void {
  const match = useNotifications.getState().items.find((item) => item.dedupeKey === dedupeKey)
  if (match) finalizeRemove(match.id)
}

export function pauseNotification(id: string): void {
  const entry = timers.get(id)
  if (!entry || entry.paused) return
  const elapsed = Date.now() - entry.startedAt
  const remaining = Math.max(MIN_RESUME_MS, entry.remainingMs - elapsed)
  if (entry.fadeTimer !== undefined) clearTimeout(entry.fadeTimer)
  if (entry.removeTimer !== undefined) clearTimeout(entry.removeTimer)
  entry.fadeTimer = undefined
  entry.removeTimer = undefined
  entry.remainingMs = remaining
  entry.paused = true
  useNotifications.setState((state) => {
    if (!state.items.some((item) => item.id === id && item.exiting)) return state
    return {
      items: state.items.map((item) => (item.id === id ? { ...item, exiting: false } : item)),
    }
  })
}

export function resumeNotification(id: string): void {
  const entry = timers.get(id)
  if (!entry || !entry.paused) return
  if (!useNotifications.getState().items.some((item) => item.id === id)) {
    timers.delete(id)
    return
  }
  scheduleAutoDismiss(id, entry.remainingMs)
}

export function clearNotifications(): void {
  for (const id of Array.from(timers.keys())) {
    clearItemTimers(id)
  }
  if (useNotifications.getState().items.length) {
    useNotifications.setState({ items: [] })
  }
}
