import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Disc3, RefreshCw } from 'lucide-react'
import type { Recording, RecordingIndex } from './library'
import { useSession } from './session'
import './recording-data.css'

type Request<T> = () => Promise<T>
type Result<T> = { request: Request<T>; data?: T }

// A page or filter may change before the shared download completes. Only
// display a result for the current selection. Network deduplication and
// cancellation on session exit belong to the directory.
function useRequest<T>(request: Request<T> | null, label: string) {
  const [result, setResult] = useState<Result<T>>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!request) return
    let current = true
    request().then(
      (data) => {
        if (current) setResult({ request, data })
      },
      () => {
        if (current) setResult({ request })
      },
    )
    return () => {
      current = false
    }
  }, [request, attempt])
  const match = request && result?.request === request ? result : null
  const failed = !!match && !match.data
  const status =
    request && !match?.data ? (
      <div className="recording-data" role={failed ? 'alert' : 'status'}>
        {failed ? (
          <>
            <span>{label}加载失败，请检查网络后重试。</span>
            <button
              onClick={() => {
                setResult(undefined)
                retry((n) => n + 1)
              }}
            >
              <RefreshCw size={15} />
              重新读取
            </button>
          </>
        ) : (
          <>
            <Disc3 size={18} />
            正在读取{label}…
          </>
        )}
      </div>
    ) : null
  return { data: match?.data, status }
}

export function useSearchColumns(enabled: boolean) {
  const directory = useSession((s) => s.directory)
  const request = useMemo(() => {
    if (!enabled || !directory) return null
    if (directory.search) return directory.search
    return async () => {
      const all = await directory.resolve(directory.entries.map((r) => r.recordingId))
      return all.map((r) => [r.title, r.album, r.version] as [string, string, string])
    }
  }, [directory, enabled])
  return useRequest(request, '检索数据')
}

// Recording IDs cannot contain NUL. Equal ID lists from new array instances
// therefore share one request even when Dexie refreshes unrelated progress.
export function useRecordings(entries: readonly RecordingIndex[]) {
  const directory = useSession((s) => s.directory)
  // 若全部条目均已命中分片内存热缓存，同步零闪烁直出，跳过异步请求与占位态。
  const peeked = useMemo(() => {
    if (!directory?.peek || !entries.length) return null
    const hit: Recording[] = []
    for (let i = 0; i < entries.length; i++) {
      const rec = directory.peek(entries[i].recordingId)
      if (!rec) return null
      hit.push(rec)
    }
    return hit
  }, [directory, entries])
  const key = directory && !peeked ? entries.map((r) => r.recordingId).join('\0') : ''
  const request = useMemo(
    () => (directory && key ? () => directory.resolve(key.split('\0')) : null),
    [directory, key],
  )
  const { data, status } = useRequest(request, '录音详情')
  // v1 and embedded sessions already hold complete recordings.
  const local = useMemo(
    () => (request || peeked ? [] : entries.filter((r): r is Recording => 'title' in r)),
    [request, peeked, entries],
  )
  return { records: peeked ?? data ?? local, status: peeked ? null : status }
}

export function RecordingRows({
  entries,
  children,
}: {
  entries: readonly RecordingIndex[]
  children: (records: Recording[]) => ReactNode
}) {
  const { records, status } = useRecordings(entries)
  return status ?? children(records)
}
