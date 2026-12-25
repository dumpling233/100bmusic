import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  Layers,
  LayoutGrid,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { RevealFx, RevealFxStage, type RevealBurstOrigin, type RevealFxHandle } from './RevealFx'
import { BatchMusic, useBatchLibrary } from './BatchMusic'
import { Card, CardBack } from './Card'
import { CardFace } from './CardFace'
import { CosmicSelect } from './CosmicSelect'
import { colors } from './packInfo'
import { chime } from './sound'
import { MelodyCard } from './Melodies'
import { describeMelody } from './melody'
import { useSession, like, likeMelody } from './session'
import type { BatchCard, Recording, RecordingIndex } from './library'
import { rarities, type Melody, type Rarity } from './game'
import './reveal.css'
import './reveal-actions.css'

const pageSize = 60
const FAN_WINDOW_MAX = 8
const FAN_PREV_MAX = 3

type ViewMode = 'fan' | 'grid'

type FanPose = {
  x: number
  y: number
  z: number
  rot: number
  scale: number
  opacity: number
  zIndex: number
  interactive: boolean
}

type FlipSnapshot = {
  fromMode: ViewMode
  rects: Map<number, { left: number; top: number; width: number; height: number; rot: number }>
  stackCenter: { cx: number; cy: number; width: number; height: number } | null
}

function rarityRank(rarity: Rarity) {
  return rarities.indexOf(rarity)
}

function isHighRarity(rarity?: Rarity) {
  if (!rarity) return false
  return rarityRank(rarity) >= 3 // SR and above
}

function suspenseTier(rarity: Rarity): 'mid' | 'high' | 'apex' | undefined {
  if (rarity === 'SEC') return 'apex'
  if (rarity === 'SSR' || rarity === 'UR' || rarity === 'SP' || rarity === 'SSP') return 'high'
  if (rarity === 'SR') return 'mid'
  return undefined
}

/**
 * Rhythmic auto-sequential cadence:
 * Crisp snappy flips (~240ms) for N/UC/R, with dramatic savor beats (~520-720ms)
 * when SR/SSR/UR/SP/SSP/SEC cards reveal so pulls feel tactile and exciting.
 */
export function flipIntervalMs(lastRarity: Rarity | undefined, count: number, bulk: boolean) {
  if (lastRarity === 'SEC') return 720
  if (lastRarity === 'UR' || lastRarity === 'SP' || lastRarity === 'SSP') return 660
  if (lastRarity === 'SSR') return 580
  if (lastRarity === 'SR') return 510
  if (bulk) {
    if (count > 32) return 145
    if (count > 16) return 185
    return 225
  }
  return 240
}

export function getFanWindow(total: number, focusPos: number) {
  if (total <= FAN_WINDOW_MAX) return { winStart: 0, winEnd: total }
  const clampedFocus = Math.max(0, Math.min(total - 1, focusPos))
  const winStart = Math.max(0, Math.min(clampedFocus - FAN_PREV_MAX, total - FAN_WINDOW_MAX))
  const winEnd = Math.min(total, winStart + FAN_WINDOW_MAX)
  return { winStart, winEnd }
}

function getFanPose(rel: number, compact: boolean): FanPose {
  const spread = compact ? 0.78 : 1
  if (rel === 0) {
    return { x: 0, y: 0, z: 24, rot: 0, scale: 1, opacity: 1, zIndex: 20, interactive: true }
  }
  if (rel > 0) {
    const step = Math.min(rel, 5)
    const xs = [0, 28, 48, 64, 74, 78]
    const ys = [0, 7, 15, 22, 27, 30]
    const zs = [24, -16, -34, -52, -68, -80]
    const rots = [0, 5.2, 9.8, 13.6, 15.8, 16.5]
    const scales = [1, 0.955, 0.91, 0.865, 0.825, 0.8]
    const ops = [1, 0.96, 0.86, 0.66, 0.34, 0]
    return {
      x: Math.round(xs[step] * spread),
      y: ys[step],
      z: zs[step],
      rot: rots[step],
      scale: scales[step],
      opacity: ops[step],
      zIndex: Math.max(1, 18 - rel * 2),
      interactive: rel <= 3,
    }
  }
  const back = Math.min(-rel, 4)
  const xs = [0, -38, -64, -82, -92]
  const ys = [0, 9, 19, 28, 35]
  const zs = [24, -14, -32, -50, -66]
  const rots = [0, -6.6, -11.8, -15.6, -17.5]
  const scales = [1, 0.945, 0.89, 0.84, 0.8]
  const ops = [1, 0.94, 0.78, 0.48, 0]
  return {
    x: Math.round(xs[back] * spread),
    y: ys[back],
    z: zs[back],
    rot: rots[back],
    scale: scales[back],
    opacity: ops[back],
    zIndex: Math.max(1, 17 + rel * 2),
    interactive: -rel <= 3,
  }
}

