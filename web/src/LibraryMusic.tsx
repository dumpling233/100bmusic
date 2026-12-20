import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronRight, Headphones, ListMusic, ListPlus, Shuffle } from 'lucide-react'
import { BatchPlaylistDialog } from './PlaylistActions'
import { QueuePlayer } from './QueuePlayer'
import { stopMelody } from './melody'
import type { PlaylistItem } from './playlist'
import { useSession } from './session'
import { shuffleTracks, type Track } from './tracks'
import './batch-music.css'

export const OpenPlaylistContext = createContext<((id: string) => void) | null>(null)

function SavedPlaylist({ id, disabled }: { id: string; disabled: boolean }) {
  const open = useContext(OpenPlaylistContext)
  // 同名歌单可共存。等新建歌单同步后再显示入口，跨页删除后自动撤下。
  const name = useSession((s) => s.playlists.find((list) => list.id === id)?.name)
  if (!name) return null
  return (
    <div className="batch-saved">
      <Check size={14} aria-hidden="true" />
      <span role="status" title={name}>已保存到「{name}」</span>
      {open && (
        <button type="button" disabled={disabled} onClick={() => open(id)}>
          查看歌单 <ChevronRight size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

type Selection = {
  count: number
  selectionKey: string
  disabled?: boolean
  getItems: () => PlaylistItem[]
  getTracks: () => Track[]
}

type Action = { queue: Track[] } | { items: PlaylistItem[]; title: string }

type Props = Selection & {
  label: string
  title: string
  children: ReactNode
  gallery?: boolean
}

// 图鉴和开包记录只在点击时生成快照。修改喜欢后，筛选结果可能清空，队列仍应保留。
export function MusicActions({
  label, title, children, count, selectionKey, disabled = false, gallery = false, getTracks, getItems,
}: Props) {
  const [action, setAction] = useState<Action>()
  const [savedId, setSavedId] = useState('')
  useEffect(() => setSavedId(''), [selectionKey])

  function listen(random: boolean) {
    const tracks = getTracks()
    if (!tracks.length) return
    stopMelody()
    setAction({ queue: random ? shuffleTracks(tracks) : tracks })
  }

  return (
    <>
      {count > 0 && (
        <div className={gallery ? 'batch-music library-music' : 'batch-music'} role="group" aria-label={label}>
          <div className="batch-music-row">
            {children}
            <button type="button" className="batch-listen" disabled={disabled} onClick={() => listen(false)}>
              <Headphones size={16} aria-hidden="true" /> {gallery ? '顺序试听' : '试听'}
            </button>
            {gallery && count > 1 && (
              <button
                type="button"
                className="library-shuffle"
                title="随机试听"
                aria-label="随机试听"
                disabled={disabled}
                onClick={() => listen(true)}
              >
                <Shuffle size={16} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="batch-save"
              disabled={disabled}
              onClick={() => setAction({ items: getItems(), title })}
            >
              <ListPlus size={17} aria-hidden="true" /> 加入歌单
            </button>
          </div>
          {savedId && <SavedPlaylist id={savedId} disabled={disabled} />}
        </div>
      )}
      {action && createPortal(
        'queue' in action ? (
          <QueuePlayer tracks={action.queue} start={0} close={() => setAction(undefined)} />
        ) : (
          <BatchPlaylistDialog
            items={action.items}
            title={action.title}
            close={() => setAction(undefined)}
            saved={(id) => {
              setSavedId(id)
              setAction(undefined)
            }}
          />
        ),
        document.body,
      )}
    </>
  )
}

export function LibraryMusic({ scope, ...selection }: Selection & { scope: '录音' | '旋律' | '专辑' }) {
  const { count } = selection
  const summary = '已收集 ' + count + ' 首'
  const title = scope === '专辑' ? '按专辑曲序' : '全部筛选结果'
  return (
    <MusicActions {...selection} gallery label={scope + '，' + summary} title={title + ' · ' + summary}>
      <span className="batch-music-count" title={title}>
        <ListMusic size={17} aria-hidden="true" />
        <span className="library-order">{title}</span>
        已收集 <b>{count}</b> 首
      </span>
    </MusicActions>
  )
}
