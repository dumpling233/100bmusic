import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Disc3,
  Globe,
  LayoutGrid,
  Library,
  LockKeyhole,
  Mic2,
  Music2,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react'
import { Artwork } from './Artwork'
import { getCatalogMeta, type ArtistMeta } from './catalogIndex'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { packSizes, rarities, type Rarity } from './game'
import { LibraryMusic } from './LibraryMusic'
import {
  GENRE_EDITORIAL,
  REGION_EDITORIAL,
  getAlbumEditorial,
  getArtistProfile,
  getGenreEditorial,
  getRegionEditorial,
  groupArtistAlbumsFromRecordings,
  type DerivedAlbumCollection,
} from './musicEditorial'
import { colors } from './packInfo'
import { RecordingRows, useRecordings } from './RecordingData'
import type { Album, Owned, Recording, RecordingIndex } from './library'
import type { Target } from './profile'
import { recordingIndex, useSession, wish } from './session'
import { hashId } from './themes'
import { recordingTrack } from './tracks'
import { useSearchShortcut } from './useSearchShortcut'
import './artists.css'

type CategoryFacets = { region?: string; genre?: string }

type Actions = {
  show: (record: Recording) => void
  target: (target: Target) => void
  onOpenAlbum?: (albumId: string) => void
  onOpenCategory?: (facets: CategoryFacets) => void
}

type TrackProps = {
  tracks: RecordingIndex[]
  show: Actions['show']
  seen: Map<string, Owned>
  wanted: Set<string>
  busy: boolean
}

type ArtistItem = {
  name: string
  normalized: string
  tracks: RecordingIndex[]
  count: number
  status: 1 | 2 | 3
  meta: ArtistMeta
  accent: string
  officialAlbums: Album[]
  avatarAlbum?: Album
}

type ProfileTab = 'tracks' | 'albums' | 'bio'

const filters = ['全部歌手', '可定向', '未开始', '已集齐']
const artistPageSize = 30
const albumBatchSize = 60

const EMPTY_META: ArtistMeta = {
  primaryRegion: '',
  regions: [],
  primaryGenre: '',
  genres: [],
  yearMin: 0,
  yearMax: 0,
  decades: [],
  themes: [],
}

function artistAccentFor(name: string, meta: ArtistMeta): string {
  const regionAccent = meta.primaryRegion ? REGION_EDITORIAL[meta.primaryRegion]?.accent : undefined
  if (regionAccent) return regionAccent
  const genreAccent = meta.primaryGenre ? GENRE_EDITORIAL[meta.primaryGenre]?.accent : undefined
  if (genreAccent) return genreAccent
  return `hsl(${hashId(name) % 360} 68% 68%)`
}

function groupArtists(
  catalog: RecordingIndex[],
  seen: Map<string, Owned>,
  albums: readonly Album[],
): ArtistItem[] {
  const meta = getCatalogMeta(catalog)
  const metaByArtist = meta.artistMeta
  const ownedByArtist = new Map<string, number>()
  for (const id of seen.keys()) {
    const rec = meta.byId.get(id)
    if (rec) ownedByArtist.set(rec.artist, (ownedByArtist.get(rec.artist) ?? 0) + 1)
  }
  const albumsByArtist = new Map<string, Album[]>()
  for (let i = 0; i < albums.length; i++) {
    const alb = albums[i]
    const list = albumsByArtist.get(alb.artist)
    if (list) list.push(alb)
    else albumsByArtist.set(alb.artist, [alb])
  }
  for (const list of albumsByArtist.values()) {
    list.sort((a, b) => b.year - a.year || a.title.localeCompare(b.title, 'zh-CN'))
  }

  return meta
    .artistGroups()
    .list.map(({ name, normalized, tracks }) => {
      const count = ownedByArtist.get(name) ?? 0
      const status: 1 | 2 | 3 = count === 0 ? 2 : count < tracks.length ? 1 : 3
      const artistMeta = metaByArtist.get(name) ?? EMPTY_META
      const officialAlbums = albumsByArtist.get(name) ?? []
      const avatarAlbum = officialAlbums.find((a) => a.coverArt) ?? officialAlbums[0]
      return {
        name,
        normalized,
        tracks,
        count,
        status,
        meta: artistMeta,
        accent: artistAccentFor(name, artistMeta),
        officialAlbums,
        avatarAlbum,
      }
    })
    .sort((a, b) => a.status - b.status)
}

function RarityChip({ rarity, owned }: { rarity?: Rarity; owned: boolean }) {
  if (!rarity) return null
  return (
    <b
      className={'artist-track-tier' + (owned ? ' is-owned' : '')}
      data-tier={rarity}
      style={{ '--tier-color': colors[rarity] } as CSSProperties}
    >
      {rarity}
    </b>
  )
}

