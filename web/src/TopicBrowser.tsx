import { useRef, useState } from 'react'
import {
  ArrowRightCircle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Globe2,
  Music2,
  RotateCcw,
  Shuffle,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { packSizes } from './game'
import { RecordingRows } from './RecordingData'
import type { Recording, RecordingIndex } from './library'
import type { Target } from './profile'
import { recordingIndex, useSession } from './session'
import { songCount } from './themes'
import { decadeOf, matchesTopic, topicLabel, type Facets } from './topics'
import './topics.css'

const dimensions = [
  { field: 'genre', label: '流派', Icon: Music2 },
  { field: 'region', label: '地区', Icon: Globe2 },
  { field: 'decade', label: '年代', Icon: CalendarDays },
] as const
const pageSize = 16

// 每一列都按另外两项条件计数，保留零命中的选项，便于了解曲库覆盖范围。
function options(catalog: RecordingIndex[], facets: Facets, field: keyof Facets) {
  const other = { ...facets }
  delete other[field]
  const counts = new Map<string, number>()
  for (const record of catalog) {
    const raw = field === 'decade' ? decadeOf(record) : record[field]
    if (raw === undefined) continue
    const key = String(raw)
    counts.set(key, (counts.get(key) ?? 0) + Number(matchesTopic(record, other)))
  }
  return [...counts].sort(([a], [b]) =>
    field === 'decade' ? Number(b) - Number(a) : a.localeCompare(b, 'zh-CN'),
  )
}

// 推荐只取仍可收集的完整组合。在同一份曲库和进度下，按首次出现顺序循环。
function recommendation(catalog: RecordingIndex[], seen: Set<string>, facets: Facets) {
  const picks = new Map<string, Facets>()
  for (const record of catalog) {
    const { region, genre, recordingId } = record
    if (!region || !genre || seen.has(recordingId)) continue
    const choice = { region, genre, decade: decadeOf(record) }
    picks.set(topicLabel(choice), choice)
  }
  const keys = [...picks.keys()]
  const at = keys.indexOf(topicLabel(facets))
  if (!keys.length || (at === 0 && keys.length === 1)) return
  return picks.get(keys[(at + 1) % keys.length])
}

export function Topics({
  show,
  target,
}: {
  show: (record: Recording) => void
  target: (value: Target) => void
}) {
  const catalog = useSession(recordingIndex)
  const { owned, busy } = useSession()
  const [facets, setFacets] = useState<Facets>({})
  const [missing, setMissing] = useState(false)
  const [page, setPage] = useState(1)
  const listHead = useRef<HTMLDivElement>(null)
  const seen = new Set(owned?.map((r) => r.recordingId))
  const selected = Object.keys(facets).length > 0
  const all = catalog.filter((r) => matchesTopic(r, facets))
  const left = all.filter((r) => !seen.has(r.recordingId))
  const count = all.length - left.length
  const next = recommendation(catalog, seen, facets)
  const results = missing ? left : all
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(1, pages))
  const start = (current - 1) * pageSize
  const complete = all.length > 0 && !left.length

  function choose(value: Facets) {
    setFacets(value)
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
            <label key={field}>
              <span>
                <Icon size={15} />
                {label}
              </span>
              <select
                aria-label={label}
                disabled={busy}
                value={facets[field] ?? ''}
                onChange={(e) => change(field, e.target.value)}
              >
                <option value="">不限</option>
                {options(catalog, facets, field).map(([value, size]) => (
                  <option key={value} value={value} disabled={!size}>
                    {field === 'decade' ? value + ' 年代' : value}
                    {String(facets[field]) !== value && ' · ' + size}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
          ))}
        </div>
        <div className="topic-stats">
          <div>
            <p role="status" aria-atomic="true">
              {songCount(all)} 首歌 <span>·</span> 已收集 <b>{count}</b> / {all.length} 张录音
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
            <label className="record-jump">
              <select
                aria-label="跳转至专题页"
                value={current}
                onChange={(e) => setPage(Number(e.target.value))}
              >
                {Array.from({ length: pages }, (_, i) => (
                  <option key={i} value={i + 1}>
                    第 {i + 1} / {pages} 页
                  </option>
                ))}
              </select>
              <ChevronDown size={16} />
            </label>
          </div>
        )}
      </div>
      {results.length > 0 ? (
        <RecordingRows entries={results.slice(start, start + pageSize)}>
          {(records) => (
            <ol className="topic-tracks" start={start + 1}>
              {records.map((r) => {
                const acquired = seen.has(r.recordingId)
                return (
                  <li key={r.recordingId}>
                    <button
                      onClick={() => show(r)}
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
