import { useMemo, useState } from 'react'
import { ListMusic } from 'lucide-react'
import { CosmicSelect } from './CosmicSelect'
import { MusicActions } from './LibraryMusic'
import { getCatalogMeta } from './catalogIndex'
import type { Rarity } from './game'
import type { BatchCard, Recording } from './library'
import { appendUniqueItems, type PlaylistItem } from './playlist'
import type { OpenLog } from './profile'
import { recordingIndex, useSession } from './session'
import { notify } from './notifications'
import { melodyTrack, recordingTrack } from './tracks'

// 每个页面共用一份收藏索引，历史页不为每一批重新遍历整个存档。
export function useBatchLibrary() {
  const catalog = useSession(recordingIndex)
  const owned = useSession((s) => s.owned)
  const melodies = useSession((s) => s.melodies)
  const records = useMemo(() => new Map(owned?.map((r) => [r.recordingId, r])), [owned])
  const tunes = useMemo(() => new Map(melodies.map((m) => [m.seed, m])), [melodies])
  return useMemo(() => ({ catalog, records, tunes }), [catalog, records, tunes])
}

type Library = ReturnType<typeof useBatchLibrary>
type CardRef = BatchCard | OpenLog['cards'][number]

function batchSelection(cards: readonly CardRef[], library: Library, tier: Rarity | '') {
  const refs: PlaylistItem[] = []
  const preloaded = new Map<string, Recording>()
  const { byId } = getCatalogMeta(library.catalog)
  for (const card of cards) {
    if (tier && card.rarity !== tier) continue
    if ('melody' in card || 'seed' in card) {
      const seed = 'melody' in card ? card.melody.seed : card.seed
      if (library.tunes.has(seed)) refs.push({ seed })
    } else {
      const { recordingId } = 'entry' in card ? card.entry : 'record' in card ? card.record : card
      const entry = byId.get(recordingId)
      if (!entry || !library.records.has(recordingId)) continue
      refs.push({ recordingId })
      // 拆封过场已补齐的曲名可能只存在于卡片中，目录仍是轻索引。
      if ('record' in card && !('title' in entry)) preloaded.set(recordingId, card.record)
    }
  }
  const items = appendUniqueItems([], refs)
  const recordings = items.reduce((n, item) => n + Number('recordingId' in item), 0)
  return { items, preloaded, recordings }
}

export function BatchMusic({
  cards,
  library,
  ready,
  tier = '',
  disabled = false,
}: {
  cards: readonly CardRef[]
  library: Library
  ready: ReadonlyMap<string, Recording>
  tier?: Rarity | ''
  disabled?: boolean
}) {
  const [kind, setKind] = useState('全部')
  const { items, recordings, preloaded } = useMemo(
    () => batchSelection(cards, library, tier),
    [cards, library, tier],
  )
  const mixed = recordings > 0 && recordings < items.length
  const filter = mixed ? kind : '全部'
  const selected = useMemo(
    () => filter === '全部' ? items : items.filter((i) => ('seed' in i) === (filter === '旋律')),
    [items, filter],
  )
  const scope = filter === '全部' ? tier || '本批' : filter
  const category = filter === '全部' ? '' : filter === '旋律' ? '原创旋律' : '真实录音'
  const title = [tier || category || '本批全部', tier && category, selected.length + ' 首'].filter(Boolean).join(' · ')

  function getTracks() {
    // 点击时固定顺序。未加载的录音留在轻索引中，切到该曲时才读取详情。
    const { catalog, records, tunes } = library
    const { positionById } = getCatalogMeta(catalog)
    const tracks = selected.map((item) => {
      if ('seed' in item) return melodyTrack(tunes.get(item.seed)!)
      const id = item.recordingId
      const position = positionById.get(id)!
      return recordingTrack(ready.get(id) ?? preloaded.get(id) ?? catalog[position], position, records.get(id)!)
    })
    if (!tracks.length) {
      notify({ kind: 'info', title: '本批暂无可试听的曲目', dedupeKey: 'batch-listen' })
    }
    return tracks
  }

  return (
    <MusicActions
      label={'本批音乐，' + title}
      title={title}
      count={selected.length}
      selectionKey={tier + '/' + filter}
      disabled={disabled}
      getItems={() => selected}
      getTracks={getTracks}
    >
      {mixed ? (
        <CosmicSelect
          variant="compact"
          ariaLabel="选择试听和加入歌单的范围"
          triggerLabel={scope + ' ' + selected.length + ' 首'}
          options={[
            { value: '全部', label: tier ? tier + ' 全部' : '本批全部', meta: items.length + ' 首' },
            { value: '录音', label: '真实录音', meta: recordings + ' 首' },
            { value: '旋律', label: '原创旋律', meta: items.length - recordings + ' 首' },
          ]}
          value={filter}
          disabled={disabled}
          onChange={setKind}
        />
      ) : (
        <span className="batch-music-count">
          <ListMusic size={16} aria-hidden="true" /> {scope} {items.length} 首
        </span>
      )}
    </MusicActions>
  )
}
