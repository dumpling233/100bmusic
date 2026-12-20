import {
  Archive,
  ChartNoAxesColumn,
  ListMusic,
  Mic2,
  Star,
  PanelsTopLeft,
  SlidersHorizontal,
} from 'lucide-react'
import { Playlists } from './Playlists'
import { Topics } from './TopicBrowser'
import { Showcase } from './Showcase'
import type { Target } from './profile'
import { Artists } from './Artists'
import { History } from './History'
import { SaveManager } from './SaveManager'
import { openPack, useSession } from './session'
import { chime } from './sound'
import type { Recording } from './library'
import type { Melody } from './game'
import type { Facets } from './topics'
import './room.css'

const tabs = [
  { id: 'showcase', label: '收藏报告', Icon: PanelsTopLeft },
  { id: 'playlists', label: '我的歌单', Icon: ListMusic },
  { id: 'topics', label: '组合专题', Icon: SlidersHorizontal },
  { id: 'artists', label: '歌手图鉴', Icon: Mic2 },
  { id: 'wishes', label: '心愿单', Icon: Star },
  { id: 'history', label: '开包记录', Icon: ChartNoAxesColumn },
  { id: 'backup', label: '存档管理', Icon: Archive },
] as const

export type RoomTab = (typeof tabs)[number]['id']

export function Room({
  tab,
  select,
  show,
  showMelody,
  showAlbum,
  showArtist,
  initialPlaylistId,
  initialArtist,
  artistJumpSeq,
  topicFacets,
  onTopicFacetsChange,
}: {
  tab: RoomTab
  select: (tab: RoomTab) => void
  show: (record: Recording) => void
  showMelody?: (melody: Melody) => void
  showAlbum: (id: string) => void
  showArtist?: (artist: string) => void
  initialPlaylistId?: string
  initialArtist?: string
  artistJumpSeq?: number
  topicFacets?: Facets
  onTopicFacetsChange?: (next: Facets) => void
}) {
  const busy = useSession((s) => s.busy)
  const sound = useSession((s) => s.sound)
  const wishCount = useSession((s) => s.wishes.length)
  function target(source: Target) {
    if (sound) chime('open')
    void openPack(0, 1, source)
  }
  return (
    <main className="room">
      <div className="room-head">
        <h1>收藏室</h1>
        <div role="group" className="room-tabs" aria-label="收藏室栏目">
          {tabs.map(({ id, label, Icon }) => (
            <button key={id} disabled={busy} aria-pressed={tab === id} onClick={() => select(id)}>
              <Icon size={17} />
              {label}
              {id === 'wishes' && wishCount > 0 && <b>{wishCount}</b>}
            </button>
          ))}
        </div>
      </div>
      {tab === 'showcase' ? (
        <Showcase show={show} showMelody={showMelody} showAlbum={showAlbum} showArtist={showArtist} />
      ) : tab === 'playlists' ? (
        <Playlists initialId={initialPlaylistId} show={show} showMelody={showMelody} />
      ) : tab === 'topics' ? (
        <Topics show={show} target={target} facets={topicFacets} onFacetsChange={onTopicFacetsChange} />
      ) : tab === 'backup' ? (
        <SaveManager />
      ) : tab === 'history' ? (
        <History show={show} showMelody={showMelody} />
      ) : (
        <Artists
          mode={tab}
          show={show}
          target={target}
          initialArtist={initialArtist}
          artistJumpSeq={artistJumpSeq}
        />
      )}
    </main>
  )
}
