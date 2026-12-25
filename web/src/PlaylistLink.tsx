import { createContext, useContext } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { useSession } from './session'
import './batch-music.css'

export const OpenPlaylistContext = createContext<((id: string) => void) | null>(null)

type Props = {
  id: string
  disabled?: boolean
  closePlayer?: () => void
}

export function SavedPlaylist({ id, disabled, closePlayer }: Props) {
  const open = useContext(OpenPlaylistContext)
  const busy = useSession((s) => s.busy)
  // 同名歌单可共存。等新建歌单同步后再显示入口，跨页删除后自动撤下。
  const name = useSession((s) => s.playlists.find((list) => list.id === id)?.name)
  if (!name) return null
  return (
    <div className={closePlayer ? 'batch-saved queue-saved' : 'batch-saved'}>
      <Check size={16} aria-hidden="true" />
      <span role="status" title={name}>已保存到「{name}」</span>
      {open && (
        <button
          type="button"
          disabled={disabled || busy}
          title={closePlayer ? '结束试听并查看歌单' : undefined}
          onClick={() => {
            closePlayer?.()
            open(id)
          }}
        >
          查看歌单 <ChevronRight size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
