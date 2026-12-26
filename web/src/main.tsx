import { StrictMode, useEffect, useLayoutEffect, useRef, useState, useMemo, lazy, Suspense } from 'react'
import { Modal } from './Modal'
import { DetailOverlay, consumeCapturedOrigin, originFromElement, type DetailOrigin } from './DetailOverlay'
import { Card } from './Card'
import { Albums } from './Albums'
import { Artists } from './Artists'
import { ArtworkAlbums } from './Artwork'
import { Topics } from './TopicBrowser'
import { indexRecordingAlbums } from './covers'
import { getProgress } from './progress'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  LibraryBig,
  ListMusic,
  Layers,
  PackageOpen,
  Volume2,
  VolumeX,
  Disc3,
  CircleHelp,
  ChevronDown,
  RefreshCw,
  HardDrive,
  Headphones,
} from 'lucide-react'
import { Reveal } from './Reveal'
import { NotificationCenter } from './NotificationCenter'
import { OpenPlaylistContext } from './PlaylistLink'
import { Explorer } from './Explorer'
import { SupplyMarket } from './PlayerPanel'
import { TrophyCelebration, TrophyPage } from './TrophyPage'
import { GalleryNav, GameNav, type Page } from './Navigation'
import type { RoomTab } from './Room'
import { Collection, Details } from './Collection'
import { MelodyCard, MelodyDetails } from './Melodies'
import { chime } from './sound'
import { stopMelody } from './melody'
import { useSession, recordingIndex, update, startSession, setSound, likeMelody, openPack } from './session'
import { getCatalogMeta } from './catalogIndex'
import { loadPackArtwork } from './packMesh3d'
import type { Recording, Theme } from './library'
import type { Target } from './profile'
import type { Facets } from './topics'
import { marketClaimableCount, type Melody } from './game'
import '@fontsource/space-grotesk/latin-500.css'
import '@fontsource/space-grotesk/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import './styles.css'
import './cards.css'
import './albums.css'
import './discovery.css'
import './listening.css'
import './stock.css'
import './navigation.css'
import './ui-controls.css'

const Room = lazy(async () => {
  try {
    return { default: (await import('./Room')).Room }
  } catch {
    // A stale tab can refer to a chunk removed by a new deployment.
    return { default: RoomUnavailable }
  }
})

function RoomUnavailable() {
  return (
    <main className="empty" role="alert">
      <p>收藏室加载失败。请检查网络后重新加载，已保存的收藏会保留。</p>
      <button className="secondary" onClick={() => location.reload()}>
        <RefreshCw size={18} /> 重新加载
      </button>
    </main>
  )
}

