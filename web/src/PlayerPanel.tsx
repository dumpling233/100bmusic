import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  PackageOpen,
  Award,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Clock3,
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
  level,
  odds,
  packSizes,
  rarities,
  shelfPacks,
  shelfSlot,
  type StockPack,
} from './game'
import { colors, stockInfo, stockPacks } from './packInfo'
import { claimAllChests, claimShelf, claimSupply } from './library'
import { trophies } from './trophies'
import { chime } from './sound'
import { recordingIndex, update, useSession, type HomeFeedback } from './session'
import { Modal } from './Modal'
import { packs } from './themes'
import './supply.css'

function Odds() {
  const catalog = useSession(recordingIndex)
  const { game, theme, pack, owned } = useSession()
  const rates = odds(game, pack)
  const base = baseOdds(game, pack)
  const ordinary = pack === 'basic' || pack === 'mix' || pack === 'theme'
  const name = pack === 'theme' ? packs.find((p) => p.id === theme)?.label : stockInfo[pack].label
  const ids = new Set(owned?.map((o) => o.recordingId))
  const complete = catalog.every((r) => ids.has(r.recordingId))
  const first = ordinary && !game.opened && !Object.values(game.counts).some(Boolean)
  const newBoost = ordinary && game.opened >= 2 && !game.counts.SR && !game.counts.SSR && !game.counts.UR
  return (
    <>
      <p>
        {name}包 · Lv. {level(game)} · 每张卡单独计算，连开时会更新。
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
              <td>{(base[r] * 100).toFixed(4)}%</td>
              <td style={{ color: colors[r] }}>{(rates[r] * 100).toFixed(4)}%</td>
              <td>+{cardXP[r]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rule-note">
        {first && <p>首次开普通包的第一张为 N。</p>}
        {newBoost && <p>首次获得加成生效中 · {game.counts.R ? 'SR' : 'R 和 SR'}</p>}
        {level(game) >= 100 && !game.counts.UR && pack !== 'gold' && (
          <p>首张 UR 保护中 · 已累计 {game.urMisses} 张</p>
        )}
        <p>
          {pack === 'theme'
            ? '录音专题只收录对应主题的未收藏录音。稀有度决定卡面与经验。'
            : complete
              ? '真实录音已集齐，所有等级都将获得原创旋律。'
              : pack !== 'basic' && pack !== 'mix' && pack !== 'rare' && pack !== 'studio' && pack !== 'mega' && pack !== 'gold'
                ? `${stockInfo[pack].label}包每张至少 R，优先收录对应范围中尚未拥有的真实录音；该范围集齐后自动补充其他未收集录音。`
                : 'N 为原创旋律。R 及以上优先收录还没有的真实录音，收齐后改为同等级原创旋律。'}
        </p>
      </div>
      <details>
        <summary>等级与首次获得规则</summary>
        <p>
          每 10 XP 升 1 级。基础包、合辑包及录音专题随等级成长。蓝调、巡演及各类主题/流派/年代/整专包至少 R，录音室至少 SR，黄金只出
          SSR 或 UR。
        </p>
        <p>
          从第 3 包开始，尚未获得 R 及以上、SR 及以上时，每多开一包，普通池对应档分别提高 20、2
          个百分点，最高 80%、50%。高档优先，获得对应或更高等级后结束。
        </p>
        <p>
          达到 100 级仍没有 UR，此后每张非黄金包卡未出 UR，下一张的 UR 概率增加 0.2 个百分点。最晚第 500
          张获得首张 UR。黄金包独立计算。
        </p>
      </details>
      <details>
        <summary>升级宝箱</summary>
        <p>每升一级获得一个宝箱。点击主页的宝箱可一次领取全部，每箱获得一个卡包。</p>
        <p>基础 30% · 合辑 15% · 蓝调 10% · 主题/日音包 20% · 流派/年代/整专包 15% · 录音室 5% · 黄金 5%</p>
        <p>达到 10、20、40、60、80、100 级及之后每 50 级，额外获得一个黄金包。</p>
      </details>
    </>
  )
}

export function TrophyPage() {
  const game = useSession((s) => s.game)
  const earned = game.trophies.length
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
        <span>达成后自动计入经验</span>
      </div>
      <div className="trophy-list">
        {trophies.map((item) => {
          const won = game.trophies.includes(item.id)
          return (
            <div key={item.id} className={won ? 'won' : ''}>
              {won ? <Trophy size={22} /> : <Award size={22} />}
              <div>
                <strong>{item.title}</strong>
                <small>{item.note}</small>
              </div>
              <span>{won ? '已达成' : '+' + item.xp + ' XP'}</span>
            </div>
          )
        })}
      </div>
    </main>
  )
}

function remaining(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}

