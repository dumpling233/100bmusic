import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, Download, FileCheck2, FileUp, HardDrive, Merge, Replace, X } from 'lucide-react'
import { Modal } from './Modal'
import { parseBackupFile, serializeBackup } from './backup'
import { level } from './game'
import { loadProfile, restoreBackup, type RestoreMode } from './library'
import type { Snapshot } from './profile'
import { dismissNotificationByKey, notify } from './notifications'
import { recordingIndex, update, useSession } from './session'

type Preview = ReturnType<typeof parseBackupFile> & { json: string; name: string }

function download(snapshot: Snapshot, previous = false) {
  const url = URL.createObjectURL(new Blob([serializeBackup(snapshot)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  const date = new Date().toISOString().slice(0, 19).replaceAll(':', '-')
  link.download = '100b-music-' + (previous ? 'before-import-' : '') + date + '.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

function Totals({ data }: { data: Pick<Snapshot, 'owned' | 'melodies' | 'game' | 'wishes'> }) {
  return (
    <dl className="save-totals">
      {[
        ['录音', data.owned.length],
        ['旋律', data.melodies.length],
        ['心愿', data.wishes.length],
        ['开包', data.game.opened],
      ].map(([label, count]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{count}</dd>
        </div>
      ))}
    </dl>
  )
}

export function SaveManager() {
  const catalog = useSession(recordingIndex)
  const directory = useSession((s) => s.directory)
  const albums = useSession((s) => s.albums)
  const game = useSession((s) => s.game)
  const owned = useSession((s) => s.owned)
  const wishes = useSession((s) => s.wishes)
  const melodies = useSession((s) => s.melodies)
  const playlists = useSession((s) => s.playlists)
  const busy = useSession((s) => s.busy)
  const catalogSource = useSession((s) => s.catalogSource)
  const picker = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<Preview>()
  const [previous, setPrevious] = useState<Snapshot>()
  const [confirm, setConfirm] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const mergeDiff = useMemo(() => {
    if (!preview) return null
    const localOwned = new Set(owned?.map((o) => o.recordingId))
    const localSeeds = new Set(melodies.map((m) => m.seed))
    const localPlaylists = new Set(playlists.map((p) => p.id))
    let records = 0
    for (const item of preview.snapshot.owned) {
      if (!localOwned.has(item.recordingId)) records++
    }
    let tunes = 0
    for (const item of preview.snapshot.melodies) {
      if (!localSeeds.has(item.seed)) tunes++
    }
    let lists = 0
    for (const item of preview.snapshot.playlists) {
      if (!localPlaylists.has(item.id)) lists++
    }
    return { records, tunes, lists }
  }, [preview, owned, melodies, playlists])

  async function run(action: () => Promise<void>) {
    if (useSession.getState().busy) return
    update({ busy: true })
    setError('')
    setNotice('')
    dismissNotificationByKey('save-error')
    try {
      await action()
    } catch (e) {
      const message =
        e instanceof Error && e.name === 'Error' ? e.message : '存档操作失败，请检查文件或浏览器存储空间。'
      setError(message)
      notify({ kind: 'error', title: message, dedupeKey: 'save-error' })
    } finally {
      update({ busy: false })
    }
  }

  function exportLocal() {
    void run(async () => {
      download(await loadProfile())
      setNotice('已生成 JSON 备份，请在浏览器下载列表中确认。')
      notify({
        kind: 'success',
        title: '已导出本机存档备份',
        detail: 'JSON 文件已开始下载',
        dedupeKey: 'save-backup',
      })
    })
  }

  function read(file: File) {
    setPreview(undefined)
    void run(async () => {
      const json = await file.text()
      const parsed = parseBackupFile(json, catalog, albums)
      setPreview({ name: file.name, json, ...parsed })
      notify({
        kind: 'info',
        title: '备份校验通过',
        detail: file.name,
        dedupeKey: 'save-backup',
      })
    })
  }

  function restore(mode: RestoreMode) {
    if (!preview) return
    setConfirm(false)
    void run(async () => {
      const saved = await restoreBackup(preview.json, mode, catalog, albums)
      setPrevious(saved)
      setPreview(undefined)
      const message = mode === 'merge' ? '已合并收藏。' : '已用文件中的进度覆盖本机存档。'
      setNotice(message)
      notify({
        kind: 'success',
        title: mode === 'merge' ? '已合并存档收藏' : '已用备份覆盖本机存档',
        detail: '本页提供导入前备份下载',
        dedupeKey: 'save-backup',
      })
    })
  }

  return (
    <section className="save-manager" aria-label="存档管理">
      <div className="save-box save-local">
        <h2>
          <HardDrive />
          本机存档
        </h2>
        <div className="save-level">
          Lv. {level(game)}{' '}
          <span>
            {game.xp} XP · {game.trophies.length} 枚奖杯
          </span>
        </div>
        <Totals data={{ owned: owned ?? [], melodies, game, wishes }} />
        <p>
          收藏和 {playlists.length} 个歌单仅存于本浏览器的当前站点。换设备或清除数据前，请先备份。
        </p>
        <button className="cta" disabled={busy} onClick={exportLocal}>
          <Download size={18} />
          导出存档
        </button>
        <details>
          <summary>曲库信息</summary>
          <p>
            当前曲库来自
            {
              {
                shards: '站内分片索引',
                embedded: '前端内置',
                remote: '独立曲库文件',
                cache: '本机缓存',
                static: '站内文件',
              }[catalogSource]
            }
            ，共 {catalog.length} 条录音、{albums.length} 张完整专辑。
            {directory && (
              <>
                <br />
                详情按需读取，共 {directory.shardCount} 个分片。备份只包含个人进度。
              </>
            )}
          </p>
        </details>
      </div>
      <div className="save-box">
        <h2>
          <FileUp />
          导入存档
        </h2>
        <input
          hidden
          type="file"
          ref={picker}
          accept=".json,application/json"
          aria-label="选择存档文件"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) read(file)
          }}
        />
        {!preview ? (
          <>
            <button
              className={'save-pick' + (dragging ? ' is-dragging' : '')}
              disabled={busy}
              onClick={() => picker.current?.click()}
              onDragEnter={(e) => {
                e.preventDefault()
                if (!busy) setDragging(true)
              }}
              onDragOver={(e) => {
                e.preventDefault()
                if (!busy && !dragging) setDragging(true)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                if (busy) return
                const file = e.dataTransfer?.files?.[0]
                if (file) read(file)
              }}
            >
              <FileUp size={30} />
              <strong>{dragging ? '松开鼠标预览这份备份' : '选择或拖入 JSON 文件'}</strong>
              <span>仅在本机校验，预览差异后再导入</span>
            </button>
            <p>备份含歌单、收藏、喜欢、心愿、专辑自选、开包记录、库存与成长。音效偏好留在本机。</p>
          </>
        ) : (
          <>
            <div className="save-file">
              <FileCheck2 size={19} />
              <div>
                <b>{preview.name}</b>
                <span>
                  {new Date(preview.exportedAt).toLocaleString('zh-CN')} · {preview.snapshot.game.xp} XP
                </span>
              </div>
              <button
                disabled={busy}
                className="icon-btn"
                aria-label="取消导入"
                onClick={() => setPreview(undefined)}
              >
                <X />
              </button>
            </div>
            <Totals data={preview.snapshot} />
            {mergeDiff && (
              <div className="save-merge-diff" role="status">
                {mergeDiff.records + mergeDiff.tunes + mergeDiff.lists > 0 ? (
                  <>
                    预计合并新增：<b>+{mergeDiff.records}</b> 录音 · <b>+{mergeDiff.tunes}</b> 旋律 ·{' '}
                    <b>+{mergeDiff.lists}</b> 歌单
                  </>
                ) : (
                  '该文件中的录音、旋律与歌单均已存在于本机（仍可同步喜欢标记、心愿与较高经验）。'
                )}
              </div>
            )}
            <p>
              文件含 {preview.snapshot.playlists.length} 个歌单。
              {preview.snapshot.playlists.length
                ? '合并同一歌单时保留本机名称和顺序，追加缺少的曲目。同名的不同歌单各自保留。'
                : '合并会保留本机歌单，覆盖会清空本机歌单。'}
            </p>
            <p>
              合并会保留双方收藏和喜欢，已用自选保持已用。经验、开包统计和库存沿用
              {preview.snapshot.game.xp > game.xp ? '文件' : '本机'}进度，取经验较高的一份，同分优先本机。
            </p>
            <div className="save-choices">
              <button className="cta" disabled={busy} onClick={() => restore('merge')}>
                <Merge size={17} />
                合并收藏
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setNotice('')
                  setError('')
                  setConfirm(true)
                }}
              >
                <Replace size={17} />
                覆盖本机
              </button>
            </div>
          </>
        )}
      </div>
      {error && !confirm && (
        <p className="save-error" role="alert">
          {error} 本机进度未改变。
        </p>
      )}
      {notice && !confirm && (
        <p className="save-notice" role="status">
          {notice}
        </p>
      )}
      {previous && (
        <div className="save-previous">
          <button
            onClick={() => {
              download(previous, true)
              notify({
                kind: 'info',
                title: '已下载导入前的存档备份',
                dedupeKey: 'save-backup',
              })
            }}
          >
            <Download size={17} />
            下载导入前的存档
          </button>
          <span>仅保留到离开此页或再次导入。</span>
        </div>
      )}
      {confirm && preview && (
        <Modal title="确认覆盖存档" close={() => setConfirm(false)}>
          <div className="save-confirm">
            <h2>
              <AlertTriangle />
              确认覆盖本机存档？
            </h2>
            <p>
              本机的 {owned?.length} 张录音和 {melodies.length} 张旋律将替换为文件中的{' '}
              {preview.snapshot.owned.length} 张录音和 {preview.snapshot.melodies.length} 张旋律。
            </p>
            <p>
              {preview.snapshot.playlists.length
                ? `本机的 ${playlists.length} 个歌单将替换为文件中的 ${preview.snapshot.playlists.length} 个歌单。`
                : '文件没有歌单，覆盖会清空本机歌单。'}
              文件中没有的收藏、心愿、库存与成长将丢失。
            </p>
            <button className="secondary" disabled={busy} onClick={exportLocal}>
              <Download size={17} />
              先下载本机存档
            </button>
            {notice && <p role="status">{notice}</p>}
            {error && <p role="alert">{error}</p>}
            <div className="save-choices">
              <button className="secondary" onClick={() => setConfirm(false)}>
                取消
              </button>
              <button className="secondary" disabled={busy} onClick={() => restore('overwrite')}>
                确认覆盖
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
