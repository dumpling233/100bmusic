import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  MoveHorizontal,
  Check,
  Sparkles,
  Disc3,
  PackagePlus,
  SlidersHorizontal,
} from 'lucide-react'
import { Sky } from './Sky'
import { Pack3D } from './Pack3D'
import { chime } from './sound'
import { packs, themeProgress } from './themes'
import { packSizes, type StockPack } from './game'
import { stockInfo, stockPacks } from './packInfo'
import { PlayerBar } from './PlayerPanel'
import type { DrawQuantity } from './library'
import { recordingIndex, openPack, useSession, update } from './session'

type ExplorerProps = {
  viewLibrary: () => void
  viewTopics: () => void
  onMarket: () => void
}

export function canOpen(quantity: DrawQuantity) {
  const { busy, pack, game } = useSession.getState()
  if (busy) return false
  if (quantity === 'all') return pack !== 'theme' && stockPacks.some((k) => game.stock[k] > 0)
  return pack === 'theme' || game.stock[pack] >= quantity
}

export function startOpening(quantity: DrawQuantity = 1) {
  if (!canOpen(quantity)) return
  if (useSession.getState().sound) chime('open')
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  void openPack(reduce ? 0 : 660, quantity)
}

export function Explorer({ viewLibrary, viewTopics, onMarket }: ExplorerProps) {
  const catalog = useSession(recordingIndex)
  const theme = useSession((s) => s.theme)
  const owned = useSession((s) => s.owned)
  const busy = useSession((s) => s.busy)
  const sound = useSession((s) => s.sound)
  const kind = useSession((s) => s.pack)
  const game = useSession((s) => s.game)
  const arrivedPacks = useSession((s) => s.arrivedPacks)
  const themed = kind === 'theme'
  const available = useMemo(() => stockPacks.filter((k) => game.stock[k] > 0), [game.stock])
  const id = themed ? packs.findIndex((p) => p.id === theme) : available.indexOf(kind)
  const canSwitch = themed || available.length > 1
  const fallback = available[0]
  useEffect(() => {
    // Never replace the pack halfway through its last opening or select an empty pack.
    if (!themed && id < 0 && fallback && !busy && !useSession.getState().batch.length)
      update({ pack: fallback })
  }, [id, fallback, busy, themed])
  const pack = themed ? packs[id] : stockInfo[kind]
  const totals = useMemo(() => themeProgress(catalog, owned), [catalog, owned])
  const left = themed ? totals[id].total - totals[id].count : game.stock[kind]
  const totalStock = useMemo(
    () => Object.values(game.stock).reduce((sum, n) => sum + n, 0),
    [game.stock],
  )
  const size = themed ? Math.min(packSizes.theme, left) : packSizes[kind]
  const picker = useRef<HTMLElement>(null)
  const shadowRef = useRef<HTMLSpanElement>(null)
  const [switchAnim, setSwitchAnim] = useState<{ seq: number; dir: -1 | 1 }>({ seq: 0, dir: 1 })
  const [packBurst, setPackBurst] = useState<{ count: number; id: number } | null>(null)
  const [pulsingPack, setPulsingPack] = useState<StockPack | null>(null)
  const burstTimer = useRef<number | null>(null)
  const pulseTimer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (burstTimer.current !== null) window.clearTimeout(burstTimer.current)
      if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current)
    },
    [],
  )
  function notifyPacksArrived(count: number, landedPack?: StockPack) {
    if (burstTimer.current !== null) window.clearTimeout(burstTimer.current)
    setPackBurst((prev) => ({ count, id: (prev?.id ?? 0) + 1 }))
    burstTimer.current = window.setTimeout(() => {
      setPackBurst(null)
      burstTimer.current = null
    }, 1150)
    if (landedPack) {
      if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current)
      setPulsingPack(landedPack)
      pulseTimer.current = window.setTimeout(() => {
        setPulsingPack(null)
        pulseTimer.current = null
      }, 480)
    }
  }
  useEffect(() => {
    if (!arrivedPacks || busy) return
    const target = arrivedPacks.packs[arrivedPacks.packs.length - 1]
    notifyPacksArrived(arrivedPacks.count, target)
    setSwitchAnim((prev) => ({ seq: prev.seq + 1, dir: 1 }))
    update({ arrivedPacks: null })
  }, [arrivedPacks, busy])
  useEffect(() => {
    const shelf = picker.current
    if (!shelf || themed || shelf.scrollWidth <= shelf.clientWidth) return
    const selected = shelf.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (selected) shelf.scrollLeft = selected.offsetLeft + (selected.offsetWidth - shelf.clientWidth) / 2
  }, [themed, kind, id])
  const choose = useCallback(
    (n: number, explicitDir?: -1 | 1) => {
      if (busy) return
      const len = themed ? packs.length : available.length
      if (!len) return
      const nextIdx = (n + len) % len
      if (nextIdx === id) return
      const dir: -1 | 1 = explicitDir ?? (n < id ? -1 : 1)
      setSwitchAnim((prev) => ({ seq: prev.seq + 1, dir }))
      if (themed) update({ theme: packs[nextIdx].id })
      else update({ pack: available[nextIdx] })
      if (sound) chime('select')
    },
    [busy, themed, available, id, sound],
  )
  const open = (quantity: DrawQuantity = 1) => {
    const current = useSession.getState()
    if (!left || busy || current.pack !== kind) return
    if (quantity === 'all' && stockPacks.some((k) => current.game.stock[k] !== game.stock[k])) return
    if (!themed && typeof quantity === 'number' && current.game.stock[kind] < quantity) return
    startOpening(quantity)
  }
  useEffect(() => {
    if (!canSwitch) return
    const press = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], [data-modal-open="true"]') || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.key === 'ArrowLeft') choose(id - 1, -1)
      if (e.key === 'ArrowRight') choose(id + 1, 1)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [canSwitch, choose, id])
  const handlePose = useCallback((lift: number, yaw: number, openAnim: number) => {
    const el = shadowRef.current
    if (!el) return
    // Floor shadow contracts & fades softly as pack floats higher or turns edge-on (100B VTubers lockstep!)
    const sx = (0.94 - lift * 0.08) * (0.42 + 0.58 * Math.abs(Math.cos(yaw)))
    const sy = 0.92 - lift * 0.08
    const op = Math.max(0, (0.86 - lift * 0.14) * (1 - openAnim * 0.85))
    el.style.transform = `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`
    el.style.opacity = op.toFixed(3)
  }, [])
  const packSpec = useMemo(() => {
    const frame = !themed && 'frame' in pack ? pack.frame : 'normal'
    const holo = frame === 'gold' ? 0.95 : frame === 'purple' ? 0.72 : themed ? 0.55 : 0.44
    return {
      key: themed ? 'theme-' + theme : kind,
      label: pack.label,
      hue: pack.hue,
      tint: pack.tint,
      size: Math.max(1, size),
      holo,
    }
  }, [themed, theme, kind, pack.label, pack.hue, pack.tint, size])
  return (
    <main className={themed ? 'explorer' : 'explorer stock-stage'} style={{ '--tint': pack.tint, '--hue': pack.hue + 'deg' } as CSSProperties}>
      <PlayerBar onPacksArrived={notifyPacksArrived} />
      <div className="stage" data-opening={busy ? 'true' : 'false'}>
        <Sky />
        <div className="stage-reticle" aria-hidden="true">
          <span className="reticle-corner reticle-tl" />
          <span className="reticle-corner reticle-tr" />
          <span className="reticle-corner reticle-bl" />
          <span className="reticle-corner reticle-br" />
        </div>
        <div className="pedestal" aria-hidden="true">
          <div />
          <i />
          <b />
          <span ref={shadowRef} className="pedestal-shadow" />
        </div>
        <button
          aria-label="上一个卡包"
          hidden={!canSwitch}
          disabled={busy || !canSwitch}
          className="prev arrow"
          onClick={() => choose(id - 1, -1)}
        >
          <ChevronLeft />
        </button>
        {!themed && !left && !busy ? (
          <button className="empty-pack" onClick={onMarket}>
            <PackagePlus size={42} />
            <strong>暂无卡包</strong>
            <span>前往市场</span>
          </button>
        ) : (
          <div className="pack-frame">
            <Pack3D
              spec={packSpec}
              busy={busy}
              disabled={!left}
              switchSeq={switchAnim.seq}
              switchDir={switchAnim.dir}
              onPose={handlePose}
              ariaLabel={'打开' + pack.label + '包'}
              onOpen={() => open()}
            />
            <span className="burst" aria-hidden="true" />
            {busy && (
              <span className="release-wave" aria-hidden="true">
                {Array.from({ length: 16 }, (_, i) => (
                  <i
                    key={i}
                    style={
                      { '--ray': i * 22.5 + 'deg', '--length': 48 + ((i * 29) % 38) + '%' } as CSSProperties
                    }
                  />
                ))}
              </span>
            )}
          </div>
        )}
        <button
          aria-label="下一个卡包"
          hidden={!canSwitch}
          disabled={busy || !canSwitch}
          className="next arrow"
          onClick={() => choose(id + 1, 1)}
        >
          <ChevronRight />
        </button>
      </div>
      {!themed && (left > 0 || busy) && (
        <button className="tear-hint" disabled={busy} onClick={() => open()} aria-label="拆开卡包">
          <MoveHorizontal size={16} aria-hidden="true" />
          <span>{busy ? '正在拆包…' : '轻点或横划顶封拆包 · 拖动旋转'}</span>
        </button>
      )}
      {themed && (
        <div className="pack-details" aria-live="polite">
          <h1>
            <i />
            {pack.label}包<i />
          </h1>
          <div className="pack-meta">
            <Layers size={16} /> {!left ? '已集齐' : '每包 ' + size + ' 张'}
            <span className="separator" />
            {left ? <>剩余 <b>{left}</b> 张录音</> : <>全部 {totals[id].total} 张已收录</>}
          </div>
          <div className="pack-actions">
            <button
              className="cta"
              disabled={busy}
              onClick={() => (left ? open() : viewLibrary())}
            >
              {left ? <Sparkles size={20} fill="currentColor" /> : <Disc3 size={20} />}
              {busy ? '正在拆包…' : left ? '拆开卡包' : '查看图鉴'}
            </button>
            <button className="secondary" disabled={busy} onClick={viewTopics}>
              <SlidersHorizontal size={17} /> 组合专题
            </button>
          </div>
        </div>
      )}
      <div className="shelf-switch" role="group" aria-label="选择卡包来源">
        <button
          data-chest-target="packs"
          className={packBurst ? 'pack-target pack-receiving' : 'pack-target'}
          disabled={busy}
          aria-pressed={!themed}
          onClick={() => {
            if (themed) update({ pack: fallback ?? 'basic' })
          }}
        >
          我的卡包 <b>{totalStock}</b>
          {packBurst && (
            <span key={packBurst.id} className="pack-arrive-badge" aria-hidden="true">
              +{packBurst.count} 包
            </span>
          )}
        </button>
        <button disabled={busy} aria-pressed={themed} onClick={() => update({ pack: 'theme' })}>
          录音专题{' '}
          <b>
            {totals[0].count}/{totals[0].total}
          </b>
        </button>
        {!themed && <span className="opened-count">已拆 {game.opened} 包</span>}
      </div>
      <section ref={picker} className="pack-picker" aria-label="选择卡包">
        {!themed
          ? available.map((k, i) => {
              const p = stockInfo[k]
              const lean = i % 3 === 1 ? '3deg' : i % 3 === 2 ? '-1deg' : '-3deg'
              return (
                <button
                  key={k}
                  data-pack-slot={k}
                  className={'mini' + (pulsingPack === k ? ' slot-pulse' : '')}
                  style={
                    {
                      '--color': p.tint,
                      '--angle': p.hue + 'deg',
                      '--slot-idx': i,
                      '--lean': lean,
                    } as CSSProperties
                  }
                  aria-pressed={kind === k}
                  aria-label={p.label + '包 · ' + packSizes[k] + ' 张卡 · ×' + game.stock[k]}
                  onClick={() => choose(i)}
                  disabled={busy}
                >
                  <img src="./pack.webp" draggable="false" alt="" />
                  <span className="stock-badge">×{game.stock[k]}</span>
                  <strong>{p.label}包</strong>
                </button>
              )
            })
          : packs.map((p, i) => {
              const { count, total } = totals[i]
              return (
                <button
                  key={p.id}
                  className="mini"
                  style={{ '--color': p.tint, '--angle': p.hue + 'deg' } as CSSProperties}
                  aria-pressed={theme === p.id}
                  onClick={() => choose(i)}
                  disabled={busy}
                >
                  <img src="./pack.webp" draggable="false" alt="" />
                  <span className="mini-info">
                    <strong>{p.label}</strong>
                    <span>
                      {count === total ? (
                        <>
                          <Check size={14} />
                          已集齐
                        </>
                      ) : (
                        <>
                          {count}
                          <small> / {total}</small>
                        </>
                      )}
                    </span>
                  </span>
                </button>
              )
            })}
      </section>
      {!themed && (left > 0 || busy) && (
        <div className="stock-actions">
          <div className="stock-info" aria-live="polite">
            <strong>{pack.label}包</strong>
            <span>
              每包 {size} 张{!themed && 'tag' in pack ? ' · ' + pack.tag : ''}
            </span>
          </div>
          <div className="stock-action-btns">
            {available.length > 1 && left > 1 && (
              <button
                type="button"
                className="secondary open-kind"
                disabled={busy}
                onClick={() => open(left)}
                aria-label={`仅打开全部 ${left} 包${pack.label}包`}
              >
                仅开此类 ×{left}
              </button>
            )}
            <button
              className="cta open-stock"
              disabled={busy}
              onClick={() => open('all')}
              aria-label={'打开所有包，剩余 ' + totalStock + ' 包'}
            >
              <Layers size={18} />
              {busy ? '正在拆包…' : '打开所有包'}
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
