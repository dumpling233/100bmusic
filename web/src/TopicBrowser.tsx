import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRightCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Globe2,
  Music2,
  RotateCcw,
  Shuffle,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { packSizes } from './game'
import { RecordingRows } from './RecordingData'
import type { Recording, RecordingIndex } from './library'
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
  const listHead = useRef<HTMLDivElement>(null)
  const facetsKey = `${facets.genre ?? ''}\0${facets.region ?? ''}\0${facets.decade ?? ''}`
  useEffect(() => {
    setPage(1)
  }, [facetsKey])
  const seen = useMemo(() => new Set(owned?.map((r) => r.recordingId)), [owned])
  const selected = Object.keys(facets).length > 0
  const facetOptions = useMemo(() => allFacetOptions(catalog, facets), [catalog, facets])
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

  function choose(value: Facets) {
    if (onFacetsChange) onFacetsChange(value)
    else setLocalFacets(value)
    setPage(1)
  }
  function change(field: keyof Facets, value: string) {
    const next = { ...facets }
    if (!value) delete next[field]
    else if (field === 'decade') next.decade = Number(value)
    else next[field] = value
    choose(next)
  }
  function jump(to: number) {
    setPage(to)
    listHead.current?.focus({ preventScroll: true })
    listHead.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <section aria-label="组合专题" className="topic-browser">
      <div className="topic-panel">
        <div className="topic-title">
          <h2>{selected ? topicLabel(facets) : '组合专题'}</h2>
          <div>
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
        <div className="topic-stats">
          <div>
            <p role="status" aria-atomic="true">
              {songs} 首歌 <span>·</span> 已收集 <b>{count}</b> / {all.length} 张录音
            </p>
            <progress aria-label="专题收集进度" value={count} max={all.length || 1} />
            <p>
              {!selected
                ? '至少选择一项条件，即可定向收集。'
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
