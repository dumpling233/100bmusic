import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChestFly3D, type ChestFlightJob } from './ChestFly3D'
import { getCatalogMeta } from './catalogIndex'
import {
  PackageOpen,
  ArrowRightLeft,
  Award,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Clock3,
  Crown,
  Gift,
  LockKeyhole,
  PackagePlus,
  ShoppingBag,
  Sparkles,
  Trophy,
} from 'lucide-react'
import {
  baseOdds,
  cardXP,
  GOLD_SUPPLY_LEVEL,
  hasSRPlus,
  hasURPlus,
  level,
  odds,
  packSizes,
  rarities,
  shelfPacks,
  shelfSlot,
  type StockPack,
} from './game'
import { colors, stockInfo, stockPacks } from './packInfo'
import { claimAllChests, claimAllMarket, claimGoldSupply, claimShelf, claimSupply } from './library'
import { PackExchange } from './PackExchange'
import { trophies, trophyProgress } from './trophies'
import { chime } from './sound'
import { recordArrivedPacks, recordingIndex, update, useSession, type HomeFeedback } from './session'
import { Modal } from './Modal'
import { packs } from './themes'
import './supply.css'

function formatChance(p: number) {
  if (p <= 0) return '0.000%'
  const pct = p * 100
  if (pct < 0.001) return '<0.001%'
  return pct.toFixed(3) + '%'
}

function oddsBarWidth(p: number) {
  if (p <= 0) return '0%'
  return Math.max(3, Math.min(100, Math.pow(p, 0.42) * 100)).toFixed(1) + '%'
}

