import { useMemo, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronDown, ChevronRight, Clock3, ListFilter } from 'lucide-react'
import { rarities, type Game, type Rarity } from './game'
import type { Recording } from './library'
import { describeMelody, stopMelody } from './melody'
import { PlayMelody } from './Melodies'
import { colors } from './packInfo'
import { HISTORY_LIMIT } from './profile'
import { useRecordings } from './RecordingData'
import { recordingIndex, useSession } from './session'
import './history.css'

const pageSize = 8
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'short',
  timeStyle: 'medium',
  hour12: false,
})

function Distribution({ game }: { game: Game }) {
  // A merged library can contain cards from several saves. Only the active game has cumulative counts.
  const total = rarities.reduce((n, r) => n + game.counts[r], 0)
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
      <ul>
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
      <p>按当前成长进度统计。合并存档时，开包次数和卡片数量不会相加。</p>
    </section>
  )
}

export function History({ show }: { show: (record: Recording) => void }) {
  const catalog = useSession(recordingIndex)
  const { history, melodies, game } = useSession()
  const [grade, setGrade] = useState<Rarity | ''>('')
  const [page, setPage] = useState(1)
  const toolbar = useRef<HTMLDivElement>(null)

  const tunes = useMemo(() => new Map(melodies.map((m) => [m.seed, m])), [melodies])
  const results = grade ? history.filter((log) => log.cards.some((c) => c.rarity === grade)) : history
  const pages = Math.ceil(results.length / pageSize)
  const current = Math.min(page, Math.max(pages, 1))
  const visible = results.slice((current - 1) * pageSize, current * pageSize)

  const needed = new Set(
    visible.flatMap((log) => log.cards.flatMap((c) => ('recordingId' in c ? [c.recordingId] : []))),
  )
  const { records: rows, status } = useRecordings(catalog.filter((r) => needed.has(r.recordingId)))
  const records = new Map(rows.map((r) => [r.recordingId, r]))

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
          <label className="choose-theme">
            <ListFilter size={16} />
            <select
              aria-label="按稀有度筛选开包批次"
              disabled={!history.length}
              value={grade}
              onChange={(e) => {
                setGrade(e.target.value as Rarity | '')
                setPage(1)
              }}
            >
              <option value="">全部批次</option>
              {rarities.map((r) => (
                <option key={r} value={r}>
                  含 {r} 的批次
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
        </div>
        <p>从 V0.5 起保留最近 {HISTORY_LIMIT} 批，连开记为一批。合并存档后，明细包含双方的记录。</p>
        {!visible.length && (
          <div className="mel-empty">
            <Clock3 size={32} />
            {grade ? '最近没有包含 ' + grade + ' 的批次' : '还没有开包记录，下次开包后就能在这里回看了。'}
            {grade && <button onClick={() => setGrade('')}>查看全部批次</button>}
          </div>
        )}
        {status ??
          visible.map((log) => (
            <article className="history-batch" key={log.id}>
              <div className="history-meta">
                <h3>
                  {log.label}
                  {log.quantity > 1 && ' × ' + log.quantity}
                </h3>
                <time>{timeFormat.format(log.openedAt)}</time>
                <b>+{log.xp} XP</b>
              </div>
              <ul>
                {log.cards.map((card, i) => {
                  const record = 'recordingId' in card && records.get(card.recordingId)
                  const melody = 'seed' in card && tunes.get(card.seed)
                  return (
                    <li key={i}>
                      <b style={{ color: colors[card.rarity] }}>{card.rarity}</b>
                      {record ? (
                        <button
                          className="history-track"
                          onClick={() => {
                            stopMelody()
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
                          <span>
                            <strong>{describeMelody(melody).title}</strong>
                            <small>原创旋律 #{String(melody.id).padStart(5, '0')}</small>
                          </span>
                          <PlayMelody melody={melody} />
                        </>
                      ) : (
                        <small>{'recordingId' in card ? '录音已下架' : '未找到旋律'}</small>
                      )}
                    </li>
                  )
                })}
              </ul>
            </article>
          ))}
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