function prefersReducedMotion() {
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

const PendingCard = memo(function PendingCard({
  entry,
  rarity,
}: {
  entry: RecordingIndex
  rarity: Rarity
}) {
  return (
    <CardFace className="music-card is-hydrating" grade={rarity} color={colors[rarity]}>
      <div className="card-meta">
        <span>
          <b className="card-rank">{rarity}</b>
          录音版本
        </span>
        <span>{entry.year}</span>
      </div>
      <div className="sleeve-box">
        <div className="vinyl" />
        <span className="release-art pending-art" aria-hidden="true">
          <Disc3 size={28} />
        </span>
      </div>
      <div className="card-text">
        <strong>正在加载曲目…</strong>
        <span title={entry.artist}>{entry.artist}</span>
      </div>
      <div className="card-foot">
        <span>{entry.region ?? '精选曲库'}</span>
        <i />
      </div>
    </CardFace>
  )
})

type SlotProps = {
  id: number
  card: BatchCard
  record?: Recording
  liveMelody?: Melody
  fav: boolean
  front: boolean
  instant?: boolean
  skipDeal?: boolean
  charging: boolean
  isNext: boolean
  delay: number
  angle: number
  dense: boolean
  eager: boolean
  fanRel?: number
  fanPose?: FanPose
  registerSlot: (id: number, el: HTMLDivElement | null) => void
  onTurn: (id: number) => void
  onOpenRecord: (record: Recording, el: HTMLElement) => void
  onOpenMelody: (melody: Melody, el: HTMLElement) => void
}

const RevealSlot = memo(function RevealSlot({
  id,
  card,
  record,
  liveMelody,
  fav,
  front,
  instant,
  skipDeal,
  charging,
  isNext,
  delay,
  angle,
  dense,
  eager,
  fanRel,
  fanPose,
  registerSlot,
  onTurn,
  onOpenRecord,
  onOpenMelody,
}: SlotProps) {
  const isMelody = 'melody' in card
  const entry = 'entry' in card ? card.entry : undefined
  const activeRecord = 'record' in card ? card.record : record
  const title = activeRecord
    ? activeRecord.title
    : isMelody
      ? describeMelody(card.melody).title
      : entry?.artist ?? '录音'
  const canOpen = front && (!!activeRecord || (isMelody && !!liveMelody))
  const canLike = front && (!!activeRecord || !!entry || isMelody)
  // 翻页或切换筛选时，已经正面朝上的卡不再发牌、翻面或重放特效。
  const [alreadyRevealed] = useState(front)
  const isFan = fanPose !== undefined
  const suspense = !front && ((isFan && fanRel === 0) || charging) ? suspenseTier(card.rarity) : undefined

  const slotStyle: CSSProperties = isFan
    ? ({
        '--deal-delay': delay + 'ms',
        '--deal-angle': angle + 'deg',
        '--card-glow': colors[card.rarity],
        '--fan-x': fanPose.x + 'px',
        '--fan-y': fanPose.y + 'px',
        '--fan-z': fanPose.z + 'px',
        '--fan-rot': fanPose.rot + 'deg',
        '--fan-scale': fanPose.scale,
        '--fan-opacity': fanPose.opacity,
        zIndex: fanPose.zIndex,
      } as CSSProperties)
    : ({
        '--deal-delay': delay + 'ms',
        '--deal-angle': angle + 'deg',
        '--card-glow': colors[card.rarity],
      } as CSSProperties)

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      registerSlot(id, node)
    },
    [id, registerSlot],
  )

  return (
    <div
      ref={setRef}
      className={'dealt-slot' + (isFan ? ' is-fan-slot' : '')}
      data-slot-id={id}
      data-fan-rel={isFan ? fanRel : undefined}
      data-fan-inactive={isFan && !fanPose.interactive ? 'true' : undefined}
      data-restored={alreadyRevealed || undefined}
      data-no-deal={skipDeal || alreadyRevealed ? 'true' : undefined}
      data-charge={charging ? 'true' : undefined}
      data-suspense={suspense}
      style={slotStyle}
    >
      {!front && (suspense || charging) && <span className="card-suspense-aura" aria-hidden="true" />}
      <div className="turn" data-front={front} data-instant={instant || alreadyRevealed || undefined}>
        <button
          className="back"
          onClick={() => onTurn(id)}
          disabled={front}
          aria-keyshortcuts={isNext ? 'ArrowRight' : undefined}
          aria-label={'翻开第 ' + (id + 1) + ' 张卡'}
        >
          <CardBack index={id} />
        </button>
        <div className="face" aria-hidden={!front}>
          <button
            type="button"
            disabled={!canOpen}
            className={canOpen ? 'face-content face-clickable' : 'face-content'}
            aria-label={canOpen ? '查看详情 ' + title : undefined}
            onClick={(e) => {
              if (activeRecord) onOpenRecord(activeRecord, e.currentTarget)
              else if (liveMelody) onOpenMelody(liveMelody, e.currentTarget)
            }}
          >
            {activeRecord ? (
              <Card record={activeRecord} rarity={card.rarity} thumb={dense && !isFan} eager={eager} />
            ) : isMelody ? (
              <MelodyCard melody={card.melody} />
            ) : (
              <PendingCard entry={entry!} rarity={card.rarity} />
            )}
          </button>
          <button
            className="like"
            disabled={!canLike}
            aria-label={'喜欢 ' + title}
            aria-pressed={fav}
            onClick={() => {
              if (activeRecord) void like(activeRecord.recordingId)
              else if (entry) void like(entry.recordingId)
              else if (isMelody) void likeMelody(card.melody.id, card.melody.seed)
            }}
          >
            <Heart fill={fav ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>
      {front && !alreadyRevealed && <RevealFx rarity={card.rarity} active={false} />}
    </div>
  )
})

