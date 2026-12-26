import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRightCircle,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Disc3,
  Globe2,
  Music2,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { packSizes } from './game'
import { RecordingRows } from './RecordingData'
import type { Recording, RecordingIndex } from './library'
import {
  getGenreEditorial,
  getRegionEditorial,
  type CategoryEditorial,
} from './musicEditorial'
import type { Target } from './profile'
import { recordingIndex, useSession } from './session'
import { countUniqueSongs, getCatalogMeta } from './catalogIndex'
import { decadeOf, matchesTopic, topicLabel, type Facets } from './topics'
import './topics.css'

const dimensions = [
  { field: 'genre', label: '流派', Icon: Music2 },
  { field: 'region', label: '地区', Icon: Globe2 },
  { field: 'decade', label: '年代', Icon: CalendarDays },
] as const
const pageSize = 16
const bentoLimit = 8

type BentoBucket = {
  key: string
  total: number
  owned: number
  editorial: CategoryEditorial
}

// 单遍扫描同时计算三列在另外两项条件下的计数；空筛选直接复用 WeakMap 缓存免扫描全库。
function allFacetOptions(catalog: RecordingIndex[], facets: Facets) {
  if (facets.genre === undefined && facets.region === undefined && facets.decade === undefined) {
    return getCatalogMeta(catalog).baseFacets()
  }
  const genreMap = new Map<string, number>()
  const regionMap = new Map<string, number>()
  const decadeMap = new Map<string, number>()
  const fGenre = facets.genre
  const fRegion = facets.region
  const fDecade = facets.decade
  for (let i = 0; i < catalog.length; i++) {
    const r = catalog[i]
    const dec = decadeOf(r)
    const mGenre = fGenre === undefined || fGenre === r.genre
    const mRegion = fRegion === undefined || fRegion === r.region
    const mDecade = fDecade === undefined || fDecade === dec
    if (r.genre !== undefined) {
      genreMap.set(r.genre, (genreMap.get(r.genre) ?? 0) + (mRegion && mDecade ? 1 : 0))
    }
    if (r.region !== undefined) {
      regionMap.set(r.region, (regionMap.get(r.region) ?? 0) + (mGenre && mDecade ? 1 : 0))
    }
    const decKey = String(dec)
    decadeMap.set(decKey, (decadeMap.get(decKey) ?? 0) + (mGenre && mRegion ? 1 : 0))
  }
  return {
    genre: [...genreMap].sort(([a], [b]) => a.localeCompare(b, 'zh-CN')),
    region: [...regionMap].sort(([a], [b]) => a.localeCompare(b, 'zh-CN')),
    decade: [...decadeMap].sort(([a], [b]) => Number(b) - Number(a)),
  }
}

// 单遍统计每个流派与地区的全库总量和已收集数量，用于视觉 Bento 卡片进度展示。
function buildBentoStats(catalog: RecordingIndex[], seen: Set<string>) {
  const genreTotals = new Map<string, { total: number; owned: number }>()
  const regionTotals = new Map<string, { total: number; owned: number }>()
  for (let i = 0; i < catalog.length; i++) {
    const r = catalog[i]
    const has = seen.has(r.recordingId) ? 1 : 0
    if (r.genre) {
      const hit = genreTotals.get(r.genre)
      if (hit) {
        hit.total++
        hit.owned += has
      } else genreTotals.set(r.genre, { total: 1, owned: has })
    }
    if (r.region) {
      const hit = regionTotals.get(r.region)
      if (hit) {
        hit.total++
        hit.owned += has
      } else regionTotals.set(r.region, { total: 1, owned: has })
    }
  }
  const genres: BentoBucket[] = [...genreTotals.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([key, stat]) => ({ key, ...stat, editorial: getGenreEditorial(key) }))
  const regions: BentoBucket[] = [...regionTotals.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'zh-CN'))
    .map(([key, stat]) => ({ key, ...stat, editorial: getRegionEditorial(key) }))
  return { genres, regions }
}

// 推荐只取仍可收集的完整组合。复用缓存的组合列表，每个组合命中首条未拥有录音即返回，避免每次收藏变更全库扫描。
function buildRecommendations(catalog: RecordingIndex[], seen: Set<string>) {
  const combos = getCatalogMeta(catalog).topicCombos()
  const picks: Facets[] = []
  for (let i = 0; i < combos.length; i++) {
    const combo = combos[i]
    const ids = combo.ids
    for (let j = 0; j < ids.length; j++) {
      if (!seen.has(ids[j])) {
        picks.push({ region: combo.region, genre: combo.genre, decade: combo.decade })
        break
      }
    }
  }
  return picks
}

