import { useMemo } from 'react'
import type { RecordingIndex } from './library'
import { useRecordings, useSearchColumns } from './RecordingData'
import { useSession } from './session'
import { fillTracks, filterTracks, unresolved, type Track, type TrackFilter } from './tracks'

const pageSize = 30
const empty: RecordingIndex[] = []

export function useTrackSearchData(candidates: Track[], query: string) {
  const enabled = !!query.trim()
  const needText = useMemo(() => enabled && candidates.some((t) => t.pending), [candidates, enabled])
  const hasSearch = useSession((s) => !!s.directory?.search)
  const columns = useSearchColumns(needText && hasSearch)
  // On old indexes without a search file, resolve only the eligible recordings.
  const entries = useMemo(() => needText && !hasSearch ? unresolved(candidates) : empty, [needText, hasSearch, candidates])
  const fallback = useRecordings(entries)
  const tracks = useMemo(() => fillTracks(candidates, fallback.records), [candidates, fallback.records])
  return { tracks, columns: columns.data, status: columns.status ?? fallback.status }
}

export function useTrackPage(tracks: Track[], query: string, filter: TrackFilter, page: number) {
  const candidates = useMemo(() => filterTracks(tracks, '', filter), [tracks, filter])
  const { tracks: source, columns, status: searching } = useTrackSearchData(candidates, query)
  const waiting = !!searching
  const matches = useMemo(() => {
    if (waiting) return []
    return filterTracks(source, query, '全部', columns)
  }, [source, query, columns, waiting])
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
