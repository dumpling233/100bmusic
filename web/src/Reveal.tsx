import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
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
const FLIP_DURATION_STD_MS = 680
const FLIP_DURATION_RARE_MS = 820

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
 * Unhurried, rhythmic auto-sequential flip cadence for Grid Mode:
 * Calm, readable pace (~420ms regular / ~320-360ms bulk) so every card's
 * sculptural 3D lift -> flip -> sheen -> landing reads cleanly AND at most
 * ~2 cards ever overlap in 3D on mobile GPUs, with dramatic savor beats on SR+.
 */
export function flipIntervalMs(lastRarity: Rarity | undefined, count: number, bulk: boolean) {
  if (lastRarity === 'SEC') return 980
  if (lastRarity === 'UR' || lastRarity === 'SP' || lastRarity === 'SSP') return 840
  if (lastRarity === 'SSR') return 720
  if (lastRarity === 'SR') return 580
  if (bulk) {
    if (count > 24) return 320
    if (count > 10) return 360
    return 420
  }
  return 420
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
  instant: boolean
  prewarm: boolean
  charging: boolean
  isNext: boolean
  delay: number
  angle: number
  dense: boolean
  eager: boolean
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
  prewarm,
  charging,
  isNext,
  delay,
  angle,
  dense,
  eager,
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
  const rare = isHighRarity(card.rarity)
  const skipAnim = instant || alreadyRevealed || (front && prefersReducedMotion())
  const [settled, setSettled] = useState(() => front)
  const flipping = front && !settled && !skipAnim
  const isFlatSettled = front && (settled || skipAnim)

  useEffect(() => {
    if (!front) {
      setSettled(false)
      return
    }
    if (skipAnim) {
      setSettled(true)
      return
    }
    if (settled) return
    const ms = rare ? FLIP_DURATION_RARE_MS : FLIP_DURATION_STD_MS
    const timer = window.setTimeout(() => setSettled(true), ms + 40)
    return () => window.clearTimeout(timer)
  }, [front, skipAnim, settled, rare])

  const suspense = !front && charging ? suspenseTier(card.rarity) : undefined
  const mountFace = front || prewarm
  const mountBack = !isFlatSettled
  const showRimGlow = flipping && rarityRank(card.rarity) >= 2 // R and above

  const slotStyle: CSSProperties = {
    '--deal-delay': delay + 'ms',
    '--deal-angle': angle + 'deg',
    '--card-glow': colors[card.rarity],
  } as CSSProperties

  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      registerSlot(id, node)
    },
    [id, registerSlot],
  )

  return (
    <div
      ref={setRef}
      className="dealt-slot"
      data-slot-id={id}
      data-restored={alreadyRevealed || undefined}
      data-flipping={flipping ? 'true' : undefined}
      data-settled={isFlatSettled ? 'true' : undefined}
      data-rare={rare ? 'true' : undefined}
      data-charge={charging ? 'true' : undefined}
      data-suspense={suspense}
      style={slotStyle}
    >
      {flipping && <span className="flip-shadow" aria-hidden="true" />}
      {!front && (suspense || charging) && <span className="card-suspense-aura" aria-hidden="true" />}
      {showRimGlow && <span className="flip-rim-glow" aria-hidden="true" />}
      <div
        className="turn"
        data-front={front}
        data-flipping={flipping ? 'true' : undefined}
        data-settled={isFlatSettled ? 'true' : undefined}
        data-instant={instant || alreadyRevealed || undefined}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && flipping) setSettled(true)
        }}
      >
        {mountBack && (
          <button
            className="back"
            onClick={() => onTurn(id)}
            disabled={front}
            aria-keyshortcuts={isNext ? 'ArrowRight' : undefined}
            aria-label={'翻开第 ' + (id + 1) + ' 张卡'}
          >
            <CardBack index={id} />
          </button>
        )}
        {mountFace && (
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
                <Card record={activeRecord} rarity={card.rarity} thumb={dense} eager={eager || prewarm} />
              ) : isMelody ? (
                <MelodyCard melody={card.melody} />
              ) : (
                <PendingCard entry={entry!} rarity={card.rarity} />
              )}
              {flipping && <span className="flip-sheen" aria-hidden="true" />}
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
        )}
      </div>
      {front && !alreadyRevealed && !instant && <RevealFx rarity={card.rarity} active={false} />}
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
  const [instantIds, setInstantIds] = useState<Set<number>>(() => new Set())
  const [playing, setPlaying] = useState(false)
  const [page, setPage] = useState(1)
  const [tierFilter, setTierFilter] = useState<Rarity | ''>('')
  const [hydrated, setHydrated] = useState<Map<string, Recording>>(() => new Map())
  const [failedCount, setFailedCount] = useState(0)
  const [retrySeq, setRetrySeq] = useState(0)

  const deck = useRef<HTMLDivElement>(null)
  const fxStageRef = useRef<RevealFxHandle>(null)
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const scrollRafRef = useRef(0)
  const lastFlippedRarityRef = useRef<Rarity | undefined>(undefined)
  const lastChime = useRef(0)
  const autoPaused = useRef(false)
  const prevBatch = useRef(batch)
  const nextRef = useRef(-1)
  const openedAllRef = useRef(openedAll)
  openedAllRef.current = openedAll
  const itemsLenRef = useRef(0)
  const listenRef = useRef(listen)
  listenRef.current = listen
  const listenMelodyRef = useRef(listenMelody)
  listenMelodyRef.current = listenMelody
  const toggleOrderRef = useRef<() => void>(() => {})

  const registerSlot = useCallback((id: number, el: HTMLDivElement | null) => {
    if (el) slotRefs.current.set(id, el)
    else slotRefs.current.delete(id)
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
  itemsLenRef.current = items.length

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
  let nextSecond = -1
  let pageTurned = 0
  if (tierFilter) {
    pageTurned = items.length
  } else {
    for (let i = 0; i < items.length; i++) {
      const idx = items[i].index
      if (turned.has(idx)) pageTurned++
      else if (next === -1) next = idx
      else if (nextSecond === -1) nextSecond = idx
    }
  }
  nextRef.current = next
  const complete = next === -1
  const locked = busy || overlayOpen
  const showTierStrip = batchTierCounts.length > 1 && (complete || tierFilter !== '')

  const resolveCardBurstOrigin = useCallback((cardId: number | null): RevealBurstOrigin => {
    const slotEl = cardId !== null ? slotRefs.current.get(cardId) ?? null : null
    if (slotEl) {
      const rect = slotEl.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        const radius = Math.round(Math.max(96, Math.min(138, rect.width * 0.62)))
        return {
          clientX: rect.left + rect.width * 0.5,
          clientY: rect.top + rect.height * 0.5,
          radius,
        }
      }
    }
    return { x: 0.5, y: 0.44, radius: 132 }
  }, [])

  useEffect(() => {
    return () => {
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current)
        scrollRafRef.current = 0
      }
    }
  }, [])

  useEffect(() => {
    if (prevBatch.current === batch) return
    prevBatch.current = batch
    fxStageRef.current?.clear()
    setTurned(new Set())
    setInstantIds(new Set())
    setPlaying(false)
    setPage(1)
    setTierFilter('')
    setHydrated(new Map())
    setFailedCount(0)
    autoPaused.current = false
    lastFlippedRarityRef.current = undefined
  }, [batch])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [current, tierFilter])

  // 批量开包先播放错峰落位入场，再自动逐张顺序翻开至最后一张。
  useEffect(() => {
    if (!openedAll || complete || playing || overlayOpen || autoPaused.current) return
    const reduce = prefersReducedMotion()
    const dealLeadMs = reduce ? 0 : Math.min(items.length * 22, 240) + 140
    const id = window.setTimeout(() => {
      if (document.hidden || nextRef.current < 0) return
      setPlaying(true)
      step(nextRef.current, true)
    }, dealLeadMs)
    return () => window.clearTimeout(id)
  }, [openedAll, complete, playing, overlayOpen, current, batch, items.length])

  // Only reveal the saved batch. Pausing or leaving must never draw again.
  const turn = useCallback(
    (keys: number[], markOffscreenInstant = false) => {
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

      // Gate Canvas 2D bursts for silky 60fps on mobile:
      // - N/UC use crisp GPU 3D sheen + shadow only (zero full-screen canvas repaint)
      // - R fires Canvas gleam only on small packs (<= 10 cards)
      // - SR+ ALWAYS triggers volumetric perimeter-framed Canvas burst
      const shouldFireCanvasVfx =
        best !== undefined &&
        keys.length > 0 &&
        (bestRank >= 3 || (bestRank === 2 && itemsLenRef.current <= 10))
      if (shouldFireCanvasVfx && best) {
        const origin = resolveCardBurstOrigin(bestId >= 0 ? bestId : null)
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

      // On bulk "全部翻开", skip 3D animations for far-offscreen cards to eliminate mobile GPU spike
      if (markOffscreenInstant && keys.length > 10) {
        const vh = window.innerHeight || 900
        const offscreen: number[] = []
        for (let i = 0; i < keys.length; i++) {
          const el = slotRefs.current.get(keys[i])
          if (!el) {
            offscreen.push(keys[i])
            continue
          }
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.bottom < -120 || r.top > vh + 160) {
            offscreen.push(keys[i])
          }
        }
        if (offscreen.length) {
          setInstantIds((prev) => {
            const nextInst = new Set(prev)
            for (let i = 0; i < offscreen.length; i++) nextInst.add(offscreen[i])
            return nextInst
          })
        }
      }

      setTurned((prev) => {
        const nextSet = new Set(prev)
        for (let i = 0; i < keys.length; i++) nextSet.add(keys[i])
        return nextSet
      })
    },
    [resolveCardBurstOrigin],
  )

  function step(index: number, scroll = true) {
    if (index < 0) return
    turn([index])
    if (!scroll) return
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current)
    const schedule =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) => window.setTimeout(() => cb(0), 0)
    scrollRafRef.current = schedule(() => {
      scrollRafRef.current = 0
      const slot = slotRefs.current.get(index) ?? deck.current?.children[index - start]
      if (!slot) return
      const rect = slot.getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return
      const vh = window.innerHeight || 800
      const topSafe = 80
      const bottomSafe = Math.max(topSafe + 120, vh - 208)
      if (rect.top < topSafe || rect.bottom > bottomSafe) {
        const usableCenter = Math.max(topSafe + 80, (vh - 148) * 0.48)
        const targetTop = Math.max(0, window.scrollY + rect.top + rect.height * 0.5 - usableCenter)
        if (typeof window.scrollTo === 'function') {
          window.scrollTo({
            top: targetTop,
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          })
        } else {
          slot.scrollIntoView?.({
            block: 'center',
            behavior: prefersReducedMotion() ? 'instant' : 'smooth',
          })
        }
      }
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
    const id = window.setTimeout(() => step(next, true), delay)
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
      if (e.key === 'ArrowRight' && next >= 0 && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        autoPaused.current = true
        setPlaying(false)
        step(next, true)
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
  }, [home, locked, next, complete, items.length])

  const handleTurnOne = useCallback(
    (id: number) => {
      if (!openedAllRef.current) {
        autoPaused.current = true
        setPlaying(false)
      }
      turn([id])
    },
    [turn],
  )

  const handleOpenRecord = useCallback((record: Recording, el: HTMLElement) => {
    autoPaused.current = true
    setPlaying(false)
    listenRef.current(record, el)
  }, [])

  const handleOpenMelody = useCallback((melody: Melody, el: HTMLElement) => {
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
    turn(remaining.length ? remaining : items.map((item) => item.index), true)
  }

  function toggleOrder() {
    if (playing) {
      autoPaused.current = true
      setPlaying(false)
      return
    }
    autoPaused.current = false
    step(next, true)
    setPlaying(true)
  }
  toggleOrderRef.current = toggleOrder

  function selectTier(nextTier: Rarity | '') {
    if (nextTier === tierFilter) return
    setPlaying(false)
    setTierFilter(nextTier)
    setPage(1)
  }

  function changePage(targetPage: number) {
    autoPaused.current = false
    setPlaying(false)
    setPage(targetPage)
  }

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

  const progressRatio = items.length > 0 ? pageTurned / items.length : 1
  const showProgressBar = items.length > 1 && tierFilter === '' && !complete

  return (
    <main
      inert={busy}
      className={
        'reveal is-grid-mode' +
        (openedAll ? ' bulk-reveal' : '') +
        (items.length >= 4 ? ' many-cards' : '') +
        (dense ? ' dense-cards' : '') +
        (items.length > 5 ? ' two-rows' : '')
      }
      data-view-mode="grid"
    >
      <RevealFxStage ref={fxStageRef} mode="fixed" />
      {showProgressBar && (
        <div className="reveal-stage-bar">
          <div className="reveal-progress-pill" aria-live="polite">
            <span className="reveal-progress-count">
              <b>{pageTurned}</b>
              <i>/</i>
              <span>{items.length}</span>
            </span>
            <span className="reveal-progress-track" aria-hidden="true">
              <span
                className="reveal-progress-fill"
                style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, progressRatio))})` }}
              />
            </span>
            <span className="reveal-progress-sub">
              {playing ? '顺序翻开中' : '轻点翻开卡面'}
            </span>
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

      <div className="grid-stage">
        <div
          ref={deck}
          key={tierFilter + ':' + current}
          className={'dealt dealt-grid count-' + items.length}
        >
          {items.map(({ card: r, index: id }, posInPage) => {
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
            const delay = openedAll ? Math.min(posInPage * 20, 240) : Math.min(posInPage * 38, 260)
            const angle = openedAll
              ? ((posInPage % 4) - 1.5) * 1.8
              : (posInPage - (items.length - 1) / 2) * 2.5
            const charging = playing && !front && id === next
            const prewarm = !front && (id === next || id === nextSecond)

            return (
              <RevealSlot
                key={id}
                id={id}
                card={r}
                record={resolvedRecord}
                liveMelody={liveMelody}
                fav={fav}
                front={front}
                instant={tierFilter !== '' || instantIds.has(id)}
                prewarm={prewarm}
                charging={charging}
                isNext={id === next}
                delay={delay}
                angle={angle}
                dense={dense}
                eager={eager}
                registerSlot={registerSlot}
                onTurn={handleTurnOne}
                onOpenRecord={handleOpenRecord}
                onOpenMelody={handleOpenMelody}
              />
            )
          })}
        </div>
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
          <button disabled={locked || current === 1} onClick={() => changePage(current - 1)}>
            <ChevronLeft size={15} /> 上一页
          </button>
          <span aria-live="polite">
            {current} / {pages}
          </span>
          <button disabled={locked || current === pages} onClick={() => changePage(current + 1)}>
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
