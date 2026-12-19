import { useLayoutEffect, useState } from 'react'
import { Disc3, ListMusic, Music2, Play, SkipBack, SkipForward, Square } from 'lucide-react'
import { Artwork } from './Artwork'
import { Listening } from './Listening'
import { WaveArt } from './Melodies'
import { Modal } from './Modal'
import { playMelody } from './melody'
import { useRecordings } from './RecordingData'
import { fillTracks, type Track } from './tracks'
import './queue-player.css'

type Cursor = { index: number; mode: 'start' | 'confirm' | 'stopped' | 'failed' | 'ended' }

function melodyStatus(mode: Cursor['mode'], next?: Track) {
  if (mode === 'failed') return '播放失败，请重试或切换曲目。'
  if (mode === 'ended') return '播放完毕'
  if (mode === 'stopped') return '已停止播放'
  if (next && !next.melody) return '本段结束后，下一首录音需点击试听。'
  return next ? '正在连续播放本地旋律' : '正在播放本地旋律'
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
  const [{ index, mode }, setCursor] = useState<Cursor>({ index: tracks[start] ? start : 0, mode: 'start' })
  const selected = tracks[index]
  const { records, status } = useRecordings(selected?.pending ? [selected.pending.entry] : [])
  const current = selected && fillTracks([selected], records)[0]
  const next = tracks[index + 1]
  const melody = current?.melody
  const playing = !!melody && mode === 'start'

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
    })
    return () => {
      active = false
      stop()
    }
  }, [playing, melody, index, next])

  function select(index: number) {
    setCursor({ index, mode: 'start' })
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
        <div aria-live="polite" aria-atomic="true">
          <div className="queue-position">
            <ListMusic size={18} /> 播放队列
            <span>
              {index + 1} / {tracks.length}
            </span>
          </div>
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
        <div className="queue-controls">
          <button disabled={index === 0} onClick={() => select(index - 1)}>
            <SkipBack size={16} /> 上一首
          </button>
          {melody && (
            <button
              className="queue-play"
              onClick={() => (playing ? setCursor({ index, mode: 'stopped' }) : select(index))}
            >
              {playing ? <Square size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              {playing ? '停止' : mode === 'failed' ? '重试' : '重播'}
            </button>
          )}
          <button disabled={!next} onClick={() => select(index + 1)}>
            下一首 <SkipForward size={16} />
          </button>
        </div>
        {record && <Listening key={index} record={record} preview={mode !== 'confirm'} />}
        {melody && (
          <p role="status" className="queue-status">
            {melodyStatus(mode, next)}
          </p>
        )}
        {next && (
          <div className="queue-next">
            接下来
            {next.melody ? <Music2 size={16} /> : <Disc3 size={16} />}
            <span>{next.pending ? next.title + ' · 真实录音' : next.title}</span>
          </div>
        )}
      </div>
    </Modal>
  )
}
