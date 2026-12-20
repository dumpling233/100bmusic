import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  ChevronDown, ChevronLeft, ChevronRight, Disc3, ListMusic, LocateFixed, Music2, Pause, Play, SkipBack, SkipForward, Square,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { Listening } from './Listening'
import { WaveArt } from './WaveArt'
import { Modal } from './Modal'
import { QueueCollection } from './QueueCollection'
import { melodyDuration, playMelody } from './melody'
import { itemKey } from './playlist'
import { useRecordings } from './RecordingData'
import { useSession } from './session'
import { fillTracks, type Track } from './tracks'
import './queue-player.css'

type Cursor = { index: number; mode: 'start' | 'confirm' | 'paused' | 'stopped' | 'failed' | 'ended'; offset?: number }

function melodyStatus(mode: Cursor['mode'], next?: Track) {
  if (mode === 'failed') return '播放失败，请重试或切换曲目。'
  if (mode === 'ended') return '播放完毕'
  if (mode === 'paused') return '已暂停播放'
  if (mode === 'stopped') return '已停止播放'
  if (next && !next.melody) return '本段结束后，下一首录音需点击试听。'
  return next ? '正在连续播放本地旋律' : '正在播放本地旋律'
}

function formatClock(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

// 把帧更新限制在进度条内，避免清单、封面和分片读取跟随播放进度重新渲染。
function MelodyProgress({ duration, cursor, clock, seek }: {
  duration: number
  cursor: Cursor
  clock: RefObject<(now: number) => number>
  seek: (seconds: number, resume: boolean) => void
}) {
  const { mode, offset = 0 } = cursor
  const [elapsed, setElapsed] = useState(offset)
  const [drag, setDrag] = useState<{ position: number; resume: boolean }>()
  useEffect(() => {
    setElapsed(offset)
    if (mode !== 'start') return
    let frame: number
    function tick(now: number) {
      const seconds = clock.current(now)
      setElapsed(Math.min(seconds, duration))
      if (seconds < duration) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [duration, cursor, clock])

  const current = drag?.position ?? (mode === 'ended' ? duration : mode === 'start' ? elapsed : offset)
  const time = formatClock(current === duration ? Math.ceil(duration) : current)
  const total = formatClock(Math.ceil(duration))
  function finishDrag(cancel = false) {
    if (!drag) return
    setDrag(undefined)
    if (!cancel || drag.resume) seek(cancel ? offset : drag.position, drag.resume)
  }
  return (
    <div className="queue-melody-progress">
      <div className="queue-progress-slider">
        <div className="queue-progress-track" aria-hidden="true">
          <div className="queue-progress-fill" style={{ width: `${(current / duration) * 100}%` }} />
        </div>
        <input
          type="range"
          min={0}
          max={duration}
          step="any"
          value={current}
          aria-label="本地旋律播放进度"
          aria-valuetext={time + ' / ' + total}
          disabled={mode === 'failed'}
          onPointerDown={(event) => {
            if (event.button !== 0 || drag) return
            event.currentTarget.setPointerCapture?.(event.pointerId)
            // 拖动期间只更新预览，松手才重新创建音源，避免旧音源播完触发切歌。
            const resume = mode === 'start'
            const position = resume ? clock.current(performance.now()) : current
            setDrag({ position, resume })
            if (resume) seek(position, false)
          }}
          onPointerUp={() => finishDrag()}
          onPointerCancel={() => finishDrag(true)}
          onBlur={() => finishDrag(true)}
          onChange={(event) => {
            const position = event.currentTarget.valueAsNumber
            if (drag) setDrag({ ...drag, position })
            else seek(position, mode === 'start')
          }}
          onKeyDown={(event) => {
            if (drag || event.altKey || event.ctrlKey || event.metaKey) return
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            seek(current + (event.key === 'ArrowLeft' ? -0.5 : 0.5), mode === 'start')
          }}
        />
      </div>
      <div className="queue-progress-times">
        <span>{time}</span>
        <span>{total}</span>
      </div>
    </div>
  )
}

const queuePageSize = 30

function QueueDrawer({ tracks, index, current, select }: {
  tracks: Track[]
  index: number
  current: Track
  select: (index: number) => void
}) {
  const peek = useSession((s) => s.directory?.peek)
  const pages = Math.ceil(tracks.length / queuePageSize)
  const currentPage = Math.floor(index / queuePageSize)
  const [page, setPage] = useState(currentPage)
  const drawerRef = useRef<HTMLOListElement>(null)
  const start = page * queuePageSize

  function scrollToCurrent() {
    drawerRef.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }

  // 浏览清单不改变播放位置。换曲后跟随当前曲目，即使用户刚浏览过其他页。
  useLayoutEffect(() => setPage(currentPage), [index, currentPage])
  useLayoutEffect(() => {
    if (page === currentPage) scrollToCurrent()
    else if (drawerRef.current) drawerRef.current.scrollTop = 0
  }, [index, currentPage, page])

  return (
    <>
      {pages > 1 && (
        <div className="queue-pages" role="group" aria-label="播放队列分页">
          <button type="button" aria-label="上一页" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span aria-live="polite" aria-atomic="true">{page + 1} / {pages} 页</span>
          <button type="button" aria-label="下一页" disabled={page + 1 === pages} onClick={() => setPage(page + 1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => page === currentPage ? scrollToCurrent() : setPage(currentPage)}>
            <LocateFixed size={15} aria-hidden="true" /> 定位当前
          </button>
        </div>
      )}
      <ol ref={drawerRef} className="queue-drawer" aria-label="播放队列曲目" start={start + 1}>
        {tracks.slice(start, start + queuePageSize).map((track, offset) => {
          const i = start + offset
          const active = i === index
          // 只查看当前页的热缓存。未命中时保留歌手名，不触发额外请求。
          const cached = !active && track.pending && peek?.(track.pending.entry.recordingId)
          const row = active ? current : cached ? fillTracks([track], [cached])[0] : track
          return (
            <li key={itemKey(track.item) + '-' + i} aria-posinset={i + 1} aria-setsize={tracks.length}>
              <button
                type="button"
                className={'queue-drawer-item' + (active ? ' is-active' : '')}
                aria-current={active ? 'true' : undefined}
                onClick={() => select(i)}
              >
                <b className="queue-drawer-idx">{String(i + 1).padStart(2, '0')}</b>
                {track.melody ? <Music2 size={14} aria-hidden="true" /> : <Disc3 size={14} aria-hidden="true" />}
                <span className="queue-drawer-text">
                  <strong>{row.pending ? row.title + ' · 真实录音' : row.title}</strong>
                  <small>{row.subtitle}</small>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}

export function QueuePlayer({
  tracks,
  start,
  close,
}: {
  tracks: Track[]
  start: number
  close: () => void
}) {
  const [cursor, setCursor] = useState<Cursor>({ index: tracks[start] ? start : 0, mode: 'start' })
  const { index, mode, offset = 0 } = cursor
  const clock = useRef<(now: number) => number>(() => 0)
  const [showList, setShowList] = useState(false)
  const selected = tracks[index]
  const { records, status } = useRecordings(selected?.pending ? [selected.pending.entry] : [])
  const current = selected && fillTracks([selected], records)[0]
  const next = tracks[index + 1]
  const peek = useSession((s) => s.directory?.peek)
  const melody = current?.melody
  const duration = melody ? melodyDuration(melody) : 0
  const playing = !!melody && mode === 'start'
  const canStop = playing || mode === 'paused'

  useLayoutEffect(() => {
    if (!playing || !melody) return
    let active = true
    const stop = playMelody(melody, (failed, completed) => {
      if (!active) return
      if (completed && next) {
        // 连播只继续本地合成，切到真实录音时由用户决定是否联网。
        setCursor({ index: index + 1, mode: next.melody ? 'start' : 'confirm' })
      } else {
        setCursor({ index, mode: failed ? 'failed' : completed ? 'ended' : 'stopped' })
      }
    }, offset)
    const startTime = performance.now()
    clock.current = stop.position ?? ((now) => offset + Math.max(0, now - startTime) / 1000)
    return () => {
      active = false
      stop()
    }
  }, [cursor, playing, melody, next])

  useEffect(() => {
    if (tracks.length <= 1) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        document.querySelectorAll('dialog[open]').length > 1 ||
        (e.target instanceof HTMLElement && e.target.closest('input, select, textarea'))
      ) {
        return
      }
      if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault()
        setCursor({ index: index - 1, mode: 'start' })
      } else if (e.key === 'ArrowRight' && index + 1 < tracks.length) {
        e.preventDefault()
        setCursor({ index: index + 1, mode: 'start' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [index, tracks.length])

  function select(nextIndex: number) {
    if (nextIndex === index && playing) return
    setCursor({ index: nextIndex, mode: 'start' })
  }

  function seek(seconds: number, resume: boolean) {
    // 手动拖到末尾只结束当前曲目，只有自然播放完毕才可连播。
    if (seconds >= duration) setCursor({ index, mode: 'ended' })
    else setCursor({ index, mode: resume ? 'start' : 'paused', offset: Math.max(0, seconds) })
  }

  if (!current) {
    return (
      <Modal title="播放队列" close={close}>
        暂无可播放曲目
      </Modal>
    )
  }

  const { record, title, subtitle } = current
  return (
    <Modal title="播放队列" close={close}>
      <div className="queue-player">
        <div className="queue-position">
          <ListMusic size={18} /> 播放队列
          <span>
            {index + 1} / {tracks.length}
          </span>
          {tracks.length > 1 && (
            <button
              type="button"
              className={'queue-list-toggle' + (showList ? ' is-open' : '')}
              aria-expanded={showList}
              onClick={() => setShowList((open) => !open)}
            >
              {showList ? '收起清单' : '队列清单'}
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="queue-content">
          <div aria-live="polite" aria-atomic="true">
            {status ?? (
              <div className="queue-track">
                {record && <Artwork release={record} />}
                {melody && <WaveArt seed={melody.seed} />}
                <div>
                  <span>{record ? '真实录音' : '原创旋律'}</span>
                  <h2>{title}</h2>
                  <p>{subtitle}</p>
                </div>
              </div>
            )}
          </div>
          <QueueCollection track={current} />
          <div className="queue-controls">
            <button disabled={index === 0} onClick={() => select(index - 1)}>
              <SkipBack size={16} /> 上一首
            </button>
            {canStop && (
              <button
                type="button"
                className="queue-pause"
                onClick={() => seek(playing ? clock.current(performance.now()) : offset, !playing)}
              >
                {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                {playing ? '暂停' : '继续'}
              </button>
            )}
            {melody && (
              <button
                className="queue-play"
                onClick={() => (canStop ? setCursor({ index, mode: 'stopped' }) : select(index))}
              >
                {canStop ? <Square size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                {canStop ? '停止' : mode === 'failed' ? '重试' : '重播'}
              </button>
            )}
            <button disabled={!next} onClick={() => select(index + 1)}>
              下一首 <SkipForward size={16} />
            </button>
          </div>
          {record && <Listening key={index} record={record} preview={mode !== 'confirm'} />}
          {melody && <MelodyProgress key={index} duration={duration} cursor={cursor} clock={clock} seek={seek} />}
          {melody && (
            <p role="status" className="queue-status">
              {melodyStatus(mode, next)}
            </p>
          )}
          {next && !showList && (
            <div className="queue-next">
              接下来
              {next.melody ? <Music2 size={16} /> : <Disc3 size={16} />}
              <span>{next.pending ? peek?.(next.pending.entry.recordingId)?.title ?? next.title + ' · 真实录音' : next.title}</span>
            </div>
          )}
          {showList && tracks.length > 1 && <QueueDrawer tracks={tracks} index={index} current={current} select={select} />}
        </div>
      </div>
    </Modal>
  )
}
