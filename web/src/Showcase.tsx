import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { Award, ChevronLeft, ChevronRight, Disc3, Heart, LibraryBig, Mic2 } from 'lucide-react'
import { collectionAchievements } from './achievements'
import { Artwork } from './Artwork'
import { Card } from './Card'
import { CosmicSelect } from './CosmicSelect'
import { MedalBook } from './MedalBook'
import { MelodyCard, PlayMelody } from './Melodies'
import { Modal } from './Modal'
import type { Melody } from './game'
import type { Album, Owned, Recording, RecordingIndex } from './library'
import { stopMelody } from './melody'
import { recordingIndex, useSession } from './session'
import { RecordingRows, useRecordings } from './RecordingData'
import { songCount } from './themes'
import './showcase.css'

type Actions = {
  show: (record: Recording) => void
  showAlbum: (albumId: string) => void
}
type DisplayCard = { record: RecordingIndex; item: Owned } | { item: Melody }
type Memento = {
  title: string
  album?: Album
  tracks: RecordingIndex[]
  completed: number
}

function collectionReport(
  catalog: RecordingIndex[],
  albums: Album[],
  owned: Owned[] | null,
  melodies: Melody[],
) {
  const collected = new Map(owned?.map((o) => [o.recordingId, o]))
  const tracks = new Map<string, RecordingIndex>()
  const groups = new Map<string, RecordingIndex[]>()
  const records: RecordingIndex[] = []
  const cards: DisplayCard[] = []
  for (const record of catalog) {
    tracks.set(record.recordingId, record)
    const group = groups.get(record.artist)
    if (group) group.push(record)
    else groups.set(record.artist, [record])
    const item = collected.get(record.recordingId)
    if (item) {
      cards.push({ record, item })
      records.push(record)
    }
  }
  for (const item of melodies) cards.push({ item })
  cards.sort(
    (a, b) => Number(b.item.favorite) - Number(a.item.favorite) || b.item.collectedAt - a.item.collectedAt,
  )

  const awards: Memento[] = []
  const artists: { name: string; count: number }[] = []
  // 以当前目录为准。合并存档后按每条录音的获得时间推算集齐日期。
  function complete(title: string, targets: RecordingIndex[], album?: Album) {
    const completed = targets.reduce(
      (last, r) => Math.max(last, collected.get(r.recordingId)!.collectedAt),
      0,
    )
    awards.push({ title, album, tracks: targets, completed })
  }
  for (const [name, targets] of groups) {
    const count = targets.filter((r) => collected.has(r.recordingId)).length
    if (count) artists.push({ name, count })
    if (count === targets.length) complete(name, targets)
  }
  for (const album of albums) {
    if (album.recordingIds.every((id) => tracks.has(id) && collected.has(id))) {
      complete(
        album.title,
        album.recordingIds.map((id) => tracks.get(id)!),
        album,
      )
    }
  }
  const liked = cards.filter((card) => card.item.favorite).length
  return {
    total: songCount(catalog),
    songs: songCount(records),
    recordings: records.length,
    tunes: melodies.length,
    liked,
    achievements: collectionAchievements(records, albums, melodies.length, liked),
    artists: artists.sort((a, b) => b.count - a.count).slice(0, 3),
    artistTotal: groups.size,
    albumTotal: albums.length,
    awards: awards.sort((a, b) => b.completed - a.completed),
    cards,
  }
}

type Report = ReturnType<typeof collectionReport>

function Summary({ report }: { report: Report }) {
  return (
    <section className="showcase-summary" aria-label="我的收藏报告">
      <div className="showcase-lead">
        <div className="showcase-vinyl" aria-hidden="true" />
        <h2>
          <Disc3 size={17} />
          收藏报告
        </h2>
        <div className="showcase-count">
          <b>{report.songs}</b> / {report.total} 首歌
        </div>
        <dl>
          <div>
            <dt>录音</dt>
            <dd>{report.recordings}</dd>
          </div>
          <div>
            <dt>原创旋律</dt>
            <dd>{report.tunes}</dd>
          </div>
          <div>
            <dt>喜欢</dt>
            <dd>{report.liked}</dd>
          </div>
        </dl>
      </div>
      <div className="showcase-charts">
        <h3>收藏录音最多的歌手</h3>
        {report.artists.length ? (
          <ol>
            {report.artists.map(({ name, count }, i) => (
              <li key={name}>
                <b>0{i + 1}</b>
                <span title={name}>{name}</span>
                <i
                  aria-hidden="true"
                  style={{ '--length': (count / report.artists[0].count) * 100 + '%' } as CSSProperties}
                />
                <small>{count} 张</small>
              </li>
            ))}
          </ol>
        ) : (
          <p>收集第一张录音卡后，这里会按收藏数量列出前三位歌手。</p>
        )}
      </div>
    </section>
  )
}

