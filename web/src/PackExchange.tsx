import { useRef, useState, type CSSProperties } from 'react'
import { ArrowRightLeft, Check, ChevronRight, Coins, Recycle, Ticket } from 'lucide-react'
import { packExchangeCost, packRecycleValue, packSizes, type StockPack } from './game'
import { convertAllPacksTo, exchangePacks, recyclePacks } from './library'
import { previewPackConversion, stockInfo, stockPacks } from './packInfo'
import { chime } from './sound'
import { dismissNotificationByKey, notify } from './notifications'
import { recordArrivedPacks, useSession } from './session'

const modes = [
  ['convert', '全部置换', ArrowRightLeft],
  ['tickets', '仅用券', Ticket],
  ['recycle', '回收换券', Recycle],
] as const

export function PackExchange({ onSelectPack }: { onSelectPack: (pack: StockPack) => void }) {
  const game = useSession((s) => s.game)
  const sound = useSession((s) => s.sound)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const [panel, setPanel] = useState<(typeof modes)[number][0]>('convert')
  const [notice, setNotice] = useState('')
  const [noticePack, setNoticePack] = useState<StockPack | null>(null)
  const [error, setError] = useState('')

  const ownedPacks = stockPacks.filter((k) => game.stock[k] > 0)

  async function runAction(fn: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setNotice('')
    setError('')
    dismissNotificationByKey('pack-exchange-error')
    try {
      await fn()
      if (sound) chime('select')
    } catch (e) {
      const message = e instanceof Error && e.name === 'Error' ? e.message : '兑换失败，请稍后重试。'
      setError(message)
      notify({ kind: 'error', title: message, dedupeKey: 'pack-exchange-error' })
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function buy(pack: StockPack, quantity: number) {
    return runAction(async () => {
      await exchangePacks(pack, quantity)
      recordArrivedPacks(pack, quantity)
      const message = `已兑换 ${stockInfo[pack].label}包 ×${quantity}`
      setNotice(message)
      setNoticePack(pack)
      notify({ kind: 'pack', title: message, dedupeKey: 'pack-exchange' })
    })
  }

  return (
    <section className="exchange-board" aria-label="卡包回收与兑换商店">
      <div className="exchange-wallet">
        <span className="wallet-balance" aria-live="polite">
          <Coins size={17} /> {game.tickets} 券
        </span>
        <div className="exchange-modes" role="group" aria-label="兑换方式">
          {modes.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={panel === id}
              disabled={busy}
              onClick={() => setPanel(id)}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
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
      {panel === 'recycle' && (
        <div className="exchange-section">
          <div className="exchange-head">
            <h2>
              <Recycle size={17} /> 回收卡包
            </h2>
            <span>选择要回收的卡包，换取兑换券</span>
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
                            notify({
                              kind: 'success',
                              title: `已回收 ${info.label}包 ×1`,
                              badge: `+${res.gainedTickets} 券`,
                              dedupeKey: 'pack-exchange',
                            })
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
                              notify({
                                kind: 'success',
                                title: `已回收全部 ${info.label}包 ×${res.recycled}`,
                                badge: `+${res.gainedTickets} 券`,
                                dedupeKey: 'pack-exchange',
                              })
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
      )}

      {panel !== 'recycle' && (
        <div className="exchange-catalog" role="group" aria-label={panel === 'convert' ? '选择全部置换的目标卡包' : '使用兑换券换卡包'}>
          <p className="exchange-hint">
            {panel === 'convert' ? '保留同类包，其他包折成券后一起兑换。' : '仅使用兑换券，保留所有卡包。'}
          </p>
          <div className="exchange-grid">
            {stockPacks.map((k) => {
              const info = stockInfo[k]
              const cost = packExchangeCost[k]
              const ownedQty = game.stock[k]
              const maxBuy = Math.floor(game.tickets / cost)
              const { received, recycledPacks, remainingTickets } = previewPackConversion(game, k)
              const enough = received > 0
              const label = info.label + '包'
              const preview = recycledPacks > 0 ? `回收 ${recycledPacks} 包` : '只用券'
              const balance = enough ? `余 ${remainingTickets} 券` : `还差 ${cost - remainingTickets} 券`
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
                  {panel === 'convert' ? (
                    <div className="exchange-item-actions">
                      <button
                        type="button"
                        className="convert-all-btn"
                        disabled={busy || !enough}
                        aria-label={`全部换成${label}，新增 ${received} 包，${preview}，${balance}`}
                        onClick={() => runAction(async () => {
                          const res = await convertAllPacksTo(k, game)
                          recordArrivedPacks(k, res.received, 'replace')
                          setNotice(`已换入${label} ×${res.received} · 余 ${res.remainingTickets} 券`)
                          setNoticePack(k)
                          notify({
                            kind: 'pack',
                            title: `已换入${label} ×${res.received}`,
                            detail: `余 ${res.remainingTickets} 券`,
                            dedupeKey: 'pack-exchange',
                          })
                        })}
                      >
                        {enough ? (
                          <>
                            <span>{recycledPacks ? '全部置换' : '用券全换'} +{received} 包</span>
                            <small>{preview} · {balance}</small>
                          </>
                        ) : balance}
                      </button>
                    </div>
                  ) : (
                    <div className="exchange-item-actions">
                      <button type="button" disabled={busy || maxBuy < 1} onClick={() => buy(k, 1)}>
                        兑换 1 包
                      </button>
                      {maxBuy >= 6 && (
                        <button type="button" className="exchange-mid" disabled={busy} onClick={() => buy(k, 5)}>
                          换 5 包
                        </button>
                      )}
                      {maxBuy > 1 && (
                        <button type="button" className="exchange-max" disabled={busy} onClick={() => buy(k, maxBuy)}>
                          换 {maxBuy} 包
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
