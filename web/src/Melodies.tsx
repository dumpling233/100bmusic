import { memo, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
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
import { useSearchShortcut } from './useSearchShortcut'
import './melodies.css'

function serial(id: number) {
  return '#' + String(id).padStart(5, '0')
}

// A printed waveform with an orbital motif. Its paths are stable across redraws.
// Collapses 32 stars + 45 waveform bars into 3 SVG paths (85 -> 13 DOM nodes) for 60fps bulk reveals.
export const WaveArt = memo(function WaveArt({ seed }: { seed: number }) {
  const id = useId()
  const hue = (seed >>> 0) % 360
  const center = 86 + ((seed >>> 8) % 65)
  const waves = 2 + ((seed >>> 12) % 4)
  const tilt = 14 + ((seed >>> 16) % 15)
  const { bigStars, smallStars, wavePath } = useMemo(() => {
    let big = ''
    let small = ''
    for (let i = 0; i < 32; i++) {
      const cx = (i * i * 29 + center) % 240
      const cy = (i * 41 + tilt) % 182
      if (i % 9 === 0) big += `M${cx} ${cy}h.01`
      else small += `M${cx} ${cy}h.01`
    }
    let bars = ''
    for (let i = 0; i < 45; i++) {
      const x = +(i * 4.7 + 16).toFixed(1)
      const h = 1 + Math.abs(Math.sin(i * waves * 0.08 + tilt) * Math.sin(i + center)) * 17
      bars += `M${x} ${(147 - h).toFixed(1)}v${(h * 2).toFixed(1)}`
    }
    return { bigStars: big, smallStars: small, wavePath: bars }
  }, [center, waves, tilt])
  return (
    <svg className="mel-art" aria-hidden="true" viewBox="0 0 240 182">
      <defs>
        <linearGradient id={id} x2=".8" y2="1">
          <stop stopColor={`hsl(${hue + 35} 70% 15%)`} />
          <stop offset=".68" stopColor={`hsl(${hue} 64% 52%)`} />
          <stop offset="1" stopColor={`hsl(${hue - 40} 85% 72%)`} />
        </linearGradient>
        <linearGradient id={id + 'moon'} x2=".38" y2="1">
          <stop stopColor="#ffffed" />
          <stop offset=".6" stopColor="var(--card-color)" />
          <stop offset="1" stopColor="var(--card-color)" stopOpacity=".08" />
        </linearGradient>
      </defs>
      <rect width="240" height="182" fill={'url(#' + id + ')'} />
      <path d={smallStars} stroke="#fff" opacity=".8" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      <path d={bigStars} stroke="#fff" opacity=".8" strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx={center} cy="73" r="47" fill={'url(#' + id + 'moon)'} />
      <g stroke="#fff" fill="none" opacity=".8" transform={`rotate(${-tilt} ${center} 73)`}>
        <ellipse cx={center} cy="73" rx="86" ry="16" />
        <ellipse cx={center} cy="73" rx="108" ry="22" strokeDasharray="1 4" />
      </g>
      <path d={`M${center - 58} 48l2 10 10 2-10 2-2 10-2-10-10-2 10-2z`} fill="white" />
      <path d="M0 116 Q45 78 102 114 T240 94 V182H0Z" fill="#141129" opacity=".48" />
      <path d="M0 130 Q54 90 117 122 T240 105 V182H0Z" fill="#141129" opacity=".84" />
      <path
        d="M10 24V10H24 M216 10H230V24 M10 158V172H24 M216 172H230V158"
        fill="none"
        stroke="white"
        opacity=".65"
      />
      <path d="M16 123H224 M16 171H224" stroke="#fff" strokeDasharray="1 6" opacity=".48" />
      <path className="mel-wave" d={wavePath} stroke="var(--card-color)" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  )
})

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
  const current = Math.min(page, pages)
  const visible = results.slice((current - 1) * pageSize, current * pageSize)
  function changePage(value: number) {
    setPage(value)
    toolbar.current?.scrollIntoView?.({ block: 'start' })
  }
  const hasFilters = !!query.trim() || grade !== '' || sort !== 'default' || liked
  function clear() {
    setQuery('')
    setLiked(false)
    setGrade('')
    setSort('default')
    setPage(1)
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
        <label>
          <Search size={18} />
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
              }}
              aria-label="清空搜索"
            >
              <X size={16} />
            </button>
          )}
        </label>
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
        {hasFilters && (
          <button type="button" className="mel-reset" onClick={clear}>
            <X size={14} aria-hidden="true" />
            重置筛选
          </button>
        )}
        <span role="status">{results.length} 张</span>
      </div>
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
          没有符合条件的旋律
          <button onClick={clear}>清除筛选</button>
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
