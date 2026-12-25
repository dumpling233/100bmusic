import { useMemo, useState, type CSSProperties, type PointerEvent } from 'react'
import { Check, ChevronRight, Sparkles, Trophy as TrophyIcon } from 'lucide-react'
import { CosmicSelect } from './CosmicSelect'
import { rarities } from './game'
import { colors } from './packInfo'
import { recordingIndex, update, useSession } from './session'
import { trophies, trophyCategories, trophyParts, trophyProgress, trophyStats, type Trophy } from './trophies'
import { Trophy3D } from './Trophy3D'
import { TrophyArt } from './TrophyArt'
import { AwardStage, ProgressTrack, trophyStyle, type Award } from './AwardStage'
import { medalColors, medalNames, trophyVisualSpec } from './trophyVisual'
import './trophy.css'

type Filter = 'all' | 'active' | 'won'
type Category = Trophy['category'] | '全部类别'

function tiltPiece(e: PointerEvent<HTMLButtonElement>) {
  if (e.pointerType !== 'mouse') return
  const r = e.currentTarget.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return
  const x = (e.clientX - r.left) / r.width
  const y = (e.clientY - r.top) / r.height
  e.currentTarget.style.setProperty('--rx', (5 - y * 10).toFixed(2) + 'deg')
  e.currentTarget.style.setProperty('--ry', (x * 12 - 6).toFixed(2) + 'deg')
  e.currentTarget.style.setProperty('--mx', (x * 100).toFixed(1) + '%')
  e.currentTarget.style.setProperty('--my', (y * 100).toFixed(1) + '%')
}

function resetPieceTilt(e: PointerEvent<HTMLButtonElement>) {
  e.currentTarget.style.removeProperty('--rx')
  e.currentTarget.style.removeProperty('--ry')
  e.currentTarget.style.removeProperty('--mx')
  e.currentTarget.style.removeProperty('--my')
}

function TrophyShelf({
  awards,
  inspect,
  stageOpen,
}: {
  awards: Award[]
  inspect: (entry: Award, button: HTMLButtonElement) => void
  stageOpen: boolean
}) {
  const focus =
    awards
      .filter((entry) => !entry.won)
      .sort((a, b) => b.progress.current / b.item.target - a.progress.current / a.item.target)[0] ??
    awards.at(-1)!
  const focusSpec = trophyVisualSpec(focus.item, focus.won)

  return (
    <>
      <button
        type="button"
        className={'trophy-focus tier-' + focus.item.tier + (focus.won ? ' is-won' : '')}
        style={trophyStyle(focus.item)}
        onClick={(e) => inspect(focus, e.currentTarget)}
      >
        <span className="trophy-stage-reticle" aria-hidden="true">
          <i className="reticle-corner reticle-tl" />
          <i className="reticle-corner reticle-tr" />
          <i className="reticle-corner reticle-bl" />
          <i className="reticle-corner reticle-br" />
        </span>
        <span className="award-plinth">
          <span className="award-source">
            {stageOpen ? (
              <TrophyArt item={focus.item} won={focus.won} large />
            ) : (
              <Trophy3D item={focus.item} won={focus.won} slot="trophy-focus" />
            )}
          </span>
        </span>
        <span className="trophy-focus-copy" key={focus.item.id}>
          <span className="trophy-focus-badges">
            <span className="award-eyebrow">
              {focus.won ? '已达成' : focus.progress.current ? '最接近达成' : '下一个目标'} ·{' '}
              {focus.item.category}
            </span>
            <span className={'trophy-tier-tag tier-' + focus.item.tier}>
              {focusSpec.medalName} · +{focus.item.xp} XP
            </span>
          </span>
          <strong>
            {focus.item.title} <ChevronRight size={20} />
          </strong>
          <span className="focus-condition">{focus.item.note}</span>
          <ProgressTrack progress={focus.progress} />
          <span className="trophy-focus-foot">
            <span className="trophy-serial">{focusSpec.serial}</span>
            <span className="trophy-inspect-cue">
              <Sparkles size={13} aria-hidden="true" />
              点击 3D 全景检视
            </span>
          </span>
        </span>
      </button>

      <div className="trophy-list" role="group" aria-label="奖杯陈列架">
        {awards.map((entry) => {
          const { item, won, progress } = entry
          const spec = trophyVisualSpec(item, won)
          return (
            <button
              type="button"
              key={item.id}
              className={'trophy-piece tier-' + item.tier + (won ? ' won' : '')}
              style={trophyStyle(item)}
              onClick={(e) => inspect(entry, e.currentTarget)}
              onPointerMove={tiltPiece}
              onPointerLeave={resetPieceTilt}
              aria-label={
                item.title +
                '，' +
                item.note +
                '，' +
                (won ? '已达成' : progress.current + ' / ' + progress.target + ' ' + progress.unit)
              }
            >
              <span className="trophy-niche-head" aria-hidden="true">
                <span className={'trophy-tier-chip tier-' + item.tier}>{spec.medalName}</span>
                <span className="trophy-niche-xp">+{item.xp}</span>
              </span>
              <span className="trophy-niche-beam" aria-hidden="true" />
              <span className="award-plinth">
                <span className="award-source">
                  <TrophyArt item={item} won={won} />
                </span>
              </span>
              <strong>{item.title}</strong>
              {won ? (
                <span className="award-obtained">
                  <Check size={13} /> 已达成
                </span>
              ) : (
                <ProgressTrack progress={progress} />
              )}
            </button>
          )
        })}
      </div>
    </>
  )
}

