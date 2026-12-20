import { StrictMode, useEffect, useState, useMemo, lazy, Suspense } from 'react'
import { Modal } from './Modal'
import { DetailOverlay, consumeCapturedOrigin, originFromElement, type DetailOrigin } from './DetailOverlay'
import { Card } from './Card'
import { Albums } from './Albums'
import { ArtworkAlbums } from './Artwork'
import { indexRecordingAlbums } from './covers'
import { getProgress } from './progress'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  LibraryBig,
  Layers,
  PackageOpen,
  Volume2,
  VolumeX,
  Disc3,
  CircleHelp,
  RefreshCw,
  HardDrive,
  Headphones,
} from 'lucide-react'
import { Reveal } from './Reveal'
import { OpenPlaylistContext } from './LibraryMusic'
import { Explorer } from './Explorer'
import { SupplyMarket, TrophyPage } from './PlayerPanel'
import { GalleryNav, GameNav, type Page } from './Navigation'
import type { RoomTab } from './Room'
import { Collection, Details } from './Collection'
import { MelodyCard, MelodyDetails } from './Melodies'
import { chime } from './sound'
import { stopMelody } from './melody'
import { useSession, recordingIndex, update, startSession, setSound, likeMelody } from './session'
import { getCatalogMeta } from './catalogIndex'
import { loadPackArtwork } from './packMesh3d'
import type { Recording, Theme } from './library'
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

function Help() {
  return (
    <div className="help">
      <h2>怎么玩</h2>
      <div>
        <PackageOpen />
        <p>
          <b>选择卡包</b>在「我的卡包」选中已有的包，轻点大包或横划顶封。持有多种卡包时可点「仅开此类 ×N」单独拆完当前种类，或点「打开所有包」瞬间结算并一次拆完所有库存，卡片入场后逐张自动翻开。
          点主页右上角的宝箱直接飞入我的卡包。底部「市场」每 5 分钟可领 5 包、2 级开放 15 分钟防重货架、10 级解锁每小时免费黄金包（多项可领时支持一键领取全部），还可在「卡包兑换」回收、按 1/5/全部快捷兑换或一键全部置换目标卡包。
        </p>
      </div>
      <div>
        <BookOpen />
        <p>
          <b>点亮图鉴</b>
          开包即保存。下方可切换顺序翻开、暂停或全部翻开（支持 `Space` 切换顺序/暂停与 `→` 翻下一张），批量开包翻完后可在顶部稀有度战果条一键跨页直筛高阶卡；返回主页后会在经验条旁播报本次经验与升级宝箱。库存包的 N 卡是可试听的原创旋律，UC
          及以上按歌曲热度评级匹配真实录音，收齐后仍能收集旋律。「录音专题」每包至多 3 张，只收录未拥有的真实录音。
        </p>
      </div>
      <div>
        <Disc3 />
        <p>
          <b>集齐专辑</b>专辑只计入指定录音。收集满 70% 后，可以自选本专辑缺少的 1
          张卡。每张专辑仅限一次，机会可保留。
        </p>
      </div>
      <div>
        <Headphones />
        <p>
          <b>试听歌曲</b>点卡片可以单独试听。翻完本页后可按稀有度筛选，试听或保存本批曲目，保存后点「查看歌单」直接打开。
          在图鉴中，顺序试听、随机试听和加入歌单都包含各页符合筛选的已收集曲目。专辑按指定录音和曲序整理。
          在播放队列中可点喜欢、加入歌单。原创旋律支持暂停、继续和拖动进度条。
          想回听时，在「收藏室 → 开包记录」选择对应批次。原创旋律可以连续播放，真实录音需点击 Apple Music
          播放器，曲目可用性因网络与地区而异。
        </p>
      </div>
      <div>
        <LibraryBig />
        <p>
          <b>定向收集</b>
          在「图鉴 → 收藏室」按地区、流派和年代组合专题，或从心愿单收集指定版本。拿到首张录音还会解锁该歌手专题。
        </p>
      </div>
      <div>
        <Layers />
        <p>
          <b>收藏报告</b>
          查看喜欢的录音与旋律，在「收藏成就」中查看勋章进度。集齐当前曲库里某位歌手或某张专辑的全部指定录音，就能看到对应的纪念卡。
        </p>
      </div>
      <div>
        <HardDrive />
        <p>
          <b>本地存档</b>收藏只保存在当前浏览器和网站地址下。清除站点数据前请到「收藏室 →
          存档管理」导出备份。
        </p>
      </div>
      <footer>100B MUSIC　/　V0.25</footer>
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
  const [playlistTarget, setPlaylistTarget] = useState<string>()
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
  useEffect(() => {
    if (!error || loadingError) return
    const id = window.setTimeout(() => update({ error: '' }), 4500)
    return () => window.clearTimeout(id)
  }, [error, loadingError])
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
    setRoomTab('artists')
    go('room')
  }
  function showPlaylist(id: string) {
    const session = useSession.getState()
    if (session.busy || !session.playlists.some((list) => list.id === id)) return
    go('room')
    setRoomTab('playlists')
    setPlaylistTarget(id)
  }
  function showTopic(facets: Facets) {
    setTopicFacets(facets)
    setRoomTab('topics')
    go('room')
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
              onClick={() => go('collection')}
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
          go={(next) => (next === 'albums' ? showAlbum(available?.album.albumId || selectedAlbum) : go(next))}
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
          inRoom={page === 'room'}
          home={() => go(page === 'room' ? 'room' : 'packs')}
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
          viewTopics={() => {
            setRoomTab('topics')
            go('room')
          }}
        />
      ) : !catalogReady ? (
        <main className="empty" role="status">
          正在载入曲库索引…
        </main>
      ) : page === 'albums' ? (
        <Albums
          owned={items}
          progress={progress}
          selected={selectedAlbum}
          select={setSelectedAlbum}
          explore={explore}
          show={(record) => openRecord(record)}
        />
      ) : page === 'collection' ? (
        <Collection
          owned={items}
          show={(record) => openRecord(record)}
          showMelody={(melody) => openMelody(melody)}
          explore={() => go('packs')}
          melodiesMode={libraryMode}
          setMode={setLibraryMode}
        />
      ) : null}
      {profileReady && catalogReady && !loadingError && page === 'room' && (
        <div hidden={hasBatch}>
          <Suspense
            fallback={
              <div className="empty" role="status">
                正在打开收藏室…
              </div>
            }
          >
            <Room
              tab={roomTab}
              select={(tab) => {
                setPlaylistTarget(undefined)
                setRoomTab(tab)
              }}
              show={(record) => openRecord(record)}
              showMelody={(melody) => openMelody(melody)}
              showAlbum={showAlbum}
              showArtist={showArtist}
              initialPlaylistId={playlistTarget}
              initialArtist={artistJump.name}
              artistJumpSeq={artistJump.seq}
              topicFacets={topicFacets}
              onTopicFacetsChange={setTopicFacets}
            />
          </Suspense>
        </div>
      )}
      {profileReady && !loadingError && (
        <LiveGameNav page={page} busy={busy} go={go} reward={!!available} />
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
      {error && !loadingError && (
        <p className="toast" role="alert" onClick={() => update({ error: '' })} title="点击关闭提示">
          {error}
        </p>
      )}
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
