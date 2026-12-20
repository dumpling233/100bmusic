import { useState, type CSSProperties } from 'react'
import { ArrowRightLeft, Check, ChevronRight, Coins, Recycle, Sparkles } from 'lucide-react'
import { packExchangeCost, packRecycleValue, packSizes, type StockPack } from './game'
import { convertAllPacksTo, exchangePacks, recyclePacks } from './library'
import { stockInfo, stockPacks } from './packInfo'
import { CosmicSelect } from './CosmicSelect'
import { chime } from './sound'
import { recordArrivedPacks, useSession } from './session'

const quickTargets: StockPack[] = ['jpop', 'asia', 'mandarin', 'global', 'scores', 'gold', 'mega', 'album']

export function PackExchange({ onSelectPack }: { onSelectPack: (pack: StockPack) => void }) {
  const game = useSession((s) => s.game)
  const sound = useSession((s) => s.sound)
  const [target, setTarget] = useState<StockPack>('jpop')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticePack, setNoticePack] = useState<StockPack | null>(null)
  const [error, setError] = useState('')

  const ownedPacks = stockPacks.filter((k) => game.stock[k] > 0)
  const otherPacks = ownedPacks.filter((k) => k !== target)
  const otherCount = otherPacks.reduce((sum, k) => sum + game.stock[k], 0)
  const otherTickets = otherPacks.reduce((sum, k) => sum + game.stock[k] * packRecycleValue[k], 0)
  const totalForTarget = game.tickets + otherTickets
  const targetCost = packExchangeCost[target]
  const convertibleCount = Math.floor(totalForTarget / targetCost)
  const leftoverTickets = totalForTarget - convertibleCount * targetCost

  async function runAction(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fn()
      if (sound) chime('select')
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : '兑换失败，请稍后重试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="exchange-board" aria-label="卡包回收与兑换商店">
      <div className="exchange-wallet">
        <div className="wallet-balance">
          <Coins size={22} />
          <div>
            <strong>唱片兑换券 · {game.tickets}</strong>
            <small>回收多余卡包换取兑换券，自由兑换任意主题、日音或稀有卡包</small>
          </div>
        </div>
      </div>

      <div className="exchange-convert-card">
        <div className="exchange-head">
          <h2>
            <ArrowRightLeft size={17} /> 一键全部置换
          </h2>
          <span>将其他所有库存卡包 + 兑换券一次性换成目标卡包</span>
        </div>

        <div className="quick-targets" role="group" aria-label="热门置换目标">
          {quickTargets.map((k) => (
            <button
              key={k}
              type="button"
              className="quick-target-pill"
              aria-pressed={target === k}
              style={{ '--pack-tint': stockInfo[k].tint } as CSSProperties}
              onClick={() => setTarget(k)}
            >
              {stockInfo[k].label}包 <b>{packExchangeCost[k]}券</b>
            </button>
          ))}
        </div>

        <div className="convert-controls">
          <div className="convert-select">
            <span>目标卡包</span>
            <CosmicSelect
              ariaLabel="选择目标卡包"
              value={target}
              menuAlign="match"
              options={stockPacks.map((k) => ({
                value: k,
                label: stockInfo[k].label + '包',
                meta: `${packSizes[k]} 张 · ${packExchangeCost[k]} 券`,
                dot: stockInfo[k].tint,
              }))}
              onChange={(v) => setTarget(v as StockPack)}
            />
          </div>

          <div className="convert-preview">
            <img
              src="./pack.webp"
              alt=""
              draggable="false"
              style={{ filter: 'hue-rotate(' + stockInfo[target].hue + 'deg)' }}
            />
            <div>
              <strong>
                {convertibleCount > 0
                  ? `可换得 ${stockInfo[target].label}包 ×${convertibleCount}`
                  : `还差 ${Math.max(0, targetCost - totalForTarget)} 券可换 1 包`}
              </strong>
              <small>
                回收其他 {otherCount} 包（+{otherTickets} 券）+ 现有 {game.tickets} 券 = {totalForTarget} 券
                {convertibleCount > 0 ? `，余 ${leftoverTickets} 券` : ''}
              </small>
            </div>
          </div>

          <button
            type="button"
            className="cta convert-all-btn"
            disabled={busy || convertibleCount < 1}
            onClick={() =>
              runAction(async () => {
                const res = await convertAllPacksTo(target)
                recordArrivedPacks(target, res.received)
                setNotice(
                  `已将 ${res.recycledPacks} 包置换为 ${stockInfo[target].label}包 ×${res.received}（剩余 ${res.remainingTickets} 券）`,
                )
                setNoticePack(target)
              })
            }
          >
            <Sparkles size={17} />
            {busy
              ? '置换中…'
              : `一键全部置换为${stockInfo[target].label}包${convertibleCount > 0 ? ' ×' + convertibleCount : ''}`}
          </button>
        </div>
      </div>

      {error && <p role="alert">{error}</p>}
      {notice && (
        <div role="status" className="exchange-notice">
          <span>
            <Check size={16} /> {notice}
          </span>
          {noticePack && game.stock[noticePack] > 0 && (
            <button type="button" onClick={() => onSelectPack(noticePack)}>
              前往{stockInfo[noticePack].label}包 <ChevronRight size={15} />
            </button>
          )}
        </div>
      )}

      <div className="exchange-section">
        <div className="exchange-head">
          <h2>
            <Recycle size={17} /> 回收手头卡包
          </h2>
          <span>基础 1 券 · 主题/蓝调 3 券 · 录音室 4 券 · 巡演 8 券 · 黄金 10 券</span>
        </div>
        {ownedPacks.length === 0 ? (
          <p className="exchange-empty">当前库存为空，先去「免费补给」或开宝箱领取卡包吧。</p>
        ) : (
          <div className="recycle-list">
            {ownedPacks.map((k) => {
              const info = stockInfo[k]
              const qty = game.stock[k]
              const val = packRecycleValue[k]
              return (
                <div
                  key={k}
                  className="recycle-row"
                  style={{ '--pack-tint': info.tint } as CSSProperties}
                >
                  <img
                    src="./pack.webp"
                    alt=""
                    draggable="false"
                    style={{ filter: 'hue-rotate(' + info.hue + 'deg)' }}
                  />
                  <div className="recycle-info">
                    <strong>
                      {info.label}包 <b>×{qty}</b>
                    </strong>
                    <small>每包回收 +{val} 券</small>
                  </div>
                  <div className="recycle-btns">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(async () => {
                          const res = await recyclePacks({ [k]: 1 })
                          setNotice(`已回收 ${info.label}包 ×1，获得 ${res.gainedTickets} 券`)
                          setNoticePack(null)
                        })
                      }
                    >
                      回收 1
                    </button>
                    {qty > 1 && (
                      <button
                        type="button"
                        className="recycle-all"
                        disabled={busy}
                        onClick={() =>
                          runAction(async () => {
                            const res = await recyclePacks({ [k]: qty })
                            setNotice(`已回收全部 ${info.label}包 ×${res.recycled}，获得 ${res.gainedTickets} 券`)
                            setNoticePack(null)
                          })
                        }
                      >
                        全收 (+{qty * val}券)
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="exchange-section">
        <div className="exchange-head">
          <h2>
            <Coins size={17} /> 兑换目标卡包
          </h2>
          <span>现有 {game.tickets} 券</span>
        </div>
        <div className="exchange-grid">
          {stockPacks.map((k) => {
            const info = stockInfo[k]
            const cost = packExchangeCost[k]
            const ownedQty = game.stock[k]
            const maxBuy = Math.floor(game.tickets / cost)
            return (
              <div
                key={k}
                className="exchange-item"
                data-frame={info.frame}
                style={{ '--pack-tint': info.tint } as CSSProperties}
              >
                <div className="exchange-item-top">
                  <img
                    src="./pack.webp"
                    alt=""
                    draggable="false"
                    style={{ filter: 'hue-rotate(' + info.hue + 'deg)' }}
                  />
                  <div>
                    <strong>{info.label}包</strong>
                    <small>
                      {packSizes[k]} 张 · {info.tag}
                    </small>
                    <div className="exchange-meta-row">
                      <span className="exchange-cost">{cost} 券 / 包</span>
                      {ownedQty > 0 && <span className="exchange-owned-badge">持有 ×{ownedQty}</span>}
                    </div>
                  </div>
                </div>
                <div className="exchange-item-actions">
                  <button
                    type="button"
                    disabled={busy || maxBuy < 1}
                    onClick={() =>
                      runAction(async () => {
                        await exchangePacks(k, 1)
                        recordArrivedPacks(k, 1)
                        setNotice(`已兑换 ${info.label}包 ×1`)
                        setNoticePack(k)
                      })
                    }
                  >
                    兑换 1 包
                  </button>
                  {maxBuy >= 6 && (
                    <button
                      type="button"
                      className="exchange-mid"
                      disabled={busy}
                      onClick={() =>
                        runAction(async () => {
                          await exchangePacks(k, 5)
                          recordArrivedPacks(k, 5)
                          setNotice(`已兑换 ${info.label}包 ×5`)
                          setNoticePack(k)
                        })
                      }
                    >
                      换 5 包
                    </button>
                  )}
                  {maxBuy > 1 && (
                    <button
                      type="button"
                      className="exchange-max"
                      disabled={busy}
                      onClick={() =>
                        runAction(async () => {
                          await exchangePacks(k, maxBuy)
                          recordArrivedPacks(k, maxBuy)
                          setNotice(`已兑换 ${info.label}包 ×${maxBuy}`)
                          setNoticePack(k)
                        })
                      }
                    >
                      换 {maxBuy} 包
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
