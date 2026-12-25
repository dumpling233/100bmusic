import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Award,
  Check,
  ChevronRight,
  CircleCheck,
  Disc3,
  Gift,
  LockKeyhole,
  PackageOpen,
  Search,
  Sparkles,
} from 'lucide-react'
import { AlbumArt } from './AlbumArt'
import { AlbumPreview } from './AlbumPreview'
import { Card } from './Card'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { LibraryMusic } from './LibraryMusic'
import { Modal } from './Modal'
import { getCatalogMeta } from './catalogIndex'
import { redeemAlbum, type Owned, type Recording, type Theme } from './library'
import type { AlbumProgress } from './progress'
import { useRecordings } from './RecordingData'
import { dismissNotificationByKey, notify } from './notifications'
import { recordingIndex, update, useSession } from './session'
import { chime } from './sound'
import { hashId, packs } from './themes'
import { recordingTrack } from './tracks'

type AlbumProps = {
  progress: AlbumProgress[]
  owned?: ReadonlyMap<string, Owned>
  selected: string
  select: (id: string) => void
  show: (record: Recording) => void
  explore: (theme: Theme) => void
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
    <Modal
      title="专辑自选"
      close={finish}
    >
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
  choosing,
  setChoosing,
}: Pick<AlbumProps, 'owned' | 'show' | 'explore'> & {
  goal: AlbumProgress
  choosing: boolean
  setChoosing: (open: boolean, redeemed?: boolean) => void
}) {
  const { album, count, threshold, missing, complete, canChoose, reward } = goal
  const [filterMissing, setOnlyMissing] = useState(false)
  const onlyMissing = filterMissing && !complete
  const catalog = useSession(recordingIndex)
  const meta = getCatalogMeta(catalog)
  const albumEntries = useMemo(
    () => album.recordingIds.map((id) => meta.byId.get(id)!),
    [album.recordingIds, meta],
  )
  const { records: tracks, status: loading } = useRecordings(albumEntries)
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
  return (
    <div className={'album-content tone-' + (hashId(album.albumId) % 3)}>
      <section className="album-summary" aria-label={album.title + '收藏进度'}>
        <div className="album-hero">
          <AlbumArt album={album} />
          <div className="album-title">
            <h2>{album.title}</h2>
            <p>
              {album.artist}
              <span>·</span>
              {album.year}
            </p>
            {!loading && <AlbumPreview album={album} tracks={tracks} />}
          </div>
        </div>
        <div className="album-stats">
          <div className="completion">
            <span>
              {complete ? <Award size={17} /> : <Disc3 size={17} />} {complete ? '已集齐' : '收集进度'}
            </span>
            <span>
              <b>{count}</b> / {album.trackCount}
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
            <div className="album-reward" aria-live="polite">
              {reward?.claimedRecordingId ? <CircleCheck /> : <Gift />}
              <div>
                <strong>{status}</strong>
                {claimed && <p>已选择《{claimed.title}》</p>}
                {!reward?.claimedRecordingId && (
                  <p>{canChoose ? '每张专辑仅限一次，可稍后再选' : '集满 70%（' + threshold + '/' + album.trackCount + '）解锁'}</p>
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
      <section className="track-panel" aria-label="专辑曲目">
        <div className="tracks-title">
          <h2>专辑曲目</h2>
          {!complete && (
            <div role="group" aria-label="曲目筛选">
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
            getTracks={() => collected.map((record) =>
              recordingTrack(record, meta.positionById.get(record.recordingId)!, owned.get(record.recordingId)!),
            )}
          />
        )}
        {hasAlternateVersion && (
          <p className="version-note">仅计入下列录音版本，同一首歌的其他版本单独收藏。</p>
        )}
        <ol>
          {tracks.map((r, i) => {
            const id = r.recordingId
            const has = !missingIds.has(id)
            if (onlyMissing && has) return null
            return (
              <li key={id}>
                <button
                  className={'track-row' + (has ? ' has' : '')}
                  onClick={(e) => {
                    captureDetailOrigin(e.currentTarget)
                    show(r)
                  }}
                >
                  <span className="track-index">{String(i + 1).padStart(2, '0')}</span>
                  <span className="track-name">{r.title}</span>
                  <span className="track-version">{r.version}</span>
                  <span className="track-state">
                    {has ? <CircleCheck size={15} /> : <LockKeyhole size={14} />}
                    {reward?.claimedRecordingId === id ? '自选获得' : has ? '已收集' : '未收集'}
                  </span>
                  <ChevronRight size={16} />
                </button>
              </li>
            )
          })}
        </ol>
      </section>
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

type AlbumFilter = 'all' | 'choose' | 'active' | 'done'

export function Albums({ progress, owned, selected, select, show, explore }: AlbumProps) {
  const [albumFilter, setAlbumFilter] = useState<AlbumFilter>('all')
  const [choosingId, setChoosingId] = useState<string>()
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
  const filtered = useMemo(() => {
    if (albumFilter === 'choose') return progress.filter((p) => p.canChoose)
    if (albumFilter === 'active') return progress.filter((p) => p.count > 0 && !p.complete)
    if (albumFilter === 'done') return progress.filter((p) => p.complete)
    return progress
  }, [progress, albumFilter])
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
  }, [directoryValue, albumFilter])

  function toggleChoice(open: boolean, redeemed = false) {
    // 本地事务完成后，存档订阅可能尚未推送最新进度。
    const leavesFilter = redeemed && (albumFilter === 'choose' ||
      (albumFilter === 'active' && active?.canChoose && active.missing.length === 1))
    if (!open && choosingId && (leavesFilter || !filtered.some((p) => p.album.albumId === choosingId))) {
      setAlbumFilter('all')
      select(choosingId)
    }
    setChoosingId(open ? directoryValue : undefined)
  }

  function switchFilter(next: AlbumFilter) {
    setAlbumFilter(next)
    if (next === 'all') return
    const nextList =
      next === 'choose'
        ? progress.filter((p) => p.canChoose)
        : next === 'active'
          ? progress.filter((p) => p.count > 0 && !p.complete)
          : progress.filter((p) => p.complete)
    if (nextList.length && !nextList.some((p) => p.album.albumId === selected)) {
      select(nextList[0].album.albumId)
    }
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
        <h1>
          专辑图鉴
          <span>
            <Award size={18} />
            已集齐 {counts.done} / {progress.length}
          </span>
        </h1>
        <div className="album-picker">
          <div className="album-switch" role="group" aria-label="切换专辑">
            {filtered.map((p) => (
              <button
                key={p.album.albumId}
                ref={p === active ? currentTab : undefined}
                aria-pressed={p === active}
                title={p.album.title + ' · ' + p.album.artist}
                onClick={() => select(p.album.albumId)}
              >
                {p.complete ? <Award size={17} /> : p.canChoose ? <Gift size={17} /> : <Disc3 size={17} />}
                <span>{p.album.title}</span>
                <small>
                  {p.count}/{p.album.trackCount}
                </small>
              </button>
            ))}
          </div>
          {progress.length > 2 && (
            <CosmicSelect
              ariaLabel="专辑目录"
              variant="directory"
              menuAlign="right"
              icon={<Search size={17} />}
              triggerLabel="专辑目录"
              value={directoryValue}
              options={progress.map(({ album, count, complete, canChoose }) => ({
                value: album.albumId,
                label: album.title,
                meta: `${album.artist} · ${count}/${album.trackCount}`,
                badge: complete ? '已集齐' : canChoose ? '可自选' : undefined,
              }))}
              onChange={(v) => {
                if (albumFilter !== 'all' && !filtered.some((p) => p.album.albumId === v)) {
                  setAlbumFilter('all')
                }
                select(v)
              }}
            />
          )}
        </div>
      </div>
      {progress.length > 1 && (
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
      )}
      {active ? (
        <>
          <AlbumView
            key={active.album.albumId}
            goal={active}
            owned={owned}
            show={show}
            explore={explore}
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
        </>
      ) : (
        <div className="album-filter-empty" role="status">
          <Disc3 size={30} />
          <p>当前筛选下还没有专辑</p>
          <button type="button" className="secondary" onClick={() => switchFilter('all')}>
            查看全部专辑
          </button>
        </div>
      )}
    </main>
  )
}
