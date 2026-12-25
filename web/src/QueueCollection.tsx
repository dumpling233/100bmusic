import { useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import { toggleFavorite, toggleMelody } from './library'
import { itemKey } from './playlist'
import { SaveTrack } from './PlaylistActions'
import { useSession } from './session'
import type { Track } from './tracks'
import './queue-collection.css'

function QueueFavorite({ favorite, title, toggle }: {
  favorite: boolean
  title: string
  toggle: () => Promise<void>
}) {
  const writing = useRef(false)
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle')
  async function change() {
    if (writing.current) return
    writing.current = true
    setStatus('saving')
    try {
      await toggle()
      setStatus('idle')
    } catch {
      setStatus('failed')
    } finally {
      writing.current = false
    }
  }
  return (
    <>
      <button
        type="button"
        className="queue-favorite"
        aria-label={'喜欢 ' + title}
        aria-pressed={favorite}
        disabled={status === 'saving'}
        onClick={change}
      >
        <Heart size={17} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
        {favorite ? '已喜欢' : '喜欢'}
      </button>
      {status === 'failed' && <span role="alert">喜欢状态未保存，请重试。</span>}
    </>
  )
}

export function QueueCollection({ track, onSaved }: { track: Track; onSaved: (id: string) => void }) {
  const { item, title, pending } = track
  // 队列保留原来的顺序。喜欢状态和旋律本地编号则以最新存档为准。
  const live = useSession((s) => 'recordingId' in item
    ? s.owned?.find((row) => row.recordingId === item.recordingId)
    : s.melodies.find((row) => row.seed === item.seed),
  )
  return (
    <div className="queue-collection" hidden={!live || !!pending}>
      {live && (
        <QueueFavorite
          key={itemKey(item)}
          title={title}
          favorite={live.favorite}
          toggle={() => 'seed' in live ? toggleMelody(live.id, live.seed) : toggleFavorite(live.recordingId)}
        />
      )}
      <SaveTrack item={item} title={title} onSaved={onSaved} />
    </div>
  )
}