function nextRecommendation(choices: Facets[], facets: Facets) {
  if (!choices.length) return undefined
  const current = topicLabel(facets)
  const at = choices.findIndex((c) => topicLabel(c) === current)
  if (at === 0 && choices.length === 1) return undefined
  return choices[(at + 1) % choices.length]
}

function EditorialCard({
  kind,
  editorial,
}: {
  kind: 'region' | 'genre'
  editorial: CategoryEditorial
}) {
  return (
    <article
      className="topic-editorial-card"
      style={{ '--ed-accent': editorial.accent } as CSSProperties}
      aria-label={`${editorial.label}${kind === 'region' ? '地区音乐导赏' : '风格音乐导赏'}`}
    >
      <div className="topic-editorial-head">
        <span className="topic-editorial-kicker">
          {kind === 'region' ? <Globe2 size={14} aria-hidden="true" /> : <BookOpen size={14} aria-hidden="true" />}
          {kind === 'region' ? '地区音乐档案' : '流派风格导赏'}
        </span>
        {editorial.tags.length > 0 && (
          <div className="topic-editorial-tags" aria-hidden="true">
            {editorial.tags.slice(0, 3).map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        )}
      </div>
      <h3>
        {editorial.label}
        <span>{editorial.subtitle}</span>
      </h3>
      <p className="topic-editorial-desc">{editorial.description}</p>
      {editorial.heritage && <p className="topic-editorial-heritage">{editorial.heritage}</p>}
    </article>
  )
}

function visibleBentoItems(items: BentoBucket[], activeKey: string | undefined, expanded: boolean) {
  if (expanded || items.length <= bentoLimit) return items
  const top = items.slice(0, bentoLimit)
  if (activeKey && !top.some((item) => item.key === activeKey)) {
    const active = items.find((item) => item.key === activeKey)
    if (active) return [...top.slice(0, bentoLimit - 1), active]
  }
  return top
}

export function Topics({
  show,
  target,
  facets: controlledFacets,
  onFacetsChange,
}: {
  show: (record: Recording) => void
  target: (value: Target) => void
  facets?: Facets
  onFacetsChange?: (next: Facets) => void
}) {
  const catalog = useSession(recordingIndex)
  const owned = useSession((s) => s.owned)
  const busy = useSession((s) => s.busy)
  const [localFacets, setLocalFacets] = useState<Facets>(() => controlledFacets ?? {})
  const facets = controlledFacets ?? localFacets
  const [missing, setMissing] = useState(false)
  const [page, setPage] = useState(1)
  const [showAllGenres, setShowAllGenres] = useState(false)
  const [showAllRegions, setShowAllRegions] = useState(false)
  const listHead = useRef<HTMLDivElement>(null)
  const facetsKey = `${facets.genre ?? ''}\0${facets.region ?? ''}\0${facets.decade ?? ''}`
  useEffect(() => {
    setPage(1)
  }, [facetsKey])
  const seen = useMemo(() => new Set(owned?.map((r) => r.recordingId)), [owned])
  const selected = Object.keys(facets).length > 0
  const facetOptions = useMemo(() => allFacetOptions(catalog, facets), [catalog, facets])
  const bento = useMemo(() => buildBentoStats(catalog, seen), [catalog, seen])
  const hitCountByGenre = useMemo(() => new Map(facetOptions.genre), [facetOptions.genre])
  const hitCountByRegion = useMemo(() => new Map(facetOptions.region), [facetOptions.region])
  const all = useMemo(
    () => (selected ? catalog.filter((r) => matchesTopic(r, facets)) : catalog),
    [catalog, facets, selected],
  )
  const left = useMemo(() => all.filter((r) => !seen.has(r.recordingId)), [all, seen])
  const songs = useMemo(() => countUniqueSongs(all), [all])
  const count = all.length - left.length
  const choices = useMemo(() => buildRecommendations(catalog, seen), [catalog, seen])
  const next = useMemo(() => nextRecommendation(choices, facets), [choices, facets])
  const results = missing ? left : all
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(1, pages))
  const start = (current - 1) * pageSize
  const pageEntries = useMemo(() => results.slice(start, start + pageSize), [results, start])
  const complete = all.length > 0 && !left.length

  const activeRegionEditorial = useMemo(
    () => (facets.region ? getRegionEditorial(facets.region) : null),
    [facets.region],
  )
  const activeGenreEditorial = useMemo(
    () => (facets.genre ? getGenreEditorial(facets.genre) : null),
    [facets.genre],
  )

  const displayedGenres = useMemo(
    () => visibleBentoItems(bento.genres, facets.genre, showAllGenres),
    [bento.genres, facets.genre, showAllGenres],
  )
  const displayedRegions = useMemo(
    () => visibleBentoItems(bento.regions, facets.region, showAllRegions),
    [bento.regions, facets.region, showAllRegions],
  )

  function choose(value: Facets) {
    if (onFacetsChange) onFacetsChange(value)
    else setLocalFacets(value)
    setPage(1)
  }
  function change(field: keyof Facets, value: string) {
    const nextFacets = { ...facets }
    if (!value) delete nextFacets[field]
    else if (field === 'decade') nextFacets.decade = Number(value)
    else nextFacets[field] = value
    choose(nextFacets)
  }
  function toggleBento(field: 'genre' | 'region', value: string, compatibleCount: number) {
    if (busy) return
    if (facets[field] === value) {
      const nextFacets = { ...facets }
      delete nextFacets[field]
      choose(nextFacets)
      return
    }
    // 交集有命中时保留组合条件，避免零命中死胡同时直接切至目标分类。
    if (compatibleCount > 0) {
      choose({ ...facets, [field]: value })
    } else {
      choose({ [field]: value })
    }
  }
  function toggleDecade(decadeVal: number) {
    if (busy) return
    if (facets.decade === decadeVal) {
      const nextFacets = { ...facets }
      delete nextFacets.decade
      choose(nextFacets)
    } else {
      choose({ ...facets, decade: decadeVal })
    }
  }
  function jump(to: number) {
    setPage(to)
    listHead.current?.focus({ preventScroll: true })
    listHead.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <section aria-label="分类探索" className="topic-browser">
      <div className="topic-panel">
        <div className="topic-title">
          <div className="topic-heading-copy">
            <span className="topic-kicker">
              <Compass size={14} aria-hidden="true" />
              音乐分类探索
            </span>
            <h2>{selected ? topicLabel(facets) : '分类探索'}</h2>
          </div>
          <div className="topic-title-actions">
            {next && (
              <button onClick={() => choose(next)} disabled={busy}>
                <Shuffle size={15} />
                {selected ? '换个专题' : '试试推荐'}
              </button>
            )}
            <button
              onClick={() => {
                choose({})
                setMissing(false)
              }}
              disabled={busy || (!selected && !missing)}
            >
              <RotateCcw size={15} />
              重置
            </button>
          </div>
        </div>

        <div className="topic-fields">
          {dimensions.map(({ field, label, Icon }) => (
            <CosmicSelect
              key={field}
              variant="field"
              menuAlign="match"
              ariaLabel={label}
              disabled={busy}
              topLabel={
                <>
                  <Icon size={15} />
                  {label}
                </>
              }
              value={String(facets[field] ?? '')}
              options={[
                { value: '', label: '不限' },
                ...facetOptions[field].map(([value, size]) => ({
                  value,
                  label: field === 'decade' ? value + ' 年代' : value,
                  meta: String(facets[field]) !== value ? String(size) : undefined,
                  disabled: !size,
                })),
              ]}
              onChange={(v) => change(field, v)}
            />
          ))}
        </div>

        {facetOptions.decade.length > 0 && (
          <div className="topic-era-strip" role="group" aria-label="按年代快速筛选">
            <span className="topic-era-label">年代</span>
            <div className="topic-era-pills">
              <button
                type="button"
                className="topic-era-pill"
                aria-pressed={facets.decade === undefined}
                disabled={busy}
                onClick={() => change('decade', '')}
              >
                全部年代
              </button>
              {facetOptions.decade.map(([decStr, hit]) => {
                const decNum = Number(decStr)
                const active = facets.decade === decNum
                return (
                  <button
                    key={decStr}
                    type="button"
                    className="topic-era-pill"
                    aria-pressed={active}
                    disabled={busy || (!hit && !active)}
                    onClick={() => toggleDecade(decNum)}
                  >
                    {decStr}s
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="topic-stats">
          <div>
            <p role="status" aria-atomic="true">
              {songs} 首歌 <span>·</span> 已收集 <b>{count}</b> / {all.length} 张录音
            </p>
            <progress aria-label="专题收集进度" value={count} max={all.length || 1} />
            <p>
              {!selected
                ? '轻点下方风格、地区或年代卡片，即可按维度探索并免费定向收集。'
                : !all.length
                  ? '当前组合没有录音，试试放宽条件。'
                  : complete
                    ? '该专题中的所有录音都已入库。'
                    : '每次免费收集至多 ' + packSizes.theme + ' 张未拥有的录音，不消耗库存。'}
            </p>
          </div>
          <button
            className="cta"
            disabled={busy || owned === null || !selected || !left.length}
            onClick={() => target({ kind: 'topic', facets })}
          >
            {complete ? (
              <>
                <CheckCircle2 size={17} />
                已集齐
              </>
            ) : (
              <>
                <Disc3 size={17} />
                开启专题
                {selected && left.length > 0 && ' · ' + Math.min(packSizes.theme, left.length) + ' 张'}
              </>
            )}
          </button>
        </div>
      </div>

      {(activeRegionEditorial || activeGenreEditorial) && (
        <div
          className={
            activeRegionEditorial && activeGenreEditorial
              ? 'topic-editorial-grid is-dual'
              : 'topic-editorial-grid'
          }
          aria-label="分类文化导赏"
        >
          {activeRegionEditorial && <EditorialCard kind="region" editorial={activeRegionEditorial} />}
          {activeGenreEditorial && <EditorialCard kind="genre" editorial={activeGenreEditorial} />}
        </div>
      )}

      {(bento.genres.length > 0 || bento.regions.length > 0) && (
        <div className="topic-bento-hub">
          {bento.genres.length > 0 && (
            <div className="topic-bento-group" aria-label="热门风格浏览">
              <div className="topic-bento-head">
                <h3>
                  <Sparkles size={16} aria-hidden="true" />
                  热门风格
                  <span>{bento.genres.length}</span>
                </h3>
                {bento.genres.length > bentoLimit && (
                  <button
                    type="button"
                    className="topic-bento-more"
                    onClick={() => setShowAllGenres((v) => !v)}
                  >
                    {showAllGenres ? (
                      <>
                        收起 <ChevronUp size={14} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        全部 {bento.genres.length} 项 <ChevronDown size={14} aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </div>
              <div className="topic-bento-grid">
                {displayedGenres.map(({ key, total, owned: ownedCount, editorial }) => {
                  const active = facets.genre === key
                  const compat = hitCountByGenre.get(key) ?? total
                  const pct = total > 0 ? Math.min(100, (ownedCount / total) * 100) : 0
                  return (
                    <button
                      key={key}
                      type="button"
                      className="topic-bento-card"
                      data-dim="genre"
                      data-empty={!active && compat === 0 ? 'true' : undefined}
                      aria-pressed={active}
                      disabled={busy}
                      style={{ '--bento-accent': editorial.accent } as CSSProperties}
                      onClick={() => toggleBento('genre', key, compat)}
                    >
                      <span className="topic-bento-top">
                        <strong>{editorial.label}</strong>
                        {active && (
                          <span className="topic-bento-check" aria-hidden="true">
                            <Check size={12} />
                          </span>
                        )}
                      </span>
                      <span className="topic-bento-sub">{editorial.subtitle}</span>
                      <span className="topic-bento-foot">
                        <span className="topic-bento-count">
                          已收 <b>{ownedCount}</b> / {total}
                        </span>
                        <span className="topic-bento-bar" aria-hidden="true">
                          <i style={{ width: `${Math.max(ownedCount > 0 ? 4 : 0, pct)}%` }} />
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {bento.regions.length > 0 && (
            <div className="topic-bento-group" aria-label="音乐地区浏览">
              <div className="topic-bento-head">
                <h3>
                  <Globe2 size={16} aria-hidden="true" />
                  音乐地区
                  <span>{bento.regions.length}</span>
                </h3>
                {bento.regions.length > bentoLimit && (
                  <button
                    type="button"
                    className="topic-bento-more"
                    onClick={() => setShowAllRegions((v) => !v)}
                  >
                    {showAllRegions ? (
                      <>
                        收起 <ChevronUp size={14} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        全部 {bento.regions.length} 项 <ChevronDown size={14} aria-hidden="true" />
                      </>
                    )}
                  </button>
                )}
              </div>
              <div className="topic-bento-grid">
                {displayedRegions.map(({ key, total, owned: ownedCount, editorial }) => {
                  const active = facets.region === key
                  const compat = hitCountByRegion.get(key) ?? total
                  const pct = total > 0 ? Math.min(100, (ownedCount / total) * 100) : 0
                  return (
                    <button
                      key={key}
                      type="button"
                      className="topic-bento-card"
                      data-dim="region"
                      data-empty={!active && compat === 0 ? 'true' : undefined}
                      aria-pressed={active}
                      disabled={busy}
                      style={{ '--bento-accent': editorial.accent } as CSSProperties}
                      onClick={() => toggleBento('region', key, compat)}
                    >
                      <span className="topic-bento-top">
                        <strong>{editorial.label}</strong>
                        {active && (
                          <span className="topic-bento-check" aria-hidden="true">
                            <Check size={12} />
                          </span>
                        )}
                      </span>
                      <span className="topic-bento-sub">{editorial.subtitle}</span>
                      <span className="topic-bento-foot">
                        <span className="topic-bento-count">
                          已收 <b>{ownedCount}</b> / {total}
                        </span>
                        <span className="topic-bento-bar" aria-hidden="true">
                          <i style={{ width: `${Math.max(ownedCount > 0 ? 4 : 0, pct)}%` }} />
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="topic-results" ref={listHead} tabIndex={-1}>
        <div className="tracks-title">
          <h3>专题曲目</h3>
          <div role="group" aria-label="专题收集状态">
            <button
              aria-pressed={!missing}
              onClick={() => {
                setMissing(false)
                setPage(1)
              }}
            >
              全部
            </button>
            <button
              aria-pressed={missing}
              onClick={() => {
                setMissing(true)
                setPage(1)
              }}
            >
              未收集 {left.length}
            </button>
          </div>
        </div>
        {pages > 1 && (
          <div className="record-range">
            <span role="status">
              {start + 1}–{Math.min(start + pageSize, results.length)} / {results.length} 张
            </span>
            {pages > 100 ? (
              <form
                className="record-jump-form"
                key={current + '-' + pages}
                onSubmit={(event) => {
                  event.preventDefault()
                  const input = event.currentTarget.elements.namedItem('jump') as HTMLInputElement
                  const targetPage = input.valueAsNumber
                  if (Number.isInteger(targetPage) && targetPage >= 1 && targetPage <= pages) jump(targetPage)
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
                  aria-label="跳转至专题页"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <span>/ {pages} 页</span>
                <button type="submit">跳转</button>
              </form>
            ) : (
              <CosmicSelect
                ariaLabel="跳转至专题页"
                variant="compact"
                menuAlign="right"
                value={String(current)}
                options={Array.from({ length: pages }, (_, i) => ({
                  value: String(i + 1),
                  label: `第 ${i + 1} / ${pages} 页`,
                }))}
                onChange={(v) => setPage(Number(v))}
              />
            )}
          </div>
        )}
      </div>
      {results.length > 0 ? (
        <RecordingRows entries={pageEntries}>
          {(records) => (
            <ol className="topic-tracks" start={start + 1}>
              {records.map((r) => {
                const acquired = seen.has(r.recordingId)
                return (
                  <li key={r.recordingId}>
                    <button
                      onClick={(e) => {
                        captureDetailOrigin(e.currentTarget)
                        show(r)
                      }}
                      aria-label={[
                        r.title,
                        r.artist,
                        r.album,
                        r.version,
                        r.year,
                        acquired ? '已收集' : '未收集',
                      ].join(' ')}
                    >
                      <span className="topic-art" aria-hidden="true">
                        <Artwork release={r} compact />
                      </span>
                      <span className="topic-info">
                        <strong>{r.title}</strong>
                        <small>
                          {r.artist} · {r.version}
                        </small>
                      </span>
                      <span className="topic-meta">
                        <b>{r.year}</b>
                        <small>{[r.region, r.genre].filter(Boolean).join(' · ')}</small>
                      </span>
                      {acquired ? (
                        <CheckCircle2 className="topic-owned" size={18} />
                      ) : (
                        <ArrowRightCircle size={18} />
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </RecordingRows>
      ) : (
        <div className="topic-empty">
          {complete ? '没有未收集的录音了' : '没有匹配的录音'}
          {complete && (
            <button
              onClick={() => {
                setPage(1)
                setMissing(false)
              }}
            >
              查看全部录音
            </button>
          )}
        </div>
      )}
      {pages > 1 && (
        <div className="record-pages" role="group" aria-label="专题分页">
          <button disabled={current === 1} onClick={() => jump(current - 1)}>
            <ChevronLeft size={17} />
            上一页
          </button>
          <span>
            {current} / {pages}
          </span>
          <button disabled={current === pages} onClick={() => jump(current + 1)}>
            下一页
            <ChevronRight size={17} />
          </button>
        </div>
      )}
    </section>
  )
}