const guide = [
  {
    icon: PackageOpen,
    title: '打开卡包与领取补给',
    lines: [
      '在「我的卡包」选中卡包，再轻点大包或横划顶封。也可以点「仅开此类」或「打开所有包」批量拆包。',
      '主页右上角可一次领取所有宝箱；经验升级、补给到账与奖杯解锁提示统一在屏幕顶部轻盈浮现。底栏「市场」可领取免费补给，多项就绪时点「领取全部」。唱片货架每 15 分钟刷新，每格可领一次。',
      '在「卡包兑换」直接点目标包的「全部置换」，会保留同类包，回收其他包并用现有券一起兑换，余券保留。也可以选「仅用券」或「回收换券」。',
    ],
  },
  {
    icon: BookOpen,
    title: '翻卡与查找音乐',
    lines: [
      '开包后自动保存并以宽敞平铺网格逐张 3D 浮空翻开，自动滚动实时跟随正在翻开的卡片。点卡片或按右方向键翻下一张，空格键可切换顺序翻开和暂停。翻完当前页可试听或保存本批曲目。',
      '底栏进入「图鉴」后，顶部五栏扁平直达「歌曲 / 歌手 / 专辑 / 分类 / 我的」。在「歌曲」可切换卡片墙或歌单列表，搜索歌名、歌手、专辑，按主题、地区、流派、稀有度筛选，也可切换到「原创旋律」。',
    ],
  },
  {
    icon: Headphones,
    title: '试听与切歌',
    lines: [
      '点卡片可单独试听。图鉴内的顺序和随机试听包含各页匹配的已收集曲目。「队列清单」里可以搜索，点击结果从原队列位置继续。',
      '原创旋律支持连播、暂停和拖动进度。真实录音需要在 Apple Music 播放器里点击播放，可用性取决于网络与地区。',
    ],
  },
  {
    icon: ListMusic,
    title: '保存队列与整理歌单',
    lines: [
      '点「加入歌单」保存当前曲目。想留住这次随机顺序，在「队列清单」点「保存队列」。即使正在搜索，也会保存完整队列。',
      '点「查看歌单」结束试听并打开目标歌单。也可以从顶部歌单图标直达「图鉴 → 我的 → 我的歌单」。个人歌单里点「整理」可调整顺序、移出曲目、改名或删除歌单。',
    ],
  },
  {
    icon: Disc3,
    title: '歌手主页、专辑导赏与收藏进度',
    lines: [
      '在「图鉴 → 歌手」按地区、流派与进度浏览全部歌手，进入歌手主页可切换「单曲 / 专辑 / 歌手介绍」查看完整录音、收录专辑与音乐档案。',
      '在「图鉴 → 专辑」可阅读每张目标专辑的中文导赏并查看缺失曲目；收集满 70% 后可自选一张缺失的卡，每张专辑限一次，机会可以保留。',
      '在「奖杯」陈列架中，所有已达成奖杯均以实时 3D 动态晃动展示；点选任意奖杯可整体一镜到底展开 3D 展台并原路丝滑收起，支持拖拽 360° 全角度旋转与上下俯仰观赏真立体 3D 雕塑模型，也可查看达成条件与分项进度。达成时自动获得经验，跳过动画不影响奖励。',
    ],
  },
  {
    icon: LibraryBig,
    title: '分类探索、心愿单与个人概览',
    lines: [
      '在「图鉴 → 分类」通过地区与风格卡片探索不同音乐版图与文化导赏，也可按流派、地区、年代交集开启免费专题包。',
      '在「图鉴 → 我的」集中管理收藏概览、勋章纪念卡、我的歌单、心愿单、开包记录与本机存档。',
    ],
  },
  {
    icon: HardDrive,
    title: '备份与恢复存档',
    lines: [
      '收藏保存在当前浏览器和网站地址下。换设备或清除站点数据前，先在「图鉴 → 我的 → 存档管理」导出备份。',
      '导入时可以预览变化。选「合并收藏」保留现有进度，选「覆盖本机」会在确认后替换当前存档。',
    ],
  },
]

function Help() {
  return (
    <div className="help">
      <h2>玩法说明</h2>
      {guide.map(({ icon: Icon, title, lines }) => (
        <details key={title}>
          <summary>
            <Icon size={19} aria-hidden="true" />
            {title}
            <ChevronDown size={17} aria-hidden="true" />
          </summary>
          {lines.map((line) => <p key={line}>{line}</p>)}
        </details>
      ))}
      <footer>100B MUSIC　/　V0.36</footer>
    </div>
  )
}

function Logo() {
  return (
    <span className="logo" aria-label="100B Music">
      <svg viewBox="0 0 44 40" width="41" height="38" aria-hidden="true">
        <defs>
          <linearGradient id="brand">
            <stop stopColor="#9786ff" />
            <stop offset="1" stopColor="#e7b7ff" />
          </linearGradient>
        </defs>
        <path
          stroke="url(#brand)"
          strokeWidth="5.1"
          strokeLinecap="round"
          transform="translate(4 0) skewX(-11)"
          d="M5 18v6m8-14v20m8-26v32m8-23v15m8-11v5"
        />
      </svg>
      <span>
        100B <em>MUSIC</em>
      </span>
    </span>
  )
}

