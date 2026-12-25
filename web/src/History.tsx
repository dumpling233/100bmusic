import { useId, useMemo, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronDown, ChevronRight, Clock3, ListFilter } from 'lucide-react'
import { CosmicSelect } from './CosmicSelect'
import { BatchMusic, useBatchLibrary } from './BatchMusic'
import { captureDetailOrigin } from './DetailOverlay'
import { getCatalogMeta } from './catalogIndex'
import { rarities, type Game, type Melody, type Rarity } from './game'
import type { Recording } from './library'
import { describeMelody, stopMelody } from './melody'
import { PlayMelody } from './Melodies'
import { colors } from './packInfo'
import { HISTORY_LIMIT } from './profile'
import { useRecordings } from './RecordingData'
import { useSession } from './session'
import './history.css'

const pageSize = 8
const batchPreviewLimit = 8
const batchCollapseThreshold = 10
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  hour12: false,
})

function Distribution({ game }: { game: Game }) {
  // A merged library can contain cards from several saves. Only the active game has cumulative counts.
  const total = rarities.reduce((n, r) => n + game.counts[r], 0)
  const [expanded, setExpanded] = useState(false)
  const distributionId = useId()
  return (
    <section className="history-stats" aria-label="稀有度统计">
      <h2>
        <ChartNoAxesColumn size={19} /> 成长统计
      </h2>
      <div className="history-totals">
        <span>
          累计开包{' '}
          <b>
            {game.opened} <small>包</small>
          </b>
        </span>
        <span>
          获得卡片{' '}
          <b>
            {total} <small>张</small>
          </b>
        </span>
      </div>
      <button
        className="history-stats-toggle"
        aria-expanded={expanded}
        aria-controls={distributionId}
        aria-label="成长统计"
        onClick={() => setExpanded(!expanded)}
      >
        统计 <ChevronDown size={15} aria-hidden="true" />
      </button>
      <ul id={distributionId}>
        {rarities.map((r) => {
          const n = game.counts[r]
          const ratio = total ? (100 * n) / total : 0
          return (
            <li key={r} style={{ color: colors[r] }}>
              <b>{r}</b>
              <div aria-hidden="true">
                <i style={{ width: ratio + '%' }} />
              </div>
              <span>{n} 张</span>
              <small>{ratio > 0 && ratio < 0.1 ? '<0.1' : +ratio.toFixed(1)}%</small>
            </li>
          )
        })}
      </ul>
      <p>合并存档后，累计数字按当前成长进度统计。</p>
      <p>保留最近 {HISTORY_LIMIT} 批。基础包每批最多 10 包，其他包每包一批。</p>
    </section>
  )
}