export function TrophyPage() {
  const game = useSession((s) => s.game)
  const owned = useSession((s) => s.owned)
  const catalog = useSession(recordingIndex)
  const [filter, setFilter] = useState<Filter>('all')
  const [category, setCategory] = useState<Category>('全部类别')
  const [detail, setDetail] = useState<{ id: Trophy['id']; button: HTMLButtonElement }>()
  const stats = useMemo(() => trophyStats(catalog, owned ?? []), [catalog, owned])
  const entries = useMemo(
    () =>
      trophies.map((item) => ({
        item,
        won: game.trophies.includes(item.id),
        progress: trophyProgress(item.id, game, stats.uniqueRecords, stats),
      })),
    [game, stats],
  )
  const tierTotals = useMemo(
    () =>
      ([1, 2, 3, 4] as const).map((tier) => {
        const group = entries.filter(({ item }) => item.tier === tier)
        return {
          tier,
          name: medalNames[tier - 1],
          color: medalColors[tier - 1],
          won: group.filter((e) => e.won).length,
          total: group.length,
        }
      }),
    [entries],
  )
  const categoryEntries = entries.filter(({ item }) => category === '全部类别' || item.category === category)
  const earned = categoryEntries.filter((entry) => entry.won).length
  const visible = categoryEntries.filter(({ won }) => filter === 'all' || won === (filter === 'won'))
  const remainingXp = entries.reduce((sum, { item, won }) => sum + (won ? 0 : item.xp), 0)
  const selected = detail && entries.find(({ item }) => item.id === detail.id)

  return (
    <main className="trophy-page" aria-label="奖杯">
      <div className="supply-toolbar trophy-toolbar">
        <h1>
          <TrophyIcon /> 奖杯
        </h1>
        <span className="trophy-total-pill">
          已获得 <strong>{game.trophies.length}</strong> / {trophies.length}
        </span>
      </div>
      <progress aria-label="奖杯进度" value={game.trophies.length} max={trophies.length} />

      <div className="trophy-tier-strip" aria-label="奖杯金属等级统计">
        {tierTotals.map((t) => (
          <div
            key={t.tier}
            className={'trophy-tier-stat tier-' + t.tier}
            style={{ '--metal': t.color } as CSSProperties}
          >
            <i className="tier-gem" aria-hidden="true" />
            <span>{t.name}</span>
            <b>
              {t.won}/{t.total}
            </b>
          </div>
        ))}
      </div>

      <details className="trophy-breakdown">
        <summary>
          累计获得 {rarities.reduce((sum, r) => sum + game.counts[r], 0)} 张卡片
          <span>
            各等级数量 <ChevronRight size={15} aria-hidden="true" />
          </span>
        </summary>
        <div className="rank-counts" aria-label="累计获得卡片">
          {rarities.map((r) => (
            <span key={r}>
              <b style={{ color: colors[r] }}>{r}</b>
              {game.counts[r]} 张
            </span>
          ))}
        </div>
        <p className="trophy-heading">
          {remainingXp ? '剩余奖杯共 +' + remainingXp + ' XP，达成后自动获得' : '全部奖杯已达成'}
        </p>
      </details>

      <div className="trophy-controls">
        <div className="trophy-filters" role="group" aria-label="按达成状态筛选奖杯">
          {(
            [
              ['all', '全部', categoryEntries.length],
              ['active', '进行中', categoryEntries.length - earned],
              ['won', '已达成', earned],
            ] as const
          ).map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              className="trophy-filter-pill"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {label} <b>{count}</b>
            </button>
          ))}
        </div>
        <CosmicSelect
          ariaLabel="奖杯类别"
          menuAlign="right"
          value={category}
          options={(['全部类别', ...trophyCategories] as const).map((name) => {
            const group = name === '全部类别' ? entries : entries.filter(({ item }) => item.category === name)
            return { value: name, label: name, meta: group.filter((e) => e.won).length + ' / ' + group.length }
          })}
          onChange={(value) => setCategory(value as Category)}
        />
      </div>

      {visible.length ? (
        <TrophyShelf
          awards={visible}
          stageOpen={!!(detail && selected)}
          inspect={({ item }, button) => setDetail({ id: item.id, button })}
        />
      ) : (
        <div className="trophy-empty" role="status">
          <TrophyIcon size={28} />
          <p>{filter === 'active' ? '当前类别的奖杯都已达成。' : '当前类别还没有达成的奖杯。'}</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setFilter('all')
              setCategory('全部类别')
            }}
          >
            查看全部奖杯
          </button>
        </div>
      )}

      {detail && selected && (
        <AwardStage
          entries={[selected]}
          origin={detail.button}
          parts={trophyParts(selected.item.id, game, stats)}
          close={() => setDetail(undefined)}
        />
      )}
    </main>
  )
}

// 获奖演出只消费本次操作产生的 ID，首次读取旧档和恢复备份都不会触发。
export function TrophyCelebration() {
  const ids = useSession((s) => s.trophyCelebration)
  if (!ids.length) return null
  const entries = trophies
    .filter((item) => ids.includes(item.id))
    .map((item) => ({ item, won: true, progress: { current: item.target, target: item.target, unit: item.unit } }))
    .sort((a, b) => b.item.tier - a.item.tier)
  return <AwardStage entries={entries} close={() => update({ trophyCelebration: [] })} />
}
