import { beforeAll, describe, expect, it } from 'vitest'
import { getCatalogMeta } from './catalogIndex'
import type { Album, Recording, RecordingIndex } from './library'
import {
  CURATED_ALBUM_NOTES,
  CURATED_ARTIST_BIOS,
  GENRE_EDITORIAL,
  REGION_EDITORIAL,
  getAlbumEditorial,
  getArtistProfile,
  getGenreEditorial,
  getRegionEditorial,
  getTrackEditorialNote,
  groupArtistAlbums,
  groupArtistAlbumsFromIndex,
  groupArtistAlbumsFromRecordings,
} from './musicEditorial'

type RawCatalogIndex = {
  entries: RecordingIndex[]
  albums: Album[]
}

let realAlbums: Album[] = []
let realIndex: RawCatalogIndex = { entries: [], albums: [] }

beforeAll(async () => {
  const fsSpecifier = 'node:fs/promises'
  const fs = (await import(/* @vite-ignore */ fsSpecifier)) as {
    readFile: (path: URL, encoding: string) => Promise<string>
  }
  const [albumsRaw, indexRaw] = await Promise.all([
    fs.readFile(new URL('../../data/albums.json', import.meta.url), 'utf8'),
    fs.readFile(new URL('../public/catalog.index.json', import.meta.url), 'utf8'),
  ])
  realAlbums = JSON.parse(albumsRaw) as Album[]
  realIndex = JSON.parse(indexRaw) as RawCatalogIndex
})

