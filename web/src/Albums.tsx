import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowUp,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Compass,
  Disc3,
  Gift,
  LayoutGrid,
  LockKeyhole,
  Music2,
  PackageOpen,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { AlbumArt } from './AlbumArt'
import { AlbumPreview } from './AlbumPreview'
import { Artwork } from './Artwork'
import { Card } from './Card'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { LibraryMusic } from './LibraryMusic'
import { Modal } from './Modal'
import { getCatalogMeta } from './catalogIndex'
import { redeemAlbum, type Owned, type Recording, type RecordingIndex, type Theme } from './library'
import { getAlbumEditorial } from './musicEditorial'
import { dismissNotificationByKey, notify } from './notifications'
import { colors } from './packInfo'
import type { AlbumProgress } from './progress'
import { useRecordings } from './RecordingData'
import { recordingIndex, update, useSession } from './session'
import { chime } from './sound'
import { hashId, packs } from './themes'
import { recordingTrack } from './tracks'
import { useSearchShortcut } from './useSearchShortcut'

type AlbumProps = {
  progress: AlbumProgress[]
  owned?: ReadonlyMap<string, Owned>
  selected: string
  select: (id: string) => void
  show: (record: Recording) => void
  explore: (theme: Theme) => void
  showArtist?: (artist: string) => void
  showTopic?: (facets: { region?: string; genre?: string }) => void
}

type AlbumFilter = 'all' | 'choose' | 'active' | 'done'

type EnrichedAlbum = {
  p: AlbumProgress
  region: string
  genre: string
  searchText: string
}

function primaryValue(values: (string | undefined)[]): string {
  const counts = new Map<string, number>()
  let best = ''
  let bestCount = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!v) continue
    const n = (counts.get(v) ?? 0) + 1
    counts.set(v, n)
    if (n > bestCount) {
      bestCount = n
      best = v
    }
  }
  return best
}

