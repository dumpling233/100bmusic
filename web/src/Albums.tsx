import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Award,
  Check,
  ChevronRight,
  CircleCheck,
  Disc3,
  Gift,
  ListMusic,
  LockKeyhole,
  PackageOpen,
  Sparkles,
} from 'lucide-react'
import { AlbumArt } from './AlbumArt'
import { AlbumPreview } from './AlbumPreview'
import { Card } from './Card'
import { CosmicSelect } from './CosmicSelect'
import { captureDetailOrigin } from './DetailOverlay'
import { Modal } from './Modal'
import { getCatalogMeta } from './catalogIndex'
import { redeemAlbum, type Recording, type Theme } from './library'
import type { AlbumProgress } from './progress'
import { useRecordings } from './RecordingData'
import { recordingIndex, useSession } from './session'
import { chime } from './sound'
import { hashId, packs } from './themes'

type AlbumProps = {
  progress: AlbumProgress[]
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
  close: () => void
}) {
  const { album, missing, canChoose } = goal
  const { albums, sound } = useSession()
  const catalog = useSession(recordingIndex)
  const [selection, setSelection] = useState(missing[0])
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const current = tracks.find((r) => r.recordingId === selection)!
  const valid = canChoose && missing.includes(selection)
  async function claim() {
    if (saving || success || !valid) return
    setSaving(true)
    setError('')
    try {
      await redeemAlbum(albums, album.albumId, selection, catalog)
      setSuccess(true)
      if (sound) chime('open')
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : '保存失败，请检查存储空间后重试。')
    } finally {
      setSaving(false)
    }
  }
  return (
    <Modal
      title="专辑自选"
      close={() => {
        if (!saving) close()
      }}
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
              <button className="cta" onClick={close}>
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
              <button className="defer" disabled={saving} onClick={close}>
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
  show,
  explore,
}: Pick<AlbumProps, 'show' | 'explore'> & { goal: AlbumProgress }) {
  const { album, count, threshold, missing, complete, canChoose, reward } = goal
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const catalog = useSession(recordingIndex)
  const meta = getCatalogMeta(catalog)
  const albumEntries = useMemo(
    () => album.recordingIds.map((id) => meta.byId.get(id)!),
    [album.recordingIds, meta],
  )
  const { records: tracks, status: loading } = useRecordings(albumEntries)
  if (loading) return loading
  const missingIds = new Set(missing)
  const claimed =
    reward?.claimedRecordingId && tracks.find((r) => r.recordingId === reward.claimedRecordingId)
  const pack = packs
    .slice(1)
    .find((p) =>
      tracks.some((t) => missingIds.has(t.recordingId) && t.themes.some((theme) => theme === p.id)),
    )
  const status = complete
    ? '整张专辑已集齐'
    : canChoose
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
              <span>·</span>
              {album.trackCount} 首
            </p>
            <AlbumPreview album={album} tracks={tracks} />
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
          <div className="album-reward" aria-live="polite">
            {complete ? <Award /> : reward?.claimedRecordingId ? <CircleCheck /> : <Gift />}
            <div>
              <strong>{status}</strong>
              <p>
                {claimed
                  ? '已选择《' + claimed.title + '》'
                  : complete
                    ? '本专辑的所有指定录音均已收藏'
                    : canChoose
                      ? '每张专辑仅限一次，可以留到以后使用'
                      : '收集满 70%（' + threshold + '/' + album.trackCount + '）解锁一次自选'}
              </p>
            </div>
          </div>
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
      </section>
      <section className="track-panel" aria-label="专辑曲目">
        <div className="tracks-title">
          <h2>专辑曲目</h2>
          <div role="group" aria-label="曲目筛选">
            <button aria-pressed={!onlyMissing} onClick={() => setOnlyMissing(false)}>
              全部
            </button>
            <button aria-pressed={onlyMissing} onClick={() => setOnlyMissing(true)}>
              未收集 {missing.length}
            </button>
          </div>
        </div>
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
        {onlyMissing && complete && (
          <p className="track-empty">
            <Award />
            已集齐全部 {album.trackCount} 首
          </p>
        )}
      </section>
      {choosing && <ChooseCard goal={goal} tracks={tracks} close={() => setChoosing(false)} />}
    </div>
  )
}

export function Albums({ progress, selected, select, show, explore }: AlbumProps) {
  const active = progress.find((p) => p.album.albumId === selected) ?? progress[0]
  const currentTab = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    currentTab.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [active?.album.albumId])
  if (!active)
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
            已集齐 {progress.filter((p) => p.complete).length} / {progress.length}
          </span>
        </h1>
        <div className="album-picker">
          <div className="album-switch" role="group" aria-label="切换专辑">
            {progress.map((p) => (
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
              icon={<ListMusic size={17} />}
              triggerLabel="专辑目录"
              value={active.album.albumId}
              options={progress.map(({ album, count, complete, canChoose }) => ({
                value: album.albumId,
                label: album.title,
                meta: `${album.artist} · ${count}/${album.trackCount}`,
                badge: complete ? '已集齐' : canChoose ? '可自选' : undefined,
              }))}
              onChange={(v) => select(v)}
            />
          )}
        </div>
      </div>
      <AlbumView key={active.album.albumId} goal={active} show={show} explore={explore} />
    </main>
  )
}
