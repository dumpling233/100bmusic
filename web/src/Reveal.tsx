import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Headphones,
  Heart,
  Layers,
  PackageOpen,
  Pause,
  Play,
  ShoppingBag,
  Sparkles,
} from 'lucide-react'
import { RevealFx } from './RevealFx'
import { Card, CardBack } from './Card'
import { chime } from './sound'
import { MelodyCard, PlayMelody } from './Melodies'
import { describeMelody } from './melody'
import { colors, stockInfo, stockPacks } from './packInfo'
import { cardXP } from './game'
import { trophies } from './trophies'
import { useSession, like, likeMelody } from './session'
import type { DrawQuantity, Recording } from './library'
import type { AlbumProgress } from './progress'
import './reveal.css'
import './reveal-actions.css'

type ShowAlbum = (albumId: string) => void
const pageSize = 10

export function Reveal({
  overlayOpen,
  inRoom,
  library,
  listen,
  home,
  progress,
  showAlbum,
  again,
  supply,
}: {
  overlayOpen: boolean
  inRoom: boolean
  library: (melodies: boolean) => void
  listen: (record: Recording) => void
  home: () => void
  progress: AlbumProgress[]
  showAlbum: ShowAlbum
  again?: (quantity: DrawQuantity) => void
  supply?: () => void
}) {
  const { batch, openedAll, openedLabel, owned, receipt, melodies, quantity, busy, pack, game } = useSession()
  const [turned, setTurned] = useState<Set<number>>(() => new Set())
  const [playing, setPlaying] = useState(false)
  const [page, setPage] = useState(1)
  const deck = useRef<HTMLDivElement>(null)
  // 全部开包只分页展示一次结算的结果，翻页不会触发翻卡或再次开包。
  const pages = openedAll ? Math.ceil(batch.length / pageSize) : 1
  const start = (page - 1) * pageSize
  const cards = openedAll ? batch.slice(start, start + pageSize) : batch
  const next = openedAll ? -1 : batch.findIndex((_, i) => !turned.has(i))
  const complete = next === -1
  const stock = complete && !openedAll && !inRoom && pack !== 'theme' ? pack : null
  const remaining = stock ? game.stock[stock] : 0
  const total = stockPacks.reduce((sum, kind) => sum + game.stock[kind], 0)
  const repeatOne = !!stock && !!again && remaining > 0
  const repeatAll = !!stock && !!again && total > 1
  const market = !!supply && (openedAll || (!!stock && !remaining))
  const repeatActions = repeatOne || repeatAll || market
  const locked = busy || overlayOpen
  const recorded = useMemo(() => {
    const ids = new Set<string>()
    for (const card of batch) if ('record' in card) ids.add(card.record.recordingId)
    return ids
  }, [batch])
  const recordings = recorded.size
  const summary = [
    recordings && recordings + ' 张录音',
    batch.length > recordings && batch.length - recordings + ' 张旋律',
  ]
    .filter(Boolean)
    .join(' · ')
  const advanced = progress.filter(({ album }) => album.recordingIds.some((id) => recorded.has(id)))
  const featured = advanced.find((a) => a.canChoose) ?? advanced.find((a) => a.complete) ?? advanced[0]
  const gained = trophies.filter((t) => receipt.trophies.includes(t.id))
  const { levelUps } = receipt
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page])
  // Read the store again before React has rendered a second click or stock change.
  function repeat(count: DrawQuantity) {
    const current = useSession.getState()
    if (!stock || locked || current.busy || current.pack !== stock || current.batch !== batch) return
    if (count === 'all') {
      if (!repeatAll || stockPacks.some((kind) => current.game.stock[kind] !== game.stock[kind])) return
    } else if (current.game.stock[stock] < count) return
    again?.(count)
  }
  // Only reveal the saved batch. Pausing or leaving must never draw again.
  function turn(keys: number[]) {
    if (useSession.getState().sound) chime('flip')
    setTurned((prev) => new Set([...prev, ...keys]))
  }
  function step(index: number) {
    turn([index])
    const slot = deck.current?.children[index]
    if (!slot) return
    const rect = slot.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > window.innerHeight - 76)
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
    const id = window.setTimeout(() => step(next), 850)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, complete, next, overlayOpen])
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (locked || e.defaultPrevented || e.repeat || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') home()
      if (e.key === 'ArrowRight' && next >= 0 && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        setPlaying(false)
        step(next)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [home, locked, next])
  const earned = complete && (
    <div className="earned" role="status">
      {featured && <span className="batch-summary">{summary}</span>}
      <span>+{receipt.xp} XP</span>
      {levelUps > 0 && (
        <span>
          升至 Lv. {receipt.level} · 宝箱 +{levelUps}
        </span>
      )}
      {receipt.achievements.map((title) => (
        <span className="new-medal" key={title}>
          <Award size={16} />
          点亮成就 · {title}
        </span>
      ))}
      {gained.map((t) => (
        <span key={t.id}>奖杯 · {t.title}</span>
      ))}
      {stock && (
        <span className="batch-stock">
          {stockInfo[stock].label}包剩余 {remaining} 包
        </span>
      )}
    </div>
  )
  return (
    <main
      inert={busy}
      className={
        'reveal' +
        (openedAll ? ' bulk-reveal' : '') +
        (cards.length >= 4 ? ' many-cards' : '') +
        (cards.length > 5 ? ' two-rows' : '')
      }
    >
      <div className="reveal-heading">
        <div className="eyebrow">
          <Sparkles size={16} />
          {openedAll ? '已打开 ' + quantity + ' 包' : openedLabel + (quantity > 1 ? ' ×' + quantity : '')}
          <span className="flip-count" aria-live="polite">
            {openedAll ? '共 ' + batch.length + ' 张' : turned.size + ' / ' + batch.length}
          </span>
        </div>
        <h1 aria-live="polite">{complete ? '新卡已收入图鉴' : '翻开你的音乐卡'}</h1>
        {complete && featured ? (
          <button className="album-link reveal-link" onClick={() => showAlbum(featured.album.albumId)}>
            <Disc3 size={16} />《{featured.album.title}》 {featured.count}/{featured.album.trackCount}
            {featured.complete ? ' · 已集齐' : featured.canChoose ? ' · 可自选 1 张' : ' · 查看专辑'}
            <ChevronRight size={16} />
          </button>
        ) : (
          <p>
            {complete ? (
              summary
            ) : batch.length > 1 ? (
              <>
                点击任意一张，也可以按顺序翻开
                <span className="next-card-key"> · 按 → 翻下一张</span>
              </>
            ) : (
              '点击卡片，揭晓本次收藏'
            )}
          </p>
        )}
      </div>
      {openedAll && earned}
      <div ref={deck} className={'dealt count-' + cards.length}>
        {cards.map((r, i) => {
          const id = start + i
          const front = openedAll || turned.has(id)
          const real = 'record' in r
          const title = real ? r.record.title : describeMelody(r.melody).title
          const fav = real
            ? owned?.find((o) => o.recordingId === r.record.recordingId)?.favorite
            : melodies.find((m) => m.seed === r.melody.seed)?.favorite
          return (
            <div
              className="dealt-slot"
              key={id}
              style={
                openedAll ? undefined : {
                  '--deal-delay': i * 42 + 'ms',
                  '--deal-angle': (i - (cards.length - 1) / 2) * 3 + 'deg',
                } as CSSProperties
              }
            >
              <div className="turn" data-front={front}>
                {!openedAll && (
                  <button
                    className="back"
                    onClick={() => {
                      setPlaying(false)
                      turn([id])
                    }}
                    disabled={front}
                    aria-keyshortcuts={id === next ? 'ArrowRight' : undefined}
                    aria-label={'翻开第 ' + (id + 1) + ' 张卡'}
                  >
                    <CardBack index={id} />
                  </button>
                )}
                <div className="face" aria-hidden={!front}>
                  {real ? <Card record={r.record} rarity={r.rarity} /> : <MelodyCard melody={r.melody} />}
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
              {front && !openedAll && <RevealFx rarity={r.rarity} />}
              <div className="card-receipt" onClickCapture={() => setPlaying(false)}>
                {front && (
                  <>
                    <span style={{ color: colors[r.rarity] }}>
                      {r.rarity} · +{cardXP[r.rarity]} XP
                    </span>
                    {real ? (
                      <button
                        className="mel-play"
                        onClick={() => listen(r.record)}
                        aria-label={'试听 ' + title + ' ' + r.record.version}
                      >
                        <Headphones size={13} /> 试听
                      </button>
                    ) : (
                      <PlayMelody melody={r.melody} />
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {pages > 1 && (
        <div className="record-pages" role="group" aria-label="开包结果分页">
          <button disabled={locked || page === 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={17} /> 上一页
          </button>
          <span aria-live="polite">{page} / {pages}</span>
          <button disabled={locked || page === pages} onClick={() => setPage(page + 1)}>
            下一页 <ChevronRight size={17} />
          </button>
        </div>
      )}
      {!openedAll && earned}
      <div key={complete ? 'result' : 'turn'} className={repeatActions ? 'actions repeat-actions' : 'actions'}>
        {complete ? (
          <>
            <button className="secondary" disabled={locked} onClick={() => library('melody' in batch[0])}>
              <BookOpen size={18} />
              查看图鉴
            </button>
            <button className={repeatActions ? 'secondary' : 'cta'} disabled={locked} onClick={home}>
              {inRoom ? '返回收藏室' : '返回主页'}
              <ArrowRight size={18} />
            </button>
            {repeatOne && (
              <button className="cta again-one" disabled={locked} onClick={() => repeat(1)}>
                <PackageOpen size={18} /> 再开一包
              </button>
            )}
            {repeatAll && (
              <button className="secondary again-many" disabled={locked} onClick={() => repeat('all')}>
                <Layers size={18} /> 打开所有包 <span>共 {total} 包</span>
              </button>
            )}
            {market && (
              <button className="cta to-supply" disabled={locked} onClick={supply}>
                <ShoppingBag size={18} /> 前往市场
              </button>
            )}
          </>
        ) : (
          <>
            {batch.length > 1 && (
              <button
                className="secondary play-order"
                onClick={() => {
                  if (!playing) step(next)
                  setPlaying(!playing)
                }}
              >
                {playing ? <Pause size={18} /> : <Play size={18} />}
                {playing ? '暂停翻开' : turned.size ? '继续翻开' : '顺序翻开'}
              </button>
            )}
            <button
              className="cta"
              onClick={() => {
                setPlaying(false)
                turn(batch.map((_, i) => i))
              }}
            >
              <Sparkles size={19} />
              全部翻开
            </button>
          </>
        )}
      </div>
      <div className="saved">
        <CheckCircle2 size={15} />
        已自动保存 {batch.length} 张新卡
      </div>
    </main>
  )
}
