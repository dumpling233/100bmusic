import { useMemo } from 'react'
import type { RecordingIndex } from './library'
import { useRecordings, useSearchColumns } from './RecordingData'
import { useSession } from './session'
import { fillTracks, filterTracks, unresolved, type Track, type TrackFilter } from './tracks'

const pageSize = 30
const empty: RecordingIndex[] = []

export function useTrackPage(tracks: Track[], query: string, filter: TrackFilter, page: number) {
  const candidates = useMemo(() => filterTracks(tracks, '', filter), [tracks, filter])
  const needText = !!query.trim() && candidates.some((t) => t.pending)
  const hasSearch = useSession((s) => !!s.directory?.search)
  const columns = useSearchColumns(needText && hasSearch)
  // On old indexes without a search file, resolve only the eligible recordings.
  const fallback = useRecordings(needText && !hasSearch ? unresolved(candidates) : empty)
  const searching = columns.status ?? fallback.status
  const waiting = !!searching
  const matches = useMemo(() => {
    if (waiting) return []
    return filterTracks(fillTracks(candidates, fallback.records), query, '全部', columns.data)
  }, [candidates, query, columns.data, fallback.records, waiting])
  const pages = Math.max(1, Math.ceil(matches.length / pageSize))
  const current = Math.min(page, pages)
  const start = (current - 1) * pageSize
  const entries = useMemo(() => unresolved(matches.slice(start, start + pageSize)), [matches, start])
  const details = useRecordings(entries)
  const results = useMemo(
    () => fillTracks(matches, details.records, start),
    [matches, details.records, start],
  )
  return {
    results,
    visible: results.slice(start, start + pageSize),
    current,
    start,
    pages,
    status: searching ?? details.status,
  }
}
