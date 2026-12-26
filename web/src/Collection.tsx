import { useDeferredValue, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowDownWideNarrow,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Disc3,
  ExternalLink,
  Globe2,
  Heart,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tags,
  UserRound,
  X,
} from 'lucide-react'
import { Card } from './Card'
import { Artwork } from './Artwork'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { Listening, songLinks } from './Listening'
import { LibraryMusic } from './LibraryMusic'
import { SaveTrack } from './PlaylistActions'
import { recordingTrack } from './tracks'
import { coverSource } from './covers'
import type { Album, Owned, Recording } from './library'
import { colors } from './packInfo'
import { packs } from './themes'
import { getCatalogMeta } from './catalogIndex'
import { getGenreEditorial, getRegionEditorial, getTrackEditorialNote } from './musicEditorial'
import {
  countGalleryTiers,
  effectiveTier,
  indexGallery,
  orderGallery,
  searchGallery,
  sortGallery,
  type GallerySort,
} from './galleryIndex'
import { RecordingRows, useSearchColumns } from './RecordingData'
import { recordingIndex, useSession, like, likeMelody, wish } from './session'
import { Melodies } from './Melodies'
import { rarities, type Melody } from './game'
import type { Facets } from './topics'
import { useSearchShortcut } from './useSearchShortcut'
import './gallery.css'

type ShowDetails = (r: Recording) => void
type ViewMode = 'grid' | 'list'
type LibraryProps = {
  show: ShowDetails
  showMelody?: (m: Melody) => void
  showArtist?: (artist: string) => void
  showAlbum?: (id: string) => void
  showTopic?: (facets: Facets) => void
  owned: Map<string, Owned>
  explore: () => void
  melodiesMode: boolean
  setMode: (value: boolean) => void
}
const filters = ['全部卡片', '已收集', '未收集', '喜欢']
const sorting = [
  { value: 'default', label: '默认排序' },
  { value: 'rarity', label: '稀有度从高到低' },
  { value: 'popularity', label: '热度从高到低' },
  { value: 'year-desc', label: '年份由新到旧' },
  { value: 'year-asc', label: '年份由旧到新' },
]
const pageSize = 20

