import type { RecordingIndex } from './library'

export type Facets = { genre?: string; region?: string; decade?: number }

export function decadeOf(record: RecordingIndex) {
  return Math.floor(record.year / 10) * 10
}

export function matchesTopic(r: RecordingIndex, { genre, region, decade }: Facets) {
  return (
    (genre === undefined || genre === r.genre) &&
    (region === undefined || region === r.region) &&
    (decade === undefined || decade === decadeOf(r))
  )
}

export function topicLabel({ genre, region, decade }: Facets) {
  return [region, genre, decade === undefined ? '' : decade + ' 年代'].filter(Boolean).join(' · ')
}