describe('musicEditorial 音乐百科与真实曲库一致性', () => {
  it('覆盖全部 49 张官方目标专辑的中文专辑介绍，且无失效 albumId', () => {
    expect(realAlbums).toHaveLength(49)
    expect(realIndex.albums).toHaveLength(49)

    const validIds = new Set(realAlbums.map((a) => a.albumId))
    for (const album of realAlbums) {
      const note = CURATED_ALBUM_NOTES[album.albumId]
      expect(note, `缺少目标专辑介绍: ${album.albumId} (${album.artist} - ${album.title})`).toBeDefined()
      expect(note.headline.length).toBeGreaterThanOrEqual(8)
      expect(note.summary.length).toBeGreaterThanOrEqual(40)
      expect(note.styleNotes.length).toBeGreaterThanOrEqual(15)
      expect(note.eraContext.length).toBeGreaterThanOrEqual(15)
      expect(note.keyTracks.length).toBeGreaterThanOrEqual(2)
      expect(note.tags.length).toBeGreaterThanOrEqual(3)
    }

    for (const id of Object.keys(CURATED_ALBUM_NOTES)) {
      expect(validIds.has(id), `存在未对应真实曲库的 albumId: ${id}`).toBe(true)
    }
  })

  it('精选歌手传记不少于 60 组，全部精确存在于真实曲库，且覆盖全部官方专辑歌手', () => {
    const catalogArtists = new Set(realIndex.entries.map((e) => e.artist))
    const curatedNames = Object.keys(CURATED_ARTIST_BIOS)
    expect(curatedNames.length).toBeGreaterThanOrEqual(60)

    for (const name of curatedNames) {
      expect(catalogArtists.has(name), `精选歌手名未在 catalog.index.json 精确匹配: ${name}`).toBe(true)
      const entry = CURATED_ARTIST_BIOS[name]
      expect(entry.bio.length).toBeGreaterThanOrEqual(50)
      expect(entry.tags.length).toBeGreaterThanOrEqual(3)
    }

    for (const album of realAlbums) {
      expect(
        CURATED_ARTIST_BIOS[album.artist],
        `官方专辑歌手缺少精选传记: ${album.artist}`,
      ).toBeDefined()
    }
  })

  it('曲库全部真实地区与流派均有精选百科元数据及合法主题色', () => {
    const regions = new Set<string>()
    const genres = new Set<string>()
    for (const entry of realIndex.entries) {
      if (entry.region) regions.add(entry.region)
      if (entry.genre) genres.add(entry.genre)
    }

    for (const region of regions) {
      expect(REGION_EDITORIAL[region], `缺少地区百科: ${region}`).toBeDefined()
      const info = getRegionEditorial(region)
      expect(info.accent).toMatch(/^#[0-9a-f]{6}$/i)
      expect(info.description.length).toBeGreaterThanOrEqual(30)
      expect(info.tags.length).toBeGreaterThanOrEqual(3)
    }

    for (const genre of genres) {
      expect(GENRE_EDITORIAL[genre], `缺少流派百科: ${genre}`).toBeDefined()
      const info = getGenreEditorial(genre)
      expect(info.accent).toMatch(/^#[0-9a-f]{6}$/i)
      expect(info.description.length).toBeGreaterThanOrEqual(30)
      expect(info.tags.length).toBeGreaterThanOrEqual(3)
    }

    // 未知地区/流派亦优雅降级
    const fallbackRegion = getRegionEditorial('南极洲')
    expect(fallbackRegion.label).toBe('南极洲')
    expect(fallbackRegion.accent).toMatch(/^#[0-9a-f]{6}$/i)
    const fallbackGenre = getGenreEditorial('实验噪音')
    expect(fallbackGenre.label).toBe('实验噪音')
    expect(fallbackGenre.accent).toMatch(/^#[0-9a-f]{6}$/i)
  })
})

describe('getArtistProfile 歌手档案计算与动态生成', () => {
  it('精选歌手周杰伦返回准确曲库统计、官方专辑数与现场/录音室拆分', () => {
    const meta = getCatalogMeta(realIndex.entries)
    const jayTracks = meta.artistGroups().byName.get('周杰伦')!
    const profile = getArtistProfile('周杰伦', jayTracks, realIndex.albums)

    expect(profile.isCurated).toBe(true)
    expect(profile.primaryRegion).toBe('中国台湾')
    expect(profile.primaryGenre).toBe('流行')
    expect(profile.officialAlbumCount).toBe(5)
    expect(profile.recordingCount).toBe(jayTracks.length)
    expect(profile.studioCount + profile.ostCount + profile.liveCount).toBe(profile.recordingCount)
    expect(profile.liveCount).toBe(5)
    expect(profile.yearMin).toBeLessThanOrEqual(2001)
    expect(profile.yearMax).toBeGreaterThanOrEqual(2020)
    expect(profile.activeSpan).toContain('–')
    expect(profile.shortBio.length).toBeGreaterThan(10)
    expect(profile.editorialBio).toBe(CURATED_ARTIST_BIOS['周杰伦'].bio)
    expect(profile.styleTags.length).toBeGreaterThanOrEqual(3)
    expect(profile.highlights.length).toBeGreaterThanOrEqual(2)

    const tierSum = Object.values(profile.tierCounts).reduce((a, b) => a + b, 0)
    expect(tierSum).toBe(profile.recordingCount)
  })

  it('影视配乐大师 Hans Zimmer 准确计入 ostCount', () => {
    const meta = getCatalogMeta(realIndex.entries)
    const zimmerTracks = meta.artistGroups().byName.get('Hans Zimmer')!
    const profile = getArtistProfile('Hans Zimmer', zimmerTracks, realIndex.albums)

    expect(profile.isCurated).toBe(true)
    expect(profile.ostCount).toBe(zimmerTracks.length)
    expect(profile.studioCount).toBe(0)
    expect(profile.officialAlbumCount).toBe(2)
  })

  it('未人工精选的任意曲库歌手也能生成自然流畅的动态中文介绍，且空列表不崩溃', () => {
    const meta = getCatalogMeta(realIndex.entries)
    const uncurated = meta.artistGroups().list.find((g) => !CURATED_ARTIST_BIOS[g.name])!
    expect(uncurated).toBeDefined()

    const profile = getArtistProfile(uncurated.name, uncurated.tracks, realIndex.albums)
    expect(profile.isCurated).toBe(false)
    expect(profile.editorialBio).toContain(uncurated.name)
    expect(profile.editorialBio.length).toBeGreaterThanOrEqual(50)
    expect(profile.shortBio.length).toBeGreaterThanOrEqual(15)
    expect(profile.styleTags.length).toBeGreaterThanOrEqual(2)
    expect(profile.highlights.length).toBeGreaterThanOrEqual(1)
    expect(profile.regionBreakdown.reduce((s, x) => s + x.ratio, 0)).toBeCloseTo(1, 4)

    const empty = getArtistProfile('空歌手', [], [])
    expect(empty.yearMin).toBeNull()
    expect(empty.yearMax).toBeNull()
    expect(empty.activeSpan).toBe('年代未标')
    expect(empty.recordingCount).toBe(0)
  })
})

describe('groupArtistAlbums* 衍生专辑与年代分组引擎', () => {
  const targetAlbums: Album[] = [
    {
      albumId: 'alb-official',
      title: '官方精选辑',
      artist: '测试乐队',
      year: 2020,
      trackCount: 2,
      recordingIds: ['r-off-1', 'r-off-2'],
    },
  ]

  const indexTracks: RecordingIndex[] = [
    { recordingId: 'r-off-1', songId: 's1', artist: '测试乐队', year: 2020, genre: '摇滚', region: '日本', themes: ['asia'] },
    { recordingId: 'r-off-2', songId: 's2', artist: '测试乐队', year: 2020, genre: '摇滚', region: '日本', themes: ['asia'] },
    { recordingId: 'r-era-1', songId: 's3', artist: '测试乐队', year: 2024, genre: '摇滚', region: '日本', themes: ['asia'] },
    { recordingId: 'r-era-2', songId: 's4', artist: '测试乐队', year: 2022, genre: '摇滚', region: '日本', themes: ['asia'] },
    { recordingId: 'r-era-3', songId: 's5', artist: '测试乐队', year: 2015, genre: '流行', region: '日本', themes: ['asia'] },
    { recordingId: 'r-era-4', songId: 's6', artist: '测试乐队', year: 2008, genre: '摇滚', region: '日本', themes: ['asia'] },
  ]

  const fullRecordings: Recording[] = [
    {
      ...indexTracks[0],
      title: '官方曲 1',
      album: '官方精选辑',
      track: 1,
      version: '录音室版',
    },
    {
      ...indexTracks[1],
      title: '官方曲 2',
      album: '官方精选辑',
      track: 2,
      version: '录音室版',
    },
    {
      ...indexTracks[2],
      title: '午夜序曲',
      album: 'Midnight Echo',
      track: 1,
      version: '录音室版',
      coverArt: 'apple/Music126/v4/aa/bb/cc/midnight.jpg',
    },
    {
      ...indexTracks[3],
      title: '午夜序曲 (Live)',
      album: 'midnight echo ',
      track: 2,
      version: '现场版',
      songId: 's3',
    },
    {
      ...indexTracks[4],
      title: '星海单曲',
      album: 'Starlight Single',
      track: 1,
      version: '录音室版',
      coverArt: 'apple/Music126/v4/aa/bb/cc/star.jpg',
    },
  ]

  it('groupArtistAlbumsFromIndex 拆分官方专辑并按年代聚合剩余轻量索引曲目', () => {
    const discography = groupArtistAlbumsFromIndex('测试乐队', indexTracks, targetAlbums)
    expect(discography.officialAlbums).toHaveLength(1)
    expect(discography.officialAlbums[0].albumId).toBe('alb-official')
    expect(discography.uncoveredTrackCount).toBe(4)
    // 4 个不同年份 -> 按年代聚合为 2020 / 2010 / 2000 三个年代合集
    expect(discography.derivedAlbums).toHaveLength(3)
    expect(discography.derivedAlbums.every((d) => d.kind === 'era')).toBe(true)
    expect(discography.derivedAlbums[0].title).toBe('2020 年代收录合集')
    expect(discography.derivedAlbums[0].trackCount).toBe(2)
  })

  it('groupArtistAlbumsFromRecordings 按真实 album 名称归一化分组并保留封面、曲序与多版本统计', () => {
    const discography = groupArtistAlbumsFromRecordings('测试乐队', fullRecordings, targetAlbums)
    expect(discography.officialAlbums).toHaveLength(1)
    expect(discography.uncoveredTrackCount).toBe(3)
    expect(discography.derivedAlbums).toHaveLength(2)

    const albumGroup = discography.derivedAlbums[0]
    expect(albumGroup.kind).toBe('album')
    expect(albumGroup.trackCount).toBe(2)
    expect(albumGroup.songCount).toBe(1)
    expect(albumGroup.versionCount).toBe(2)
    expect(albumGroup.coverArt).toBe('apple/Music126/v4/aa/bb/cc/midnight.jpg')
    expect(albumGroup.tracks.map((t) => t.track)).toEqual([1, 2])

    const singleGroup = discography.derivedAlbums[1]
    expect(singleGroup.kind).toBe('single')
    expect(singleGroup.title).toBe('Starlight Single')
    expect(singleGroup.trackCount).toBe(1)
  })

  it('groupArtistAlbums 根据数据类型自动分派索引模式或完整录音模式', () => {
    const fromIdx = groupArtistAlbums('测试乐队', indexTracks, targetAlbums)
    expect(fromIdx.derivedAlbums[0].kind).toBe('era')

    const fromRec = groupArtistAlbums('测试乐队', fullRecordings, targetAlbums)
    expect(fromRec.derivedAlbums[0].kind).toBe('album')
  })
})

describe('getAlbumEditorial 与 getTrackEditorialNote', () => {
  it('官方专辑返回精选导聆，衍生专辑返回动态中文导聆', () => {
    const meta = getCatalogMeta(realIndex.entries)
    const yeHuiMei = realIndex.albums.find((a) => a.albumId === 'jay-ye-hui-mei-2003')!
    const tracks = yeHuiMei.recordingIds.map((id) => meta.byId.get(id)!).filter(Boolean)
    const editorial = getAlbumEditorial(yeHuiMei, tracks)

    expect(editorial.isCurated).toBe(true)
    expect(editorial.region).toBe('中国台湾')
    expect(editorial.genre).toBe('流行')
    expect(editorial.keyTracks).toContain('以父之名')

    const derivedEd = getAlbumEditorial(
      { title: 'Midnight Echo', artist: '未知乐队', year: 2024, trackCount: 2 },
      [
        {
          recordingId: 'x1',
          songId: 'sx1',
          title: '午夜序曲',
          album: 'Midnight Echo',
          track: 1,
          version: '录音室版',
          artist: '未知乐队',
          year: 2024,
          region: '日本',
          genre: '独立音乐',
          themes: ['asia'],
        } as Recording,
      ],
    )
    expect(derivedEd.isCurated).toBe(false)
    expect(derivedEd.region).toBe('日本')
    expect(derivedEd.genre).toBe('独立音乐')
    expect(derivedEd.keyTracks).toEqual(['午夜序曲'])
    expect(derivedEd.summary).toContain('Midnight Echo')
  })

  it('getTrackEditorialNote 针对官方专辑曲目、精选歌手曲目与普通曲目均返回凝练中文注记', () => {
    const meta = getCatalogMeta(realIndex.entries)
    const jayTrack = meta.byId.get('jay-father-studio')!
    const albumNote = getTrackEditorialNote(jayTrack, realIndex.albums)
    expect(albumNote.badge).toContain('叶惠美')
    expect(albumNote.note.length).toBeGreaterThan(20)

    const uncurated = meta.artistGroups().list.find((g) => !CURATED_ARTIST_BIOS[g.name])!.tracks[0]
    const dynamicNote = getTrackEditorialNote(uncurated, realIndex.albums)
    expect(dynamicNote.note.length).toBeGreaterThan(15)
    expect(dynamicNote.tags.length).toBeGreaterThanOrEqual(2)
  })
})

describe('CatalogMeta.artistMeta O(1) 歌手地区/流派/年代预索引', () => {
  it('在合成样本上准确统计主地区、主风格、多地区排序与年份区间并缓存同一 Map', () => {
    const entries: RecordingIndex[] = [
      { recordingId: 'a1', songId: 's1', artist: '跨界歌手', year: 2005, region: '日本', genre: '流行', themes: ['asia'] },
      { recordingId: 'a2', songId: 's2', artist: '跨界歌手', year: 2012, region: '日本', genre: '摇滚', themes: ['asia'] },
      { recordingId: 'a3', songId: 's3', artist: '跨界歌手', year: 2024, region: '北美', genre: '摇滚', themes: ['asia', 'global'] },
    ]
    const meta = getCatalogMeta(entries)
    const map1 = meta.artistMeta
    const map2 = meta.artistMeta
    expect(map1).toBe(map2)

    const info = map1.get('跨界歌手')!
    expect(info).toEqual({
      primaryRegion: '日本',
      regions: ['日本', '北美'],
      primaryGenre: '摇滚',
      genres: ['摇滚', '流行'],
      yearMin: 2005,
      yearMax: 2024,
      decades: [2000, 2010, 2020],
      themes: ['asia', 'global'],
    })
  })

  it('覆盖真实 77,220 条曲库的全部 870 组歌手且 O(1) 可查', () => {
    const meta = getCatalogMeta(realIndex.entries)
    expect(meta.artistMeta.size).toBe(meta.artistGroups().list.length)
    expect(meta.artistMeta.size).toBeGreaterThanOrEqual(800)

    const jay = meta.artistMeta.get('周杰伦')!
    expect(jay.primaryRegion).toBe('中国台湾')
    expect(jay.primaryGenre).toBe('流行')
    expect(jay.yearMin).toBeLessThanOrEqual(2001)
    expect(jay.yearMax).toBeGreaterThanOrEqual(2020)

    const radiohead = meta.artistMeta.get('Radiohead')!
    expect(radiohead.primaryRegion).toBe('英国')
    expect(radiohead.genres).toContain('摇滚')
  })
})
