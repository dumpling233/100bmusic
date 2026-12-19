import { useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  Search,
  Star,
  X,
  Heart,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  LayoutGrid,
} from 'lucide-react'
import { Card } from './Card'
import { Artwork } from './Artwork'
import { Listening, songLinks } from './Listening'
import { SaveTrack } from './PlaylistActions'
import { coverSource } from './covers'
import type { Recording, Owned } from './library'
import { colors } from './packInfo'
import { packs } from './themes'
import { countGalleryTiers, indexGallery, orderGallery, searchGallery } from './galleryIndex'
import { RecordingRows, useSearchColumns } from './RecordingData'
import { recordingIndex, useSession, like, likeMelody, wish } from './session'
import { Melodies } from './Melodies'
import { rarities } from './game'
import './gallery.css'

type ShowDetails = (r: Recording) => void
type LibraryProps = {
  show: ShowDetails
  owned: Map<string, Owned>
  explore: () => void
  melodiesMode: boolean
  setMode: (value: boolean) => void
}
const filters = ['全部卡片', '已收集', '未收集', '喜欢']
const pageSize = 20

export function Collection({ show, owned, explore, melodiesMode, setMode }: LibraryProps) {
  const [filter, setFilter] = useState(0)
  const [query, setQuery] = useState('')
  const [theme, setTheme] = useState(0)
  const catalog = useSession(recordingIndex)
  const { melodies, wishes, latest } = useSession()
  const [arrivals, setArrivals] = useState(false)
  const latestOnly = arrivals && !!latest?.size
  const wanted = new Set(wishes.map((w) => w.recordingId))
  const [grade, setGrade] = useState('')
  const [page, setPage] = useState(1)
  const range = useRef<HTMLDivElement>(null)
  const { data: columns, status: searchStatus } = useSearchColumns(!melodiesMode && !!query.trim())
  const index = useMemo(() => indexGallery(catalog, columns), [catalog, columns])
  const gallery = useMemo(() => orderGallery(index, owned), [index, owned])
  const baseRows = useMemo(() => {
    const rows = searchGallery(gallery, query, packs[theme].id, '', filter)
    return latestOnly ? rows.filter(({ record }) => latest.has(record.recordingId)) : rows
  }, [gallery, query, theme, filter, latest, latestOnly])
  const tierCounts = useMemo(() => countGalleryTiers(baseRows), [baseRows])
  const results = useMemo(
    () => {
      const rows = searchGallery(gallery, query, packs[theme].id, grade, filter)
      return latestOnly ? rows.filter(({ record }) => latest.has(record.recordingId)) : rows
    },
    [gallery, query, theme, grade, filter, latest, latestOnly],
  )
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(1, pages))
  const start = (current - 1) * pageSize
  const visible = results.slice(start, start + pageSize)

  function changePage(value: number) {
    setPage(value)
    range.current?.focus({ preventScroll: true })
    range.current?.scrollIntoView?.({ block: 'start' })
  }

  function search(value: string) {
    setQuery(value)
    setPage(1)
  }

  return (
    <main className="collection">
      <div className="collection-head">
        <div>
          <h1>收藏图鉴</h1>
          <p>
            歌曲 <b>{gallery.songs}</b> / {index.songs}
            <span />
            录音 <b>{gallery.count}</b> / {catalog.length}
          </p>
        </div>
        {!melodiesMode && (
          <div className="search-input">
            <Search size={19} />
            <input
              type="search"
              placeholder="搜索歌曲、歌手或专辑"
              aria-label="搜索歌曲、歌手或专辑"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button onClick={() => search('')} aria-label="清空搜索">
                <X size={17} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="shelf-switch lib-switch" role="group" aria-label="图鉴分类">
        <button
          aria-pressed={!melodiesMode && !latestOnly}
          onClick={() => {
            setMode(false)
            if (latestOnly) setPage(1)
            setArrivals(false)
          }}
        >
          真实录音 <b>{gallery.count}</b>
        </button>
        <button aria-pressed={melodiesMode} onClick={() => setMode(true)}>
          原创旋律 <b>{melodies.length}</b>
        </button>
        {!!latest?.size && (
          <button
            className="arrivals"
            aria-pressed={!melodiesMode && latestOnly}
            onClick={() => {
              setMode(false)
              setArrivals(true)
              setPage(1)
            }}
          >
            本期上新 <b>{latest.size}</b>
          </button>
        )}
      </div>
      {melodiesMode ? (
        <Melodies
          melodies={melodies}
          onFavorite={(id) => likeMelody(id, melodies.find((m) => m.id === id)?.seed)}
        />
      ) : (
        <>
          <div className="collection-bar">
            <div role="group" aria-label="收藏筛选">
              {filters.map((name, i) => (
                <button
                  key={name}
                  aria-pressed={filter === i}
                  onClick={() => {
                    setFilter(i)
                    setPage(1)
                  }}
                >
                  {i === 3 && <Heart size={14} />}
                  {name}
                </button>
              ))}
            </div>
            <section className="library-selects">
              <label className="choose-theme">
                <LayoutGrid size={16} />
                <select
                  aria-label="按主题筛选"
                  value={theme}
                  onChange={(e) => {
                    setTheme(+e.target.value)
                    setPage(1)
                  }}
                >
                  {packs.map((p, i) => (
                    <option key={p.id} value={i}>
                      {i === 0 ? '全部主题' : p.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} />
              </label>
            </section>
          </div>
          <div className="tier-pills" role="group" aria-label="按稀有度筛选录音">
            <button
              type="button"
              className="tier-pill tier-all"
              aria-pressed={grade === ''}
              onClick={() => {
                setGrade('')
                setPage(1)
              }}
            >
              全部 <b>{baseRows.length}</b>
            </button>
            {rarities.map((r) => (
              <button
                type="button"
                key={r}
                className="tier-pill"
                data-tier={r}
                aria-pressed={grade === r}
                style={{ '--tier-color': colors[r] } as CSSProperties}
                onClick={() => {
                  setGrade(grade === r ? '' : r)
                  setPage(1)
                }}
              >
                {r} <b>{tierCounts[r]}</b>
              </button>
            ))}
          </div>
          {searchStatus ?? (
            <>
              <div className="record-range" ref={range} tabIndex={-1}>
                <span role="status" aria-atomic="true">
                  {pages > 1 && (
                    <b>
                      {start + 1}–{start + visible.length}
                    </b>
                  )}
                  共 {results.length} 张录音卡
                </span>
                {pages > 100 ? (
                  <form
                    className="record-jump-form"
                    key={current + '-' + pages}
                    onSubmit={(event) => {
                      event.preventDefault()
                      const jump = event.currentTarget.elements.namedItem('jump') as HTMLInputElement
                      const target = jump.valueAsNumber
                      if (Number.isInteger(target) && target >= 1 && target <= pages) changePage(target)
                    }}
                  >
                    <input
                      type="number"
                      inputMode="numeric"
                      name="jump"
                      min={1}
                      max={pages}
                      required
                      defaultValue={current}
                      aria-label="跳转至录音页"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <span>/ {pages} 页</span>
                    <button type="submit">跳转</button>
                  </form>
                ) : (
                  pages > 1 && (
                    <label className="record-jump">
                      <select
                        aria-label="跳转至录音页"
                        value={current}
                        onChange={(e) => setPage(+e.target.value)}
                      >
                        {Array.from({ length: pages }, (_, i) => (
                          <option value={i + 1} key={i}>
                            第 {i + 1} / {pages} 页
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={16} />
                    </label>
                  )
                )}
              </div>
              {results.length > 0 ? (
                <RecordingRows entries={visible.map((row) => row.record)}>
                  {(records) => (
                    <div className="catalog-grid">
                      {records.map((r, i) => {
                        const { item } = visible[i]
                        return (
                          <button
                            onClick={() => show(r)}
                            className="catalog-item"
                            key={r.recordingId}
                            aria-label={[
                              r.title,
                              r.version,
                              item ? '已收集' : '未收集',
                              r.artist,
                              item?.rarity,
                              item?.favorite && '喜欢',
                              wanted.has(r.recordingId) && '已加入心愿单',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            <Card
                              record={r}
                              locked={!item}
                              favorite={item?.favorite}
                              rarity={item?.rarity}
                            />
                            {wanted.has(r.recordingId) && (
                              <span className="wish-mark">
                                <Star size={14} fill="currentColor" />
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </RecordingRows>
              ) : (
                <div className="empty">
                  <BookOpen size={44} />
                  <h2>
                    {query
                      ? '没有找到相关歌曲'
                      : filter === 3
                        ? '暂无喜欢的卡片'
                        : filter === 2
                          ? '没有未收集的卡片'
                          : '暂无符合条件的卡片'}
                  </h2>
                  {query || theme || grade ? (
                    <button
                      className="secondary"
                      onClick={() => {
                        search('')
                        setTheme(0)
                        setGrade('')
                        setFilter(0)
                      }}
                    >
                      清除筛选
                    </button>
                  ) : (
                    <button className="secondary" onClick={explore}>
                      去开包
                    </button>
                  )}
                </div>
              )}
              {pages > 1 && (
                <div className="record-pages" role="group" aria-label="录音分页">
                  <button disabled={current === 1} onClick={() => changePage(current - 1)}>
                    <ChevronLeft size={17} />
                    上一页
                  </button>
                  <span>
                    {current} / {pages}
                  </span>
                  <button disabled={current === pages} onClick={() => changePage(current + 1)}>
                    下一页
                    <ChevronRight size={17} />
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </main>
  )
}

export function Details({
  record,
  preview = false,
  active = true,
  owned,
  show,
  showAlbum,
  viewWishes,
}: {
  record: Recording
  preview?: boolean
  active?: boolean
  owned: Map<string, Owned>
  show: ShowDetails
  showAlbum: (id: string) => void
  viewWishes?: () => void
}) {
  const wanted = useSession((s) => s.wishes.some((w) => w.recordingId === record.recordingId))
  const entry = owned.get(record.recordingId)
  const versions = useSession(recordingIndex).filter((r) => r.songId === record.songId)
  const targets = useSession((s) => s.albums).filter((album) =>
    album.recordingIds.includes(record.recordingId),
  )
  const { external, embed } = songLinks(record)
  const source = coverSource(record.coverArt, external)
  return (
    <div className="record-details">
      <div className="details">
        <div className={'detail-cover' + (!entry ? ' is-locked' : '')}>
          <Artwork release={record} />
        </div>
        <div className="detail-info">
          <div className="record-heading">
            <div className="eyebrow">
              <Disc3 size={15} />
              {entry ? '已收集' : '未收集'}
              {(entry?.rarity ?? record.tier) && (
                <span
                  className="detail-grade"
                  data-tier={entry?.rarity ?? record.tier}
                  style={{ '--grade-color': colors[(entry?.rarity ?? record.tier)!] } as CSSProperties}
                >
                  {entry?.rarity ?? record.tier}
                </span>
              )}
              {record.popularity !== undefined && (
                <span className="detail-pop">热度 {record.popularity}</span>
              )}
            </div>
            <h2>{record.title}</h2>
            <p>{record.artist}</p>
          </div>
          <dl className="detail-meta">
            <div className="meta-row meta-full">
              <dt>专辑</dt>
              <dd>{record.album}</dd>
            </div>
            <div className="meta-row">
              <dt>年份</dt>
              <dd>{record.year}</dd>
            </div>
            <div className="meta-row">
              <dt>曲序</dt>
              <dd>#{String(record.track).padStart(2, '0')}</dd>
            </div>
            <div className="meta-row">
              <dt>版本</dt>
              <dd>{record.version}</dd>
            </div>
            {record.genre && record.region && (
              <div className="meta-row">
                <dt>分类</dt>
                <dd>
                  {record.region} · {record.genre}
                </dd>
              </div>
            )}
            {source && (
              <div className="meta-row">
                <dt>封面来源</dt>
                <dd>
                  <a className="art-source" href={source.href} target="_blank" rel="noreferrer">
                    {source.label}
                  </a>
                </dd>
              </div>
            )}
            {entry && (
              <div className="meta-row">
                <dt>收集于</dt>
                <dd>{new Date(entry.collectedAt).toLocaleDateString('zh-CN')}</dd>
              </div>
            )}
          </dl>
          {versions.length > 1 && (
            <RecordingRows entries={versions}>
              {(rows) => (
                <div className="versions">
                  {rows.map((v) => (
                    <button
                      key={v.recordingId}
                      aria-pressed={v.recordingId === record.recordingId}
                      onClick={() => show(v)}
                    >
                      {owned.has(v.recordingId) && <Check size={14} />}
                      {v.version}
                    </button>
                  ))}
                </div>
              )}
            </RecordingRows>
          )}
          {targets.map((album) => (
            <button
              key={album.albumId}
              className="album-link detail-link"
              onClick={() => showAlbum(album.albumId)}
            >
              <Disc3 size={15} />《{album.title}》{album.recordingIds.filter((id) => owned.has(id)).length}/
              {album.trackCount}
              <ChevronRight size={15} />
            </button>
          ))}
          <div className="record-actions">
            {entry ? (
              <>
                <button
                  className="secondary heart"
                  aria-pressed={entry.favorite}
                  onClick={() => like(record.recordingId)}
                >
                  <Heart size={15} fill={entry.favorite ? 'currentColor' : 'none'} />
                  {entry.favorite ? '已喜欢' : '标记喜欢'}
                </button>
                <SaveTrack
                  key={record.recordingId}
                  item={{ recordingId: record.recordingId }}
                  title={record.title + ' · ' + record.version}
                />
              </>
            ) : (
              <button
                className="secondary heart wish-action"
                aria-pressed={wanted}
                onClick={() => wish(record.recordingId)}
              >
                <Star size={15} fill={wanted ? 'currentColor' : 'none'} />
                {wanted ? '移出心愿单' : '加入心愿单'}
              </button>
            )}
            <a className="secondary apple-link" href={external} target="_blank" rel="noopener noreferrer">
              {embed ? 'Apple Music' : '搜 Apple Music'} <ExternalLink size={13} />
            </a>
          </div>
          {!entry &&
            (wanted && viewWishes ? (
              <button className="album-link wishes-link" onClick={viewWishes}>
                前往心愿单定向收集 <ChevronRight size={15} />
              </button>
            ) : (
              <p className="unowned">
                可在「{packs.find((p) => p.id === record.themes[0])?.label}」卡包中收集
              </p>
            ))}
        </div>
      </div>
      <Listening record={record} preview={!!preview} embedded active={active} />
    </div>
  )
}