function Tracks({ tracks, show, seen, wanted, busy, wishes }: TrackProps & { wishes?: boolean }) {
  const [page, setPage] = useState(1)
  const topRef = useRef<HTMLDivElement>(null)
  const pages = Math.max(1, Math.ceil(tracks.length / artistPageSize))
  const current = Math.min(page, pages)
  const start = (current - 1) * artistPageSize
  const pageTracks = useMemo(() => tracks.slice(start, start + artistPageSize), [tracks, start])
  // 同一清单移出曲目时保留当前页，仅在末页清空时向前退一页。
  useEffect(() => {
    setPage((previous) => Math.min(previous, pages))
  }, [pages])

  function changePage(next: number) {
    setPage(next)
    topRef.current?.focus({ preventScroll: true })
    topRef.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <div className="artist-track-list" ref={topRef} tabIndex={-1}>
      <RecordingRows entries={pageTracks}>
        {(rows) => (
          <ol className="artist-tracks" start={start + 1}>
            {rows.map((r, i) => {
              const ownedItem = seen.get(r.recordingId)
              const isOwned = !!ownedItem
              const rarity = ownedItem?.rarity ?? r.tier
              const added = wanted.has(r.recordingId)
              const action = added ? '移出心愿单' : '加入心愿单'
              return (
                <li key={r.recordingId} data-owned={isOwned}>
                  <button
                    type="button"
                    onClick={(e) => {
                      captureDetailOrigin(e.currentTarget)
                      show(r)
                    }}
                    className="artist-track"
                  >
                    {/* 第一枚 span 保持为序号以兼容列表无障碍及既有单测选择器 */}
                    <span className="artist-track-num" aria-hidden="true">
                      {String(start + i + 1).padStart(2, '0')}
                    </span>
                    <span className="artist-track-art" aria-hidden="true">
                      <Artwork release={r} compact thumb />
                    </span>
                    <span className="artist-track-info">
                      <span className="artist-track-title-row">
                        <strong>{r.title}</strong>
                        <RarityChip rarity={rarity} owned={isOwned} />
                      </span>
                      <small>
                        {wishes && r.artist + ' · '}
                        {r.album}
                        {' · '}
                        <em className="artist-version-tag">{r.version}</em>
                        {r.year ? ` · ${r.year}` : ''}
                      </small>
                    </span>
                  </button>
                  {isOwned ? (
                    <span className="artist-collected">
                      <Check size={15} /> 已收集
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="artist-star"
                      onClick={() => wish(r.recordingId)}
                      aria-label={[action, r.artist, r.title, r.version, r.album].join(' ')}
                      aria-pressed={added}
                      title={action}
                      disabled={busy}
                    >
                      <Star size={16} fill={added ? 'currentColor' : 'none'} />
                      {added ? (wishes ? '移出' : '已加入') : '心愿'}
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </RecordingRows>
      {pages > 1 && (
        <div className="record-pages artist-pages" role="group" aria-label={wishes ? '心愿单分页' : '歌手录音分页'}>
          <button type="button" disabled={current === 1} onClick={() => changePage(current - 1)}>
            <ChevronLeft size={15} /> 上一页
          </button>
          <span aria-live="polite">
            {current} / {pages}
          </span>
          <button type="button" disabled={current === pages} onClick={() => changePage(current + 1)}>
            下一页 <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

function DerivedAlbumCard({
  album,
  defaultOpen,
  seen,
  wanted,
  busy,
  show,
}: {
  album: DerivedAlbumCollection<Recording>
  defaultOpen: boolean
  seen: Map<string, Owned>
  wanted: Set<string>
  busy: boolean
  show: Actions['show']
}) {
  const [open, setOpen] = useState(defaultOpen)
  const ownedCount = useMemo(
    () => album.tracks.reduce((sum, t) => sum + (seen.has(t.recordingId) ? 1 : 0), 0),
    [album.tracks, seen],
  )
  const pct = Math.round((ownedCount / Math.max(1, album.trackCount)) * 100)
  const complete = ownedCount === album.trackCount && album.trackCount > 0
  const yearLabel = album.yearEnd ? `${album.year} – ${album.yearEnd}` : String(album.year)
  const coverTrack = album.tracks.find((t) => t.coverArt) ?? album.tracks[0]

  return (
    <article className={'artist-derived-card' + (open ? ' is-open' : '') + (complete ? ' is-complete' : '')}>
      <button
        type="button"
        className="artist-derived-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="artist-derived-art" aria-hidden="true">
          <Artwork release={coverTrack} compact thumb />
        </span>
        <span className="artist-derived-meta">
          <span className="artist-derived-title-row">
            <strong>{album.title}</strong>
            <em className="artist-derived-kind">{album.kind === 'single' ? '单曲' : '收录专辑'}</em>
          </span>
          <small>
            {yearLabel} · {album.trackCount} 轨录音
            {album.versionCount > 1 ? ` · 含 ${album.versionCount} 种版本` : ''}
          </small>
          <span className="artist-derived-bar-row">
            <span className="artist-mini-bar" aria-hidden="true">
              <i style={{ width: `${pct}%` }} />
            </span>
            <b>
              已收 {ownedCount}/{album.trackCount}
            </b>
          </span>
        </span>
        <ChevronDown className="artist-derived-chevron" size={18} aria-hidden="true" />
      </button>
      {open && (
        <ol className="artist-derived-tracks">
          {album.tracks.map((r, i) => {
            const ownedItem = seen.get(r.recordingId)
            const isOwned = !!ownedItem
            const rarity = ownedItem?.rarity ?? r.tier
            const added = wanted.has(r.recordingId)
            const action = added ? '移出心愿单' : '加入心愿单'
            return (
              <li key={r.recordingId} data-owned={isOwned}>
                <button
                  type="button"
                  className="artist-derived-track"
                  onClick={(e) => {
                    captureDetailOrigin(e.currentTarget)
                    show(r)
                  }}
                >
                  <span className="artist-derived-num" aria-hidden="true">
                    {String(r.track || i + 1).padStart(2, '0')}
                  </span>
                  <span className="artist-derived-track-main">
                    <span className="artist-track-title-row">
                      <strong>{r.title}</strong>
                      <RarityChip rarity={rarity} owned={isOwned} />
                    </span>
                    <small>{r.version}</small>
                  </span>
                </button>
                {isOwned ? (
                  <span className="artist-collected is-compact">
                    <Check size={14} /> 已收集
                  </span>
                ) : (
                  <button
                    type="button"
                    className="artist-star is-compact"
                    onClick={() => wish(r.recordingId)}
                    aria-label={[action, r.artist, r.title, r.version, r.album].join(' ')}
                    aria-pressed={added}
                    title={action}
                    disabled={busy}
                  >
                    <Star size={15} fill={added ? 'currentColor' : 'none'} />
                    {added ? '已加入' : '心愿'}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </article>
  )
}

function ArtistAlbumsTab({
  name,
  tracks,
  officialAlbums,
  seen,
  wanted,
  busy,
  show,
  onOpenAlbum,
}: {
  name: string
  tracks: RecordingIndex[]
  officialAlbums: Album[]
  seen: Map<string, Owned>
  wanted: Set<string>
  busy: boolean
  show: Actions['show']
  onOpenAlbum?: (albumId: string) => void
}) {
  const [loadedLimit, setLoadedLimit] = useState(albumBatchSize)

  const officialIds = useMemo(() => {
    const ids = new Set<string>()
    for (let i = 0; i < officialAlbums.length; i++) {
      const list = officialAlbums[i].recordingIds
      for (let j = 0; j < list.length; j++) ids.add(list[j])
    }
    return ids
  }, [officialAlbums])

  const uncoveredEntries = useMemo(
    () => tracks.filter((t) => !officialIds.has(t.recordingId)),
    [tracks, officialIds],
  )

  const batchEntries = useMemo(
    () => uncoveredEntries.slice(0, loadedLimit),
    [uncoveredEntries, loadedLimit],
  )

  const { records, status } = useRecordings(batchEntries)

  const discography = useMemo(
    () => groupArtistAlbumsFromRecordings(name, records, officialAlbums),
    [name, records, officialAlbums],
  )

  const remaining = Math.max(0, uncoveredEntries.length - batchEntries.length)

  return (
    <div className="artist-albums-panel" role="tabpanel" aria-label={name + '的专辑'}>
      {officialAlbums.length > 0 && (
        <div className="artist-album-section">
          <div className="artist-section-head">
            <h3>
              <Disc3 size={18} aria-hidden="true" />
              官方完整专辑
              <span className="artist-section-badge">{officialAlbums.length} 张</span>
            </h3>
            <span className="artist-section-hint">收集满 70% 可解锁一次自选缺失录音</span>
          </div>
          <div className="artist-official-grid">
            {officialAlbums.map((album) => {
              const ownedCount = album.recordingIds.reduce((n, id) => n + (seen.has(id) ? 1 : 0), 0)
              const pct = Math.round((ownedCount / Math.max(1, album.trackCount)) * 100)
              const complete = ownedCount === album.trackCount
              const editorial = getAlbumEditorial(album)
              const body = (
                <>
                  <span className="artist-official-art" aria-hidden="true">
                    <Artwork release={album} thumb />
                  </span>
                  <span className="artist-official-body">
                    <span className="artist-official-top">
                      <strong>{album.title}</strong>
                      {complete ? (
                        <em className="artist-official-tag is-done">
                          <Trophy size={12} aria-hidden="true" /> 已集齐
                        </em>
                      ) : (
                        <em className="artist-official-tag">{album.year}</em>
                      )}
                    </span>
                    <small className="artist-official-headline">{editorial.headline}</small>
                    <span className="artist-official-foot">
                      <span className="artist-mini-bar" aria-hidden="true">
                        <i style={{ width: `${pct}%` }} />
                      </span>
                      <b>
                        {ownedCount}/{album.trackCount} 首
                      </b>
                      {onOpenAlbum && (
                        <span className="artist-official-jump">
                          进入专辑 <ChevronRight size={14} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                  </span>
                </>
              )
              return onOpenAlbum ? (
                <button
                  key={album.albumId}
                  type="button"
                  className={'artist-official-card' + (complete ? ' is-complete' : '')}
                  onClick={() => onOpenAlbum(album.albumId)}
                >
                  {body}
                </button>
              ) : (
                <div
                  key={album.albumId}
                  className={'artist-official-card' + (complete ? ' is-complete' : '')}
                >
                  {body}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="artist-album-section">
        <div className="artist-section-head">
          <h3>
            <Library size={18} aria-hidden="true" />
            收录专辑分组
            {discography.derivedAlbums.length > 0 && (
              <span className="artist-section-badge">{discography.derivedAlbums.length} 组</span>
            )}
          </h3>
          {uncoveredEntries.length > 0 && (
            <span className="artist-section-hint">
              按发行专辑整理，点击展开曲目查看详情或加入心愿单
            </span>
          )}
        </div>

        {!uncoveredEntries.length ? (
          <p className="artist-album-note">该歌手的全部收录录音均已归入上方官方完整专辑。</p>
        ) : status ? (
          status
        ) : (
          <>
            <div className="artist-derived-list">
              {discography.derivedAlbums.map((alb, idx) => (
                <DerivedAlbumCard
                  key={alb.id}
                  album={alb}
                  defaultOpen={idx < 2 || discography.derivedAlbums.length <= 3}
                  seen={seen}
                  wanted={wanted}
                  busy={busy}
                  show={show}
                />
              ))}
            </div>
            {remaining > 0 && (
              <div className="artist-albums-more">
                <button
                  type="button"
                  className="artist-load-more"
                  onClick={() => setLoadedLimit((n) => n + albumBatchSize)}
                >
                  加载更多收录专辑（剩余 {remaining} 轨录音未展开）
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ArtistBioTab({
  profile,
  count,
  total,
  onOpenCategory,
}: {
  profile: ReturnType<typeof getArtistProfile>
  count: number
  total: number
  onOpenCategory?: (facets: CategoryFacets) => void
}) {
  const completionPct = Math.round((count / Math.max(1, total)) * 100)
  const activeRarities = rarities.filter((r) => (profile.tierCounts[r] ?? 0) > 0)
  const maxTierCount = Math.max(1, ...activeRarities.map((r) => profile.tierCounts[r] ?? 0))
  const totalVersions = Math.max(1, profile.studioCount + profile.ostCount + profile.liveCount)

  return (
    <div className="artist-bio-panel" role="tabpanel" aria-label={profile.name + '的歌手介绍'}>
      <article className="artist-bio-card">
        <div className="artist-bio-card-head">
          <h3>
            <BookOpen size={18} aria-hidden="true" />
            音乐人档案
          </h3>
          <span className={'artist-editorial-badge' + (profile.isCurated ? ' is-curated' : '')}>
            <Sparkles size={13} aria-hidden="true" />
            {profile.isCurated ? '精选乐评档案' : '曲库音乐画像'}
          </span>
        </div>
        <p className="artist-bio-text">{profile.editorialBio}</p>
        {profile.styleTags.length > 0 && (
          <div className="artist-bio-tags" aria-label="风格标签">
            {profile.styleTags.map((tag) => {
              const isRegion = tag in REGION_EDITORIAL
              const isGenre = tag in GENRE_EDITORIAL
              if (onOpenCategory && (isRegion || isGenre)) {
                return (
                  <button
                    key={tag}
                    type="button"
                    className="artist-style-tag is-link"
                    onClick={() => onOpenCategory(isRegion ? { region: tag } : { genre: tag })}
                  >
                    #{tag}
                  </button>
                )
              }
              return (
                <span key={tag} className="artist-style-tag">
                  #{tag}
                </span>
              )
            })}
          </div>
        )}
      </article>

      <dl className="artist-bio-metrics" aria-label="歌手生涯概览">
        <div>
          <dt>
            <Calendar size={14} aria-hidden="true" /> 活跃跨度
          </dt>
          <dd>{profile.activeSpan}</dd>
          <small>{profile.origin}</small>
        </div>
        <div>
          <dt>
            <Music2 size={14} aria-hidden="true" /> 馆藏曲目
          </dt>
          <dd>{profile.songCount} 首</dd>
          <small>共 {profile.recordingCount} 条录音版本</small>
        </div>
        <div>
          <dt>
            <Award size={14} aria-hidden="true" /> 收藏完成度
          </dt>
          <dd>{completionPct}%</dd>
          <small>
            已收集 {count} / {total}
          </small>
        </div>
        <div>
          <dt>
            <Sparkles size={14} aria-hidden="true" /> 典藏亮点
          </dt>
          <dd>
            {profile.officialAlbumCount > 0
              ? `${profile.officialAlbumCount} 张完整专`
              : `${profile.highRarityCount} 张 UR+`}
          </dd>
          <small>
            {profile.officialAlbumCount > 0
              ? `高阶 UR+ 录音 ${profile.highRarityCount} 张`
              : profile.primaryGenre || '精选典藏'}
          </small>
        </div>
      </dl>

      <div className="artist-bio-grid">
        <section className="artist-bio-box" aria-label="地区与风格构成">
          <h4>地区与风格构成</h4>
          {profile.regionBreakdown.length > 0 && (
            <div className="artist-breakdown-group">
              <span className="artist-breakdown-label">音乐地区</span>
              <ul>
                {profile.regionBreakdown.slice(0, 4).map((item) => {
                  const accent = getRegionEditorial(item.label).accent
                  const pct = Math.round(item.ratio * 100)
                  const inner = (
                    <>
                      <span className="artist-bar-top">
                        <strong>{item.label}</strong>
                        <b>
                          {item.count} 轨 ({pct}%)
                        </b>
                      </span>
                      <span className="artist-bar-track" aria-hidden="true">
                        <i style={{ width: `${Math.max(4, pct)}%`, background: accent }} />
                      </span>
                    </>
                  )
                  return (
                    <li key={item.label}>
                      {onOpenCategory ? (
                        <button
                          type="button"
                          className="artist-bar-btn"
                          onClick={() => onOpenCategory({ region: item.label })}
                        >
                          {inner}
                        </button>
                      ) : (
                        <div className="artist-bar-row">{inner}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {profile.genreBreakdown.length > 0 && (
            <div className="artist-breakdown-group">
              <span className="artist-breakdown-label">流派风格</span>
              <ul>
                {profile.genreBreakdown.slice(0, 5).map((item) => {
                  const accent = getGenreEditorial(item.label).accent
                  const pct = Math.round(item.ratio * 100)
                  const inner = (
                    <>
                      <span className="artist-bar-top">
                        <strong>{item.label}</strong>
                        <b>
                          {item.count} 轨 ({pct}%)
                        </b>
                      </span>
                      <span className="artist-bar-track" aria-hidden="true">
                        <i style={{ width: `${Math.max(4, pct)}%`, background: accent }} />
                      </span>
                    </>
                  )
                  return (
                    <li key={item.label}>
                      {onOpenCategory ? (
                        <button
                          type="button"
                          className="artist-bar-btn"
                          onClick={() => onOpenCategory({ genre: item.label })}
                        >
                          {inner}
                        </button>
                      ) : (
                        <div className="artist-bar-row">{inner}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </section>

        <section className="artist-bio-box" aria-label="版本与稀有度分布">
          <h4>版本与稀有度分布</h4>
          <div className="artist-breakdown-group">
            <span className="artist-breakdown-label">录音版本构成</span>
            <div className="artist-version-stacked" aria-hidden="true">
              {profile.studioCount > 0 && (
                <i
                  className="is-studio"
                  style={{ width: `${(profile.studioCount / totalVersions) * 100}%` }}
                />
              )}
              {profile.ostCount > 0 && (
                <i
                  className="is-ost"
                  style={{ width: `${(profile.ostCount / totalVersions) * 100}%` }}
                />
              )}
              {profile.liveCount > 0 && (
                <i
                  className="is-live"
                  style={{ width: `${(profile.liveCount / totalVersions) * 100}%` }}
                />
              )}
            </div>
            <div className="artist-version-legend">
              <span>
                <i className="is-studio" /> 录音室版 <b>{profile.studioCount}</b>
              </span>
              {profile.ostCount > 0 && (
                <span>
                  <i className="is-ost" /> 原声配乐 <b>{profile.ostCount}</b>
                </span>
              )}
              <span>
                <i className="is-live" /> 现场版 <b>{profile.liveCount}</b>
              </span>
            </div>
          </div>

          {activeRarities.length > 0 && (
            <div className="artist-breakdown-group">
              <span className="artist-breakdown-label">基准稀有度分布</span>
              <div className="artist-tier-bars">
                {activeRarities.map((tier) => {
                  const num = profile.tierCounts[tier]
                  const width = Math.max(8, Math.round((num / maxTierCount) * 100))
                  return (
                    <div key={tier} className="artist-tier-bar-row">
                      <span
                        className="artist-tier-code"
                        style={{ '--tier-color': colors[tier] } as CSSProperties}
                      >
                        {tier}
                      </span>
                      <span className="artist-bar-track" aria-hidden="true">
                        <i style={{ width: `${width}%`, background: colors[tier] }} />
                      </span>
                      <b>{num}</b>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {profile.highlights.length > 0 && (
        <section className="artist-bio-box artist-bio-highlights" aria-label="聆听与收藏亮点">
          <h4>聆听与收藏亮点</h4>
          <ul>
            {profile.highlights.map((line) => (
              <li key={line}>
                <Sparkles size={14} aria-hidden="true" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function ArtistDetail({
  target,
  onOpenAlbum,
  onOpenCategory,
  onBrowseAll,
  artist,
  catalog,
  searching,
  ...props
}: TrackProps & {
  target: Actions['target']
  onOpenAlbum?: Actions['onOpenAlbum']
  onOpenCategory?: Actions['onOpenCategory']
  onBrowseAll: () => void
  artist: ArtistItem
  catalog: RecordingIndex[]
  searching: boolean
}) {
  const [missing, setMissing] = useState(false)
  const [activeTab, setActiveTab] = useState<ProfileTab>('tracks')
  const { name, count, tracks: allTracks, officialAlbums, avatarAlbum, accent } = artist
  const total = allTracks.length
  const left = total - count
  const goals = [...new Set([1, Math.ceil(total / 2), total])]
  const onlyMissing = missing && left > 0
  const tracks = onlyMissing ? allTracks.filter((r) => !props.seen.has(r.recordingId)) : allTracks
  const collected = () => tracks.filter((r) => props.seen.has(r.recordingId))

  const profile = useMemo(
    () => getArtistProfile(name, allTracks, officialAlbums),
    [name, allTracks, officialAlbums],
  )

  return (
    <section
      className="artist-profile"
      aria-label={name + '的录音'}
      style={{ '--artist-accent': accent, '--hue': hashId(name) % 360 } as CSSProperties}
    >
      <div className="artist-feature artist-hero">
        <div className="artist-hero-top">
          <button type="button" className="artist-back-btn" onClick={onBrowseAll}>
            <ArrowLeft size={15} aria-hidden="true" />
            返回全部歌手
          </button>
          <div className="artist-hero-top-right">
            {profile.isCurated && (
              <span className="artist-curated-chip">
                <Sparkles size={12} aria-hidden="true" /> 精选乐评
              </span>
            )}
            <span className="artist-era-chip">{profile.activeSpan}</span>
          </div>
        </div>

        <div className="artist-heading">
          <div className="artist-hero-identity">
            <span className="artist-hero-avatar" aria-hidden="true">
              {avatarAlbum ? (
                <Artwork release={avatarAlbum} compact thumb eager />
              ) : (
                Array.from(name)[0]
              )}
            </span>
            <div className="artist-hero-copy">
              <h2>{name}</h2>
              <div className="artist-hero-badges">
                {profile.primaryRegion &&
                  (onOpenCategory ? (
                    <button
                      type="button"
                      className="artist-meta-pill is-link"
                      onClick={() => onOpenCategory({ region: profile.primaryRegion })}
                    >
                      <Globe size={12} aria-hidden="true" />
                      {profile.primaryRegion}
                    </button>
                  ) : (
                    <span className="artist-meta-pill">
                      <Globe size={12} aria-hidden="true" />
                      {profile.primaryRegion}
                    </span>
                  ))}
                {profile.primaryGenre &&
                  (onOpenCategory ? (
                    <button
                      type="button"
                      className="artist-meta-pill is-link"
                      onClick={() => onOpenCategory({ genre: profile.primaryGenre })}
                    >
                      <Music2 size={12} aria-hidden="true" />
                      {profile.primaryGenre}
                    </button>
                  ) : (
                    <span className="artist-meta-pill">
                      <Music2 size={12} aria-hidden="true" />
                      {profile.primaryGenre}
                    </span>
                  ))}
                {officialAlbums.length > 0 && (
                  <button
                    type="button"
                    className="artist-meta-pill is-album"
                    onClick={() => setActiveTab('albums')}
                  >
                    <Disc3 size={12} aria-hidden="true" />
                    {officialAlbums.length} 张官方完整专辑
                  </button>
                )}
              </div>
              <p className="artist-hero-count">
                已收集 {count} / {total}
                <span className="artist-count-unit"> 张录音</span>
                {profile.songCount > 0 && (
                  <span className="artist-song-sub"> · {profile.songCount} 首独立曲目</span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="cta"
            disabled={!count || !left || props.busy}
            onClick={() => target({ kind: 'artist', artist: name })}
          >
            {!count ? (
              <>
                <LockKeyhole size={16} />
                歌手专题
              </>
            ) : !left ? (
              <>
                <Trophy size={16} />
                已集齐
              </>
            ) : (
              <>
                <Disc3 size={17} />
                开启歌手专题 · {Math.min(packSizes.theme, left)} 张
              </>
            )}
          </button>
        </div>

        {profile.shortBio && (
          <div className="artist-hero-bio">
            <p>{profile.shortBio}</p>
            {activeTab !== 'bio' && (
              <button
                type="button"
                className="artist-bio-more"
                onClick={() => setActiveTab('bio')}
              >
                完整介绍 <ChevronRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <progress className="artist-progress" aria-label={name + '收集进度'} value={count} max={total || 1} />
        <ol className="artist-goals" aria-label="收集任务">
          {goals.map((goal) => {
            const done = count >= goal
            return (
              <li key={goal} data-done={done}>
                <CircleCheck size={16} aria-label={done ? '已完成' : '未完成'} />
                {goal === total ? '集齐' : goal === 1 ? '首张' : '半程'}
                <b>{goal} 张</b>
              </li>
            )
          })}
        </ol>
        {left > 0 && (
          <p className="artist-hero-hint">
            {count ? '免费收集缺少的录音，不消耗卡包。' : '收集首张解锁专题，也可点星标加入心愿单。'}
          </p>
        )}
      </div>

      <div className="artist-profile-tabs" role="tablist" aria-label="歌手详情栏目">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tracks'}
          onClick={() => setActiveTab('tracks')}
        >
          <Music2 size={15} aria-hidden="true" />
          <span>单曲</span>
          <b>{total}</b>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'albums'}
          onClick={() => setActiveTab('albums')}
        >
          <Disc3 size={15} aria-hidden="true" />
          <span>专辑</span>
          {officialAlbums.length > 0 && <b>{officialAlbums.length} 专</b>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bio'}
          onClick={() => setActiveTab('bio')}
        >
          <BookOpen size={15} aria-hidden="true" />
          <span>歌手介绍</span>
        </button>
      </div>

      {activeTab === 'tracks' ? (
        <div role="tabpanel" aria-label={name + '的单曲'}>
          <div className="tracks-title artist-switch">
            <h3>录音清单</h3>
            {left > 0 && (
              <div role="group" aria-label="按收藏状态筛选曲目">
                <button type="button" aria-pressed={!onlyMissing} onClick={() => setMissing(false)}>
                  全部
                </button>
                <button type="button" aria-pressed={onlyMissing} onClick={() => setMissing(true)}>
                  未收集 {left}
                </button>
              </div>
            )}
          </div>
          <LibraryMusic
            scope="歌手"
            count={onlyMissing ? 0 : count}
            selectionKey={JSON.stringify([name, onlyMissing])}
            disabled={props.busy || searching}
            getItems={() => collected().map(({ recordingId }) => ({ recordingId }))}
            getTracks={() => {
              // 搜索列按全库位置排列，不能用歌手清单或当前分页的下标。
              const { positionById } = getCatalogMeta(catalog)
              return collected().map((entry) =>
                recordingTrack(entry, positionById.get(entry.recordingId)!, props.seen.get(entry.recordingId)!),
              )
            }}
          />
          <Tracks key={onlyMissing ? 'missing' : 'all'} {...props} tracks={tracks} />
        </div>
      ) : activeTab === 'albums' ? (
        <ArtistAlbumsTab
          name={name}
          tracks={allTracks}
          officialAlbums={officialAlbums}
          seen={props.seen}
          wanted={props.wanted}
          busy={props.busy}
          show={props.show}
          onOpenAlbum={onOpenAlbum}
        />
      ) : (
        <ArtistBioTab
          profile={profile}
          count={count}
          total={total}
          onOpenCategory={onOpenCategory}
        />
      )}
    </section>
  )
}

function ArtistIndex({
  catalog,
  albums,
  target,
  onOpenAlbum,
  onOpenCategory,
  initialArtist,
  artistJumpSeq,
  ...props
}: Omit<TrackProps, 'tracks'> & {
  catalog: RecordingIndex[]
  albums: readonly Album[]
  target: Actions['target']
  onOpenAlbum?: Actions['onOpenAlbum']
  onOpenCategory?: Actions['onOpenCategory']
  initialArtist?: string
  artistJumpSeq?: number
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(0)
  const [regionFilter, setRegionFilter] = useState('')
  const [genreFilter, setGenreFilter] = useState('')
  const [selected, setSelected] = useState(initialArtist ?? '')
  const [browsingGrid, setBrowsingGrid] = useState(false)
  const rosterRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  useSearchShortcut(searchInput, true)
  const deferredQuery = useDeferredValue(query)

  const groups = useMemo(() => groupArtists(catalog, props.seen, albums), [catalog, props.seen, albums])
  const term = deferredQuery.normalize('NFKC').trim().toLowerCase()

  const { startedCount, completedCount, catalogRegions, catalogGenres } = useMemo(() => {
    let started = 0
    let completed = 0
    const rBase = new Map<string, number>()
    const gBase = new Map<string, number>()
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i]
      if (g.count > 0) started++
      if (g.status === 3) completed++
      for (let r = 0; r < g.meta.regions.length; r++) {
        rBase.set(g.meta.regions[r], (rBase.get(g.meta.regions[r]) ?? 0) + 1)
      }
      for (let k = 0; k < g.meta.genres.length; k++) {
        gBase.set(g.meta.genres[k], (gBase.get(g.meta.genres[k]) ?? 0) + 1)
      }
    }
    const sortKeys = (map: Map<string, number>) =>
      [...map.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
        .map(([key]) => key)
    return {
      startedCount: started,
      completedCount: completed,
      catalogRegions: sortKeys(rBase),
      catalogGenres: sortKeys(gBase),
    }
  }, [groups])

  // 保持地区与流派胶囊固定顺序（按全库覆盖歌手数倒序），动态刷新当前筛选下的实时计数，避免筛选时排版跳动。
  const { regionOptions, genreOptions } = useMemo(() => {
    const regionCounts = new Map<string, number>()
    const genreCounts = new Map<string, number>()
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i]
      if (filter && g.status !== filter) continue
      if (term && !g.normalized.includes(term)) continue
      const matchRegion = !regionFilter || g.meta.regions.includes(regionFilter)
      const matchGenre = !genreFilter || g.meta.genres.includes(genreFilter)
      if (matchGenre) {
        const regions = g.meta.regions
        for (let r = 0; r < regions.length; r++) {
          regionCounts.set(regions[r], (regionCounts.get(regions[r]) ?? 0) + 1)
        }
      }
      if (matchRegion) {
        const genres = g.meta.genres
        for (let k = 0; k < genres.length; k++) {
          genreCounts.set(genres[k], (genreCounts.get(genres[k]) ?? 0) + 1)
        }
      }
    }
    return {
      regionOptions: catalogRegions.map((region) => [region, regionCounts.get(region) ?? 0] as const),
      genreOptions: catalogGenres.map((genre) => [genre, genreCounts.get(genre) ?? 0] as const),
    }
  }, [groups, filter, term, regionFilter, genreFilter, catalogRegions, catalogGenres])

  const matches = useMemo(
    () =>
      groups.filter(
        (g) =>
          (!filter || g.status === filter) &&
          (!regionFilter || g.meta.regions.includes(regionFilter)) &&
          (!genreFilter || g.meta.genres.includes(genreFilter)) &&
          g.normalized.includes(term),
      ),
    [groups, filter, regionFilter, genreFilter, term],
  )

  useEffect(() => {
    if (!initialArtist) return
    setQuery('')
    setFilter(0)
    setRegionFilter('')
    setGenreFilter('')
    setBrowsingGrid(false)
    setSelected(initialArtist)
  }, [initialArtist, artistJumpSeq])

  useEffect(() => {
    if (rosterRef.current) {
      rosterRef.current.scrollTop = 0
      rosterRef.current.scrollLeft = 0
    }
  }, [term, filter, regionFilter, genreFilter])

  const current = matches.find((g) => g.name === selected) ?? matches[0]
  const hasActiveFilter = filter !== 0 || !!regionFilter || !!genreFilter

  function clearSearch() {
    setQuery('')
    searchInput.current?.focus()
  }

  function resetAllFilters() {
    setFilter(0)
    setRegionFilter('')
    setGenreFilter('')
    clearSearch()
  }

  function handleSelectArtist(name: string) {
    setSelected(name)
    if (browsingGrid) {
      setBrowsingGrid(false)
      window.requestAnimationFrame?.(() => {
        profileRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
      })
    }
  }

  useEffect(() => {
    if (!initialArtist || !current || current.name !== initialArtist) return
    rosterRef.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [initialArtist, artistJumpSeq, current?.name])

  return (
    <div className="artists-shell">
      <div className="artists-page-head">
        <h1>
          歌手图鉴
          <span>
            <Mic2 size={15} aria-hidden="true" />
            共 <b>{groups.length}</b> 组音乐人
          </span>
        </h1>
        <div className="artists-page-stats">
          <span>
            已解锁 <b>{startedCount}</b>
          </span>
          <span>
            已集齐 <b>{completedCount}</b>
          </span>
        </div>
      </div>

      <div className="artist-toolbar">
        <div className="artist-toolbar-main">
          <div className="search-input artist-search">
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              placeholder="搜索歌手或组合"
              aria-label="搜索歌手或组合"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.blur()
              }}
            />
            {query && (
              <button type="button" onClick={clearSearch} aria-label="清空歌手搜索">
                <X size={16} />
              </button>
            )}
          </div>

          <div className="artist-filters">
            <CosmicSelect
              ariaLabel="按歌手进度筛选"
              icon={<Disc3 size={16} />}
              value={String(filter)}
              options={filters.map((label, i) => ({ value: String(i), label }))}
              onChange={(v) => setFilter(+v)}
            />
            <span className="artist-match-count" role="status">
              {matches.length} / {groups.length} 组
            </span>
            {(hasActiveFilter || !!query) && (
              <button
                type="button"
                className="artist-reset-pill"
                onClick={resetAllFilters}
              >
                <RotateCcw size={13} aria-hidden="true" />
                重置
              </button>
            )}
            <button
              type="button"
              className="artist-view-toggle"
              aria-pressed={browsingGrid}
              onClick={() => setBrowsingGrid((v) => !v)}
            >
              {browsingGrid ? (
                <>
                  <Mic2 size={15} aria-hidden="true" />
                  <span>歌手主页</span>
                </>
              ) : (
                <>
                  <LayoutGrid size={15} aria-hidden="true" />
                  <span>全部歌手墙</span>
                </>
              )}
            </button>
          </div>
        </div>

        {(regionOptions.length > 0 || genreOptions.length > 0) && (
          <div className="artist-facet-rails">
            {regionOptions.length > 0 && (
              <div className="artist-pill-group" role="group" aria-label="按地区筛选歌手">
                <span className="artist-pill-caption">
                  <Globe size={13} aria-hidden="true" /> 地区
                </span>
                <div className="artist-pill-rail">
                  <button
                    type="button"
                    className="artist-facet-pill"
                    aria-pressed={!regionFilter}
                    onClick={() => setRegionFilter('')}
                  >
                    全部地区
                  </button>
                  {regionOptions.map(([region, count]) => (
                    <button
                      key={region}
                      type="button"
                      className="artist-facet-pill"
                      style={{ '--pill-accent': getRegionEditorial(region).accent } as CSSProperties}
                      aria-pressed={regionFilter === region}
                      disabled={count === 0 && regionFilter !== region}
                      onClick={() => setRegionFilter((prev) => (prev === region ? '' : region))}
                    >
                      <span>{region}</span>
                      <b>{count}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {genreOptions.length > 0 && (
              <div className="artist-pill-group" role="group" aria-label="按风格筛选歌手">
                <span className="artist-pill-caption">
                  <Music2 size={13} aria-hidden="true" /> 风格
                </span>
                <div className="artist-pill-rail">
                  <button
                    type="button"
                    className="artist-facet-pill"
                    aria-pressed={!genreFilter}
                    onClick={() => setGenreFilter('')}
                  >
                    全部风格
                  </button>
                  {genreOptions.map(([genre, count]) => (
                    <button
                      key={genre}
                      type="button"
                      className="artist-facet-pill"
                      style={{ '--pill-accent': getGenreEditorial(genre).accent } as CSSProperties}
                      aria-pressed={genreFilter === genre}
                      disabled={count === 0 && genreFilter !== genre}
                      onClick={() => setGenreFilter((prev) => (prev === genre ? '' : genre))}
                    >
                      <span>{genre}</span>
                      <b>{count}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className={'artist-index' + (browsingGrid ? ' is-wall' : '')}>
        <aside className="artist-roster-aside">
          <div ref={rosterRef} className="artist-roster" role="group" aria-label="歌手目录">
            {matches.map((g) => {
              const pct = Math.round((g.count / Math.max(1, g.tracks.length)) * 100)
              const complete = g.count === g.tracks.length
              return (
                <button
                  key={g.name}
                  type="button"
                  className="artist-card-item"
                  data-status={complete ? 'done' : g.count > 0 ? 'active' : 'new'}
                  aria-pressed={current?.name === g.name}
                  style={{ '--artist-accent': g.accent, '--hue': hashId(g.name) % 360 } as CSSProperties}
                  onClick={() => handleSelectArtist(g.name)}
                >
                  <span className="artist-monogram" aria-hidden="true">
                    {g.avatarAlbum ? (
                      <Artwork release={g.avatarAlbum} compact thumb />
                    ) : (
                      Array.from(g.name)[0]
                    )}
                  </span>
                  {/* 第 2 枚 span 严格只含歌手名，兼容既有目录定位逻辑 */}
                  <span className="artist-card-name">{g.name}</span>
                  {(g.meta.primaryRegion || g.meta.primaryGenre || g.officialAlbums.length > 0) && (
                    <div className="artist-card-tags">
                      {g.meta.primaryRegion && <i>{g.meta.primaryRegion}</i>}
                      {g.meta.primaryGenre && <i>{g.meta.primaryGenre}</i>}
                      {g.officialAlbums.length > 0 && (
                        <em className="artist-card-album-dot">{g.officialAlbums.length} 专</em>
                      )}
                    </div>
                  )}
                  <div className="artist-card-foot">
                    <div className="artist-card-bar" aria-hidden="true">
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <div className="artist-card-stat">
                      {complete && <Trophy size={13} aria-label="已集齐" />}
                      <b>
                        {g.count}/{g.tracks.length}
                      </b>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </aside>

        {!browsingGrid && (
          <div ref={profileRef} className="artist-profile-wrap">
            {current ? (
              <ArtistDetail
                {...props}
                key={current.name}
                artist={current}
                catalog={catalog}
                searching={query !== deferredQuery}
                tracks={current.tracks}
                target={target}
                onOpenAlbum={onOpenAlbum}
                onOpenCategory={onOpenCategory}
                onBrowseAll={() => setBrowsingGrid(true)}
              />
            ) : (
              <div className="artist-empty">
                <Search size={28} />
                <p>没有符合条件的歌手</p>
                {term && hasActiveFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFilter(0)
                      setRegionFilter('')
                      setGenreFilter('')
                    }}
                  >
                    在全部歌手中搜索
                  </button>
                ) : (
                  <button type="button" onClick={resetAllFilters}>
                    查看全部歌手
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {browsingGrid && !matches.length && (
          <div className="artist-empty artist-wall-empty">
            <Search size={28} />
            <p>没有符合条件的歌手</p>
            {term && hasActiveFilter ? (
              <button
                type="button"
                onClick={() => {
                  setFilter(0)
                  setRegionFilter('')
                  setGenreFilter('')
                }}
              >
                在全部歌手中搜索
              </button>
            ) : (
              <button type="button" onClick={resetAllFilters}>
                查看全部歌手
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function Artists({
  mode,
  show,
  target,
  browseArtists,
  initialArtist,
  artistJumpSeq,
  onOpenAlbum,
  onOpenCategory,
}: Actions & {
  mode: 'artists' | 'wishes'
  browseArtists?: () => void
  initialArtist?: string
  artistJumpSeq?: number
}) {
  const catalog = useSession(recordingIndex)
  const albums = useSession((s) => s.albums)
  const owned = useSession((s) => s.owned)
  const busy = useSession((s) => s.busy)
  const wishes = useSession((s) => s.wishes)
  const seen = useMemo(() => new Map(owned?.map((item) => [item.recordingId, item])), [owned])
  const wanted = useMemo(() => new Set(wishes.map((item) => item.recordingId)), [wishes])
  const props = { show, seen, wanted, busy }
  const wishTracks = useMemo(() => {
    if (mode !== 'wishes') return []
    const { byId } = getCatalogMeta(catalog)
    return [...wishes]
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((item) => byId.get(item.recordingId))
      .filter((r): r is RecordingIndex => !!r && !seen.has(r.recordingId))
  }, [mode, catalog, wishes, seen])

  if (mode === 'artists') {
    return (
      <ArtistIndex
        {...props}
        catalog={catalog}
        albums={albums}
        target={target}
        onOpenAlbum={onOpenAlbum}
        onOpenCategory={onOpenCategory}
        initialArtist={initialArtist}
        artistJumpSeq={artistJumpSeq}
      />
    )
  }

  if (!wishTracks.length) {
    return (
      <section className="wish-list artist-empty" aria-label="我的心愿单">
        <Star size={32} />
        <strong>心愿单还是空的</strong>
        <p>在歌手图鉴或录音详情中点星标，加入想收集的版本。</p>
        {browseArtists && (
          <button type="button" disabled={busy} onClick={browseArtists}>
            去歌手图鉴
          </button>
        )}
      </section>
    )
  }

  const tracks = wishTracks
  return (
    <section className="wish-list" aria-label="我的心愿单">
      <div className="artist-feature artist-wishes">
        <div className="artist-heading">
          <div>
            <h2>心愿单 · {tracks.length} 张</h2>
            <p>免费收集，获得后自动移出。</p>
          </div>
          <button
            type="button"
            className="cta"
            disabled={busy}
            onClick={() => target({ kind: 'wishes' })}
          >
            <Star size={17} />
            开启心愿专题 · {Math.min(packSizes.theme, tracks.length)} 张
          </button>
        </div>
      </div>
      <Tracks {...props} tracks={tracks} wishes />
    </section>
  )
}
