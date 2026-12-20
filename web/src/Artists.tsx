import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleCheck, Disc3, LockKeyhole, Search, Star, Trophy, X } from 'lucide-react'
import { getCatalogMeta } from './catalogIndex'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { packSizes } from './game'
import { RecordingRows } from './RecordingData'
import type { Recording, RecordingIndex } from './library'
import type { Target } from './profile'
import { recordingIndex, useSession, wish } from './session'
import { hashId } from './themes'
import { useSearchShortcut } from './useSearchShortcut'
import './artists.css'

type Actions = {
  show: (record: Recording) => void
  target: (target: Target) => void
}
type TrackProps = {
  tracks: RecordingIndex[]
  show: Actions['show']
  seen: Set<string>
  wanted: Set<string>
  busy: boolean
}
const filters = ['全部歌手', '可定向', '未开始', '已集齐']

function groupArtists(catalog: RecordingIndex[], seen: Set<string>) {
  const meta = getCatalogMeta(catalog)
  const ownedByArtist = new Map<string, number>()
  for (const id of seen) {
    const rec = meta.byId.get(id)
    if (rec) ownedByArtist.set(rec.artist, (ownedByArtist.get(rec.artist) ?? 0) + 1)
  }
  return meta
    .artistGroups()
    .list.map(({ name, normalized, tracks }) => {
      const count = ownedByArtist.get(name) ?? 0
      const status = count === 0 ? 2 : count < tracks.length ? 1 : 3
      return { name, normalized, tracks, count, status }
    })
    .sort((a, b) => a.status - b.status)
}

const artistPageSize = 30