const pageSize = 6
function usePage(count: number) {
  const [page, setPage] = useState(1)
  const pages = Math.ceil(count / pageSize)
  const current = Math.min(page, Math.max(1, pages))
  const ref = useRef<HTMLElement>(null)
  function jump(next: number) {
    setPage(next)
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView?.({ block: 'start' })
  }
  const start = (current - 1) * pageSize
  return { ref, start, current, pages, jump, reset: () => setPage(1) }
}

function Pager({ name, page }: { name: string; page: ReturnType<typeof usePage> }) {
  if (page.pages <= 1) return null
  return (
    <div className="record-pages" role="group" aria-label={name + '分页'}>
      <button disabled={page.current === 1} onClick={() => page.jump(page.current - 1)}>
        <ChevronLeft size={15} />
        上一页
      </button>
      <CosmicSelect
        ariaLabel={name + '跳页'}
        variant="compact"
        menuAlign="right"
        value={String(page.current)}
        options={Array.from({ length: page.pages }, (_, i) => ({
          value: String(i + 1),
          label: `${i + 1} / ${page.pages}`,
        }))}
        onChange={(v) => page.jump(+v)}
      />
      <button disabled={page.current === page.pages} onClick={() => page.jump(page.current + 1)}>
        下一页
        <ChevronRight size={15} />
      </button>
    </div>
  )
}