export function Reveal({
  overlayOpen,
  inRoom,
  library,
  listen,
  listenMelody,
  home,
}: {
  overlayOpen: boolean
  inRoom: boolean
  library: (melodies: boolean) => void
  listen: (record: Recording, source?: HTMLElement | null) => void
  listenMelody?: (melody: Melody, source?: HTMLElement | null) => void
  home: () => void
}) {
  const batch = useSession((s) => s.batch)
  const openedAll = useSession((s) => s.openedAll)
  const collection = useBatchLibrary()
  const busy = useSession((s) => s.busy)
  const directory = useSession((s) => s.directory)

  const [turned, setTurned] = useState<Set<number>>(() => new Set())
  const [playing, setPlaying] = useState(false)
  const [page, setPage] = useState(1)
  const [tierFilter, setTierFilter] = useState<Rarity | ''>('')
  const [hydrated, setHydrated] = useState<Map<string, Recording>>(() => new Map())
  const [failedCount, setFailedCount] = useState(0)
  const [retrySeq, setRetrySeq] = useState(0)
  const [viewMode, setViewMode] = useState<ViewMode>(() => (batch.length > 1 ? 'fan' : 'grid'))
  const [focusPos, setFocusPos] = useState(0)
  const [compactFan, setCompactFan] = useState(() =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 540px)').matches,
  )

  const deck = useRef<HTMLDivElement>(null)
  const fxStageRef = useRef<RevealFxHandle>(null)
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const flipSnapshotRef = useRef<FlipSnapshot | null>(null)
  const activeFlipAnimsRef = useRef<Animation[]>([])
  const suppressDealRef = useRef(false)
  const userPickedModeRef = useRef(false)
  const autoTransitionDoneRef = useRef(false)
  const lastFlippedRarityRef = useRef<Rarity | undefined>(undefined)
  const lastChime = useRef(0)
  const autoPaused = useRef(false)
  const prevBatch = useRef(batch)
  const nextRef = useRef(-1)
  const openedAllRef = useRef(openedAll)
  openedAllRef.current = openedAll
  const listenRef = useRef(listen)
  listenRef.current = listen
  const listenMelodyRef = useRef(listenMelody)
  listenMelodyRef.current = listenMelody
  const toggleOrderRef = useRef<() => void>(() => {})
  const suppressClickUntilRef = useRef(0)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startTime: number
    dx: number
    active: boolean
    el: HTMLDivElement | null
  } | null>(null)

  const registerSlot = useCallback((id: number, el: HTMLDivElement | null) => {
    if (el) slotRefs.current.set(id, el)
    else slotRefs.current.delete(id)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 540px)')
    if (!mq) return
    const sync = () => setCompactFan(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  // 本批全量稀有度统计（高阶在前，仅展示实际抽到的稀有度）
  const batchTierCounts = useMemo(() => {
    if (!openedAll || batch.length < 12) return [] as Array<{ rarity: Rarity; count: number }>
    const map = new Map<Rarity, number>()
    for (let i = 0; i < batch.length; i++) {
      const r = batch[i].rarity
      map.set(r, (map.get(r) ?? 0) + 1)
    }
    const list: Array<{ rarity: Rarity; count: number }> = []
    for (let i = rarities.length - 1; i >= 0; i--) {
      const r = rarities[i]
      const count = map.get(r) ?? 0
      if (count > 0) list.push({ rarity: r, count })
    }
    return list
  }, [batch, openedAll])

  // 全部开包按 60 张分页保护内存，翻页不触发再开。
  const filteredPool = useMemo(() => {
    if (!tierFilter) return null
    const list: Array<{ card: BatchCard; index: number }> = []
    for (let i = 0; i < batch.length; i++) {
      if (batch[i].rarity === tierFilter) list.push({ card: batch[i], index: i })
    }
    return list
  }, [batch, tierFilter])

  const totalItems = filteredPool ? filteredPool.length : batch.length
  const pages = openedAll ? Math.max(1, Math.ceil(totalItems / pageSize)) : 1
  const current = Math.min(page, Math.max(1, pages))
  const start = (current - 1) * pageSize
  const items = useMemo(() => {
    if (filteredPool) return filteredPool.slice(start, start + pageSize)
    const slice = openedAll ? batch.slice(start, start + pageSize) : batch
    return slice.map((card, i) => ({ card, index: start + i }))
  }, [batch, filteredPool, openedAll, start])

  const effectiveMode: ViewMode = items.length <= 1 || tierFilter !== '' ? 'grid' : viewMode
  const effectiveModeRef = useRef<ViewMode>(effectiveMode)
  effectiveModeRef.current = effectiveMode
  const safeFocusPos = Math.max(0, Math.min(Math.max(0, items.length - 1), focusPos))

  const pageOptions = useMemo(
    () =>
      pages > 2
        ? Array.from({ length: pages }, (_, idx) => {
            const p = idx + 1
            const from = idx * pageSize + 1
            const to = Math.min(totalItems, p * pageSize)
            return {
              value: String(p),
              label: `第 ${p} 页`,
              meta: `${from}-${to} 张`,
            }
          })
        : [],
    [pages, totalItems],
  )

  // 当前页流式补全未载入的录音详情：仅请求当前页（最多 60 张），每完成一个分片按帧合并更新。
  const pendingKey = useMemo(() => {
    if (!directory) return ''
    const ids: string[] = []
    for (let i = 0; i < items.length; i++) {
      const c = items[i].card
      if ('entry' in c) ids.push(c.entry.recordingId)
    }
    return ids.join('\0')
  }, [directory, items])

  useEffect(() => {
    if (!directory || !pendingKey) {
      setFailedCount(0)
      return
    }
    const ids = pendingKey.split('\0')
    const controller = new AbortController()
    const pendingFlush: Recording[] = []
    let rafId = 0

    const flush = () => {
      rafId = 0
      if (!pendingFlush.length) return
      const chunk = pendingFlush.splice(0, pendingFlush.length)
      setHydrated((prev) => {
        let changed = false
        for (let i = 0; i < chunk.length; i++) {
          if (prev.get(chunk[i].recordingId) !== chunk[i]) {
            changed = true
            break
          }
        }
        if (!changed) return prev
        const next = new Map(prev)
        for (let i = 0; i < chunk.length; i++) next.set(chunk[i].recordingId, chunk[i])
        return next
      })
    }

    const pushChunk = (records: Recording[]) => {
      if (controller.signal.aborted || !records.length) return
      for (let i = 0; i < records.length; i++) pendingFlush.push(records[i])
      if (!rafId) {
        rafId =
          typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(flush)
            : window.setTimeout(flush, 0)
      }
    }

    setFailedCount(0)
    const run = directory.resolveStream
      ? directory.resolveStream(ids, pushChunk, controller.signal)
      : directory.resolve(ids).then(
          (records) => {
            pushChunk(records)
            return { failed: [] as string[] }
          },
          () => ({ failed: ids }),
        )

    void run.then(
      ({ failed }) => {
        if (controller.signal.aborted) return
        if (rafId) {
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
          else window.clearTimeout(rafId)
          flush()
        }
        setFailedCount(failed.length)
      },
      () => {
        if (!controller.signal.aborted) setFailedCount(ids.length)
      },
    )

    return () => {
      controller.abort()
      if (rafId) {
        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
        else window.clearTimeout(rafId)
      }
    }
  }, [directory, pendingKey, retrySeq])

  let next = -1
  let nextPos = -1
  let pageTurned = 0
  if (tierFilter) {
    pageTurned = items.length
  } else {
    for (let i = 0; i < items.length; i++) {
      const idx = items[i].index
      if (turned.has(idx)) pageTurned++
      else if (next === -1) {
        next = idx
        nextPos = i
      }
    }
  }
  nextRef.current = next
  const complete = next === -1
  const locked = busy || overlayOpen
  const showTierStrip = batchTierCounts.length > 1 && (complete || tierFilter !== '')

  const captureFlipSnapshot = useCallback(
    (fromMode: ViewMode) => {
      if (prefersReducedMotion()) {
        flipSnapshotRef.current = null
        return
      }
      const rects = new Map<
        number,
        { left: number; top: number; width: number; height: number; rot: number }
      >()
      let stackCenter: FlipSnapshot['stackCenter'] = null
      slotRefs.current.forEach((el, id) => {
        const rect = el.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const relAttr = el.dataset.fanRel
        const rot =
          fromMode === 'fan' && relAttr !== undefined
            ? getFanPose(Number(relAttr), compactFan).rot
            : 0
        rects.set(id, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          rot,
        })
        if (fromMode === 'fan' && relAttr === '0') {
          stackCenter = {
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2,
            width: rect.width,
            height: rect.height,
          }
        }
      })
      if (!stackCenter && deck.current) {
        const d = deck.current.getBoundingClientRect()
        if (d.width && d.height) {
          stackCenter = {
            cx: d.left + d.width / 2,
            cy: d.top + d.height / 2,
            width: Math.min(240, d.width * 0.55),
            height: Math.min(344, d.height * 0.78),
          }
        }
      }
      if (rects.size > 0 || stackCenter) {
        flipSnapshotRef.current = { fromMode, rects, stackCenter }
      }
    },
    [compactFan],
  )

  const resolveCardBurstOrigin = useCallback(
    (cardId: number | null, isFan: boolean): RevealBurstOrigin => {
      const slotEl = cardId !== null ? slotRefs.current.get(cardId) ?? null : null
      const heroEl =
        slotEl ??
        deck.current?.querySelector<HTMLElement>('.dealt-slot[data-fan-rel="0"]') ??
        null
      const cardW = heroEl?.offsetWidth || heroEl?.getBoundingClientRect().width || 0
      const radius =
        cardW > 0 ? Math.round(Math.max(104, Math.min(152, cardW * 0.62))) : 142

      if (isFan) {
        const deckEl = deck.current
        if (deckEl) {
          const dr = deckEl.getBoundingClientRect()
          if (dr.width > 0 && dr.height > 0) {
            return {
              clientX: dr.left + dr.width * 0.5,
              clientY: dr.top + dr.height * 0.5,
              radius,
            }
          }
        }
        if (heroEl) return { element: heroEl, radius }
        return { x: 0.5, y: 0.44, radius }
      }

      if (slotEl) return { element: slotEl, radius: Math.min(radius, 138) }
      return { x: 0.5, y: 0.44, radius: Math.min(radius, 138) }
    },
    [],
  )

  const transitionViewMode = useCallback(
    (target: ViewMode, userInitiated: boolean) => {
      if (userInitiated) userPickedModeRef.current = true
      if (target === effectiveMode) return
      if (target === 'grid') {
        fxStageRef.current?.setAmbient(null)
      }
      captureFlipSnapshot(effectiveMode)
      suppressDealRef.current = true
      if (target === 'fan' && nextPos >= 0) {
        setFocusPos(nextPos)
      }
      setViewMode(target)
    },
    [captureFlipSnapshot, effectiveMode, nextPos],
  )

  // One-Shot FLIP animation (compositor-only transform + opacity via WAAPI)
  useLayoutEffect(() => {
    const snap = flipSnapshotRef.current
    flipSnapshotRef.current = null
    if (!snap || prefersReducedMotion()) return

    for (const anim of activeFlipAnimsRef.current) {
      try {
        anim.cancel()
      } catch {
        /* ignore */
      }
    }
    activeFlipAnimsRef.current = []

    const vh = window.innerHeight || 900
    let stagger = 0

    slotRefs.current.forEach((el, id) => {
      if (typeof el.animate !== 'function') return
      const last = el.getBoundingClientRect()
      if (!last.width || !last.height) return
      // Skip far-offscreen grid cards to stay locked at 60fps on 60-card pulls
      if (last.bottom < -120 || last.top > vh + 220) return

      const first = snap.rects.get(id)
      const lastCx = last.left + last.width / 2
      const lastCy = last.top + last.height / 2
      const baseW = el.offsetWidth || last.width
      const baseH = el.offsetHeight || last.height

      if (effectiveMode === 'grid') {
        if (first) {
          const dx = first.left + first.width / 2 - lastCx
          const dy = first.top + first.height / 2 - lastCy
          const sx = Math.max(0.45, Math.min(2.2, first.width / Math.max(1, baseW)))
          const sy = Math.max(0.45, Math.min(2.2, first.height / Math.max(1, baseH)))
          const anim = el.animate(
            [
              {
                transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${first.rot.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
              },
              { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
            ],
            {
              duration: 460,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'none',
            },
          )
          activeFlipAnimsRef.current.push(anim)
        } else if (snap.stackCenter && stagger < 18) {
          const rawDx = snap.stackCenter.cx - lastCx
          const rawDy = snap.stackCenter.cy - lastCy
          const dx = Math.max(-280, Math.min(280, rawDx * 0.55))
          const dy = Math.max(-240, Math.min(240, rawDy * 0.55))
          const delay = Math.min(stagger * 14, 180)
          stagger++
          const anim = el.animate(
            [
              {
                opacity: 0,
                transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.84)`,
              },
              {
                opacity: 1,
                transform: 'translate3d(0, 0, 0) scale(1)',
              },
            ],
            {
              duration: 420,
              delay,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'backwards',
            },
          )
          activeFlipAnimsRef.current.push(anim)
        }
      } else if (effectiveMode === 'fan' && first) {
        const relAttr = el.dataset.fanRel
        const pose = getFanPose(relAttr !== undefined ? Number(relAttr) : 0, compactFan)
        const dx = first.left + first.width / 2 - lastCx
        const dy = first.top + first.height / 2 - lastCy
        const sx = Math.max(0.45, Math.min(2.2, first.width / Math.max(1, baseW)))
        const sy = Math.max(0.45, Math.min(2.2, first.height / Math.max(1, baseH)))
        const anim = el.animate(
          [
            {
              transform: `translate3d(${(pose.x + dx).toFixed(1)}px, ${(pose.y + dy).toFixed(1)}px, 0) rotate(0deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
            },
            {
              transform: `translate3d(${pose.x}px, ${pose.y}px, ${pose.z}px) rotate(${pose.rot}deg) scale(${pose.scale})`,
            },
          ],
          {
            duration: 440,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'none',
          },
        )
        activeFlipAnimsRef.current.push(anim)
      }
    })
  }, [effectiveMode, compactFan])

  useEffect(() => {
    return () => {
      for (const anim of activeFlipAnimsRef.current) {
        try {
          anim.cancel()
        } catch {
          /* ignore */
        }
      }
      activeFlipAnimsRef.current = []
    }
  }, [])

  useEffect(() => {
    if (prevBatch.current === batch) return
    prevBatch.current = batch
    fxStageRef.current?.clear()
    setTurned(new Set())
    setPlaying(false)
    setPage(1)
    setTierFilter('')
    setHydrated(new Map())
    setFailedCount(0)
    setFocusPos(0)
    setViewMode(batch.length > 1 ? 'fan' : 'grid')
    autoPaused.current = false
    userPickedModeRef.current = false
    autoTransitionDoneRef.current = false
    suppressDealRef.current = false
    lastFlippedRarityRef.current = undefined
  }, [batch])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [current, tierFilter])

  // 批量开包先播放堆叠错峰入场，再自动逐张顺序翻开至最后一张。
  useEffect(() => {
    if (!openedAll || complete || playing || overlayOpen || autoPaused.current) return
    const reduce = prefersReducedMotion()
    const visibleCount = effectiveMode === 'fan' ? Math.min(items.length, FAN_WINDOW_MAX) : items.length
    const dealLeadMs = reduce ? 0 : Math.min(visibleCount * 22, 220) + 120
    const id = window.setTimeout(() => {
      if (document.hidden || nextRef.current < 0) return
      setPlaying(true)
      step(nextRef.current, false)
    }, dealLeadMs)
    return () => window.clearTimeout(id)
  }, [openedAll, complete, playing, overlayOpen, current, batch, items.length, effectiveMode])

  // 当最后一张翻完时，短暂停留欣赏终章动效后一镜到底 FLIP 展开至宽敞平铺总览。
  useEffect(() => {
    if (
      !complete ||
      effectiveMode !== 'fan' ||
      items.length <= 1 ||
      overlayOpen ||
      userPickedModeRef.current ||
      autoTransitionDoneRef.current
    ) {
      return
    }
    const savorMs = prefersReducedMotion()
      ? 0
      : isHighRarity(lastFlippedRarityRef.current)
        ? 880
        : 600
    const id = window.setTimeout(() => {
      if (document.hidden) return
      autoTransitionDoneRef.current = true
      fxStageRef.current?.setAmbient(null)
      captureFlipSnapshot('fan')
      suppressDealRef.current = true
      setViewMode('grid')
    }, savorMs)
    return () => window.clearTimeout(id)
  }, [complete, effectiveMode, items.length, overlayOpen, captureFlipSnapshot])

  // Only reveal the saved batch. Pausing or leaving must never draw again.
  const turn = useCallback((keys: number[]) => {
    const state = useSession.getState()
    let best: Rarity | undefined
    let bestRank = -1
    let bestId = -1
    for (let i = 0; i < keys.length; i++) {
      const c = state.batch[keys[i]]
      if (!c) continue
      const r = rarities.indexOf(c.rarity)
      if (r > bestRank) {
        bestRank = r
        best = c.rarity
        bestId = keys[i]
      }
    }
    if (best) lastFlippedRarityRef.current = best
    if (best && keys.length) {
      const origin = resolveCardBurstOrigin(
        bestId >= 0 ? bestId : null,
        effectiveModeRef.current === 'fan',
      )
      fxStageRef.current?.triggerBurst(best, origin)
    }
    if (state.sound && keys.length) {
      const now = Date.now()
      // 高阶卡不受 95ms 节流遮挡，确保 UR+/SSR 揭晓始终奏响专属和弦
      const isHighlight = bestRank >= 4
      if (isHighlight || now - lastChime.current >= 95) {
        lastChime.current = now
        chime('flip', best)
      }
    }
    setTurned((prev) => {
      const nextSet = new Set(prev)
      for (let i = 0; i < keys.length; i++) nextSet.add(keys[i])
      return nextSet
    })
  }, [resolveCardBurstOrigin])

  function step(index: number, scroll = !openedAll) {
    if (index < 0) return
    const posInPage = index - start
    if (posInPage >= 0 && posInPage < items.length) {
      setFocusPos(posInPage)
    }
    turn([index])
    if (!scroll || effectiveMode === 'fan') return
    const slot = slotRefs.current.get(index) ?? deck.current?.children[posInPage]
    if (!slot) return
    const rect = slot.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > window.innerHeight - 170)
      slot.scrollIntoView?.({
        block: 'center',
        behavior: prefersReducedMotion() ? 'instant' : 'smooth',
      })
  }

  useEffect(() => {
    if (complete && playing) {
      setPlaying(false)
    }
  }, [complete, playing])

  useEffect(() => {
    if (!playing || complete) return
    if (overlayOpen || document.hidden) {
      setPlaying(false)
      return
    }
    const pause = () => {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', pause)
    const delay = flipIntervalMs(lastFlippedRarityRef.current, items.length, openedAll)
    const id = window.setTimeout(() => step(next, !openedAll), delay)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, complete, next, overlayOpen, items.length, openedAll])

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        locked ||
        e.defaultPrevented ||
        e.repeat ||
        document.querySelector('dialog[open], [data-modal-open="true"]')
      )
        return
      if (e.key === 'Escape') home()
      if (e.key === 'ArrowRight' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (next >= 0) {
          e.preventDefault()
          autoPaused.current = true
          setPlaying(false)
          step(next)
        } else if (effectiveMode === 'fan' && safeFocusPos < items.length - 1) {
          e.preventDefault()
          setFocusPos((p) => Math.min(items.length - 1, p + 1))
        }
      }
      if (
        e.key === 'ArrowLeft' &&
        effectiveMode === 'fan' &&
        safeFocusPos > 0 &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey
      ) {
        e.preventDefault()
        autoPaused.current = true
        setPlaying(false)
        setFocusPos((p) => Math.max(0, p - 1))
      }
      if (
        e.key === ' ' &&
        !complete &&
        items.length > 1 &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !(
          e.target instanceof HTMLElement &&
          e.target.closest('button, input, select, textarea, a, [role="combobox"]')
        )
      ) {
        e.preventDefault()
        toggleOrderRef.current()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [home, locked, next, complete, items.length, effectiveMode, safeFocusPos])

  const handleTurnOne = useCallback(
    (id: number) => {
      if (Date.now() < suppressClickUntilRef.current) return
      if (!openedAllRef.current) {
        autoPaused.current = true
        setPlaying(false)
      }
      const posInPage = id - start
      if (posInPage >= 0 && posInPage < items.length) {
        setFocusPos(posInPage)
      }
      turn([id])
    },
    [turn, start, items.length],
  )

  const handleOpenRecord = useCallback((record: Recording, el: HTMLElement) => {
    if (Date.now() < suppressClickUntilRef.current) return
    autoPaused.current = true
    setPlaying(false)
    listenRef.current(record, el)
  }, [])

  const handleOpenMelody = useCallback((melody: Melody, el: HTMLElement) => {
    if (Date.now() < suppressClickUntilRef.current) return
    autoPaused.current = true
    setPlaying(false)
    listenMelodyRef.current?.(melody, el)
  }, [])

  function flipAll() {
    autoPaused.current = true
    setPlaying(false)
    const remaining: number[] = []
    for (let i = 0; i < items.length; i++) {
      const idx = items[i].index
      if (!turned.has(idx)) remaining.push(idx)
    }
    turn(remaining.length ? remaining : items.map((item) => item.index))
    autoTransitionDoneRef.current = true
    if (effectiveMode === 'fan') {
      fxStageRef.current?.setAmbient(null)
      captureFlipSnapshot('fan')
      suppressDealRef.current = true
      setViewMode('grid')
    }
  }

  function toggleOrder() {
    if (playing) {
      autoPaused.current = true
      setPlaying(false)
      return
    }
    autoPaused.current = false
    step(next, !openedAll)
    setPlaying(true)
  }
  toggleOrderRef.current = toggleOrder

  function selectTier(nextTier: Rarity | '') {
    if (nextTier === tierFilter) return
    setPlaying(false)
    setTierFilter(nextTier)
    setPage(1)
    setViewMode('grid')
  }

  function changePage(targetPage: number) {
    autoPaused.current = false
    setPlaying(false)
    setPage(targetPage)
    setFocusPos(0)
    suppressDealRef.current = false
    // 检查目标页是否尚未翻完；未翻完且非手动锁定模式时启用流畅堆叠模式
    const targetStart = (targetPage - 1) * pageSize
    const targetEnd = Math.min(totalItems, targetStart + pageSize)
    let allFlipped = true
    for (let idx = targetStart; idx < targetEnd; idx++) {
      if (!turned.has(idx)) {
        allFlipped = false
        break
      }
    }
    if (allFlipped) {
      autoTransitionDoneRef.current = true
      setViewMode('grid')
    } else {
      autoTransitionDoneRef.current = false
      if (!userPickedModeRef.current && targetEnd - targetStart > 1) {
        setViewMode('fan')
      }
    }
  }

  // Interactive horizontal swipe/peel gesture on the Fan Deck stage
  const handleStagePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (effectiveMode !== 'fan' || locked || e.button > 0) return
      const target = e.target as HTMLElement | null
      if (target?.closest('.like, .fan-nav-btn')) return
      const activeItem = items[safeFocusPos]
      const activeEl = activeItem ? slotRefs.current.get(activeItem.index) ?? null : null
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: Date.now(),
        dx: 0,
        active: false,
        el: activeEl,
      }
    },
    [effectiveMode, locked, items, safeFocusPos],
  )

  const handleStagePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (!drag.active) {
      if (Math.abs(dx) < 10) return
      if (Math.abs(dy) > Math.abs(dx) * 1.1) {
        dragRef.current = null
        return
      }
      drag.active = true
      if (drag.el) drag.el.dataset.dragging = 'true'
    }
    drag.dx = dx
    if (drag.el) {
      const clamped = Math.sign(dx) * Math.min(Math.abs(dx), 145)
      drag.el.style.setProperty('--drag-x', clamped.toFixed(1) + 'px')
      drag.el.style.setProperty('--drag-rot', (clamped * 0.065).toFixed(2) + 'deg')
    }
  }, [])

  const finishStageDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      dragRef.current = null
      if (drag.el) {
        delete drag.el.dataset.dragging
        drag.el.style.removeProperty('--drag-x')
        drag.el.style.removeProperty('--drag-rot')
      }
      if (!drag.active || cancelled) return
      suppressClickUntilRef.current = Date.now() + 180
      const dt = Math.max(16, Date.now() - drag.startTime)
      const velocity = Math.abs(drag.dx) / dt
      const triggered = Math.abs(drag.dx) >= 50 || (Math.abs(drag.dx) >= 24 && velocity >= 0.4)
      if (!triggered) return

      const activeItem = items[safeFocusPos]
      if (!activeItem) return
      const activeFront = tierFilter !== '' || turned.has(activeItem.index)
      autoPaused.current = true
      setPlaying(false)

      if (!activeFront) {
        // Swipe left (or either way on card 0) peels & flips the top card!
        if (drag.dx < 0 || safeFocusPos === 0) {
          turn([activeItem.index])
        } else {
          setFocusPos((p) => Math.max(0, p - 1))
        }
      } else if (drag.dx < 0) {
        if (safeFocusPos < items.length - 1) {
          setFocusPos((p) => Math.min(items.length - 1, p + 1))
        }
      } else if (safeFocusPos > 0) {
        setFocusPos((p) => Math.max(0, p - 1))
      }
    },
    [items, safeFocusPos, tierFilter, turned, turn],
  )

  const allMelodies = useMemo(
    () => batch.length > 0 && batch.every((card) => 'melody' in card),
    [batch],
  )
  const dense = items.length >= 7
  const musicAbove = batch.length >= 7
  const eager = items.length <= 5
  const music = complete && batch.length > 1 && (
    <BatchMusic
      key={tierFilter}
      cards={batch}
      library={collection}
      ready={hydrated}
      tier={tierFilter}
      disabled={locked}
    />
  )

  const { winStart, winEnd } = useMemo(
    () =>
      effectiveMode === 'fan'
        ? getFanWindow(items.length, safeFocusPos)
        : { winStart: 0, winEnd: items.length },
    [effectiveMode, items.length, safeFocusPos],
  )

  const renderedItems = useMemo(
    () => (effectiveMode === 'fan' ? items.slice(winStart, winEnd) : items),
    [effectiveMode, items, winStart, winEnd],
  )

  const activeItem = items[safeFocusPos]
  const activeFront = activeItem ? tierFilter !== '' || turned.has(activeItem.index) : false

  // Sync Fan Mode volumetric anticipation / spotlight ambient shimmer on shared canvas
  useEffect(() => {
    const stage = fxStageRef.current
    if (!stage) return
    if (
      effectiveMode !== 'fan' ||
      overlayOpen ||
      !activeItem ||
      !isHighRarity(activeItem.card.rarity)
    ) {
      stage.setAmbient(null)
      return
    }
    const origin = resolveCardBurstOrigin(activeItem.index, true)
    stage.setAmbient(activeItem.card.rarity, origin)
  }, [effectiveMode, overlayOpen, activeItem, activeFront, safeFocusPos, resolveCardBurstOrigin])

  const progressRatio =
    items.length > 0
      ? effectiveMode === 'fan'
        ? (safeFocusPos + 1) / items.length
        : pageTurned / items.length
      : 1

  const showStageBar = items.length > 1 && tierFilter === ''

  return (
    <main
      inert={busy}
      className={
        'reveal' +
        (openedAll ? ' bulk-reveal' : '') +
        (items.length >= 4 ? ' many-cards' : '') +
        (dense ? ' dense-cards' : '') +
        (items.length > 5 ? ' two-rows' : '') +
        (effectiveMode === 'fan' ? ' is-fan-mode' : ' is-grid-mode')
      }
      data-view-mode={effectiveMode}
    >
      <RevealFxStage ref={fxStageRef} mode="fixed" />
      {showStageBar && (
        <div className="reveal-stage-bar">
          <div className="reveal-progress-pill" aria-live="polite">
            <span className="reveal-progress-count">
              <b>{effectiveMode === 'fan' ? safeFocusPos + 1 : pageTurned}</b>
              <i>/</i>
              <span>{items.length}</span>
            </span>
            <span className="reveal-progress-track" aria-hidden="true">
              <span
                className="reveal-progress-fill"
                style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, progressRatio))})` }}
              />
            </span>
            {effectiveMode === 'fan' && !complete && pageTurned > 0 && (
              <span className="reveal-progress-sub">已翻 {pageTurned}</span>
            )}
          </div>
          <div className="reveal-mode-switch" role="group" aria-label="切换展示模式">
            <button
              type="button"
              className={effectiveMode === 'fan' ? 'is-active' : undefined}
              aria-pressed={effectiveMode === 'fan'}
              disabled={locked}
              onClick={() => transitionViewMode('fan', true)}
            >
              <Layers size={14} />
              <span>扇形</span>
            </button>
            <button
              type="button"
              className={effectiveMode === 'grid' ? 'is-active' : undefined}
              aria-pressed={effectiveMode === 'grid'}
              disabled={locked}
              onClick={() => transitionViewMode('grid', true)}
            >
              <LayoutGrid size={14} />
              <span>平铺</span>
            </button>
          </div>
        </div>
      )}

      {musicAbove && complete && (
        <div className="reveal-tools">
          <div>
            {showTierStrip && (
              <div className="reveal-tier-strip" role="group" aria-label="按稀有度筛选本批卡片">
                <button
                  type="button"
                  className={'reveal-tier-pill' + (tierFilter === '' ? ' is-active' : '')}
                  aria-pressed={tierFilter === ''}
                  onClick={() => selectTier('')}
                >
                  <span>全部</span>
                  <b>{batch.length}</b>
                </button>
                {batchTierCounts.map(({ rarity, count }) => (
                  <button
                    key={rarity}
                    type="button"
                    className={'reveal-tier-pill' + (tierFilter === rarity ? ' is-active' : '')}
                    aria-pressed={tierFilter === rarity}
                    style={{ '--tier-color': colors[rarity] } as CSSProperties}
                    onClick={() => selectTier(tierFilter === rarity ? '' : rarity)}
                  >
                    <i aria-hidden="true" />
                    <span>{rarity}</span>
                    <b>{count}</b>
                  </button>
                ))}
              </div>
            )}
            {music}
          </div>
        </div>
      )}

      <div
        className={effectiveMode === 'fan' ? 'fan-stage' : 'grid-stage'}
        onPointerDown={effectiveMode === 'fan' ? handleStagePointerDown : undefined}
        onPointerMove={effectiveMode === 'fan' ? handleStagePointerMove : undefined}
        onPointerUp={effectiveMode === 'fan' ? (e) => finishStageDrag(e, false) : undefined}
        onPointerCancel={effectiveMode === 'fan' ? (e) => finishStageDrag(e, true) : undefined}
      >
        {effectiveMode === 'fan' && (
          <>
            <button
              type="button"
              className="fan-nav-btn fan-nav-prev"
              aria-label="上一张卡"
              disabled={locked || safeFocusPos <= 0}
              onClick={() => {
                autoPaused.current = true
                setPlaying(false)
                setFocusPos((p) => Math.max(0, p - 1))
              }}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="fan-nav-btn fan-nav-next"
              aria-label="下一张卡"
              disabled={locked || safeFocusPos >= items.length - 1}
              onClick={() => {
                autoPaused.current = true
                setPlaying(false)
                setFocusPos((p) => Math.min(items.length - 1, p + 1))
              }}
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}

        <div
          ref={deck}
          key={tierFilter + ':' + current}
          className={
            'dealt count-' +
            items.length +
            (effectiveMode === 'fan' ? ' dealt-fan' : ' dealt-grid')
          }
        >
          {renderedItems.map(({ card: r, index: id }, idxInWindow) => {
            const posInPage = effectiveMode === 'fan' ? winStart + idxInWindow : idxInWindow
            const front = tierFilter !== '' || turned.has(id)
            const isMelody = 'melody' in r
            const resolvedRecord =
              'record' in r
                ? r.record
                : 'entry' in r
                  ? (hydrated.get(r.entry.recordingId) ?? directory?.peek?.(r.entry.recordingId))
                  : undefined
            const liveMelody = isMelody ? (collection.tunes.get(r.melody.seed) ?? r.melody) : undefined
            const fav = isMelody
              ? !!liveMelody?.favorite
              : !!collection.records.get('record' in r ? r.record.recordingId : r.entry.recordingId)?.favorite
            const delay = openedAll ? Math.min(posInPage * 22, 260) : Math.min(posInPage * 40, 280)
            const angle = openedAll
              ? ((posInPage % 4) - 1.5) * 2.2
              : (posInPage - (items.length - 1) / 2) * 3
            const charging = playing && !front && id === next
            const rel = effectiveMode === 'fan' ? posInPage - safeFocusPos : undefined
            const pose = rel !== undefined ? getFanPose(rel, compactFan) : undefined
            const slotEager = effectiveMode === 'fan' ? Math.abs(rel ?? 9) <= 2 : eager

            return (
              <RevealSlot
                key={id}
                id={id}
                card={r}
                record={resolvedRecord}
                liveMelody={liveMelody}
                fav={fav}
                front={front}
                instant={tierFilter !== ''}
                skipDeal={suppressDealRef.current}
                charging={charging}
                isNext={id === next}
                delay={delay}
                angle={angle}
                dense={dense}
                eager={slotEager}
                fanRel={rel}
                fanPose={pose}
                registerSlot={registerSlot}
                onTurn={handleTurnOne}
                onOpenRecord={handleOpenRecord}
                onOpenMelody={handleOpenMelody}
              />
            )
          })}
        </div>

        {effectiveMode === 'fan' && (
          <p className="fan-hint">
            {activeFront
              ? safeFocusPos < items.length - 1
                ? '点击卡面查看详情 · 左右滑动继续翻看'
                : '点击卡面查看详情 · 可切换平铺总览'
              : '轻点翻开卡面 · 左右滑动切换堆叠'}
          </p>
        )}
      </div>

      {!musicAbove && music}
      {failedCount > 0 && (
        <div className="reveal-retry" role="alert">
          <span>部分卡片详情加载失败（{failedCount} 张），收藏已保存。</span>
          <button type="button" className="secondary" onClick={() => setRetrySeq((n) => n + 1)}>
            <RefreshCw size={14} /> 重试加载
          </button>
        </div>
      )}

      {pages > 1 && (
        <div className="record-pages reveal-pages" role="group" aria-label="开包结果分页">
          <button
            disabled={locked || current === 1}
            onClick={() => changePage(current - 1)}
          >
            <ChevronLeft size={15} /> 上一页
          </button>
          <span aria-live="polite">
            {current} / {pages}
          </span>
          <button
            disabled={locked || current === pages}
            onClick={() => changePage(current + 1)}
          >
            下一页 <ChevronRight size={15} />
          </button>
          {pages > 2 && (
            <CosmicSelect
              variant="compact"
              className="reveal-page-jump"
              ariaLabel="跳转至开包结果页"
              value={String(current)}
              triggerLabel={`跳至第 ${current} 页`}
              options={pageOptions}
              disabled={locked}
              menuAlign="right"
              onChange={(v) => changePage(Number(v))}
            />
          )}
        </div>
      )}

      <div key={complete ? 'result' : 'turn'} className="actions reveal-actions">
        {complete ? (
          <>
            <button className="secondary" disabled={locked} onClick={() => library(allMelodies)}>
              <BookOpen size={16} />
              查看图鉴
            </button>
            <button className="cta" disabled={locked} onClick={home}>
              {inRoom ? '返回收藏室' : '返回主页'}
            </button>
          </>
        ) : (
          <>
            {items.length > 1 && (
              <button className="secondary play-order" disabled={locked} onClick={toggleOrder}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
                {playing ? '暂停翻开' : pageTurned > 0 ? '继续翻开' : '顺序翻开'}
              </button>
            )}
            <button className="cta flip-all" disabled={locked} onClick={flipAll}>
              <Sparkles size={16} />
              全部翻开
            </button>
          </>
        )}
      </div>
    </main>
  )
}
