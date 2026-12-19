import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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
import { RevealFx } from './RevealFx'
import { Card, CardBack } from './Card'
import { CardFace } from './CardFace'
import { colors } from './packInfo'
import { chime } from './sound'
import { MelodyCard } from './Melodies'
import { describeMelody } from './melody'
import { useSession, like, likeMelody } from './session'
import type { BatchCard, Recording, RecordingIndex } from './library'
import type { Melody, Rarity } from './game'
import './reveal.css'
import './reveal-actions.css'

const pageSize = 60

function flipIntervalMs(count: number, bulk: boolean) {
  if (!bulk) return 850
  if (count <= 6) return 190
  if (count <= 16) return 130
  if (count <= 32) return 95
  return 72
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
  charging: boolean
  isNext: boolean
  delay: number
  angle: number
  dense: boolean
  eager: boolean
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
  charging,
  isNext,
  delay,
  angle,
  dense,
  eager,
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

  return (
    <div
      className="dealt-slot"
      data-charge={charging ? 'true' : undefined}
      style={
        {
          '--deal-delay': delay + 'ms',
          '--deal-angle': angle + 'deg',
          '--card-glow': colors[card.rarity],
        } as CSSProperties
      }
    >
      <div className="turn" data-front={front}>
        <button
          className="back"
          onClick={() => onTurn(id)}
          disabled={front}
          aria-keyshortcuts={isNext ? 'ArrowRight' : undefined}
          aria-label={'翻开第 ' + (id + 1) + ' 张卡'}
        >
          <CardBack index={id} />
        </button>
        <div
          className={'face' + (canOpen ? ' face-clickable' : '')}
          aria-hidden={!front}
          onClick={
            canOpen
              ? (e) => {
                  if ((e.target as HTMLElement).closest('button')) return
                  if (activeRecord) onOpenRecord(activeRecord, e.currentTarget)
                  else if (isMelody && liveMelody) onOpenMelody(liveMelody, e.currentTarget)
                }
              : undefined
          }
        >
          {activeRecord ? (
            <Card record={activeRecord} rarity={card.rarity} thumb={dense} eager={eager} />
          ) : isMelody ? (
            <MelodyCard melody={card.melody} />
          ) : (
            <PendingCard entry={entry!} rarity={card.rarity} />
          )}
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
      {front && <RevealFx rarity={card.rarity} />}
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
  const owned = useSession((s) => s.owned)
  const melodies = useSession((s) => s.melodies)
  const busy = useSession((s) => s.busy)
  const directory = useSession((s) => s.directory)

  const [turned, setTurned] = useState<Set<number>>(() => new Set())
  const [playing, setPlaying] = useState(false)
  const [page, setPage] = useState(1)
  const [hydrated, setHydrated] = useState<Map<string, Recording>>(() => new Map())
  const [failedCount, setFailedCount] = useState(0)
  const [retrySeq, setRetrySeq] = useState(0)

  const deck = useRef<HTMLDivElement>(null)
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

  // 全部开包优先紧凑平铺展示；仅超大批次按 60 张分页保护内存，翻页不触发再开。
  const pages = openedAll ? Math.ceil(batch.length / pageSize) : 1
  const current = Math.min(page, Math.max(1, pages))
  const start = (current - 1) * pageSize
  const cards = useMemo(
    () => (openedAll ? batch.slice(start, start + pageSize) : batch),
    [batch, openedAll, start],
  )

  // O(1) 哈希索引，彻底消除每张翻卡时对全量 owned / melodies 的线性查找。
  const ownedFav = useMemo(() => {
    const map = new Map<string, boolean>()
    if (owned) {
      for (let i = 0; i < owned.length; i++) {
        if (owned[i].favorite) map.set(owned[i].recordingId, true)
      }
    }
    return map
  }, [owned])

  const melodyMap = useMemo(() => {
    const map = new Map<number, Melody>()
    for (let i = 0; i < melodies.length; i++) {
      map.set(melodies[i].seed, melodies[i])
    }
    return map
  }, [melodies])

  // 当前页流式补全未载入的录音详情：仅请求当前页（最多 60 张），每完成一个分片按帧合并更新。
  const pendingKey = useMemo(() => {
    if (!directory) return ''
    const ids: string[] = []
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i]
      if ('entry' in c) ids.push(c.entry.recordingId)
    }
    return ids.join('\0')
  }, [directory, cards])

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
  let pageTurned = 0
  for (let i = 0; i < cards.length; i++) {
    if (turned.has(start + i)) pageTurned++
    else if (next === -1) next = start + i
  }
  nextRef.current = next
  const complete = next === -1
  const locked = busy || overlayOpen

  useEffect(() => {
    if (prevBatch.current === batch) return
    prevBatch.current = batch
    setTurned(new Set())
    setPlaying(false)
    setPage(1)
    setHydrated(new Map())
    setFailedCount(0)
    autoPaused.current = false
  }, [batch])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [current])

  // 批量开包先播放覆盖卡片的错峰入场，再自动逐张顺序翻开至最后一张。
  useEffect(() => {
    if (!openedAll || complete || playing || overlayOpen || autoPaused.current) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const dealLeadMs = reduce ? 0 : Math.min(cards.length * 22, 380) + 180
    const id = window.setTimeout(() => {
      if (document.hidden || nextRef.current < 0) return
      setPlaying(true)
      step(nextRef.current, false)
    }, dealLeadMs)
    return () => window.clearTimeout(id)
  }, [openedAll, complete, playing, overlayOpen, current, batch])

  // Only reveal the saved batch. Pausing or leaving must never draw again.
  const turn = useCallback((keys: number[]) => {
    if (useSession.getState().sound) {
      const now = Date.now()
      if (now - lastChime.current >= 95) {
        lastChime.current = now
        chime('flip')
      }
    }
    setTurned((prev) => {
      const nextSet = new Set(prev)
      for (let i = 0; i < keys.length; i++) nextSet.add(keys[i])
      return nextSet
    })
  }, [])

  function step(index: number, scroll = !openedAll) {
    if (index < 0) return
    turn([index])
    if (!scroll) return
    const slot = deck.current?.children[index - start]
    if (!slot) return
    const rect = slot.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > window.innerHeight - 170)
      slot.scrollIntoView?.({
        block: 'center',
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
  }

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
    const delay = flipIntervalMs(cards.length, openedAll)
    const id = window.setTimeout(() => step(next, !openedAll), delay)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, complete, next, overlayOpen, cards.length, openedAll])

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
        step(next)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [home, locked, next])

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
    turn(cards.map((_, i) => start + i))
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

  const allMelodies = useMemo(
    () => batch.length > 0 && batch.every((card) => 'melody' in card),
    [batch],
  )
  const dense = cards.length >= 7
  const eager = cards.length <= 5

  return (
    <main
      inert={busy}
      className={
        'reveal' +
        (openedAll ? ' bulk-reveal' : '') +
        (cards.length >= 4 ? ' many-cards' : '') +
        (dense ? ' dense-cards' : '') +
        (cards.length > 5 ? ' two-rows' : '')
      }
    >
      <div ref={deck} key={current} className={'dealt count-' + cards.length}>
        {cards.map((r, i) => {
          const id = start + i
          const front = turned.has(id)
          const isMelody = 'melody' in r
          const resolvedRecord =
            'record' in r
              ? r.record
              : 'entry' in r
                ? (hydrated.get(r.entry.recordingId) ?? directory?.peek?.(r.entry.recordingId))
                : undefined
          const liveMelody = isMelody ? (melodyMap.get(r.melody.seed) ?? r.melody) : undefined
          const fav = isMelody
            ? !!liveMelody?.favorite
            : !!ownedFav.get('record' in r ? r.record.recordingId : r.entry.recordingId)
          const delay = openedAll ? Math.min(i * 22, 380) : i * 42
          const angle = openedAll
            ? ((i % 4) - 1.5) * 2.2
            : (i - (cards.length - 1) / 2) * 3
          const charging = playing && !front && id === next
          return (
            <RevealSlot
              key={id}
              id={id}
              card={r}
              record={resolvedRecord}
              liveMelody={liveMelody}
              fav={fav}
              front={front}
              charging={charging}
              isNext={id === next}
              delay={delay}
              angle={angle}
              dense={dense}
              eager={eager}
              onTurn={handleTurnOne}
              onOpenRecord={handleOpenRecord}
              onOpenMelody={handleOpenMelody}
            />
          )
        })}
      </div>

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
            onClick={() => {
              autoPaused.current = false
              setPlaying(false)
              setPage(current - 1)
            }}
          >
            <ChevronLeft size={15} /> 上一页
          </button>
          <span aria-live="polite">
            {current} / {pages}
          </span>
          <button
            disabled={locked || current === pages}
            onClick={() => {
              autoPaused.current = false
              setPlaying(false)
              setPage(current + 1)
            }}
          >
            下一页 <ChevronRight size={15} />
          </button>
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
            {cards.length > 1 && (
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