function normalizeTrackMatch(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[’'`]/g, "'").trim()
}

function ChooseCard({
  goal,
  tracks,
  close,
}: {
  goal: AlbumProgress
  tracks: Recording[]
  close: (redeemed: boolean) => void
}) {
  const { album, missing, canChoose } = goal
  const albums = useSession((s) => s.albums)
  const sound = useSession((s) => s.sound)
  const catalog = useSession(recordingIndex)
  const [selection, setSelection] = useState(missing[0])
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  const awards = useRef<string[]>([])
  function finish() {
    if (saving) return
    if (success && awards.current.length) update({ trophyCelebration: awards.current })
    close(success)
  }
  const [error, setError] = useState('')
  const current = tracks.find((r) => r.recordingId === selection)!
  const valid = canChoose && missing.includes(selection)
  async function claim() {
    if (saving || success || !valid) return
    setSaving(true)
    setError('')
    dismissNotificationByKey('album-redeem-error')
    try {
      awards.current = await redeemAlbum(albums, album.albumId, selection, catalog)
      setSuccess(true)
      if (sound) chime('open')
      notify({
        kind: 'success',
        title: '专辑自选已收入图鉴',
        detail: `《${current.title}》 · ${album.title}`,
        dedupeKey: 'album-redeem',
      })
    } catch (e) {
      const message = e instanceof Error && e.name === 'Error' ? e.message : '保存失败，请检查存储空间后重试。'
      setError(message)
      notify({ kind: 'error', title: message, dedupeKey: 'album-redeem-error' })
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal title="专辑自选" close={finish}>
      <div className="choose-card">
        <div className="chosen-art">
          <Card record={current} />
        </div>
        <div className="choose-info">
          <div className="album-kicker">
            <Gift size={16} />
            {album.title} · 专辑自选
          </div>
          {success ? (
            <>
              <h2 role="status">已收入图鉴</h2>
              <p>
                《{current.title}》{current.version}已保存。本专辑的自选机会已使用。
              </p>
              <button className="cta" onClick={finish}>
                <Check size={18} />
                返回专辑
              </button>
            </>
          ) : (
            <>
              <h2>自选一张录音卡</h2>
              <p>本专辑只有一次机会。确认后无法更换，也可以稍后再选。</p>
              {canChoose && (
                <div role="group" aria-label="缺少的录音" className="pick-tracks">
                  {tracks.map(
                    (track, i) =>
                      missing.includes(track.recordingId) && (
                        <button
                          key={track.recordingId}
                          disabled={saving}
                          aria-pressed={selection === track.recordingId}
                          onClick={() => {
                            setSelection(track.recordingId)
                            setError('')
                          }}
                        >
                          <span>{String(i + 1).padStart(2, '0')}</span>
                          {track.title}
                          {selection === track.recordingId && <Check size={17} />}
                        </button>
                      ),
                  )}
                </div>
              )}
              {!valid && !saving && (
                <p role="alert">
                  {canChoose ? '该录音已收集，请重新选择。' : '专辑进度已更新，当前没有可用的自选机会。'}
                </p>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="cta" disabled={!valid || saving} onClick={claim}>
                <Sparkles size={18} />
                {saving ? '正在保存…' : '确认收下'}
              </button>
              <button className="defer" disabled={saving} onClick={() => close(false)}>
                {canChoose ? '稍后再选' : '返回专辑'}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

function AlbumView({
  goal,
  owned,
  show,
  explore,
  showArtist,
  showTopic,
  choosing,
  setChoosing,
}: Pick<AlbumProps, 'owned' | 'show' | 'explore' | 'showArtist' | 'showTopic'> & {
  goal: AlbumProgress
  choosing: boolean
  setChoosing: (open: boolean, redeemed?: boolean) => void
}) {
  const { album, count, threshold, missing, complete, canChoose, reward } = goal
  const [filterMissing, setOnlyMissing] = useState(false)
  const [notesExpanded, setNotesExpanded] = useState(true)
  const onlyMissing = filterMissing && !complete
  const catalog = useSession(recordingIndex)
  const meta = getCatalogMeta(catalog)
  const albumEntries = useMemo(
    () =>
      album.recordingIds
        .map((id) => meta.byId.get(id))
        .filter((entry): entry is RecordingIndex => !!entry),
    [album.recordingIds, meta],
  )
  const { records: tracks, status: loading } = useRecordings(albumEntries)
  const editorial = useMemo(
    () => getAlbumEditorial(album, tracks.length ? tracks : albumEntries),
    [album, tracks, albumEntries],
  )
  const trackByNormTitle = useMemo(() => {
    const map = new Map<string, Recording>()
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i]
      const key = normalizeTrackMatch(t.title)
      if (!map.has(key)) map.set(key, t)
    }
    return map
  }, [tracks])

  function findKeyTrack(name: string): Recording | undefined {
    const norm = normalizeTrackMatch(name)
    const exact = trackByNormTitle.get(norm)
    if (exact) return exact
    for (let i = 0; i < tracks.length; i++) {
      const tNorm = normalizeTrackMatch(tracks[i].title)
      if (tNorm.startsWith(norm + ' ') || tNorm.startsWith(norm + '(') || tNorm.startsWith(norm + ' (')) {
        return tracks[i]
      }
    }
    return undefined
  }
  const missingIds = new Set(missing)
  // 复用专辑已加载的指定版本和曲序，不能用同名歌曲或其他版本补位。
  const collected = tracks.filter(({ recordingId }) => !missingIds.has(recordingId) && owned?.has(recordingId))
  const claimed =
    reward?.claimedRecordingId && tracks.find((r) => r.recordingId === reward.claimedRecordingId)
  const pack = packs
    .slice(1)
    .find((p) =>
      tracks.some((t) => missingIds.has(t.recordingId) && t.themes.some((theme) => theme === p.id)),
    )
  const status = canChoose
    ? '可自选 1 张缺失录音'
    : reward?.claimedRecordingId
      ? '已使用自选机会'
      : '再收集 ' + (threshold - count) + ' 张可自选 1 张'
  const songVersions = meta.bySongId()
  const hasAlternateVersion =
    !complete &&
    tracks.some(
      (t) => missingIds.has(t.recordingId) && (songVersions.get(t.songId)?.length ?? 0) > 1,
    )
  const pct = album.trackCount > 0 ? Math.round((count / album.trackCount) * 100) : 0

  return (
    <div className={'album-content tone-' + (hashId(album.albumId) % 3)}>
      <section className="album-summary" aria-label={album.title + '收藏进度'}>
        <div className="album-hero">
          <div className="album-art-stage">
            <AlbumArt album={album} />
          </div>
          <div className="album-title">
            <h2>{album.title}</h2>
            <p className="album-artist-line">
              {showArtist ? (
                <button
                  type="button"
                  className="album-artist-link"
                  onClick={() => showArtist(album.artist)}
                  title={'查看 ' + album.artist + ' 歌手主页'}
                >
                  <span>{album.artist}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ) : (
                <span className="album-artist-name">{album.artist}</span>
              )}
            </p>
            <div className="album-meta-pills" aria-label="专辑信息">
              <span className="album-meta-pill">{album.year}</span>
              {editorial.region &&
                (showTopic ? (
                  <button
                    type="button"
                    className="album-meta-pill is-link"
                    onClick={() => showTopic({ region: editorial.region })}
                    title={'探索 ' + editorial.region + ' 分类'}
                  >
                    {editorial.region}
                  </button>
                ) : (
                  <span className="album-meta-pill">{editorial.region}</span>
                ))}
              {editorial.genre &&
                (showTopic ? (
                  <button
                    type="button"
                    className="album-meta-pill is-link"
                    onClick={() => showTopic({ genre: editorial.genre })}
                    title={'探索 ' + editorial.genre + ' 分类'}
                  >
                    {editorial.genre}
                  </button>
                ) : (
                  <span className="album-meta-pill">{editorial.genre}</span>
                ))}
              <span className="album-meta-pill">{album.trackCount} 首</span>
            </div>
            {!loading && <AlbumPreview album={album} tracks={tracks} />}
          </div>
        </div>
        <div className="album-stats">
          <div className="completion">
            <span>
              {complete ? <Award size={17} /> : <Disc3 size={17} />} {complete ? '已集齐' : '收集进度'}
            </span>
            <span className="completion-nums">
              <b>{count}</b> / {album.trackCount}
              <em className="completion-pct">{pct}%</em>
            </span>
          </div>
          <div
            className="album-meter"
            role="progressbar"
            aria-label="专辑收集进度"
            aria-valuemin={0}
            aria-valuenow={count}
            aria-valuemax={album.trackCount}
          >
            {album.recordingIds.map((id, i) => (
              <span key={id} className={i < count ? 'filled' : ''} />
            ))}
          </div>
          {(!complete || claimed) && (
            <div className={'album-reward' + (canChoose ? ' is-ready' : '')} aria-live="polite">
              {reward?.claimedRecordingId ? <CircleCheck /> : <Gift />}
              <div>
                <strong>{status}</strong>
                {claimed && <p>已选择《{claimed.title}》</p>}
                {!reward?.claimedRecordingId && (
                  <p>
                    {canChoose
                      ? '每张专辑仅限一次，可稍后再选'
                      : '集满 70%（' + threshold + '/' + album.trackCount + '）解锁'}
                  </p>
                )}
              </div>
            </div>
          )}
          {!loading && (canChoose || pack) && (
            <div className="album-actions">
              {canChoose && (
                <button className="cta" onClick={() => setChoosing(true)}>
                  <Gift size={18} />
                  自选 1 张
                </button>
              )}
              {pack && (
                <button
                  className={canChoose ? 'album-link pack-shortcut' : 'cta'}
                  onClick={() => explore(pack.id)}
                >
                  <PackageOpen size={18} />
                  前往{pack.label}包<ChevronRight size={17} />
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="album-detail-main">
        <section className="album-editorial" aria-label="专辑介绍">
          <div className="album-editorial-head">
            <div className="album-editorial-title">
              <BookOpen size={16} aria-hidden="true" />
              <h3>专辑介绍</h3>
              {editorial.isCurated && <span className="album-editorial-badge">典藏导聆</span>}
            </div>
            <button
              type="button"
              className="album-editorial-toggle"
              aria-expanded={notesExpanded}
              onClick={() => setNotesExpanded((v) => !v)}
            >
              {notesExpanded ? (
                <>
                  收起 <ChevronUp size={15} aria-hidden="true" />
                </>
              ) : (
                <>
                  展开详评 <ChevronDown size={15} aria-hidden="true" />
                </>
              )}
            </button>
          </div>
          <p className="album-editorial-headline">{editorial.headline}</p>
          <p className="album-editorial-summary">{editorial.summary}</p>
          {notesExpanded && (
            <div className="album-editorial-body">
              <div className="album-editorial-grid">
                <div className="album-editorial-card">
                  <span className="album-editorial-label">
                    <Music2 size={13} aria-hidden="true" /> 编曲与听感
                  </span>
                  <p>{editorial.styleNotes}</p>
                </div>
                <div className="album-editorial-card">
                  <span className="album-editorial-label">
                    <Compass size={13} aria-hidden="true" /> 时代与影响
                  </span>
                  <p>{editorial.eraContext}</p>
                </div>
              </div>
              {editorial.keyTracks.length > 0 && (
                <div className="album-key-tracks">
                  <span className="album-key-label">代表曲目</span>
                  <div className="album-key-pills">
                    {editorial.keyTracks.map((name) => {
                      const matched = findKeyTrack(name)
                      return matched ? (
                        <button
                          key={name}
                          type="button"
                          className="album-key-pill is-playable"
                          onClick={(e) => {
                            captureDetailOrigin(e.currentTarget)
                            show(matched)
                          }}
                        >
                          {name}
                        </button>
                      ) : (
                        <span key={name} className="album-key-pill">
                          {name}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}
              {editorial.tags.length > 0 && (
                <div className="album-editorial-tags" aria-label="专辑风格标签">
                  {editorial.tags.map((tag) => (
                    <span key={tag} className="album-editorial-tag">
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="track-panel" aria-label="专辑曲目">
          <div className="tracks-title">
            <div className="tracks-title-head">
              <h2>专辑曲目</h2>
              <span className="tracks-subtitle">
                {complete ? '全专已集齐' : `已收集 ${count} / ${album.trackCount}`}
              </span>
            </div>
            {!complete && (
              <div className="tracks-filter-group" role="group" aria-label="曲目筛选">
                <button aria-pressed={!onlyMissing} onClick={() => setOnlyMissing(false)}>
                  全部
                </button>
                <button aria-pressed={onlyMissing} onClick={() => setOnlyMissing(true)}>
                  未收集 {missing.length}
                </button>
              </div>
            )}
          </div>
          {loading}
          {!onlyMissing && owned && (
            <LibraryMusic
              scope="专辑"
              count={collected.length}
              selectionKey={album.albumId}
              getItems={() => collected.map(({ recordingId }) => ({ recordingId }))}
              getTracks={() =>
                collected.map((record) =>
                  recordingTrack(record, meta.positionById.get(record.recordingId)!, owned.get(record.recordingId)!),
                )
              }
            />
          )}
          {hasAlternateVersion && (
            <p className="version-note">仅计入下列录音版本，同一首歌的其他版本单独收藏。</p>
          )}
          <ol className="album-tracklist">
            {tracks.map((r, i) => {
              const id = r.recordingId
              const has = !missingIds.has(id)
              if (onlyMissing && has) return null
              const isClaimed = reward?.claimedRecordingId === id
              const ownedEntry = owned?.get(id)
              const rarity = has ? (ownedEntry?.rarity ?? r.tier) : undefined
              return (
                <li key={id}>
                  <button
                    className={'track-row' + (has ? ' has' : '') + (isClaimed ? ' is-claimed' : '')}
                    onClick={(e) => {
                      captureDetailOrigin(e.currentTarget)
                      show(r)
                    }}
                  >
                    <span className="track-index">{String(i + 1).padStart(2, '0')}</span>
                    <span className="track-main">
                      <span className="track-name">{r.title}</span>
                      <span className="track-sub-meta">
                        <span className="track-version">{r.version}</span>
                        {rarity && (
                          <span
                            className="track-rarity"
                            data-tier={rarity}
                            style={{ '--tier-color': colors[rarity] } as CSSProperties}
                          >
                            {rarity}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="track-state">
                      {isClaimed ? (
                        <Sparkles size={14} aria-hidden="true" />
                      ) : has ? (
                        <CircleCheck size={15} aria-hidden="true" />
                      ) : (
                        <LockKeyhole size={14} aria-hidden="true" />
                      )}
                      {isClaimed ? '自选获得' : has ? '已收集' : '未收集'}
                    </span>
                    <ChevronRight size={15} className="track-chevron" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      </div>

      {choosing && !loading && (
        <ChooseCard
          goal={goal}
          tracks={tracks}
          close={(redeemed) => {
            if (redeemed) setOnlyMissing(false)
            setChoosing(false, redeemed)
          }}
        />
      )}
    </div>
  )
}

export function Albums({
  progress,
  owned,
  selected,
  select,
  show,
  explore,
  showArtist,
  showTopic,
}: AlbumProps) {
  const [albumFilter, setAlbumFilter] = useState<AlbumFilter>('all')
  const [regionFilter, setRegionFilter] = useState('')
  const [genreFilter, setGenreFilter] = useState('')
  const [query, setQuery] = useState('')
  const [wallOpen, setWallOpen] = useState(false)
  const [choosingId, setChoosingId] = useState<string>()
  const searchRef = useRef<HTMLInputElement>(null)
  const detailRef = useRef<HTMLDivElement>(null)
  const catalog = useSession(recordingIndex)
  const meta = getCatalogMeta(catalog)
  useSearchShortcut(searchRef, progress.length > 2)

  const enriched = useMemo<EnrichedAlbum[]>(() => {
    return progress.map((p) => {
      const regions: (string | undefined)[] = []
      const genres: (string | undefined)[] = []
      for (let i = 0; i < p.album.recordingIds.length; i++) {
        const entry = meta.byId.get(p.album.recordingIds[i])
        if (entry) {
          regions.push(entry.region)
          genres.push(entry.genre)
        }
      }
      const region = primaryValue(regions)
      const genre = primaryValue(genres)
      const searchText = [p.album.title, p.album.artist, String(p.album.year), region, genre]
        .join(' ')
        .normalize('NFKC')
        .toLowerCase()
      return { p, region, genre, searchText }
    })
  }, [progress, meta])

  const counts = useMemo(() => {
    let choose = 0
    let active = 0
    let done = 0
    for (let i = 0; i < progress.length; i++) {
      const p = progress[i]
      if (p.canChoose) choose++
      if (p.complete) done++
      else if (p.count > 0) active++
    }
    return { choose, active, done }
  }, [progress])

  const { regions, genres } = useMemo(() => {
    const rMap = new Map<string, number>()
    const gMap = new Map<string, number>()
    for (let i = 0; i < enriched.length; i++) {
      const item = enriched[i]
      if (item.region) rMap.set(item.region, (rMap.get(item.region) ?? 0) + 1)
      if (item.genre) gMap.set(item.genre, (gMap.get(item.genre) ?? 0) + 1)
    }
    const sortEntries = (entries: [string, number][]) =>
      entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
    return {
      regions: sortEntries([...rMap.entries()]),
      genres: sortEntries([...gMap.entries()]),
    }
  }, [enriched])

  function applyFilters(
    nextProgress: AlbumFilter,
    nextRegion: string,
    nextGenre: string,
    nextQuery: string,
  ): EnrichedAlbum[] {
    const words = nextQuery.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
    return enriched.filter(({ p, region, genre, searchText }) => {
      if (nextProgress === 'choose' && !p.canChoose) return false
      if (nextProgress === 'active' && !(p.count > 0 && !p.complete)) return false
      if (nextProgress === 'done' && !p.complete) return false
      if (nextRegion && region !== nextRegion) return false
      if (nextGenre && genre !== nextGenre) return false
      if (words.length && !words.every((w) => searchText.includes(w))) return false
      return true
    })
  }

  const filteredItems = useMemo(
    () => applyFilters(albumFilter, regionFilter, genreFilter, query),
    [enriched, albumFilter, regionFilter, genreFilter, query],
  )
  const filtered = useMemo(() => filteredItems.map((item) => item.p), [filteredItems])
  const hasFacetOrQuery = !!regionFilter || !!genreFilter || !!query.trim()
  const hasAnyFilter = albumFilter !== 'all' || hasFacetOrQuery

  // 自选写入会立刻改变「可自选」和「进行中」结果，先保留弹窗所属专辑。
  const active =
    (choosingId ? progress.find((p) => p.album.albumId === choosingId) : undefined) ??
    filtered.find((p) => p.album.albumId === selected) ??
    filtered[0]
  const directoryValue = active?.album.albumId ?? ''
  const currentTab = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    // 筛选变化时只移动横向列表，保留页面的垂直位置。
    const tab = currentTab.current
    const strip = tab?.parentElement
    if (!tab || !strip) return
    const box = strip.getBoundingClientRect()
    const rect = tab.getBoundingClientRect()
    if (rect.left < box.left || rect.right > box.right) {
      strip.scrollLeft += rect.left - box.left - (box.width - rect.width) / 2
    }
  }, [directoryValue, albumFilter, regionFilter, genreFilter])

  function resetAllFilters() {
    setAlbumFilter('all')
    setRegionFilter('')
    setGenreFilter('')
    setQuery('')
  }

  function syncSelection(nextList: EnrichedAlbum[]) {
    if (nextList.length && !nextList.some(({ p }) => p.album.albumId === selected)) {
      select(nextList[0].p.album.albumId)
    }
  }

  function toggleChoice(open: boolean, redeemed = false) {
    // 本地事务完成后，存档订阅可能尚未推送最新进度。
    const leavesFilter =
      redeemed &&
      (albumFilter === 'choose' ||
        (albumFilter === 'active' && active?.canChoose && active.missing.length === 1))
    if (!open && choosingId && (leavesFilter || !filtered.some((p) => p.album.albumId === choosingId))) {
      resetAllFilters()
      select(choosingId)
    }
    setChoosingId(open ? directoryValue : undefined)
  }

  function switchFilter(next: AlbumFilter) {
    setAlbumFilter(next)
    if (next === 'all' && !hasFacetOrQuery) return
    syncSelection(applyFilters(next, regionFilter, genreFilter, query))
  }

  function switchRegion(next: string) {
    const value = regionFilter === next ? '' : next
    setRegionFilter(value)
    syncSelection(applyFilters(albumFilter, value, genreFilter, query))
  }

  function switchGenre(next: string) {
    const value = genreFilter === next ? '' : next
    setGenreFilter(value)
    syncSelection(applyFilters(albumFilter, regionFilter, value, query))
  }

  if (!progress.length)
    return (
      <main className="empty">
        <Disc3 size={38} />
        当前曲库暂无完整专辑
      </main>
    )

  return (
    <main className="albums">
      <div className="albums-head">
        <div className="albums-title-wrap">
          <h1>
            专辑典藏
            <span>
              <Award size={17} aria-hidden="true" />
              已集齐 {counts.done} / {progress.length}
            </span>
          </h1>
        </div>
        {progress.length > 2 && (
          <div className="album-inline-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              aria-label="搜索专辑、歌手或流派"
              placeholder="搜索专辑、歌手、年份…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="清空专辑筛选搜索"
                onClick={() => {
                  setQuery('')
                  searchRef.current?.focus({ preventScroll: true })
                }}
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {progress.length > 1 && (
        <div className="albums-filters">
          <div className="album-filter-row">
            <div className="album-filter-pills" role="group" aria-label="按专辑进度筛选">
              <button
                type="button"
                className="album-filter-pill"
                aria-pressed={albumFilter === 'all'}
                onClick={() => switchFilter('all')}
              >
                全部 <b>{progress.length}</b>
              </button>
              {(counts.choose > 0 || albumFilter === 'choose') && (
                <button
                  type="button"
                  className="album-filter-pill is-choose"
                  aria-pressed={albumFilter === 'choose'}
                  onClick={() => switchFilter(albumFilter === 'choose' ? 'all' : 'choose')}
                >
                  <Gift size={13} aria-hidden="true" />
                  可自选 <b>{counts.choose}</b>
                </button>
              )}
              <button
                type="button"
                className="album-filter-pill"
                aria-pressed={albumFilter === 'active'}
                onClick={() => switchFilter(albumFilter === 'active' ? 'all' : 'active')}
              >
                进行中 <b>{counts.active}</b>
              </button>
              <button
                type="button"
                className="album-filter-pill"
                aria-pressed={albumFilter === 'done'}
                onClick={() => switchFilter(albumFilter === 'done' ? 'all' : 'done')}
              >
                已集齐 <b>{counts.done}</b>
              </button>
            </div>
            {hasAnyFilter && (
              <button type="button" className="album-filter-reset" onClick={resetAllFilters}>
                <RotateCcw size={13} aria-hidden="true" />
                重置筛选
              </button>
            )}
          </div>

          {(regions.length > 1 || genres.length > 1) && (
            <div className="album-facet-strips">
              {regions.length > 1 && (
                <div className="album-facet-strip" role="group" aria-label="按地区筛选专辑">
                  <span className="album-facet-label">地区</span>
                  <div className="album-facet-rail">
                    <button
                      type="button"
                      className="album-facet-pill"
                      aria-pressed={!regionFilter}
                      onClick={() => {
                        setRegionFilter('')
                        syncSelection(applyFilters(albumFilter, '', genreFilter, query))
                      }}
                    >
                      全部
                    </button>
                    {regions.map(([label, n]) => (
                      <button
                        key={label}
                        type="button"
                        className="album-facet-pill"
                        aria-pressed={regionFilter === label}
                        onClick={() => switchRegion(label)}
                      >
                        {label} <b>{n}</b>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {genres.length > 1 && (
                <div className="album-facet-strip" role="group" aria-label="按风格筛选专辑">
                  <span className="album-facet-label">风格</span>
                  <div className="album-facet-rail">
                    <button
                      type="button"
                      className="album-facet-pill"
                      aria-pressed={!genreFilter}
                      onClick={() => {
                        setGenreFilter('')
                        syncSelection(applyFilters(albumFilter, regionFilter, '', query))
                      }}
                    >
                      全部
                    </button>
                    {genres.map(([label, n]) => (
                      <button
                        key={label}
                        type="button"
                        className="album-facet-pill"
                        aria-pressed={genreFilter === label}
                        onClick={() => switchGenre(label)}
                      >
                        {label} <b>{n}</b>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="album-picker">
        <div className="album-switch" role="group" aria-label="切换专辑">
          {filtered.map((p) => {
            const pct = p.album.trackCount ? Math.round((p.count / p.album.trackCount) * 100) : 0
            return (
              <button
                key={p.album.albumId}
                ref={p === active ? currentTab : undefined}
                aria-pressed={p === active}
                className={(p.canChoose ? 'is-choose ' : '') + (p.complete ? 'is-done' : '')}
                title={p.album.title + ' · ' + p.album.artist}
                onClick={() => select(p.album.albumId)}
              >
                <span className="album-switch-cover" aria-hidden="true">
                  <Artwork release={p.album} compact thumb />
                </span>
                <span className="album-switch-body">
                  <span className="album-switch-top">
                    <span className="album-switch-title">{p.album.title}</span>
                    {p.canChoose ? (
                      <span className="album-switch-badge is-choose" aria-label="可自选">
                        <Gift size={11} aria-hidden="true" />
                        可自选
                      </span>
                    ) : p.complete ? (
                      <span className="album-switch-badge is-done" aria-label="已集齐">
                        <Award size={12} aria-hidden="true" />
                      </span>
                    ) : null}
                  </span>
                  <span className="album-switch-sub">
                    {p.album.artist} · {p.album.year}
                  </span>
                  <span className="album-switch-foot">
                    <span className="album-switch-bar" aria-hidden="true">
                      <i style={{ width: pct + '%' }} />
                    </span>
                    <small>
                      {p.count}/{p.album.trackCount}
                    </small>
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        {progress.length > 2 && (
          <div className="album-picker-actions">
            <button
              type="button"
              className={'album-wall-toggle' + (wallOpen ? ' is-open' : '')}
              aria-expanded={wallOpen}
              onClick={() => setWallOpen((v) => !v)}
            >
              <LayoutGrid size={16} aria-hidden="true" />
              <span>{wallOpen ? '收起专辑墙' : '专辑墙'}</span>
              <b>{filtered.length}</b>
            </button>
            <CosmicSelect
              ariaLabel="专辑目录"
              variant="directory"
              menuAlign="right"
              icon={<Search size={16} />}
              triggerLabel="专辑目录"
              value={directoryValue}
              options={progress.map(({ album, count, complete, canChoose }) => ({
                value: album.albumId,
                label: album.title,
                meta: `${album.artist} · ${count}/${album.trackCount}`,
                badge: complete ? '已集齐' : canChoose ? '可自选' : undefined,
              }))}
              onChange={(v) => {
                if (hasAnyFilter && !filtered.some((p) => p.album.albumId === v)) {
                  resetAllFilters()
                }
                select(v)
              }}
            />
          </div>
        )}
      </div>

      {wallOpen && filteredItems.length > 0 && (
        <section className="album-wall" aria-label="视觉专辑墙">
          <div className="album-wall-head">
            <h2>
              视觉专辑墙 <span>共 {filteredItems.length} 张专辑</span>
            </h2>
            <button type="button" className="album-wall-close" onClick={() => setWallOpen(false)}>
              收起 <ChevronUp size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="album-wall-grid">
            {filteredItems.map(({ p, region, genre }) => {
              const pct = p.album.trackCount ? Math.round((p.count / p.album.trackCount) * 100) : 0
              const isSelected = p === active
              return (
                <button
                  key={p.album.albumId}
                  type="button"
                  aria-pressed={isSelected}
                  className={
                    'album-wall-card' +
                    (isSelected ? ' is-active' : '') +
                    (p.canChoose ? ' is-choose' : '') +
                    (p.complete ? ' is-done' : '')
                  }
                  onClick={() => {
                    select(p.album.albumId)
                    setWallOpen(false)
                    detailRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
                  }}
                >
                  <div className="album-wall-cover">
                    <Artwork release={p.album} compact thumb />
                    <span className="album-wall-year">{p.album.year}</span>
                    {p.canChoose && (
                      <span className="album-wall-ribbon is-choose">
                        <Gift size={11} aria-hidden="true" /> 可自选
                      </span>
                    )}
                    {p.complete && (
                      <span className="album-wall-ribbon is-done">
                        <Award size={11} aria-hidden="true" /> 已集齐
                      </span>
                    )}
                    <span className="album-wall-bar" aria-hidden="true">
                      <i style={{ width: pct + '%' }} />
                    </span>
                  </div>
                  <div className="album-wall-info">
                    <strong className="album-wall-title">{p.album.title}</strong>
                    <span className="album-wall-artist">{p.album.artist}</span>
                    <span className="album-wall-foot">
                      <span className="album-wall-tag">{genre || region || '官方专辑'}</span>
                      <b>
                        {p.count}/{p.album.trackCount}
                      </b>
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {active ? (
        <div ref={detailRef} className="album-stage">
          <AlbumView
            key={active.album.albumId}
            goal={active}
            owned={owned}
            show={show}
            explore={explore}
            showArtist={showArtist}
            showTopic={showTopic}
            choosing={choosingId === directoryValue}
            setChoosing={toggleChoice}
          />
          {progress.length > 1 && (
            <button
              className="album-back"
              type="button"
              onClick={() => {
                currentTab.current?.scrollIntoView?.({ block: 'start', inline: 'nearest' })
                currentTab.current?.focus({ preventScroll: true })
              }}
            >
              <ArrowUp size={16} /> 返回专辑列表
            </button>
          )}
        </div>
      ) : (
        <div className="album-filter-empty" role="status">
          <Disc3 size={30} />
          <p>当前筛选下还没有专辑</p>
          <button type="button" className="secondary" onClick={resetAllFilters}>
            查看全部专辑
          </button>
        </div>
      )}
    </main>
  )
}