export function SupplyMarket({ close }: { close: () => void }) {
  const game = useSession((s) => s.game)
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

  const slot = shelfSlot(now)
  const locked = level(game) < 2
  const ready = now >= game.supplyAt
  const taken = slot === game.shelfSlot ? game.shelfTaken : []
  const collected = stockPacks.filter((pack) => received[pack])

  // 每个格子单独等待存档。另一格可立即领取，同一格和同一份补给不能重复提交。
  async function claim(key: string, request: () => Promise<StockPack | void>) {
    if (active.current.has(key)) return
    active.current.add(key)
    setPending([...active.current])
    setError('')
    try {
      const result = await request()
      const pack = result || 'basic'
      setReceived((current) => ({
        ...current,
        [pack]: (current[pack] ?? 0) + (result ? 1 : 5),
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
      <div className="daily-pack">
        <PackagePlus size={25} />
        <div>
          <strong>基础包 ×5</strong>
          <small>每 5 分钟可领取一次</small>
        </div>
        <button
          className="secondary"
          disabled={!ready || pending.includes('basic')}
          onClick={() => claim('basic', () => claimSupply())}
        >
          {!ready
            ? remaining(game.supplyAt - now) + ' 后可领'
            : pending.includes('basic')
              ? '领取中…'
              : '领取 5 包'}
        </button>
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
        {shelfPacks(slot).map((pack, i) => {
          const key = slot + '/' + i
          const claimed = taken.includes(i)
          const waiting = pending.includes(key)
          const state = locked ? '已锁定' : claimed ? '已领取' : waiting ? '领取中' : '领取'
          const info = stockInfo[pack]
          return (
            <button
              key={key}
              disabled={locked || claimed || waiting}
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
    </main>
  )
}

type FlyingPack = {
  key: string
  pack: StockPack
  startX: number
  startY: number
  popX: number
  popY: number
  popRot: number
  toX: number
  toY: number
  delay: number
  badge?: string
}

const chestVisualOrder: StockPack[] = [
  'gold',
  'studio',
  'mega',
  'album',
  'jpop',
  'asia',
  'mandarin',
  'global',
  'scores',
  'rock',
  'groove',
  'acoustic',
  'fresh',
  'retro',
  'rare',
  'mix',
  'basic',
]
const maxVisualFlyers = 10

function buildFlyers(
  prizes: StockPack[],
  batchId: number,
  fromRect: DOMRect,
  toRect: DOMRect | null,
): FlyingPack[] {
  const startX = fromRect.width ? fromRect.left + fromRect.width / 2 : 300
  const startY = fromRect.height ? fromRect.top + fromRect.height / 2 : 84
  const endX = toRect && toRect.width ? toRect.left + toRect.width / 2 : startX - 96
  const endY = toRect && toRect.height ? toRect.top + toRect.height / 2 : startY + 260
  const toX = endX - startX
  const toY = endY - startY

  const sorted = [...prizes].sort(
    (a, b) => chestVisualOrder.indexOf(a) - chestVisualOrder.indexOf(b),
  )
  const visible = sorted.slice(0, maxVisualFlyers)
  const count = visible.length
  const mid = (count - 1) / 2
  return visible.map((pack, i) => {
    const spread = count === 1 ? 0 : (i - mid) / Math.max(1, mid)
    return {
      key: batchId + '-' + i,
      pack,
      startX,
      startY,
      popX: Math.round(-58 + spread * 46 + (i % 2 === 0 ? -6 : 6)),
      popY: Math.round(28 + Math.abs(spread) * 26 + (i % 3) * 8),
      popRot: Math.round(spread * 18 - 8),
      toX: Math.round(toX),
      toY: Math.round(toY),
      delay: i * 65,
      badge: i === 0 && prizes.length > maxVisualFlyers ? '×' + prizes.length : undefined,
    }
  })
}

export function PlayerBar({ onPacksArrived }: { onPacksArrived?: (count: number) => void } = {}) {
  const game = useSession((s) => s.game)
  const busy = useSession((s) => s.busy)
  const batchLength = useSession((s) => s.batch.length)
  const homeFeedback = useSession((s) => s.homeFeedback)
  const [oddsOpen, setOddsOpen] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [activeFeedback, setActiveFeedback] = useState<HomeFeedback | null>(null)
  const [fading, setFading] = useState(false)
  const [flyers, setFlyers] = useState<FlyingPack[]>([])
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
        arrivedRef.current?.(prizes.length)
        return
      }
      const target =
        document.querySelector<HTMLElement>('[data-chest-target="packs"]') ??
        document.querySelector<HTMLElement>('.pack-picker')
      const nextBatch = ++flyBatch.current
      const spawned = buildFlyers(prizes, nextBatch, fromRect, target?.getBoundingClientRect() ?? null)
      setFlyers((prev) => [...prev, ...spawned])
      scheduleFly(() => {
        if (useSession.getState().sound) chime('flip')
        arrivedRef.current?.(prizes.length)
      }, 690)
      const totalDuration = (spawned.length - 1) * 65 + 940
      scheduleFly(() => {
        setFlyers((prev) => prev.filter((item) => !item.key.startsWith(nextBatch + '-')))
      }, totalDuration)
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
      {flyers.length > 0 &&
        createPortal(
          <div className="chest-fly-layer" aria-hidden="true">
            {flyers.map((item) => {
              const info = stockInfo[item.pack]
              return (
                <div
                  key={item.key}
                  className="chest-fly-pack"
                  style={
                    {
                      left: item.startX + 'px',
                      top: item.startY + 'px',
                      '--pop-x': item.popX + 'px',
                      '--pop-y': item.popY + 'px',
                      '--pop-rot': item.popRot + 'deg',
                      '--to-x': item.toX + 'px',
                      '--to-y': item.toY + 'px',
                      '--fly-delay': item.delay + 'ms',
                      '--pack-tint': info.tint,
                    } as CSSProperties
                  }
                >
                  <img
                    src="./pack.webp"
                    alt=""
                    draggable="false"
                    style={{ filter: 'hue-rotate(' + info.hue + 'deg)' }}
                  />
                  {item.badge && <span className="chest-fly-badge">{item.badge}</span>}
                </div>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}