export function Collection({
  show,
  showMelody,
  showArtist,
  showAlbum,
  showTopic,
  owned,
  explore,
  melodiesMode,
  setMode,
}: LibraryProps) {
  const [filter, setFilter] = useState(0)
  const [query, setQuery] = useState('')
  const [theme, setTheme] = useState(0)
  const [region, setRegion] = useState('')
  const [genre, setGenre] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const catalog = useSession(recordingIndex)
  const albums = useSession((s) => s.albums)
  const melodies = useSession((s) => s.melodies)
  const wishes = useSession((s) => s.wishes)
  const latest = useSession((s) => s.latest)
  const [arrivals, setArrivals] = useState(false)
  const latestOnly = arrivals && !!latest?.size
  const wanted = useMemo(() => new Set(wishes.map((w) => w.recordingId)), [wishes])
  const [grade, setGrade] = useState('')
  const [sort, setSort] = useState<GallerySort>('default')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(false)
  const advancedId = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const range = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  useSearchShortcut(searchInput, !melodiesMode)
  const deferredQuery = useDeferredValue(query)
  const { data: columns, status: searchStatus } = useSearchColumns(!melodiesMode && !!deferredQuery.trim())
  const catalogMeta = useMemo(() => getCatalogMeta(catalog), [catalog])
  const facets = useMemo(() => catalogMeta.baseFacets(), [catalogMeta])
  const albumByRecordingId = useMemo(() => {
    const map = new Map<string, Album>()
    for (const album of albums) {
      for (const id of album.recordingIds) {
        if (!map.has(id)) map.set(id, album)
      }
    }
    return map
  }, [albums])
  const index = useMemo(() => indexGallery(catalog, columns), [catalog, columns])
  const gallery = useMemo(() => orderGallery(index, owned), [index, owned])
  const baseRows = useMemo(() => {
    let rows = searchGallery(gallery, deferredQuery, packs[theme].id, '', filter)
    if (latestOnly) rows = rows.filter(({ record }) => latest.has(record.recordingId))
    if (region) rows = rows.filter(({ record }) => record.region === region)
    if (genre) rows = rows.filter(({ record }) => record.genre === genre)
    return rows
  }, [gallery, deferredQuery, theme, filter, latest, latestOnly, region, genre])
  const tierCounts = useMemo(() => countGalleryTiers(baseRows), [baseRows])
  const filteredResults = useMemo(
    () => (grade ? baseRows.filter(({ record, item }) => effectiveTier(record, item) === grade) : baseRows),
    [baseRows, grade],
  )
  const results = useMemo(() => sortGallery(filteredResults, sort), [filteredResults, sort])
  // 操作范围跟随完整筛选和排序，只保留已收集的版本引用，翻页不重算。
  const collected = useMemo(() => {
    const matches: Owned[] = []
    if (filter === 2 || !gallery.count) return matches
    for (const { item } of results) {
      if (matches.length === gallery.count) break
      if (item) matches.push(item)
    }
    return matches
  }, [results, gallery.count, filter])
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

  const advanced = [
    { label: theme ? packs[theme].label : '', remove: () => setTheme(0) },
    { label: region ? '地区: ' + region : '', remove: () => setRegion('') },
    { label: genre ? '流派: ' + genre : '', remove: () => setGenre('') },
    { label: sort === 'default' ? '' : sorting.find((s) => s.value === sort)?.label, remove: () => setSort('default') },
    { label: grade, remove: () => setGrade('') },
  ].filter((item) => item.label)
  const hasFilters = !!query.trim() || filter !== 0 || advanced.length > 0
  const restricted = latestOnly || filter !== 0 || theme !== 0 || !!region || !!genre || !!grade
  function clearRestrictions() {
    setFilter(0)
    setTheme(0)
    setRegion('')
    setGenre('')
    setGrade('')
    setPage(1)
  }

  function resetAllFilters() {
    clearRestrictions()
    setQuery('')
    setSort('default')
    setExpanded(false)
  }

  return (
    <main className="collection" data-filters-open={expanded} data-view={viewMode}>
      <div className="collection-head">
        <div className="collection-title">
          <h1>歌曲图鉴</h1>
          <p className="collection-stats">
            <span>歌曲 <b>{gallery.songs}</b> / {index.songs}</span>
            <span>录音 <b>{gallery.count}</b> / {catalog.length}</span>
          </p>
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
        {!melodiesMode && (
          <div className="gallery-query">
            <div className="search-input">
              <Search size={18} aria-hidden="true" />
              <input
                ref={searchInput}
                type="search"
                placeholder="搜索歌曲、歌手或专辑"
                aria-label="搜索歌曲、歌手或专辑"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.currentTarget.blur()
                }}
              />
              {query && (
                <button type="button" aria-label="清空搜索" onClick={() => {
                  search('')
                  searchInput.current?.focus()
                }}>
                  <X size={17} />
                </button>
              )}
            </div>
            <button
              ref={toggle}
              className="gallery-filter-toggle"
              type="button"
              aria-label="筛选与排序"
              aria-controls={advancedId + '-selects ' + advancedId + '-tiers'}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              {expanded ? '收起' : '筛选'}
              {!!advanced.length && <b>{advanced.length}</b>}
            </button>
          </div>
        )}
      </div>
      {melodiesMode ? (
        <Melodies
          melodies={melodies}
          onFavorite={(id) => likeMelody(id, melodies.find((m) => m.id === id)?.seed)}
          onSelect={showMelody}
        />
      ) : (
        <>
          <div className="collection-filters">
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
              <section className="library-selects" id={advancedId + '-selects'}>
                <CosmicSelect
                  ariaLabel="按主题筛选"
                  icon={<LayoutGrid size={15} />}
                  value={String(theme)}
                  menuAlign="right"
                  options={packs.map((p, i) => ({
                    value: String(i),
                    label: i === 0 ? '全部主题' : p.label,
                    dot: i === 0 ? undefined : p.tint,
                  }))}
                  onChange={(v) => {
                    setTheme(+v)
                    setPage(1)
                  }}
                />
                {facets.region.length > 0 && (
                  <CosmicSelect
                    ariaLabel="按地区筛选"
                    icon={<Globe2 size={15} />}
                    value={region}
                    menuAlign="right"
                    options={[
                      { value: '', label: '全部地区' },
                      ...facets.region.map(([name, count]) => ({
                        value: name,
                        label: name,
                        dot: getRegionEditorial(name).accent,
                        meta: String(count),
                      })),
                    ]}
                    onChange={(v) => {
                      setRegion(v)
                      setPage(1)
                    }}
                  />
                )}
                {facets.genre.length > 0 && (
                  <CosmicSelect
                    ariaLabel="按流派筛选"
                    icon={<Tags size={15} />}
                    value={genre}
                    menuAlign="right"
                    options={[
                      { value: '', label: '全部流派' },
                      ...facets.genre.map(([name, count]) => ({
                        value: name,
                        label: name,
                        dot: getGenreEditorial(name).accent,
                        meta: String(count),
                      })),
                    ]}
                    onChange={(v) => {
                      setGenre(v)
                      setPage(1)
                    }}
                  />
                )}
                <CosmicSelect
                  ariaLabel="排序方式"
                  icon={<ArrowDownWideNarrow size={15} />}
                  value={sort}
                  menuAlign="right"
                  options={sorting}
                  onChange={(v) => {
                    setSort(v as GallerySort)
                    setPage(1)
                  }}
                />
              </section>
            </div>
            {!expanded && advanced.length > 0 && (
              <div className="gallery-applied" role="group" aria-label="生效的筛选与排序">
                {advanced.map(({ label, remove }) => (
                  <button key={label} type="button" aria-label={'移除' + label} onClick={() => {
                    remove()
                    setPage(1)
                    toggle.current?.focus({ preventScroll: true })
                  }}>
                    {label} <X size={14} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <div className="tier-pills" role="group" aria-label="按稀有度筛选录音" id={advancedId + '-tiers'}>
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
          </div>
          {searchStatus ?? (
            <>
              <div className="record-range" ref={range} tabIndex={-1}>
                <div className="record-range-meta">
                  <span role="status" aria-atomic="true">
                    {pages > 1 && (
                      <b>
                        {start + 1}–{start + visible.length}
                      </b>
                    )}
                    共 {results.length} 张录音卡
                  </span>
                  {hasFilters && (
                    <button type="button" className="library-reset-pill" onClick={resetAllFilters}>
                      <X size={13} aria-hidden="true" />
                      重置筛选
                    </button>
                  )}
                </div>
                <div className="record-range-tools">
                  <div className="view-mode-switch" role="group" aria-label="展示模式">
                    <button
                      type="button"
                      className="view-mode-btn"
                      aria-pressed={viewMode === 'grid'}
                      onClick={() => setViewMode('grid')}
                    >
                      <LayoutGrid size={14} aria-hidden="true" />
                      <span>卡片</span>
                    </button>
                    <button
                      type="button"
                      className="view-mode-btn"
                      aria-pressed={viewMode === 'list'}
                      onClick={() => setViewMode('list')}
                    >
                      <List size={14} aria-hidden="true" />
                      <span>列表</span>
                    </button>
                  </div>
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
                      <CosmicSelect
                        ariaLabel="跳转至录音页"
                        variant="compact"
                        menuAlign="right"
                        value={String(current)}
                        options={Array.from({ length: pages }, (_, i) => ({
                          value: String(i + 1),
                          label: `第 ${i + 1} / ${pages} 页`,
                        }))}
                        onChange={(v) => setPage(+v)}
                      />
                    )
                  )}
                </div>
              </div>
              <LibraryMusic
                scope="录音"
                count={collected.length}
                selectionKey={JSON.stringify([latestOnly, filter, theme, region, genre, grade, sort, deferredQuery])}
                disabled={query !== deferredQuery}
                getItems={() => collected.map(({ recordingId }) => ({ recordingId }))}
                getTracks={() => {
                  const { positionById } = catalogMeta
                  return collected.map((item) => {
                    const position = positionById.get(item.recordingId)!
                    return recordingTrack(catalog[position], position, item)
                  })
                }}
              />
              {results.length > 0 ? (
                <RecordingRows entries={visible.map((row) => row.record)}>
                  {(records) =>
                    viewMode === 'grid' ? (
                      <div className="catalog-grid">
                        {records.map((r, i) => {
                          const { item } = visible[i]
                          return (
                            <button
                              onClick={(e) => {
                                captureDetailOrigin(e.currentTarget)
                                show(r)
                              }}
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
                                thumb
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
                    ) : (
                      <div className="song-list" role="list" aria-label="歌单列表">
                        <div className="song-list-head" aria-hidden="true">
                          <span>#</span>
                          <span>歌曲 / 歌手与专辑</span>
                          <span>分类</span>
                          <span>稀有度</span>
                          <span>状态</span>
                        </div>
                        {records.map((r, i) => {
                          const { item } = visible[i]
                          const tier = effectiveTier(r, item)
                          const isWished = wanted.has(r.recordingId)
                          const targetAlbum = albumByRecordingId.get(r.recordingId)
                          const rowNumber = String(start + i + 1).padStart(2, '0')
                          return (
                            <div
                              key={r.recordingId}
                              role="listitem"
                              className={'song-row' + (item ? ' is-owned' : ' is-locked')}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest('button, a')) return
                                captureDetailOrigin(e.currentTarget)
                                show(r)
                              }}
                            >
                              <span className="song-row-num">{rowNumber}</span>
                              <button
                                type="button"
                                className="song-row-art"
                                aria-label={'查看 ' + r.title + ' 详情'}
                                onClick={(e) => {
                                  captureDetailOrigin(e.currentTarget.closest<HTMLElement>('.song-row'))
                                  show(r)
                                }}
                              >
                                <Artwork release={r} compact thumb />
                              </button>
                              <div className="song-row-primary">
                                <div className="song-row-title-line">
                                  <button
                                    type="button"
                                    className="song-row-title"
                                    onClick={(e) => {
                                      captureDetailOrigin(e.currentTarget.closest<HTMLElement>('.song-row'))
                                      show(r)
                                    }}
                                  >
                                    {r.title}
                                  </button>
                                  <span className="song-row-version">{r.version}</span>
                                </div>
                                <div className="song-row-sub">
                                  <button
                                    type="button"
                                    className="song-row-link song-row-artist"
                                    aria-label={'查看歌手 ' + r.artist}
                                    onClick={() => (showArtist ? showArtist(r.artist) : search(r.artist))}
                                  >
                                    {r.artist}
                                  </button>
                                  <span className="song-row-dot" aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    className="song-row-link song-row-album"
                                    aria-label={'查看专辑 ' + r.album}
                                    onClick={() => {
                                      if (showAlbum && targetAlbum) showAlbum(targetAlbum.albumId)
                                      else search(r.album)
                                    }}
                                  >
                                    《{r.album}》
                                  </button>
                                  <span className="song-row-dot song-row-year-sep" aria-hidden="true">·</span>
                                  <span className="song-row-year">{r.year}</span>
                                </div>
                              </div>
                              <div className="song-row-category">
                                {r.region && r.genre && (
                                  <button
                                    type="button"
                                    className="song-row-cat-pill"
                                    aria-label={'筛选分类 ' + r.region + ' · ' + r.genre}
                                    onClick={() => {
                                      if (showTopic) showTopic({ region: r.region!, genre: r.genre! })
                                      else {
                                        setRegion(r.region!)
                                        setGenre(r.genre!)
                                        setPage(1)
                                      }
                                    }}
                                  >
                                    {r.region} · {r.genre}
                                  </button>
                                )}
                              </div>
                              <div className="song-row-tier-col">
                                {tier && (
                                  <span
                                    className={'song-row-tier' + (!item ? ' is-locked-tier' : '')}
                                    data-tier={tier}
                                    style={{ '--tier-color': colors[tier] } as CSSProperties}
                                  >
                                    {tier}
                                  </span>
                                )}
                              </div>
                              <div className="song-row-status">
                                {item?.favorite && (
                                  <span className="song-row-fav" title="已喜欢" aria-label="已喜欢">
                                    <Heart size={14} fill="currentColor" aria-hidden="true" />
                                  </span>
                                )}
                                {item ? (
                                  <span className="song-row-badge is-owned">
                                    <Check size={12} aria-hidden="true" />
                                    <span>已收</span>
                                  </span>
                                ) : isWished ? (
                                  <span className="song-row-badge is-wish">
                                    <Star size={12} fill="currentColor" aria-hidden="true" />
                                    <span>心愿</span>
                                  </span>
                                ) : (
                                  <span className="song-row-badge is-missing">未收</span>
                                )}
                                <button
                                  type="button"
                                  className="song-row-open"
                                  aria-label={'打开 ' + r.title + ' 卡片详情'}
                                  onClick={(e) => {
                                    captureDetailOrigin(e.currentTarget.closest<HTMLElement>('.song-row'))
                                    show(r)
                                  }}
                                >
                                  <ChevronRight size={16} aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  }
                </RecordingRows>
              ) : (
                <div className="empty gallery-empty">
                  <BookOpen size={44} />
                  <h2>
                    {query.trim()
                      ? restricted ? '当前范围没有匹配的歌曲' : '没有找到相关歌曲'
                      : filter === 3
                        ? '暂无喜欢的卡片'
                        : filter === 2
                          ? '没有未收集的卡片'
                          : '暂无符合条件的卡片'}
                  </h2>
                  {query.trim() && restricted ? (
                    <button className="secondary" onClick={() => {
                      clearRestrictions()
                      setArrivals(false)
                      setExpanded(false)
                    }}>
                      在全部录音中搜索
                    </button>
                  ) : query.trim() ? (
                    <button className="secondary" onClick={() => searchInput.current?.select()}>
                      修改搜索词
                    </button>
                  ) : hasFilters && gallery.count > 0 ? (
                    <button className="secondary" onClick={() => {
                      resetAllFilters()
                      setArrivals(false)
                    }}>
                      查看全部录音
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
  showArtist,
  showTopic,
  onSearchAlbum,
  viewWishes,
}: {
  record: Recording
  preview?: boolean
  active?: boolean
  owned: Map<string, Owned>
  show: ShowDetails
  showAlbum: (id: string) => void
  showArtist?: (artist: string) => void
  showTopic?: (facets: Facets) => void
  onSearchAlbum?: (album: string) => void
  viewWishes?: () => void
}) {
  const wanted = useSession((s) => s.wishes.some((w) => w.recordingId === record.recordingId))
  const catalog = useSession(recordingIndex)
  const albums = useSession((s) => s.albums)
  const entry = owned.get(record.recordingId)
  const versions = useMemo(
    () => getCatalogMeta(catalog).bySongId().get(record.songId) ?? [],
    [catalog, record.songId],
  )
  const targets = useMemo(
    () => albums.filter((album) => album.recordingIds.includes(record.recordingId)),
    [albums, record.recordingId],
  )
  const primaryAlbum = useMemo(
    () => targets[0] ?? albums.find((album) => album.artist === record.artist && album.title === record.album),
    [targets, albums, record.artist, record.album],
  )
  const editorial = useMemo(() => getTrackEditorialNote(record, albums), [record, albums])
  const { external, embed } = songLinks(record)
  const source = coverSource(record.coverArt, external)
  const albumSearchUrl =
    'https://music.apple.com/search?term=' + encodeURIComponent(record.artist + ' ' + record.album)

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
            {showArtist ? (
              <button
                type="button"
                className="detail-artist-link"
                aria-label={'查看歌手 ' + record.artist + ' 图鉴'}
                onClick={() => showArtist(record.artist)}
              >
                <UserRound size={13} aria-hidden="true" />
                <span>{record.artist}</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            ) : (
              <p>{record.artist}</p>
            )}
          </div>
          <div className="detail-chips" aria-label="曲目信息">
            <span className="detail-chip">{record.year} 年</span>
            <span className="detail-chip">#{String(record.track).padStart(2, '0')}</span>
            <span className="detail-chip">{record.version}</span>
            {record.genre && record.region && (
              showTopic ? (
                <button
                  type="button"
                  className="detail-topic-link detail-chip is-interactive"
                  aria-label={'查看组合专题 ' + record.region + ' · ' + record.genre}
                  onClick={() => showTopic({ region: record.region!, genre: record.genre! })}
                >
                  <Compass size={12} aria-hidden="true" />
                  <span>
                    {record.region} · {record.genre}
                  </span>
                  <ChevronRight size={13} aria-hidden="true" />
                </button>
              ) : (
                <span className="detail-chip">
                  {record.region} · {record.genre}
                </span>
              )
            )}
          </div>
          <dl className="detail-meta">
            <div className="meta-row meta-full">
              <dt>专辑</dt>
              <dd>
                {primaryAlbum ? (
                  <button
                    type="button"
                    className="detail-album-link"
                    aria-label={'查看专辑 ' + record.album}
                    onClick={() => showAlbum(primaryAlbum.albumId)}
                  >
                    <Disc3 size={13} aria-hidden="true" />
                    <span>{record.album}</span>
                    <ChevronRight size={13} aria-hidden="true" />
                  </button>
                ) : onSearchAlbum ? (
                  <button
                    type="button"
                    className="detail-album-link"
                    aria-label={'搜索专辑 ' + record.album}
                    onClick={() => onSearchAlbum(record.album)}
                  >
                    <span>{record.album}</span>
                    <ChevronRight size={13} aria-hidden="true" />
                  </button>
                ) : (
                  <a
                    className="detail-album-search"
                    href={albumSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="在 Apple Music 搜索专辑"
                  >
                    <span>{record.album}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
              </dd>
            </div>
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
          {editorial.note && (
            <div className="detail-editorial" aria-label="音乐背景注记">
              <Sparkles size={14} aria-hidden="true" />
              <div className="detail-editorial-body">
                <span className="detail-editorial-badge">{editorial.badge}</span>
                <p>{editorial.note}</p>
              </div>
            </div>
          )}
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
