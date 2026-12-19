import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Heart,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react'
import { RevealFx } from './RevealFx'
import { Card, CardBack } from './Card'
import { colors } from './packInfo'
import { chime } from './sound'
import { MelodyCard } from './Melodies'
import { describeMelody } from './melody'
import { useSession, like, likeMelody } from './session'
import type { Recording } from './library'
import type { Melody } from './game'
import './reveal.css'
import './reveal-actions.css'

const pageSize = 60

function flipIntervalMs(count: number, bulk: boolean) {
  if (!bulk) return 850
  if (count <= 6) return 200
  if (count <= 16) return 115
  if (count <= 32) return 75
  return 48
}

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
  const { batch, openedAll, owned, melodies, busy } = useSession()
  const [turned, setTurned] = useState<Set<number>>(() => new Set())
  const [playing, setPlaying] = useState(false)
  const [page, setPage] = useState(1)
  const deck = useRef<HTMLDivElement>(null)
  const lastChime = useRef(0)
  const autoPaused = useRef(false)
  const prevBatch = useRef(batch)
  const nextRef = useRef(-1)

  // 全部开包优先紧凑平铺展示；仅超大批次按 60 张分页保护内存，翻页不触发再开。
  const pages = openedAll ? Math.ceil(batch.length / pageSize) : 1
  const current = Math.min(page, Math.max(1, pages))
  const start = (current - 1) * pageSize
  const cards = openedAll ? batch.slice(start, start + pageSize) : batch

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
  function turn(keys: number[]) {
    if (useSession.getState().sound) {
      const now = Date.now()
      if (now - lastChime.current >= 95) {
        lastChime.current = now
        chime('flip')
      }
    }
    setTurned((prev) => new Set([...prev, ...keys]))
  }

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

  const allMelodies = batch.length > 0 && batch.every((card) => 'melody' in card)

  return (
    <main
      inert={busy}
      className={
        'reveal' +
        (openedAll ? ' bulk-reveal' : '') +
        (cards.length >= 4 ? ' many-cards' : '') +
        (cards.length >= 7 ? ' dense-cards' : '') +
        (cards.length > 5 ? ' two-rows' : '')
      }
    >
      <div ref={deck} key={current} className={'dealt count-' + cards.length}>
        {cards.map((r, i) => {
          const id = start + i
          const front = turned.has(id)
          const real = 'record' in r
          const liveMelody = real ? null : (melodies.find((m) => m.seed === r.melody.seed) ?? r.melody)
          const title = real ? r.record.title : describeMelody(r.melody).title
          const fav = real
            ? owned?.find((o) => o.recordingId === r.record.recordingId)?.favorite
            : liveMelody?.favorite
          const delay = openedAll ? Math.min(i * 22, 380) : i * 42
          const angle = openedAll
            ? ((i % 4) - 1.5) * 2.2
            : (i - (cards.length - 1) / 2) * 3
          const charging = playing && !front && id === next
          const dense = cards.length >= 7
          const eager = cards.length <= 5
          return (
            <div
              className="dealt-slot"
              data-charge={charging ? 'true' : undefined}
              key={id}
              style={
                {
                  '--deal-delay': delay + 'ms',
                  '--deal-angle': angle + 'deg',
                  '--card-glow': colors[r.rarity],
                } as CSSProperties
              }
            >
              <div className="turn" data-front={front}>
                <button
                  className="back"
                  onClick={() => {
                    if (!openedAll) {
                      autoPaused.current = true
                      setPlaying(false)
                    }
                    turn([id])
                  }}
                  disabled={front}
                  aria-keyshortcuts={id === next ? 'ArrowRight' : undefined}
                  aria-label={'翻开第 ' + (id + 1) + ' 张卡'}
                >
                  <CardBack index={id} />
                </button>
                <div
                  className={'face' + (front ? ' face-clickable' : '')}
                  aria-hidden={!front}
                  onClick={
                    front
                      ? (e) => {
                          if ((e.target as HTMLElement).closest('button')) return
                          autoPaused.current = true
                          setPlaying(false)
                          if (real) listen(r.record, e.currentTarget)
                          else if (liveMelody) listenMelody?.(liveMelody, e.currentTarget)
                        }
                      : undefined
                  }
                >
                  {real ? (
                    <Card record={r.record} rarity={r.rarity} thumb={dense} eager={eager} />
                  ) : (
                    <MelodyCard melody={r.melody} />
                  )}
                  <button
                    className="like"
                    disabled={!front}
                    aria-label={'喜欢 ' + title}
                    aria-pressed={!!fav}
                    onClick={() =>
                      real ? like(r.record.recordingId) : likeMelody(r.melody.id, r.melody.seed)
                    }
                  >
                    <Heart fill={fav ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>
              {front && <RevealFx rarity={r.rarity} />}
            </div>
          )
        })}
      </div>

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
