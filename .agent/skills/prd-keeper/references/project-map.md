# 项目地图

`100bmusic` 位于 `d:\work\100bmusic`。产品是免登录的单曲录音收藏网页。

| 路径 | 内容 | PRD |
| --- | --- | --- |
| `data/`、`data/covers.json`、`tools/cmd/checkcovers/`、`data/latest.json`、`web/qa/scale.test.ts`、`tools/cmd/catalog/`、`tools/cmd/ingest/`、`tools/internal/catalog/`、`tools/internal/catalog/shards.go`、`web/public/catalog.index.json`、`web/public/catalog-parts/`、`web/src/catalogIndex.ts`、`web/src/musicEditorial.ts`、`web/src/catalogLoader.ts`、`web/src/catalogParseWorker.ts`、`web/src/catalogShards.ts`、`web/src/RecordingData.tsx` | 曲库来源、专辑目标表、Go 1.25 导入、SQLite 快照、批量导入缓存、版本审核和上新、分片与检索文件、预索引缓存（含惰性 `CatalogMeta.artistMeta`）、离线中文音乐百科与档案推导引擎（`musicEditorial.ts`）、SWR 缓存优先 + Web Worker 后台解压与流式分片按需加载、内置版、JSON 与 gzip 发布及缓存读取 | [曲库](../../../../docs/prd/modules/catalog.md) |
| `web/src/`、`notifications.ts`、`NotificationCenter.tsx`、`notifications.css`、`vfxEngine.ts`、`RevealFx.tsx`、`Collection.tsx`、`Artists.tsx`、`Albums.tsx`、`TopicBrowser.tsx`、`Melodies.tsx`、`WaveArt.tsx`、`Sky.tsx`、`skyField.ts`、`Pack3D.tsx`、`packMesh3d.ts`、`ChestFly3D.tsx`、`CosmicSelect.tsx`、`DetailOverlay.tsx`、`ui-controls.css`、`Artwork.tsx`、`covers.ts`、`web/public/`、`web/cover-art/`、`web/src/cover-map.json`、`web/vite.config.ts` | React、TypeScript、Vite、Dexie，Cosmic Vinyl Atelier 设计体系、扁平五栏图鉴架构（`Navigation.tsx` 歌曲/歌手/专辑/分类/我的 + `main.tsx` 全站双向钻取）、统一顶部毛玻璃浮动通知中枢（`popover="manual"`）、统一零过曝体积光 Canvas 2D 特效引擎、持久化 GPU WebGL 3D 箔包与全屏 3D 宝箱飞包、宽敞平铺 3D 浮空顺序翻卡（`Reveal.tsx`）、一镜到底 3D 翻面详情弹窗（`DetailOverlay.tsx`）、歌曲卡片/列表双视图与地区流派筛选（`Collection.tsx`）、歌手视觉目录与三栏个人主页（`Artists.tsx`）、49 专视觉墙与中文导赏（`Albums.tsx`）、分类 Bento 发现与文化导赏（`TopicBrowser.tsx`）、`AlbumPreview.tsx` 与 `Listening.tsx` 中的 Apple Music 播放器 | [开包与图鉴](../../../../docs/prd/modules/collection.md) |
| `web/src/game.ts`、`trophies.ts`、`trophyVisual.ts`、`trophyPrimitives.ts`、`trophySculptA.ts`、`trophySculptB.ts`、`trophyMesh3d.ts`、`trophyShelfLive.ts`、`vfxEngine.ts`、`Trophy3D.tsx`、`TrophyPage.tsx`、`TrophyArt.tsx`、`AwardStage.tsx`、`trophy.css`、`web/public/trophies/`、`PlayerPanel.tsx`、`PackExchange.tsx`、`supply.css`、`melody.ts`、`Melodies.tsx` | 九档概率、等级、宝箱批量领取、市场免费补给、卡包回收与一键全部置换、真 360° 程序化 3D 雕塑与 Studio GGX PBR WebGL 奖杯展柜（含列表单上下文实时 3D 晃动、双层体积光 Canvas 2D 舞台照明与全卡片整体一镜到底展开/收起）及顶部浮动颁奖通知、原创旋律 | [概率与成长](../../../../docs/prd/modules/discovery.md) |
| `web/src/Room.tsx`、`BatchMusic.tsx`、`LibraryMusic.tsx`、`Playlists.tsx`、`playlistPage.ts`、`PlaylistActions.tsx`、`PlaylistLink.tsx`、`QueuePlayer.tsx`、`QueueDrawer.tsx`、`QueueCollection.tsx`、`tracks.ts`、`playlist.ts`、`Showcase.tsx`、`MedalBook.tsx`、`achievements.ts`、`History.tsx`、`SaveManager.tsx`、`profile.ts`、`backup.ts`、`library.ts` | 精简五栏「我的」个人中心（收藏概览、我的歌单、心愿单、开包记录、存档管理；`RoomTab` 兼容历史 `'artists' \| 'topics'`）、展示墙、勋章、纪念卡、整批试听与保存、跨五栏歌单直达与现场返回、队列检索与播放控制、开包历史、存档升级与备份恢复 | [收藏室与本地备份](../../../../docs/prd/modules/room.md) |
| `.github/workflows/deploy-pages.yml` | GitHub Actions 自动构建常规静态版 `web/dist/` 并发布到 GitHub Pages | [架构说明](../../../../docs/prd/architecture.md) |
| `.agent/skills/prd-keeper/`、`docs/prd/` | 项目工作流、模块、历史记录 | [PRD 总入口](../../../../docs/prd/README.md) |

## 常用命令

从项目根目录运行，详细步骤见[项目说明](../../../../README.md)。

- 前端安装与开发用 `npm --prefix web ci` 和 `npm --prefix web run dev`。局域网试玩用 `npm --prefix web run preview:lan`，仅向指定私网地址提供构建产物。
- 曲库发布用 `npm --prefix web run catalog`，维护录音 CSV、专辑目标表、封面引用、上新清单与静态 JSON 的一致性。可选的 `npm --prefix web run verify:scale` 仅用于本机联网增量验证。
- 前端回归和构建用 `npm --prefix web test` 和 `npm --prefix web run build`。静态托管 `web/dist/`。
- Go 侧用 `go -C tools test -count=1 ./...` 和 `go -C tools vet ./...`。
- 治理校验用 `python .agent/skills/prd-keeper/scripts/check_prd_keeper.py --log-file docs/prd/prd_log/YYYYMMDD-{git-user}.md`，按实际日志文件名替换。

进度保存在浏览器，玩家可以自行导出 JSON 备份。`.temp/catalog.db` 可以由导入器重新生成。用户与项目约束从根目录 `AGENTS.md`、技能工作流和当前需求读取。
