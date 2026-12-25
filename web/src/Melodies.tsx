import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import {
  ArrowDownWideNarrow,
  ChevronLeft,
  ChevronRight,
  Heart,
  ListFilter,
  Music2,
  Play,
  Search,
  Square,
  X,
} from 'lucide-react'
import { rarities, type Melody, type Rarity } from './game'
import { describeMelody, melodyDuration, playMelody } from './melody'
import { colors } from './packInfo'
import { CardFace } from './CardFace'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { SaveTrack } from './PlaylistActions'
import { LibraryMusic } from './LibraryMusic'
import { melodyTrack } from './tracks'
import { WaveArt } from './WaveArt'
import { useSearchShortcut } from './useSearchShortcut'
import './melodies.css'

function serial(id: number) {
  return '#' + String(id).padStart(5, '0')
}

export const MelodyCard = memo(function MelodyCard({ melody }: { melody: Melody }) {
  const { title, style, bpm, key } = describeMelody(melody)
  return (
    <CardFace className="mel-card" grade={melody.rarity} color={colors[melody.rarity]}>
      <div className="mel-tag">
        <b className="card-rank">{melody.rarity}</b>原创旋律
      </div>
      <WaveArt seed={melody.seed} />
      <div className="mel-title">
        <strong>{title}</strong>
        <span>{style}</span>
      </div>
      <div className="mel-code">
        <span>
          {key} · {bpm} BPM
        </span>
        {serial(melody.id)}
      </div>
    </CardFace>
  )
})

export function PlayMelody({
  melody,
  compact = false,
  className,
  disabled = false,
  onInteract,
}: {
  melody: Melody
  compact?: boolean
  className?: string
  disabled?: boolean
  onInteract?: () => void
}) {
  const stop = useRef<(() => void) | undefined>(undefined)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => () => stop.current?.(), [melody.id, melody.seed])
  function toggle(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation()
    onInteract?.()
    if (playing) {
      stop.current?.()
      return
    }
    setFailed(false)
    setPlaying(true)
    stop.current = playMelody(melody, (failed) => {
      setPlaying(false)
      setFailed(failed)
    })
  }
  const label = failed ? '播放失败，点击重试' : playing ? '停止' : '试听'
  return (
    <button
      className={className ? 'mel-play ' + className : 'mel-play'}
      disabled={disabled}
      onClick={toggle}
      aria-pressed={playing}
      aria-label={label + ' ' + describeMelody(melody).title + ' ' + serial(melody.id)}
      title={label}
    >
      {playing ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
      {!compact && (failed ? '重试' : label)}
    </button>
  )
}

export function MelodyDetails({
  melody,
  onFavorite,
}: {
  melody: Melody
  onFavorite: () => void
}) {
  const { title, style, bpm, key } = describeMelody(melody)
  const duration = melodyDuration(melody)
  return (
    <div className="record-details melody-details">
      <div className="details">
        <div className="detail-cover detail-melody-cover" style={{ '--card-color': colors[melody.rarity] } as CSSProperties}>
          <WaveArt seed={melody.seed} />
        </div>
        <div className="detail-info">
          <div className="record-heading">
            <div className="eyebrow">
              <Music2 size={15} />
              原创旋律
              <span className="detail-grade" style={{ '--grade-color': colors[melody.rarity] } as CSSProperties}>
                {melody.rarity}
              </span>
            </div>
            <h2>{title}</h2>
            <p>{style}</p>
          </div>
          <dl className="detail-meta">
            <div className="meta-row">
              <dt>调式</dt>
              <dd>{key}</dd>
            </div>
            <div className="meta-row">
              <dt>速度</dt>
              <dd>{bpm} BPM</dd>
            </div>
            <div className="meta-row">
              <dt>时长</dt>
              <dd>{duration.toFixed(1)} 秒</dd>
            </div>
            <div className="meta-row">
              <dt>编号</dt>
              <dd>{serial(melody.id)}</dd>
            </div>
            <div className="meta-row">
              <dt>收集于</dt>
              <dd>{new Date(melody.collectedAt).toLocaleDateString('zh-CN')}</dd>
            </div>
          </dl>
          <div className="record-actions">
            <button
              className="secondary heart"
              aria-pressed={melody.favorite}
              onClick={onFavorite}
            >
              <Heart size={15} fill={melody.favorite ? 'currentColor' : 'none'} />
              {melody.favorite ? '已喜欢' : '标记喜欢'}
            </button>
            <SaveTrack
              key={melody.seed}
              item={{ seed: melody.seed }}
              title={title + ' ' + serial(melody.id)}
            />
            <PlayMelody melody={melody} className="detail-mel-play" />
          </div>
        </div>
      </div>
    </div>
  )
}

const pageSize = 20
export type MelodySort = 'default' | 'rarity' | 'bpm-desc' | 'bpm-asc' | 'id'

type Props = {
  melodies: Melody[]
  onFavorite: (id: number) => void
  onSelect?: (melody: Melody) => void
}