function Odds() {
  const catalog = useSession(recordingIndex)
  const game = useSession((s) => s.game)
  const theme = useSession((s) => s.theme)
  const pack = useSession((s) => s.pack)
  const owned = useSession((s) => s.owned)
  const rates = odds(game, pack)
  const base = baseOdds(game, pack)
  const ordinary = pack === 'basic' || pack === 'mix' || pack === 'theme'
  const name = pack === 'theme' ? packs.find((p) => p.id === theme)?.label : stockInfo[pack].label
  const complete = useMemo(() => {
    if (!catalog.length) return true
    if (!owned || owned.length < catalog.length) return false
    const { byId } = getCatalogMeta(catalog)
    let hit = 0
    const seen = new Set<string>()
    for (let i = 0; i < owned.length; i++) {
      const id = owned[i].recordingId
      if (!seen.has(id) && byId.has(id)) {
        seen.add(id)
        hit++
      }
    }
    return hit >= catalog.length
  }, [catalog, owned])
  const first = ordinary && !game.opened && !Object.values(game.counts).some(Boolean)
  const newBoost = ordinary && game.opened >= 2 && !hasSRPlus(game.counts)
  return (
    <>
      <p>
        {name}包 · Lv. {level(game)} · 九档稀有度，每张卡按热度评级匹配曲目。
      </p>
      <table className="chance-table">
        <thead>
          <tr>
            <th>等级</th>
            <th>基础概率</th>
            <th>下一张</th>
            <th>经验</th>
          </tr>
        </thead>
        <tbody>
          {rarities.map((r) => (
            <tr key={r}>
              <th style={{ color: colors[r] }}>{r}</th>
              <td>{formatChance(base[r])}</td>
              <td className="chance-next-cell" style={{ color: colors[r] }}>
                <span className="chance-next-val">{formatChance(rates[r])}</span>
                <span className="chance-bar" aria-hidden="true">
                  <i style={{ width: oddsBarWidth(rates[r]), background: colors[r] }} />
                </span>
              </td>
              <td>+{cardXP[r]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rule-note">
        {first && <p>首次开普通包的第一张为 N。</p>}
        {newBoost && <p>首次获得加成生效中 · {game.counts.R ? 'SR' : 'R 和 SR'}</p>}
        {level(game) >= 100 && !hasURPlus(game.counts) && pack !== 'gold' && (
          <p>首张 UR+ 保护中 · 已累计 {game.urMisses} 张</p>
        )}
        <p>
          {pack === 'theme'
            ? '录音专题只收录对应主题的未收藏录音，并按抽中稀有度匹配同级热门歌曲。'
            : complete
              ? '真实录音已集齐，所有等级都将获得原创旋律。'
              : pack !== 'basic' && pack !== 'mix' && pack !== 'rare' && pack !== 'studio' && pack !== 'mega' && pack !== 'gold'
                ? `${stockInfo[pack].label}包每张至少 R（最高可达 SP/SSP/SEC），优先按抽中等级匹配对应范围的真实录音。`
                : 'N 为原创旋律；UC 及以上优先按热度评级匹配对应档位的真实录音，收齐后改为同等级原创旋律。'}
        </p>
      </div>
      <details>
        <summary>九档稀有度与首次获得规则</summary>
        <p>
          全曲库依据 Apple Music 热门榜单、艺人代表作热度排名与流媒体综合评分，划分为 N、UC、R、SR、SSR、UR、SP、SSP、SEC 共九档。每 10 XP 升 1 级。
        </p>
        <p>
          蓝调、巡演及各类主题/日音/流派/年代/整专包保底 R+（R 81.83% ~ SEC 0.003%）；录音室包保底 SR+；黄金包只出 SSR (80%) 或 UR (20%)。
        </p>
        <p>
          从第 3 包开始，尚未获得 R+、SR+ 时，普通池对应档分别提高 20%、2% 百分点（上限 80%、50%）。达到 100 级仍无 UR+ 时，非黄金包每未中一次，下一张 UR+ 概率提高 0.2%，最晚第 500 张必得。
        </p>
      </details>
      <details>
        <summary>升级宝箱与市场补给</summary>
        <p>每升一级获得一个宝箱，点击主页宝箱直接飞入我的卡包。10 级解锁市场每小时免费黄金包，另有「卡包兑换」可将多余卡包置换成任意目标包。</p>
        <p>宝箱概率：基础 30% · 合辑 15% · 蓝调 10% · 主题/日音包 20% · 流派/年代/整专包 15% · 录音室 5% · 黄金 5%</p>
        <p>达到 10、20、40、60、80、100 级及之后每 50 级，额外获得一个黄金包。</p>
      </details>
    </>
  )
}

type TrophyFilter = 'all' | 'active' | 'won'

export function TrophyPage() {
  const game = useSession((s) => s.game)
  const owned = useSession((s) => s.owned)
  const catalog = useSession(recordingIndex)
  const [filter, setFilter] = useState<TrophyFilter>('all')
  const earned = game.trophies.length
  const remainingCount = Math.max(0, trophies.length - earned)
  const remainingXp = useMemo(
    () => trophies.reduce((sum, item) => sum + (game.trophies.includes(item.id) ? 0 : item.xp), 0),
    [game.trophies],
  )
  const visibleTrophies = useMemo(
    () =>
      trophies.filter((item) => {
        if (filter === 'all') return true
        const won = game.trophies.includes(item.id)
        return filter === 'won' ? won : !won
      }),
    [filter, game.trophies],
  )
  const uniqueRecords = useMemo(() => {
    if (!owned?.length) return 0
    if (!catalog.length) return owned.length
    const { byId } = getCatalogMeta(catalog)
    let count = 0
    for (let i = 0; i < owned.length; i++) {
      if (byId.has(owned[i].recordingId)) count++
    }
    return count
  }, [owned, catalog])
  return (
    <main className="trophy-page" aria-label="奖杯">
      <div className="supply-toolbar">
        <h1><Trophy /> 奖杯</h1>
        <span>已获得 <strong>{earned}</strong> / {trophies.length}</span>
      </div>
      <progress aria-label="奖杯进度" value={earned} max={trophies.length} />
      <div className="rank-counts" aria-label="累计获得卡片">
        {rarities.map((r) => (
          <span key={r}>
            <b style={{ color: colors[r] }}>{r}</b>
            {game.counts[r]} 张
          </span>
        ))}
      </div>
      <div className="trophy-heading">
        <h2>收藏里程碑</h2>
        <span>{remainingXp > 0 ? `达成自动计入经验 · 待领 +${remainingXp} XP` : '全部奖杯已达成'}</span>
      </div>
      <div className="trophy-filters" role="group" aria-label="按达成状态筛选奖杯">
        {(
          [
            ['all', '全部', trophies.length],
            ['active', '进行中', remainingCount],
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
      {visibleTrophies.length > 0 ? (
        <div className="trophy-list">
          {visibleTrophies.map((item) => {
            const won = game.trophies.includes(item.id)
            const prog = trophyProgress(item.id, game, uniqueRecords)
            const showMeter = !won && prog.target > 1
            const pct = Math.round((prog.current / prog.target) * 100)
            return (
              <div key={item.id} className={won ? 'won' : ''}>
                {won ? <Trophy size={22} /> : <Award size={22} />}
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.note}</small>
                  {showMeter && (
                    <div className="trophy-progress-row">
                      <span className="trophy-meter" aria-hidden="true">
                        <i style={{ width: pct + '%' }} />
                      </span>
                      <em className="trophy-ratio">
                        {prog.current} / {prog.target} {prog.unit}
                      </em>
                    </div>
                  )}
                </div>
                <span>{won ? '已达成' : '+' + item.xp + ' XP'}</span>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="trophy-empty" role="status">
          <Trophy size={28} />
          <p>{filter === 'active' ? '所有收藏里程碑都已达成。' : '还没有达成任何奖杯，先去开包试试手气吧。'}</p>
          <button type="button" className="secondary" onClick={() => setFilter('all')}>
            查看全部奖杯
          </button>
        </div>
      )}
    </main>
  )
}

function remaining(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}

export function SupplyMarket({ close }: { close: () => void }) {
  const game = useSession((s) => s.game)
  const [tab, setTab] = useState<'supply' | 'exchange'>('supply')
  const [now, setNow] = useState(Date.now)
  const [received, setReceived] = useState<Partial<Record<StockPack, number>>>({})
  const [error, setError] = useState('')
  const active = useRef(new Set<string>())
  const [pending, setPending] = useState<string[]>([])
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  const lv = level(game)
  const slot = shelfSlot(now)
  const currentShelf = useMemo(() => shelfPacks(slot), [slot])
  const locked = lv < 2
  const ready = now >= game.supplyAt
  const goldLocked = lv < GOLD_SUPPLY_LEVEL
  const goldReady = !goldLocked && now >= game.goldSupplyAt
  const taken = slot === game.shelfSlot ? game.shelfTaken : []
  const collected = stockPacks.filter((pack) => received[pack])
  const claimableCount =
    (ready ? 1 : 0) +
    (goldReady ? 1 : 0) +
    (locked ? 0 : Math.max(0, currentShelf.length - taken.length))
  const claimingAll = pending.includes('all')

  async function claimAll() {
    if (active.current.size > 0 || claimableCount < 1) return
    active.current.add('all')
    setPending([...active.current])
    setError('')
    try {
      const result = await claimAllMarket(Date.now())
      if (useSession.getState().sound) chime('select')
      const receivedList = stockPacks.filter((p) => result.packs[p])
      for (const pack of receivedList) {
        recordArrivedPacks(pack, result.packs[pack]!)
      }
      setReceived((current) => {
        const next = { ...current }
        for (const pack of receivedList) {
          next[pack] = (next[pack] ?? 0) + result.packs[pack]!
        }
        return next
      })
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : '保存失败，请重试。')
    } finally {
      active.current.delete('all')
      setPending([...active.current])
      setNow(Date.now())
    }
  }

  // 每个格子单独等待存档。另一格可立即领取，同一格和同一份补给不能重复提交。
  async function claim(
    key: string,
    request: () => Promise<StockPack | void>,
    fallbackPack: StockPack = 'basic',
    fallbackQty = 5,
  ) {
    if (active.current.has(key)) return
    active.current.add(key)
    setPending([...active.current])
    setError('')
    try {
      const result = await request()
      const pack = result || fallbackPack
      const qty = result ? 1 : fallbackQty
      recordArrivedPacks(pack, qty)
      setReceived((current) => ({
        ...current,
        [pack]: (current[pack] ?? 0) + qty,
      }))
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : '保存失败，请重试。')
    } finally {
      active.current.delete(key)
      setPending([...active.current])
      setNow(Date.now())
    }
  }
  function select(pack?: StockPack) {
    const current = useSession.getState().pack
    update({ pack: pack ?? (current === 'theme' ? 'basic' : current) })
    close()
  }

  return (
    <main className="supply-board supply-market" aria-label="市场">
      <div className="supply-toolbar">
        <h1><ShoppingBag /> 市场</h1>
        <button onClick={() => select()}>
          <PackageOpen size={16} /> 我的卡包 · {Object.values(game.stock).reduce((n, qty) => n + qty, 0)}
          <ChevronRight size={15} />
        </button>
      </div>
      <div className="market-tabs" role="group" aria-label="市场栏目">
        <button type="button" aria-pressed={tab === 'supply'} onClick={() => setTab('supply')}>
          <ShoppingBag size={15} /> 免费补给
        </button>
        <button type="button" aria-pressed={tab === 'exchange'} onClick={() => setTab('exchange')}>
          <ArrowRightLeft size={15} /> 卡包兑换
          {game.tickets > 0 && <b>{game.tickets} 券</b>}
        </button>
      </div>
      {tab === 'exchange' ? (
        <PackExchange onSelectPack={(p) => select(p)} />
      ) : (
        <>
          {claimableCount >= 2 && (
            <div className="market-claim-all-bar">
              <span>
                <Sparkles size={15} /> 当前有 <b>{claimableCount}</b> 项免费补给可领取
              </span>
              <button
                type="button"
                className="cta market-claim-all-btn"
                disabled={pending.length > 0}
                onClick={claimAll}
              >
                {claimingAll ? '领取中…' : `一键领取全部 (${claimableCount})`}
              </button>
            </div>
          )}
          <div className="fixed-supplies">
            <div className="daily-pack">
              <PackagePlus size={25} />
              <div>
                <strong>基础包 ×5</strong>
                <small>每 5 分钟可领取一次</small>
              </div>
              <button
                className="secondary"
                disabled={!ready || claimingAll || pending.includes('basic')}
                onClick={() => claim('basic', () => claimSupply(), 'basic', 5)}
              >
                {!ready
                  ? remaining(game.supplyAt - now) + ' 后可领'
                  : pending.includes('basic') || claimingAll
                    ? '领取中…'
                    : '领取 5 包'}
              </button>
            </div>
            <div className={'daily-pack gold-supply' + (goldLocked ? ' is-locked' : '')}>
              <Crown size={24} />
              <div>
                <strong>黄金包 ×1</strong>
                <small>
                  {goldLocked
                    ? `${GOLD_SUPPLY_LEVEL} 级解锁（当前 Lv. ${lv}）· 每小时 1 包`
                    : '每 60 分钟可领取一张 SSR/UR 珍藏包'}
                </small>
              </div>
              <button
                className="secondary"
                disabled={goldLocked || !goldReady || claimingAll || pending.includes('gold-supply')}
                onClick={() => claim('gold-supply', () => claimGoldSupply(), 'gold', 1)}
              >
                {goldLocked
                  ? `${GOLD_SUPPLY_LEVEL} 级解锁`
                  : !goldReady
                    ? remaining(game.goldSupplyAt - now) + ' 后可领'
                    : pending.includes('gold-supply') || claimingAll
                      ? '领取中…'
                      : '领取 1 包'}
              </button>
            </div>
          </div>
          <div className="shelf-heading">
            <b>唱片货架</b>
            <span>
              <Clock3 size={14} /> {remaining((slot + 1) * 900000 - now)} 后刷新
            </span>
          </div>
          <p className="supply-rule">
            {locked ? (
              <>
                <LockKeyhole size={15} /> 2 级解锁，还需 {10 - game.xp} XP · 每 15 分钟刷新
              </>
            ) : (
              <>每 15 分钟刷新，每格可领一次 · 已领 {taken.length}/6</>
            )}
          </p>
          <div className="shelf">
            {currentShelf.map((pack, i) => {
              const key = slot + '/' + i
              const claimed = taken.includes(i)
              const waiting = claimingAll || pending.includes(key)
              const state = locked ? '已锁定' : claimed ? '已领取' : waiting ? '领取中' : '领取'
              const info = stockInfo[pack]
              return (
                <button
                  key={key}
                  disabled={locked || claimed || waiting}
                  data-frame={info.frame}
                  className={claimed ? 'supply-taken' : undefined}
                  style={{ '--pack-tint': info.tint } as CSSProperties}
                  onClick={() => claim(key, () => claimShelf(slot, i))}
                  aria-label={'第' + (i + 1) + '格 ' + info.label + '包 ' + state}
                >
                  <img
                    src="./pack.webp"
                    alt=""
                    draggable="false"
                    style={{ filter: 'hue-rotate(' + info.hue + 'deg)' }}
                  />
                  <b>{info.label}包</b>
                  <small>
                    {packSizes[pack]} 张 · {claimed || locked || waiting ? state : info.tag}
                  </small>
                  <span className={'shelf-action' + (claimed ? ' is-claimed' : '')}>
                    {claimed ? '✓ 已领取' : locked ? '已锁定' : waiting ? '领取中…' : '领取'}
                  </span>
                </button>
              )
            })}
          </div>
          <p className="shelf-note">每轮固定刷新 2 格规格/稀有度包 + 2 格主题/日音包 + 2 格流派/年代/整专包（格间不重复）</p>
          {error && <p role="alert">{error}</p>}
          <div role="status" className="supply-receipt">
            {collected.length > 0 && (
              <>
                <p>
                  <Check size={16} /> 已存入我的卡包
                </p>
                {collected.map((pack) => (
                  <button key={pack} disabled={!game.stock[pack]} onClick={() => select(pack)}>
                    前往{stockInfo[pack].label}包 ×{received[pack]} <ChevronRight size={15} />
                  </button>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </main>
  )
}

export function PlayerBar({
  onPacksArrived,
}: { onPacksArrived?: (count: number, landedPack?: StockPack) => void } = {}) {
  const game = useSession((s) => s.game)
  const busy = useSession((s) => s.busy)
  const batchLength = useSession((s) => s.batch.length)
  const homeFeedback = useSession((s) => s.homeFeedback)
  const [oddsOpen, setOddsOpen] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [activeFeedback, setActiveFeedback] = useState<HomeFeedback | null>(null)
  const [fading, setFading] = useState(false)
  const [flightJobs, setFlightJobs] = useState<ChestFlightJob[]>([])
  const [claimSummary, setClaimSummary] = useState('')
  const claimingRef = useRef(false)
  const chestBtn = useRef<HTMLButtonElement>(null)
  const flyBatch = useRef(0)
  const flyTimers = useRef<number[]>([])
  const arrivedRef = useRef(onPacksArrived)
  arrivedRef.current = onPacksArrived

  useEffect(() => {
    return () => {
      for (const id of flyTimers.current) window.clearTimeout(id)
    }
  }, [])

  useEffect(() => {
    if (!homeFeedback || batchLength > 0) return
    setActiveFeedback(homeFeedback)
    setFading(false)
    update({ homeFeedback: null })
  }, [homeFeedback, batchLength])

  useEffect(() => {
    if (!activeFeedback) return
    const fadeId = window.setTimeout(() => setFading(true), 3600)
    const clearId = window.setTimeout(() => {
      setActiveFeedback(null)
      setFading(false)
    }, 4000)
    return () => {
      window.clearTimeout(fadeId)
      window.clearTimeout(clearId)
    }
  }, [activeFeedback])

  function scheduleFly(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      flyTimers.current = flyTimers.current.filter((t) => t !== id)
      fn()
    }, ms)
    flyTimers.current.push(id)
  }

  async function claim() {
    const current = useSession.getState()
    if (claimingRef.current || oddsOpen || current.busy || !current.game.chests) return
    claimingRef.current = true
    setClaiming(true)
    const fromRect = chestBtn.current?.getBoundingClientRect() ?? new DOMRect(300, 84, 84, 38)
    try {
      const prizes = await claimAllChests()
      if (!prizes.length) return
      const counts: Partial<Record<StockPack, number>> = {}
      for (const pack of prizes) counts[pack] = (counts[pack] ?? 0) + 1
      const detailText = stockPacks
        .filter((pack) => counts[pack])
        .map((pack) => stockInfo[pack].label + '包 ×' + counts[pack])
        .join('、')
      setClaimSummary('已开启 ' + prizes.length + ' 个宝箱：' + detailText)
      scheduleFly(() => setClaimSummary(''), 2200)
      if (useSession.getState().sound) chime('select')

      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (reduce) {
        arrivedRef.current?.(prizes.length, prizes[0])
        return
      }
      const nextBatch = ++flyBatch.current
      const fromX = fromRect.width ? fromRect.left + fromRect.width / 2 : 300
      const fromY = fromRect.height ? fromRect.top + fromRect.height / 2 : 84
      setFlightJobs((prev) => [...prev, { id: nextBatch, packs: prizes, fromX, fromY }])
    } catch (error) {
      update({
        error: error instanceof Error && error.name === 'Error' ? error.message : '保存失败，请重试。',
      })
    } finally {
      claimingRef.current = false
      setClaiming(false)
    }
  }

  const earnedTrophies = activeFeedback
    ? trophies.filter((t) => activeFeedback.trophies.includes(t.id))
    : []
  const hasMilestone =
    !!activeFeedback &&
    (activeFeedback.levelUps > 0 || earnedTrophies.length > 0 || activeFeedback.achievements.length > 0)

  return (
    <>
      <section className="player-bar" aria-label="玩家进度">
        <div className={'level-card' + (activeFeedback ? ' is-gaining' : '')}>
          <div>
            <strong>Lv. {level(game)}</strong>
            <small>{game.xp % 10} / 10 XP</small>
          </div>
          <div className="xp-row">
            <div className="xp-track" aria-hidden="true">
              {Array.from({ length: 10 }, (_, i) => (
                <i
                  key={i}
                  className={i < game.xp % 10 ? 'lit' : ''}
                  style={activeFeedback ? ({ '--seg': i } as CSSProperties) : undefined}
                />
              ))}
            </div>
            {activeFeedback && (
              <span
                key={activeFeedback.id}
                className={'xp-gain-pop' + (fading ? ' is-fading' : '')}
                role="status"
              >
                +{activeFeedback.xp} XP
              </span>
            )}
          </div>
        </div>
        <div className="game-tools">
          <button disabled={busy || oddsOpen || claiming} onClick={() => setOddsOpen(true)}>
            <ChartNoAxesColumn />
            概率
          </button>
          <button
            ref={chestBtn}
            className={
              'claim-chests' +
              (claiming ? ' is-opening' : '') +
              (activeFeedback && activeFeedback.levelUps > 0 ? ' has-new-chests' : '')
            }
            title={game.chests ? '领取全部宝箱' : '升级后获得宝箱'}
            disabled={busy || oddsOpen || claiming || !game.chests}
            onClick={claim}
          >
            <Gift />
            宝箱 <b>{game.chests}</b>
          </button>
        </div>
        {hasMilestone && activeFeedback && (
          <div
            key={activeFeedback.id}
            className={'home-milestone' + (fading ? ' is-fading' : '')}
            role="status"
          >
            {activeFeedback.levelUps > 0 && (
              <span className="home-level-chip">
                <Sparkles size={13} /> 升至 Lv. {activeFeedback.level} · 宝箱 +{activeFeedback.levelUps}
              </span>
            )}
            {earnedTrophies.map((t) => (
              <span className="home-trophy-chip" key={t.id}>
                <Trophy size={13} /> 奖杯 · {t.title}
              </span>
            ))}
            {activeFeedback.achievements.map((title) => (
              <span className="home-medal-chip" key={title}>
                <Award size={13} /> 成就 · {title}
              </span>
            ))}
          </div>
        )}
        {claimSummary && (
          <span className="sr-only" role="status" aria-live="polite">
            {claimSummary}
          </span>
        )}
      </section>
      {oddsOpen && (
        <Modal title="开包概率" close={() => setOddsOpen(false)}>
          <div className="game-dialog">
            <h2>开包概率</h2>
            <Odds />
          </div>
        </Modal>
      )}
      {flightJobs.map((job) => (
        <ChestFly3D
          key={job.id}
          job={job}
          onPackLand={(pack, idx, total) => {
            if (idx === 0 && useSession.getState().sound) chime('flip')
            arrivedRef.current?.(total, pack)
          }}
          onComplete={() => {
            setFlightJobs((prev) => prev.filter((item) => item.id !== job.id))
          }}
        />
      ))}
    </>
  )
}
