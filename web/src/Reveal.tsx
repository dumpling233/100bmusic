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
  instant?: boolean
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
  instant,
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
  // 翻页或切换筛选时，已经正面朝上的卡不再发牌、翻面或重放特效。
  const [alreadyRevealed] = useState(front)

  return (
    <div
      className="dealt-slot"
      data-restored={alreadyRevealed || undefined}
      data-charge={charging ? 'true' : undefined}
      style={
        {
          '--deal-delay': delay + 'ms',
          '--deal-angle': angle + 'deg',
          '--card-glow': colors[card.rarity],
        } as CSSProperties
      }
    >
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
              <Card record={activeRecord} rarity={card.rarity} thumb={dense} eager={eager} />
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
      {front && !alreadyRevealed && <RevealFx rarity={card.rarity} />}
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
  const toggleOrderRef = useRef<() => void>(() => {})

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

  // 全部开包优先紧凑平铺展示；仅超大批次按 60 张分页保护内存，翻页不触发再开。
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
  let pageTurned = 0
  if (tierFilter) {
    pageTurned = items.length
  } else {
    for (let i = 0; i < items.length; i++) {
      const idx = items[i].index
      if (turned.has(idx)) pageTurned++
      else if (next === -1) next = idx
    }
  }
  nextRef.current = next
  const complete = next === -1
  const locked = busy || overlayOpen
  const showTierStrip = batchTierCounts.length > 1 && (complete || tierFilter !== '')

  useEffect(() => {
    if (prevBatch.current === batch) return
    prevBatch.current = batch
    setTurned(new Set())
    setPlaying(false)
    setPage(1)
    setTierFilter('')
    setHydrated(new Map())
    setFailedCount(0)
    autoPaused.current = false
  }, [batch])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [current, tierFilter])

  // 批量开包先播放覆盖卡片的错峰入场，再自动逐张顺序翻开至最后一张。
  useEffect(() => {
    if (!openedAll || complete || playing || overlayOpen || autoPaused.current) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const dealLeadMs = reduce ? 0 : Math.min(items.length * 22, 380) + 180
    const id = window.setTimeout(() => {
      if (document.hidden || nextRef.current < 0) return
      setPlaying(true)
      step(nextRef.current, false)
    }, dealLeadMs)
    return () => window.clearTimeout(id)
  }, [openedAll, complete, playing, overlayOpen, current, batch, items.length])

  // Only reveal the saved batch. Pausing or leaving must never draw again.
  const turn = useCallback((keys: number[]) => {
    const state = useSession.getState()
    if (state.sound && keys.length) {
      const now = Date.now()
      let best: Rarity | undefined
      let bestRank = -1
      for (let i = 0; i < keys.length; i++) {
        const c = state.batch[keys[i]]
        if (!c) continue
        const r = rarities.indexOf(c.rarity)
        if (r > bestRank) {
          bestRank = r
          best = c.rarity
        }
      }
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
    const delay = flipIntervalMs(items.length, openedAll)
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
      if (e.key === 'ArrowRight' && next >= 0 && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        autoPaused.current = true
        setPlaying(false)
        step(next)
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
    turn(items.map((item) => item.index))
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

  return (
    <main
      inert={busy}
      className={
        'reveal' +
        (openedAll ? ' bulk-reveal' : '') +
        (items.length >= 4 ? ' many-cards' : '') +
        (dense ? ' dense-cards' : '') +
        (items.length > 5 ? ' two-rows' : '')
      }
    >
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
      <div ref={deck} key={tierFilter + ':' + current} className={'dealt count-' + items.length}>
        {items.map(({ card: r, index: id }, i) => {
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
          const delay = openedAll ? Math.min(i * 22, 380) : i * 42
          const angle = openedAll
            ? ((i % 4) - 1.5) * 2.2
            : (i - (items.length - 1) / 2) * 3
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
              instant={tierFilter !== ''}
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
              onChange={(v) => {
                autoPaused.current = false
                setPlaying(false)
                setPage(Number(v))
              }}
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