function Wall({ cards, show }: { cards: DisplayCard[]; show: Actions['show'] }) {
  const [mode, setMode] = useState('all')
  const filtered = cards.filter(
    (card) =>
      mode === 'all' ||
      (mode === 'liked' ? card.item.favorite : mode === 'record' ? 'record' in card : !('record' in card)),
  )
  const page = usePage(filtered.length)
  const visible = filtered.slice(page.start, page.start + pageSize)
  const { records, status } = useRecordings(visible.flatMap((c) => ('record' in c ? [c.record] : [])))
  const byId = new Map(records.map((r) => [r.recordingId, r]))

  return (
    <section className="showcase-section" tabIndex={-1} ref={page.ref} aria-label="个人展示墙">
      <div className="showcase-heading">
        <h2>
          <LibraryBig size={19} />
          展示墙 <b>{filtered.length}</b>
        </h2>
        <CosmicSelect
          ariaLabel="展示墙筛选"
          variant="compact"
          menuAlign="right"
          value={mode}
          options={[
            { value: 'all', label: '全部收藏' },
            { value: 'liked', label: '只看喜欢' },
            { value: 'record', label: '真实录音' },
            { value: 'tune', label: '原创旋律' },
          ]}
          onChange={(v) => {
            setMode(v)
            page.reset()
          }}
        />
      </div>
      <p>喜欢的卡片排在前面，同组按获得时间从新到旧展示。</p>
      {status ??
        (filtered.length ? (
          <ul className="showcase-wall">
            {visible.map((item) => {
              const card =
                'record' in item ? { record: byId.get(item.record.recordingId)!, item: item.item } : item
              return 'record' in card ? (
                <li key={'record-' + card.record.recordingId}>
                  <button
                    className="catalog-item"
                    aria-label={[
                      '查看',
                      card.record.title,
                      card.record.artist,
                      card.record.version,
                      card.item.favorite && '喜欢',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => {
                      stopMelody()
                      show(card.record)
                    }}
                  >
                    <Card record={card.record} favorite={card.item.favorite} rarity={card.item.rarity} />
                    <span>
                      查看详情
                      <ChevronRight size={14} />
                    </span>
                  </button>
                </li>
              ) : (
                <li key={'melody-' + card.item.seed}>
                  <MelodyCard melody={card.item} />
                  <div className="showcase-listen">
                    {card.item.favorite && <Heart size={16} aria-label="喜欢" fill="currentColor" />}
                    <PlayMelody melody={card.item} />
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="showcase-blank">
            <Heart size={24} />
            <span>
              {!cards.length
                ? '打开音乐卡包，第一张收藏就会出现在这里。'
                : mode === 'liked'
                  ? '在收藏图鉴里点亮爱心，把喜欢的卡片放到最前面。'
                  : mode === 'record'
                    ? '还没有收集录音，试试录音专题。'
                    : '还没有收集原创旋律。'}
            </span>
            {cards.length > 0 && mode !== 'all' && (
              <button
                type="button"
                className="showcase-reset"
                onClick={() => {
                  setMode('all')
                  page.reset()
                }}
              >
                查看全部收藏
              </button>
            )}
          </div>
        ))}
      <Pager name="展示墙" page={page} />
    </section>
  )
}

function Mementos({ report, show, showAlbum }: { report: Report } & Actions) {
  const [mode, setMode] = useState('all')
  const [selected, setSelected] = useState<string>()
  const awards = report.awards.filter((award) => mode === 'all' || (mode === 'album') === !!award.album)
  const page = usePage(awards.length)
  const albumCount = report.awards.filter((award) => award.album).length
  const artist = report.awards.find((award) => !award.album && award.title === selected)
  return (
    <section className="showcase-section" tabIndex={-1} ref={page.ref} aria-label="图鉴纪念卡">
      <div className="showcase-heading">
        <h2>
          <Award size={20} />
          纪念卡 <b>{awards.length}</b>
        </h2>
        <CosmicSelect
          ariaLabel="纪念卡筛选"
          variant="compact"
          menuAlign="right"
          value={mode}
          options={[
            { value: 'all', label: '全部类型' },
            { value: 'album', label: '专辑', meta: `${albumCount}/${report.albumTotal}` },
            {
              value: 'artist',
              label: '歌手',
              meta: `${report.awards.length - albumCount}/${report.artistTotal}`,
            },
          ]}
          onChange={(v) => {
            setMode(v)
            page.reset()
          }}
        />
      </div>
      <p>集齐歌手或专辑的指定录音即可点亮。以当前曲库为准，新增曲目后需要补齐。</p>
      {awards.length ? (
        <ul className="showcase-awards">
          {awards.slice(page.start, page.start + pageSize).map(({ title, album, tracks, completed }) => (
            <li key={album ? 'album-' + album.albumId : 'artist-' + title}>
              <button
                data-kind={album ? 'album' : 'artist'}
                onClick={() => {
                  stopMelody()
                  if (album) showAlbum(album.albumId)
                  else setSelected(title)
                }}
              >
                <span className="showcase-stamp" aria-hidden="true">
                  {album ? <Artwork release={album} compact /> : <Mic2 />}
                </span>
                <span className="showcase-award-type">{album ? '专辑' : '歌手'} · 已集齐</span>
                <strong title={title}>{title}</strong>
                <small>
                  {album ? album.artist + ' · ' : ''}
                  {tracks.length} 张录音
                </small>
                <span className="showcase-award-date">
                  {new Date(completed).toLocaleDateString('zh-CN')}
                  <span>
                    {album ? '查看专辑' : '查看曲目'}
                    <ChevronRight size={14} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="showcase-blank">
          <Award size={25} />
          <span>
            {mode === 'album'
              ? '还没有集齐专辑。'
              : mode === 'artist'
                ? '还没有集齐歌手录音。'
                : '还没有纪念卡，去歌手图鉴或专辑图鉴看看缺少哪些录音吧。'}
          </span>
          {report.awards.length > 0 && mode !== 'all' && (
            <button
              type="button"
              className="showcase-reset"
              onClick={() => {
                setMode('all')
                page.reset()
              }}
            >
              查看全部类型
            </button>
          )}
        </div>
      )}
      <Pager name="纪念卡" page={page} />
      {artist && (
        <Modal title="已集齐的歌手录音" close={() => setSelected(undefined)}>
          <div className="showcase-tracks">
            <h2>{artist.title}</h2>
            <p>已集齐 {artist.tracks.length} 张录音</p>
            <RecordingRows entries={artist.tracks}>
              {(rows) =>
                rows.map((record) => (
                  <button
                    key={record.recordingId}
                    onClick={() => {
                      setSelected(undefined)
                      show(record)
                    }}
                  >
                    <span>
                      <b>{record.title}</b>
                      <small>
                        {record.album} · {record.version}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))
              }
            </RecordingRows>
          </div>
        </Modal>
      )}
    </section>
  )
}

export function Showcase({ show, showAlbum }: Actions) {
  const catalog = useSession(recordingIndex)
  const { albums, owned, melodies } = useSession()
  const report = useMemo(
    () => collectionReport(catalog, albums, owned, melodies),
    [catalog, albums, owned, melodies],
  )
  return (
    <div className="showcase">
      <Summary report={report} />
      <MedalBook achievements={report.achievements} />
      <Wall cards={report.cards} show={show} />
      <Mementos report={report} show={show} showAlbum={showAlbum} />
    </div>
  )
}