function LiveGameNav({ page, busy, go, reward }: { page: Page; busy: boolean; go: (page: Page) => void; reward: boolean }) {
  const game = useSession((s) => s.game)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = window.setInterval(tick, 15_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return <GameNav page={page} busy={busy} go={go} reward={reward} marketCount={marketClaimableCount(game, now)} />
}

type PlaylistOrigin = {
  page: 'collection' | 'artists' | 'albums' | 'topics' | 'room'
  tab: RoomTab
  top: number
}

function App() {
  const catalog = useSession(recordingIndex)
  const albums = useSession((s) => s.albums)
  const rewards = useSession((s) => s.rewards)
  const owned = useSession((s) => s.owned)
  const melodies = useSession((s) => s.melodies)
  const hasBatch = useSession((s) => s.batch.length > 0)
  const loadingError = useSession((s) => s.loadingError)
  const error = useSession((s) => s.error)
  const sound = useSession((s) => s.sound)
  const busy = useSession((s) => s.busy)
  const [page, setPage] = useState<Page>('packs')
  const [roomTab, setRoomTab] = useState<RoomTab>('showcase')
  const [playlistTarget, setPlaylistTarget] = useState<{ id?: string; seq: number; from?: PlaylistOrigin }>()
  const origin = playlistTarget?.from
  const restoreTop = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (restoreTop.current === null) return
    window.scrollTo(0, restoreTop.current)
    restoreTop.current = null
  }, [playlistTarget])
  const [libraryMode, setLibraryMode] = useState(false)
  const [selectedAlbum, setSelectedAlbum] = useState('')
  const [artistJump, setArtistJump] = useState<{ name: string; seq: number }>({ name: '', seq: 0 })
  const [topicFacets, setTopicFacets] = useState<Facets>({})
  const [help, setHelp] = useState(false)
  const [detail, setDetail] = useState<Recording | null>(null)
  const [residentRecord, setResidentRecord] = useState<Recording | null>(null)
  const [melodyDetail, setMelodyDetail] = useState<Melody | null>(null)
  const [lastMelody, setLastMelody] = useState<Melody | null>(null)
  const [detailOrigin, setDetailOrigin] = useState<DetailOrigin | null>(null)
  useEffect(() => {
    void loadPackArtwork()
    return startSession()
  }, [])
  const items = useMemo(() => new Map(owned?.map((o) => [o.recordingId, o])), [owned])
  const count = useMemo(() => {
    if (!catalog.length || !items.size) return 0
    const { byId } = getCatalogMeta(catalog)
    let n = 0
    for (const id of items.keys()) {
      if (byId.has(id)) n++
    }
    return n
  }, [catalog, items])
  const progress = useMemo(() => getProgress(albums, items, rewards), [albums, items, rewards])
  const artworkAlbums = useMemo(() => indexRecordingAlbums(albums), [albums])
  const available = progress.find((p) => p.canChoose)

  function openRecord(record: Recording, source?: HTMLElement | null) {
    stopMelody()
    setMelodyDetail(null)
    if (source !== undefined) setDetailOrigin(originFromElement(source))
    else {
      const captured = consumeCapturedOrigin()
      if (captured) setDetailOrigin(captured)
      else if (!detail) setDetailOrigin(null)
    }
    setResidentRecord(record)
    setDetail(record)
  }

  function openMelody(melody: Melody, source?: HTMLElement | null) {
    stopMelody()
    setDetail(null)
    setDetailOrigin(source !== undefined ? originFromElement(source) : consumeCapturedOrigin())
    setLastMelody(melody)
    setMelodyDetail(melody)
  }

  function closeMelody() {
    stopMelody()
    setMelodyDetail(null)
  }

  function showAlbum(id: string) {
    setSelectedAlbum(id)
    go('albums')
  }
  function showArtist(artist: string) {
    setArtistJump((prev) => ({ name: artist, seq: prev.seq + 1 }))
    go('artists')
  }
  function showPlaylist(id?: string) {
    const session = useSession.getState()
    if (session.busy || (id && !session.playlists.some((list) => list.id === id))) return
    if (!id && page === 'room' && roomTab === 'playlists') {
      window.scrollTo(0, 0)
      return
    }
    // 只保留一层浏览现场。歌单之间跳转沿用最初来源，翻卡结果仍按原流程退出。
    const from: PlaylistOrigin | undefined = origin ?? (!hasBatch && (
      page === 'collection' ||
      page === 'artists' ||
      page === 'albums' ||
      page === 'topics' ||
      (page === 'room' && (roomTab === 'showcase' || roomTab === 'wishes' || roomTab === 'history' || roomTab === 'artists' || roomTab === 'topics'))
    ) ? { page, tab: roomTab, top: window.scrollY } : undefined)
    go('room')
    setRoomTab('playlists')
    if (from?.page === 'collection') setLibraryMode(libraryMode)
    setPlaylistTarget({ id, seq: (playlistTarget?.seq ?? 0) + 1, from })
  }
  function returnFromPlaylist() {
    if (!origin || useSession.getState().busy) return
    restoreTop.current = origin.top
    go(origin.page)
    setRoomTab(origin.tab)
    if (origin.page === 'collection') setLibraryMode(libraryMode)
  }
  function navigate(next: Page) {
    // 顶部计数、图鉴栏目、底栏都能返回同一份筛选结果。
    if (origin?.page === next && next !== 'room') return returnFromPlaylist()
    if (next === page && (next === 'collection' || next === 'artists' || next === 'topics' || next === 'room') && !hasBatch) {
      window.scrollTo(0, 0)
      return
    }
    if (next === 'albums') return showAlbum(available?.album.albumId || selectedAlbum)
    go(next)
  }
  function showTopic(facets: Facets) {
    setTopicFacets(facets)
    go('topics')
  }
  function targetPack(value: Target) {
    if (useSession.getState().sound) chime('open')
    void openPack(0, 1, value)
  }
  function explore(theme: Theme) {
    update({ theme, pack: 'theme' })
    go('packs')
  }
  function go(next: Page) {
    if (useSession.getState().busy) return
    if (next === 'packs' && page === 'supply' && useSession.getState().pack === 'theme') {
      update({ pack: 'basic' })
    }
    stopMelody()
    setPage(next)
    setPlaylistTarget(undefined)
    setLibraryMode(false)
    setDetail(null)
    setMelodyDetail(null)
    if (useSession.getState().batch.length) update({ batch: [] })
    window.scrollTo(0, 0)
  }

  const activeMelody = melodyDetail ?? lastMelody
  const liveMelody = useMemo(
    () => (activeMelody ? (melodies.find((m) => m.seed === activeMelody.seed) ?? activeMelody) : null),
    [activeMelody, melodies],
  )
  const profileReady = owned !== null
  const catalogReady = catalog.length > 0
  const displayCount = catalogReady ? count : (owned?.length ?? 0)
  const galleryPage = origin?.page ?? page
  const content = (
    <ArtworkAlbums value={artworkAlbums}>
      <header>
        <div className="top-bar">
          <button className="home" disabled={busy} onClick={() => go('packs')} aria-label="100B Music 主页">
            <Logo />
          </button>
          <div className="utilities">
            <button
              disabled={busy}
              onClick={() => navigate('collection')}
              className="progress-badge"
              aria-label={
                catalogReady
                  ? '已收集 ' + count + ' 张，共 ' + catalog.length + ' 张，查看图鉴'
                  : '已收集 ' + displayCount + ' 张，查看图鉴'
              }
            >
              <Layers size={18} />
              <span>
                {displayCount} <small>/ {catalogReady ? catalog.length : '…'}</small>
              </span>
            </button>
            <div className="divider" />
            {profileReady && catalogReady && !loadingError && !hasBatch && (
              <button
                className="playlist-shortcut"
                type="button"
                aria-label="打开我的歌单"
                title="我的歌单"
                disabled={busy}
                onClick={() => showPlaylist()}
              >
                <ListMusic size={19} aria-hidden="true" />
                <span>我的歌单</span>
              </button>
            )}
            <button
              className="icon-btn"
              aria-label={sound ? '关闭音效' : '开启音效'}
              title={sound ? '关闭音效' : '开启音效'}
              onClick={() => {
                if (!sound) chime('select')
                setSound(!sound)
              }}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
            <button
              className="icon-btn"
              title="玩法说明"
              aria-label="玩法说明"
              onClick={() => setHelp(true)}
            >
              <CircleHelp />
            </button>
          </div>
        </div>
      </header>
      {profileReady && !loadingError && !hasBatch && (
        <GalleryNav
          page={page}
          busy={busy}
          reward={!!available}
          go={navigate}
        />
      )}
      {loadingError ? (
        <main className="empty">
          <h2>{error}</h2>
          <button className="secondary" onClick={() => location.reload()}>
            <RefreshCw size={18} />
            重新加载
          </button>
        </main>
      ) : !profileReady ? (
        <div className="empty" role="status">
          正在打开唱片库…
        </div>
      ) : hasBatch ? (
        <Reveal
          overlayOpen={!!detail || !!melodyDetail || help}
          inRoom={page === 'room' || page === 'artists' || page === 'topics'}
          home={() => go(page === 'room' || page === 'artists' || page === 'topics' ? page : 'packs')}
          listen={(record, source) => openRecord(record, source)}
          listenMelody={(melody, source) => openMelody(melody, source)}
          library={(showMelodies) => {
            go('collection')
            setLibraryMode(showMelodies)
          }}
        />
      ) : page === 'trophies' ? (
        <TrophyPage />
      ) : page === 'supply' ? (
        <SupplyMarket close={() => go('packs')} />
      ) : page === 'packs' ? (
        <Explorer
          onMarket={() => go('supply')}
          viewLibrary={() => go('collection')}
          viewTopics={() => go('topics')}
        />
      ) : !catalogReady ? (
        <main className="empty" role="status">
          正在载入曲库索引…
        </main>
      ) : galleryPage === 'albums' || galleryPage === 'collection' || galleryPage === 'artists' || galleryPage === 'topics' ? (
        <div hidden={page !== galleryPage}>
          {galleryPage === 'albums' ? (
            <Albums
              owned={items}
              progress={progress}
              selected={selectedAlbum}
              select={setSelectedAlbum}
              explore={explore}
              show={(record) => openRecord(record)}
              showArtist={showArtist}
              showTopic={showTopic}
            />
          ) : galleryPage === 'artists' ? (
            <main className="library-stage">
              <Artists
                mode="artists"
                show={(record) => openRecord(record)}
                browseArtists={() => go('artists')}
                target={targetPack}
                initialArtist={artistJump.name}
                artistJumpSeq={artistJump.seq}
                onOpenAlbum={showAlbum}
                onOpenCategory={showTopic}
              />
            </main>
          ) : galleryPage === 'topics' ? (
            <main className="library-stage">
              <Topics
                show={(record) => openRecord(record)}
                target={targetPack}
                facets={topicFacets}
                onFacetsChange={setTopicFacets}
              />
            </main>
          ) : (
            <Collection
              owned={items}
              show={(record) => openRecord(record)}
              showMelody={(melody) => openMelody(melody)}
              showArtist={showArtist}
              showAlbum={showAlbum}
              showTopic={showTopic}
              explore={() => go('packs')}
              melodiesMode={libraryMode}
              setMode={setLibraryMode}
            />
          )}
        </div>
      ) : null}
      {profileReady && catalogReady && !loadingError && page === 'room' && (
        <div hidden={hasBatch}>
          <Suspense
            fallback={
              <div className="empty" role="status">
                正在打开我的收藏…
              </div>
            }
          >
            <Room
              tab={roomTab}
              select={(tab) => {
                if (origin?.page === 'room' && origin.tab === tab) return returnFromPlaylist()
                if (roomTab === tab) return
                setPlaylistTarget(undefined)
                setRoomTab(tab)
              }}
              show={(record) => openRecord(record)}
              showMelody={(melody) => openMelody(melody)}
              showAlbum={showAlbum}
              showArtist={showArtist}
              showTopic={showTopic}
              browseArtists={() => go('artists')}
              initialPlaylistId={playlistTarget?.id}
              initialPlaylistSeq={playlistTarget?.seq}
              returnTo={origin && {
                label: origin.page === 'albums'
                  ? '专辑'
                  : origin.page === 'artists'
                    ? '歌手'
                    : origin.page === 'topics'
                      ? '分类'
                      : origin.page === 'collection'
                        ? (libraryMode ? '原创旋律' : '歌曲')
                        : origin.tab === 'history'
                          ? '开包记录'
                          : origin.tab === 'wishes'
                            ? '心愿单'
                            : origin.tab === 'artists'
                              ? '歌手'
                              : '我的收藏',
                tab: origin.page === 'room' ? origin.tab : undefined,
                back: returnFromPlaylist,
              }}
              initialArtist={artistJump.name}
              artistJumpSeq={artistJump.seq}
              topicFacets={topicFacets}
              onTopicFacetsChange={setTopicFacets}
            />
          </Suspense>
        </div>
      )}
      {profileReady && !loadingError && (
        <LiveGameNav page={page} busy={busy} go={navigate} reward={!!available} />
      )}
      {profileReady && !hasBatch && !loadingError && !help && !detail && !melodyDetail && (
        <TrophyCelebration />
      )}
      {residentRecord && (() => {
        const activeRecord = detail ?? residentRecord
        const activeEntry = items.get(activeRecord.recordingId)
        return (
          <DetailOverlay
            open={!!detail}
            title="卡片详情"
            origin={detailOrigin}
            heroFront={
              <Card
                record={activeRecord}
                locked={!activeEntry}
                favorite={activeEntry?.favorite}
                rarity={activeEntry?.rarity}
                thumb
              />
            }
            close={() => setDetail(null)}
          >
            <Details
              record={activeRecord}
              active={!!detail}
              show={(record) => openRecord(record)}
              owned={items}
              showAlbum={showAlbum}
              showArtist={showArtist}
              showTopic={showTopic}
              preview={hasBatch}
              viewWishes={() => {
                setRoomTab('wishes')
                go('room')
              }}
            />
          </DetailOverlay>
        )
      })()}
      {liveMelody && (
        <DetailOverlay
          open={!!melodyDetail}
          title="旋律详情"
          origin={detailOrigin}
          heroFront={<MelodyCard melody={liveMelody} />}
          close={closeMelody}
        >
          <MelodyDetails
            melody={liveMelody}
            onFavorite={() => likeMelody(liveMelody.id, liveMelody.seed)}
          />
        </DetailOverlay>
      )}
      {help && (
        <Modal title="玩法说明" close={() => setHelp(false)}>
          <Help />
        </Modal>
      )}
      <NotificationCenter />
    </ArtworkAlbums>
  )
  return <OpenPlaylistContext.Provider value={showPlaylist}>{content}</OpenPlaylistContext.Provider>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="app">
      <App />
    </div>
  </StrictMode>,
)