export function History({
  show,
  showMelody,
}: {
  show: (record: Recording) => void
  showMelody?: (melody: Melody) => void
}) {
  const collection = useBatchLibrary()
  const { catalog, tunes } = collection
  const history = useSession((s) => s.history)
  const game = useSession((s) => s.game)
  const [grade, setGrade] = useState<Rarity | ''>('')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const toolbar = useRef<HTMLDivElement>(null)

  const results = useMemo(
    () => (grade ? history.filter((log) => log.cards.some((c) => c.rarity === grade)) : history),
    [history, grade],
  )
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(pages, 1))
  const visible = useMemo(() => {
    const logs = results.slice((current - 1) * pageSize, current * pageSize)
    return logs.map((log) => {
      const key = grade + ':' + log.id
      const collapsible = log.cards.length > batchCollapseThreshold
      // 用户可以收起自动展开的匹配批次，其他筛选条件下仍保留各自的展开状态。
      const isExpanded = expanded[key] ?? (
        !!grade && collapsible && log.cards.slice(batchPreviewLimit).some((card) => card.rarity === grade)
      )
      const shownCards = collapsible && !isExpanded ? log.cards.slice(0, batchPreviewLimit) : log.cards
      return { log, key, collapsible, isExpanded, shownCards }
    })
  }, [results, current, grade, expanded])

  const neededEntries = useMemo(() => {
    const { byId } = getCatalogMeta(catalog)
    const seen = new Set<string>()
    const list = []
    for (const { shownCards } of visible) {
      for (const card of shownCards) {
        if (!('recordingId' in card) || seen.has(card.recordingId)) continue
        seen.add(card.recordingId)
        const entry = byId.get(card.recordingId)
        if (entry) list.push(entry)
      }
    }
    return list
  }, [catalog, visible])
  const { records: rows, status } = useRecordings(neededEntries)
  const records = useMemo(() => new Map(rows.map((r) => [r.recordingId, r])), [rows])

  function changePage(value: number) {
    setPage(value)
    toolbar.current?.focus({ preventScroll: true })
    toolbar.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <div className="open-history">
      <Distribution game={game} />
      <section aria-label="开包明细">
        <div className="history-tools" ref={toolbar} tabIndex={-1}>
          <h2>
            最近开包 <small role="status">共 {results.length} 批</small>
          </h2>
          <CosmicSelect
            ariaLabel="按稀有度筛选开包批次"
            icon={<ListFilter size={15} />}
            menuAlign="right"
            disabled={!history.length}
            value={grade}
            options={[
              { value: '', label: '全部批次' },
              ...rarities.map((r) => ({ value: r, label: `含 ${r} 的批次`, dot: colors[r] })),
            ]}
            onChange={(v) => {
              setGrade(v as Rarity | '')
              setPage(1)
            }}
          />
        </div>
        {!visible.length && (
          <div className="mel-empty">
            <Clock3 size={32} />
            {grade ? '最近没有包含 ' + grade + ' 的批次' : '还没有开包记录，下次开包后就能在这里回看了。'}
            {grade && <button onClick={() => setGrade('')}>查看全部批次</button>}
          </div>
        )}
        {status ??
          visible.map(({ log, key, collapsible, isExpanded, shownCards }) => {
            const hiddenCount = log.cards.length - shownCards.length
            return (
              <article className="history-batch" key={log.id}>
                <div className="history-meta">
                  <h3>
                    {log.label}
                    {log.quantity > 1 && ' × ' + log.quantity}
                  </h3>
                  {log.cards.length > 1 && <span className="history-card-count">{log.cards.length} 张</span>}
                  <time>{timeFormat.format(log.openedAt)}</time>
                  <b>+{log.xp} XP</b>
                </div>
                <ul>
                  {shownCards.map((card, i) => {
                    const record = 'recordingId' in card && records.get(card.recordingId)
                    const melody = 'seed' in card && tunes.get(card.seed)
                    return (
                      <li key={i}>
                        <b style={{ color: colors[card.rarity] }}>{card.rarity}</b>
                        {record ? (
                          <button
                            className="history-track"
                            onClick={(e) => {
                              stopMelody()
                              captureDetailOrigin(e.currentTarget)
                              show(record)
                            }}
                          >
                            <span>
                              <strong>{record.title}</strong>
                              <small>
                                {record.artist} · {record.version}
                              </small>
                            </span>
                            <ChevronRight size={17} />
                          </button>
                        ) : melody ? (
                          <>
                            {showMelody ? (
                              <button
                                type="button"
                                className="history-melody"
                                onClick={(e) => {
                                  stopMelody()
                                  captureDetailOrigin(e.currentTarget)
                                  showMelody(melody)
                                }}
                              >
                                <span>
                                  <strong>{describeMelody(melody).title}</strong>
                                  <small>原创旋律 #{String(melody.id).padStart(5, '0')}</small>
                                </span>
                              </button>
                            ) : (
                              <span>
                                <strong>{describeMelody(melody).title}</strong>
                                <small>原创旋律 #{String(melody.id).padStart(5, '0')}</small>
                              </span>
                            )}
                            <PlayMelody melody={melody} />
                          </>
                        ) : (
                          <small>{'recordingId' in card ? '录音已下架' : '未找到旋律'}</small>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {collapsible && (
                  <button
                    type="button"
                    className={'history-expand-btn' + (isExpanded ? ' is-open' : '')}
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpanded((prev) => ({
                        ...prev,
                        [key]: !isExpanded,
                      }))
                    }
                  >
                    {isExpanded ? '收起部分卡片' : `展开其余 ${hiddenCount} 张`}
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>
                )}
                {log.cards.length > 1 && (
                  <BatchMusic cards={log.cards} library={collection} ready={records} />
                )}
              </article>
            )
          })}
        {pages > 1 && (
          <div className="record-pages" role="group" aria-label="开包记录分页">
            <button disabled={current === 1} onClick={() => changePage(current - 1)}>
              上一页
            </button>
            <span>
              {current} / {pages}
            </span>
            <button disabled={current === pages} onClick={() => changePage(current + 1)}>
              下一页
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