export function Melodies({ melodies, onFavorite, onSelect }: Props) {
  const [query, setQuery] = useState('')
  const [grade, setGrade] = useState<Rarity | ''>('')
  const [sort, setSort] = useState<MelodySort>('default')
  const [liked, setLiked] = useState(false)
  const [page, setPage] = useState(1)
  const toolbar = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  useSearchShortcut(searchInput, melodies.length > 0)
  const search = query.trim().toLowerCase()
  const results = useMemo(() => {
    const filtered = melodies.filter((m) => {
      if ((grade && m.rarity !== grade) || (liked && !m.favorite)) return false
      if (!search) return true
      const { title, style } = describeMelody(m)
      return [title, style, serial(m.id)].some((text) => text.includes(search))
    })
    if (sort === 'default') return filtered
    const list = [...filtered]
    if (sort === 'rarity') {
      list.sort(
        (a, b) =>
          rarities.indexOf(b.rarity) - rarities.indexOf(a.rarity) ||
          b.collectedAt - a.collectedAt ||
          b.id - a.id,
      )
    } else if (sort === 'bpm-desc') {
      list.sort((a, b) => describeMelody(b).bpm - describeMelody(a).bpm || b.id - a.id)
    } else if (sort === 'bpm-asc') {
      list.sort((a, b) => describeMelody(a).bpm - describeMelody(b).bpm || a.id - b.id)
    } else if (sort === 'id') {
      list.sort((a, b) => a.id - b.id)
    }
    return list
  }, [melodies, grade, liked, search, sort])
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(1, pages))
  const visible = results.slice((current - 1) * pageSize, current * pageSize)
  function changePage(value: number) {
    setPage(value)
    toolbar.current?.scrollIntoView?.({ block: 'start' })
  }
  const hasFilters = !!query.trim() || grade !== '' || sort !== 'default' || liked
  function clearFilters() {
    setLiked(false)
    setGrade('')
    setPage(1)
  }
  function clear() {
    clearFilters()
    setQuery('')
    setSort('default')
  }
  if (!melodies.length) {
    return (
      <div className="mel-empty">
        <Music2 size={38} />
        还没有旋律卡，开包后可以在这里试听。
      </div>
    )
  }
  return (
    <section aria-label="原创旋律">
      <div className="mel-tools" ref={toolbar}>
        <div className="search-input mel-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={searchInput}
            type="search"
            placeholder="搜索旋律、音色或编号"
            aria-label="搜索旋律、音色或编号"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur()
            }}
          />
          {query && (
            <button
              onClick={() => {
                setQuery('')
                setPage(1)
                searchInput.current?.focus()
              }}
              aria-label="清空搜索"
            >
              <X size={16} />
            </button>
          )}
        </div>
        <button
          type="button"
          aria-pressed={liked}
          onClick={() => {
            setLiked(!liked)
            setPage(1)
          }}
        >
          <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
          喜欢
        </button>
        <CosmicSelect
          ariaLabel="旋律稀有度"
          icon={<ListFilter size={15} />}
          value={grade}
          options={[
            { value: '', label: '全部稀有度' },
            ...rarities.map((r) => ({ value: r, label: r, dot: colors[r] })),
          ]}
          onChange={(v) => {
            setGrade(v as Rarity | '')
            setPage(1)
          }}
        />
        <CosmicSelect
          ariaLabel="旋律排序方式"
          icon={<ArrowDownWideNarrow size={15} />}
          value={sort}
          options={[
            { value: 'default', label: '默认排序' },
            { value: 'rarity', label: '稀有度从高到低' },
            { value: 'bpm-desc', label: 'BPM 由快到慢' },
            { value: 'bpm-asc', label: 'BPM 由慢到快' },
            { value: 'id', label: '编号由小到大' },
          ]}
          onChange={(v) => {
            setSort(v as MelodySort)
            setPage(1)
          }}
        />
        {hasFilters && (
          <button type="button" className="mel-reset" onClick={clear}>
            <X size={14} aria-hidden="true" />
            重置筛选
          </button>
        )}
        <span role="status">{results.length} 张</span>
      </div>
      <LibraryMusic
        scope="旋律"
        count={results.length}
        selectionKey={JSON.stringify([search, grade, liked, sort])}
        getItems={() => results.map(({ seed }) => ({ seed }))}
        getTracks={() => results.map(melodyTrack)}
      />
      {visible.length ? (
        <div className="mel-grid">
          {visible.map((m) => {
            const { title } = describeMelody(m)
            const code = serial(m.id)
            return (
              <article key={m.id}>
                {onSelect ? (
                  <button
                    type="button"
                    className="mel-card-btn"
                    aria-label={'查看 ' + title + ' ' + code}
                    onClick={(e) => {
                      captureDetailOrigin(e.currentTarget)
                      onSelect(m)
                    }}
                  >
                    <MelodyCard melody={m} />
                  </button>
                ) : (
                  <MelodyCard melody={m} />
                )}
                <div className="mel-actions">
                  <PlayMelody melody={m} />
                  <SaveTrack item={{ seed: m.seed }} title={title + ' ' + code} compact />
                  <button
                    onClick={() => onFavorite(m.id)}
                    className="mel-love"
                    aria-pressed={m.favorite}
                    aria-label={'喜欢 ' + title + ' ' + code}
                  >
                    <Heart size={17} fill={m.favorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="mel-empty">
          {liked && !search && !grade ? '还没有喜欢的旋律' : '没有符合条件的旋律'}
          {search && (liked || grade) ? (
            <button type="button" onClick={clearFilters}>在全部旋律中搜索</button>
          ) : (
            <button type="button" onClick={clear}>查看全部旋律</button>
          )}
        </div>
      )}
      {pages > 1 && (
        <div className="mel-pages">
          <button disabled={current === 1} aria-label="上一页" onClick={() => changePage(current - 1)}>
            <ChevronLeft size={20} />
          </button>
          <span>
            {current} / {pages}
          </span>
          <button disabled={current === pages} aria-label="下一页" onClick={() => changePage(current + 1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      )}
    </section>
  )
}