function Tracks({ tracks, show, seen, wanted, busy, wishes }: TrackProps & { wishes?: boolean }) {
  const [page, setPage] = useState(1)
  const topRef = useRef<HTMLDivElement>(null)
  const pages = Math.max(1, Math.ceil(tracks.length / artistPageSize))
  const current = Math.min(page, pages)
  const start = (current - 1) * artistPageSize
  const pageTracks = useMemo(() => tracks.slice(start, start + artistPageSize), [tracks, start])
  const scopeKey = `${tracks.length}:${tracks[0]?.recordingId ?? ''}:${tracks[tracks.length - 1]?.recordingId ?? ''}`
  useEffect(() => {
    setPage(1)
  }, [scopeKey])

  function changePage(next: number) {
    setPage(next)
    topRef.current?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <div ref={topRef}>
      <RecordingRows entries={pageTracks}>
        {(rows) => (
          <ol className="artist-tracks" start={start + 1}>
            {rows.map((r, i) => {
              const added = wanted.has(r.recordingId)
              const action = added ? '移出心愿单' : '加入心愿单'
              return (
                <li key={r.recordingId}>
                  <button
                    onClick={(e) => {
                      captureDetailOrigin(e.currentTarget)
                      show(r)
                    }}
                    className="artist-track"
                  >
                    <span aria-hidden="true">{String(start + i + 1).padStart(2, '0')}</span>
                    <span>
                      <strong>{r.title}</strong>
                      <small>
                        {wishes && r.artist + ' · '}
                        {r.album} · {r.version}
                      </small>
                    </span>
                  </button>
                  {seen.has(r.recordingId) ? (
                    <span className="artist-collected">
                      <Check size={15} /> 已收集
                    </span>
                  ) : (
                    <button
                      className="artist-star"
                      onClick={() => wish(r.recordingId)}
                      aria-label={[action, r.artist, r.title, r.version, r.album].join(' ')}
                      aria-pressed={added}
                      title={action}
                      disabled={busy}
                    >
                      <Star size={17} fill={added ? 'currentColor' : 'none'} />
                      {added ? (wishes ? '移出' : '已加入') : '心愿'}
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </RecordingRows>
      {pages > 1 && (
        <div className="record-pages artist-pages" role="group" aria-label={wishes ? '心愿单分页' : '歌手录音分页'}>
          <button type="button" disabled={current === 1} onClick={() => changePage(current - 1)}>
            <ChevronLeft size={15} /> 上一页
          </button>
          <span aria-live="polite">
            {current} / {pages}
          </span>
          <button type="button" disabled={current === pages} onClick={() => changePage(current + 1)}>
            下一页 <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

function ArtistDetail({
  target,
  name,
  count,
  ...props
}: TrackProps & {
  target: Actions['target']
  name: string
  count: number
}) {
  const [missing, setMissing] = useState(false)
  const total = props.tracks.length
  const left = total - count
  const goals = [...new Set([1, Math.ceil(total / 2), total])]
  const tracks = missing && left ? props.tracks.filter((r) => !props.seen.has(r.recordingId)) : props.tracks
  return (
    <section aria-label={name + '的录音'}>
      <div className="artist-feature">
        <div className="artist-heading">
          <div>
            <h2>{name}</h2>
            <p>
              已收集 {count} / {total} 张录音
            </p>
          </div>
          <button
            className="cta"
            disabled={!count || !left || props.busy}
            onClick={() => target({ kind: 'artist', artist: name })}
          >
            {!count ? (
              <>
                <LockKeyhole size={16} />
                歌手专题
              </>
            ) : !left ? (
              <>
                <Trophy size={16} />
                已集齐
              </>
            ) : (
              <>
                <Disc3 size={17} />
                开启歌手专题 · {Math.min(packSizes.theme, left)} 张
              </>
            )}
          </button>
        </div>
        <progress className="artist-progress" aria-label={name + '收集进度'} value={count} max={total || 1} />
        <ol className="artist-goals" aria-label="收集任务">
          {goals.map((goal) => {
            const done = count >= goal
            return (
              <li key={goal} data-done={done}>
                <CircleCheck size={16} aria-label={done ? '已完成' : '未完成'} />
                {goal === total ? '集齐' : goal === 1 ? '首张' : '半程'}
                <b>{goal} 张</b>
              </li>
            )
          })}
        </ol>
        {left > 0 && (
          <p>
            {!count
              ? '收集首张后解锁歌手专题。点击星标，可先把喜欢的版本加入心愿单。'
              : '免费收集这位歌手的未拥有录音，每次最多 ' + packSizes.theme + ' 张，不消耗库存。'}
          </p>
        )}
      </div>
      <div className="tracks-title artist-switch">
        <h3>录音清单</h3>
        {left > 0 && (
          <div role="group" aria-label="按收藏状态筛选曲目">
            <button aria-pressed={!missing} onClick={() => setMissing(false)}>
              全部
            </button>
            <button aria-pressed={missing} onClick={() => setMissing(true)}>
              未收集 {left}
            </button>
          </div>
        )}
      </div>
      <Tracks {...props} tracks={tracks} />
    </section>
  )
}

function ArtistIndex({
  catalog,
  target,
  initialArtist,
  artistJumpSeq,
  ...props
}: Omit<TrackProps, 'tracks'> & {
  catalog: RecordingIndex[]
  target: Actions['target']
  initialArtist?: string
  artistJumpSeq?: number
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(0)
  const [selected, setSelected] = useState(initialArtist ?? '')
  const rosterRef = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  useSearchShortcut(searchInput, true)
  const deferredQuery = useDeferredValue(query)
  const groups = useMemo(() => groupArtists(catalog, props.seen), [catalog, props.seen])
  const term = deferredQuery.normalize('NFKC').trim().toLowerCase()
  const matches = useMemo(
    () => groups.filter((g) => (!filter || g.status === filter) && g.normalized.includes(term)),
    [groups, filter, term],
  )
  useEffect(() => {
    if (!initialArtist) return
    setQuery('')
    setFilter(0)
    setSelected(initialArtist)
  }, [initialArtist, artistJumpSeq])
  useEffect(() => {
    if (rosterRef.current) rosterRef.current.scrollTop = 0
  }, [term, filter])
  const current = matches.find((g) => g.name === selected) ?? matches[0]
  useEffect(() => {
    if (!initialArtist || !current || current.name !== initialArtist) return
    rosterRef.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [initialArtist, artistJumpSeq, current?.name])
  return (
    <div className="artist-index">
      <aside>
        <div className="search-input">
          <Search size={18} />
          <input
            ref={searchInput}
            type="search"
            placeholder="搜索歌手或组合"
            aria-label="搜索歌手或组合"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.blur()
            }}
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label="清空歌手搜索">
              <X size={17} />
            </button>
          )}
        </div>
        <div className="artist-filters">
          <CosmicSelect
            ariaLabel="按歌手进度筛选"
            icon={<Disc3 size={16} />}
            value={String(filter)}
            options={filters.map((label, i) => ({ value: String(i), label }))}
            onChange={(v) => setFilter(+v)}
          />
          <span role="status">
            {matches.length} / {groups.length} 组
          </span>
        </div>
        <div ref={rosterRef} className="artist-roster" role="group" aria-label="歌手目录">
          {matches.map(({ name, tracks, count }) => (
            <button key={name} aria-pressed={current.name === name} onClick={() => setSelected(name)}>
              <span
                className="artist-monogram"
                aria-hidden="true"
                style={{ '--hue': hashId(name) % 360 } as React.CSSProperties}
              >
                {Array.from(name)[0]}
              </span>
              <span>{name}</span>
              {count === tracks.length && <Trophy size={15} aria-label="已集齐" />}
              <b>
                {count}/{tracks.length}
              </b>
            </button>
          ))}
        </div>
      </aside>
      {current ? (
        <ArtistDetail
          {...props}
          key={current.name}
          name={current.name}
          tracks={current.tracks}
          count={current.count}
          target={target}
        />
      ) : (
        <div className="artist-empty">
          <Search size={28} />
          <p>没有符合条件的歌手</p>
          <button
            onClick={() => {
              setQuery('')
              setFilter(0)
            }}
          >
            查看全部歌手
          </button>
        </div>
      )}
    </div>
  )
}

export function Artists({
  mode,
  show,
  target,
  initialArtist,
  artistJumpSeq,
}: Actions & {
  mode: 'artists' | 'wishes'
  initialArtist?: string
  artistJumpSeq?: number
}) {
  const catalog = useSession(recordingIndex)
  const owned = useSession((s) => s.owned)
  const busy = useSession((s) => s.busy)
  const wishes = useSession((s) => s.wishes)
  const seen = useMemo(() => new Set(owned?.map((item) => item.recordingId)), [owned])
  const wanted = useMemo(() => new Set(wishes.map((item) => item.recordingId)), [wishes])
  const props = { show, seen, wanted, busy }
  const wishTracks = useMemo(() => {
    if (mode !== 'wishes') return []
    const { byId } = getCatalogMeta(catalog)
    return [...wishes]
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((item) => byId.get(item.recordingId))
      .filter((r): r is RecordingIndex => !!r && !seen.has(r.recordingId))
  }, [mode, catalog, wishes, seen])
  if (mode === 'artists') {
    return (
      <ArtistIndex
        {...props}
        catalog={catalog}
        target={target}
        initialArtist={initialArtist}
        artistJumpSeq={artistJumpSeq}
      />
    )
  }

  const tracks = wishTracks
  return (
    <section aria-label="我的心愿单">
      <div className="artist-feature artist-wishes">
        <div className="artist-heading">
          <div>
            <h2>心愿单 · {tracks.length} 张</h2>
            <p>每次免费收集单中至多 {packSizes.theme} 张录音，不消耗库存。已获得的录音自动移出。</p>
          </div>
          <button
            className="cta"
            disabled={!tracks.length || busy}
            onClick={() => target({ kind: 'wishes' })}
          >
            <Star size={17} />
            开启心愿专题{tracks.length > 0 && ' · ' + Math.min(packSizes.theme, tracks.length) + ' 张'}
          </button>
        </div>
      </div>
      {tracks.length ? (
        <Tracks {...props} tracks={tracks} wishes />
      ) : (
        <div className="artist-empty">
          <Star size={32} />
          <strong>心愿单还是空的</strong>
          <p>在歌手图鉴或录音详情中点亮星标，加入想收集的录音版本。</p>
        </div>
      )}
    </section>
  )
}
