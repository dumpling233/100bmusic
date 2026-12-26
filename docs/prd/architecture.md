# 架构说明

## 以 100B VTubers 为参考的数据分层

2026-12-18 核对公开页面与站点说明。以下区分直接观察、全站资料和未公开的实现，便于后续维护者判断参考范围。

| 观察面 | 原站公开证据 | 100B Music 的实现 |
| --- | --- | --- |
| 公共名录 | 打开 [100B VTubers](https://laplace.live/100bv) 后，浏览器资源列表显示一次 fetch，地址为 [vtuber-roster](https://workers.vrp.moe/laplace/vtuber-roster)。当时图鉴显示 9,899 位真实主播。规则说明真实主播资料与人气会更新，虚构主播按生涯月份记录。 | 曲库独立于进度。常规版用静态 JSON 充当公共名录，支持站内文件或独立静态地址。内置版由构建工具将同一份名录写入 JS。原创旋律使用本地种子。 |
| 浏览器 | [技术栈](https://laplace.live/about) 列出 React、Next.js、Zustand、Dexie 和 IndexedDB。[隐私说明](https://laplace.live/privacy) 确认该站会在浏览器保存偏好、收藏、列表和部分媒体元数据。没有公开逐项说明这款游戏的表结构和存档同步机制。 | React 和 Zustand 负责界面和会话，Dexie 在本机执行收藏、成长、歌单和存档事务。音效偏好放在 localStorage。 |
| 服务与中间层 | 页面与名录使用两个域名。独立读取名录时遇到访问验证，未获得可审计的响应结构。全站技术栈包括多种服务和数据库，[官方仓库](https://github.com/orgs/laplace-live/repositories)中未找到可核对的完整游戏实现。域名本身不能证明使用某种 Worker、数据库、CDN 缓存策略或刷新周期。 | 只部署静态文件，可使用静态托管方的 CDN。Go 与 SQLite 仅在整理数据时运行。不依赖原站，也没有在线业务服务、账号或存档上传接口。 |

```text
维护端    发行版编号、本地 Lookup 或维护端缓存 → Go 批量处理 → 审核录音、专辑、配额、上新和封面引用清单
发布端    Go 校验与 SQLite 快照 → 静态索引、详情分片、搜索文件与兼容整库 → Vite 静态站点或内置曲库版
浏览器    曲库校验 → Zustand 会话 ↔ Dexie / IndexedDB 个人进度 ↔ 本机 JSON 备份
封面      经校验的 Apple 封面引用或发行版 ID → 浏览器按需加载公开缩略图（主源 is1-ssl.mzstatic.com，兼容 Cover Art Archive）→ 失败显示原创封套
试听      原创旋律 → 本机 Web Audio        真实录音或专辑 → 点击后加载 Apple Music
```

普通版单独发布曲库。先上传新分片和搜索文件，再发布兼容整库，最后切换索引，保留历史引用的文件。内置版启动时没有单独的曲库请求，曲目调整需重新构建和发布。两种方式的公开曲目均可被浏览器读取。不要把密钥、管理凭据或玩家数据编入名录。

默认交付采用独立静态名录。浏览器每次启动读取可用目录，按录音 ID 关联本机进度，页面运行中不轮询。仅更新标题时原有喜欢和歌单直接显示新标题。暂时下架的录音保留本机记录，相同 ID 恢复后可重新关联。公共目录重新发布无需上传或迁移个人存档。参见 [跨版本会话测试](../../web/src/rosterSession.test.ts)。

## 系统结构

| 层次 | 实现与职责 |
| --- | --- |
| [曲库](modules/catalog.md) | `data/recordings.csv`、`data/albums.json` 和 `data/latest.json` 由 Go 1.25 命令行导入器读取。`tools/internal/catalog` 在可重建的 SQLite 中校验、关联专题、地区、流派及 Apple Music 单曲编号并发布版本化 JSON。 |
| [开包与图鉴](modules/collection.md) | `web/` 使用 React、TypeScript 和 Vite。`catalogParseWorker.ts` 与 `catalogLoader.ts`（`loadDirectoryFast`）以 SWR 缓存优先 + `<link rel="preload">` + 独立 Web Worker 后台解压解析 898 KB 轻索引并按压缩态写入 Cache Storage；`catalogIndex.ts` 基于 `WeakMap` 预构建 7.7 万曲索引缓存及惰性 `CatalogMeta.artistMeta`（O(1) 歌手地区/流派/年代检索）；`musicEditorial.ts` 提供离线中文音乐百科（130 组精编歌手介绍、49 专中文导赏、15 地区 / 11 流派文化档案、`getArtistProfile`、`groupArtistAlbums*`、`getAlbumEditorial` 与 `getTrackEditorialNote`）；`packMesh3d.ts`、`Pack3D.tsx`、`ChestFly3D.tsx` 提供持久化零泄漏 WebGL 单例池与 3D 箔包/宝箱飞包；`Reveal.tsx`、`RevealFx.tsx`、`vfxEngine.ts`、`CardFace.tsx` 与 `reveal.css` 实现宽敞 2/3/4/5 列平铺 3D 浮空顺序翻卡（未翻正面惰性挂载 + 落位卸背展平 2D + 实时自动滚动跟随）与单画布沿边体积光爆发；`DetailOverlay.tsx` 提供贯穿全项目的卡牌一镜到底 3D 翻面展开与原路回退；`notifications.ts` 与 `NotificationCenter.tsx` 提供基于 `popover="manual"` 顶层渲染的统一顶部毛玻璃浮动通知中枢；`Collection.tsx` 提供「歌曲」卡片墙/列表双视图、地区流派筛选与增强 `Details`，`Artists.tsx` 提供顶级「歌手」视觉目录与三栏个人主页，`Albums.tsx` 提供顶级「专辑」视觉墙与 49 专导赏，`TopicBrowser.tsx` 提供顶级「分类」视觉 Bento 与文化导赏横幅；`main.tsx` 与 `Navigation.tsx` 实现扁平五栏图鉴路由（`Page = 'packs' \| 'collection' \| 'artists' \| 'albums' \| 'topics' \| 'room' \| 'trophies' \| 'supply'`）、GPU 滑动激活底栏与全站跨栏钻取及歌单现场恢复。 |
| [概率与成长](modules/discovery.md) | `game.ts` 计算对齐 100B VTubers 的九档概率（`N..SEC`）、经验、货架、10 级黄金补给、市场可领计数及卡包回收兑换定价，`trophies.ts` 定义 64 枚成长奖杯，`trophyVisual.ts`、`trophyPrimitives.ts`、`trophySculptA.ts`、`trophySculptB.ts`、`trophyMesh3d.ts`、`trophyShelfLive.ts`、`vfxEngine.ts`、`Trophy3D.tsx`、`TrophyArt.tsx`、`TrophyPage.tsx` 与 `AwardStage.tsx` 基于六套真 360° 程序化实心 3D 雕塑网格、Studio GGX PBR WebGL 1 引擎（列表单上下文离屏实时 3D 晃动渲染池 + 2× 超采样 0° 烘焙 768×768 透明 WebP 回退）与双层体积光 Canvas 2D 舞台照明负责博物馆展柜、全卡片壳体 + 3D 雕塑整体一镜到底展开/收起及颁奖演出（颁奖时通过 `notifications.ts` 弹出顶部 `+N XP` 浮动提示，检视态零常驻经验胶囊），`PlayerPanel.tsx` 与 `PackExchange.tsx` 展示概率规则、简洁主页经验条、3D 宝箱直领飞包、免费补给市场与卡包回收/一键置换商店并将全部瞬时反馈统一汇入 `notify()`。 |
| [收藏室与本地备份](modules/room.md) | `Room.tsx` 按需加载，失败时保留导航并提供重新加载入口。作为顶层「我的」个人中心，可见栏目精简为五个（`收藏概览 / 我的歌单 / 心愿单 / 开包记录 / 存档管理`），同时在 `RoomTab` 类型层面保持对 `'artists' \| 'topics'` 的向后兼容。`LibraryMusic.tsx` 和 `BatchMusic.tsx` 连接图鉴、翻卡结果、历史记录与歌单，`Playlists.tsx`、`playlistPage.ts`、`PlaylistActions.tsx`、`tracks.ts`、`QueuePlayer.tsx`、`QueueDrawer.tsx` 和 `QueueCollection.tsx` 管理歌单与试听队列，`Showcase.tsx` 按当前录音和目标推导概览与纪念卡并支持直达顶级「歌手」主页，`MedalBook.tsx` 与 `achievements.ts` 计算和展示勋章，`History.tsx` 查看开包明细，`SaveManager.tsx` 提供导入导出，`backup.ts` 校验和合并文件。 |
| 本地持久化 | `web/src/library.ts` 通过 Dexie 读写 IndexedDB。浏览器只读取精选目录，不连接 SQLite。 |
| 需求治理 | `.agent/skills/prd-keeper/`、`docs/prd/` 及三个根入口用于需求与变更追踪。 |

## 数据流与故障边界

1. 可先用 `cmd/ingest` 准备候选。可选 Lookup 缓存仅在维护端使用，`review.json` 提供配额与多版录音统计，`latest.json` 记录新增 ID。审核后在 `tools/` 下运行曲库命令并带 `-latest ../data/latest.json -covers ../data/covers.json -gzip -shard-size 100`，发布可独立缓存的 `catalog-parts/`、`catalog.json`、`catalog.index.json` 和对应 gzip 副本。构建将目录与项目自有图片一起复制到 `web/dist/`。重发数据不会写入玩家存档。
2. `session.ts` 在常规静态模式下立即并行启动 IndexedDB `liveQuery(loadProfile)` 与 `catalogLoader.ts` 的 `loadDirectoryFast`（二次访问优先 0ms 网络等待秒读压缩态 Cache Storage + 后台 `no-cache` 静默比对更新；首次访问直接复用 `index.html` 的 `<link rel="preload" as="fetch" href="./catalog.index.json.gz">` 预载流，并交由独立 Web Worker `catalogParseWorker.ts` 后台解压及 `JSON.parse`，不阻塞主线程与 3D 舞台）。`main.tsx` 将个人存档就绪（`profileReady`）与曲库索引就绪（`catalogReady`）解耦：存档读取完成（约 5ms）即可瞬间进入主页 3D 卡包舞台、市场与奖杯页，仅图鉴/专辑/收藏室等待曲库索引就绪；点击开包时若后台索引尚在解析则无缝等待 `catalogPromise` 完成后立刻结算。若配置外置 `VITE_ROSTER_URL`，沿用先读目录再订存档的顺序校验链路。目录错误或存档不可用时显示原因和重试入口。
3. `Explorer.tsx` 按实际库存列出卡包，或切换至录音专题；点击宝箱调用 `claimAllChests()` 后不弹窗，直接通过 Portal 播放从宝箱位置弹出并飞向「我的卡包」的卡包动画，落点触发脉冲反馈。整库路径由 `drawPacks` 直接结算。分片路径下会话开包改由 `drawInstantIndexedPacks` 在单次 IndexedDB 事务内直接依据已校验的轻索引完成全部抽卡、去重、成长、奖励、心愿清理（按交集过滤跳过空心愿删写）与历史落盘，并在拆包 660ms 过场期间后台非阻塞预热首页（至多 60 张）分片，**无论持有几十还是数百卡包均在过场内瞬间切入翻卡页，不再阻塞等待全部命中分片下载**（严格两阶段校验的 `drawIndexedPacks` 仍予保留供接口与单测复核）。`library.ts` 复用全局 `allGroup`、对未拥有档位采用零数组复制的虚拟 swap-pop，并在多包同开时单遍预热所有定向包分桶。`achievements.ts` 根据最终录音主键、旋律总数与本批新卡计算本次新点亮的勋章。`session.ts` 将本次事务产生的经验、升级、宝箱与勋章累积记入 `homeFeedback`，与开包状态原子提交减少重渲染，待返回主页挂载 `PlayerBar` 时在经验条右侧播放增量与升级通知动画。`Reveal.tsx` 统一「我的卡包」与「录音专题」的开包交互：页面最顶部直接展示卡片，使用 `React.memo` 隔离单卡槽位及 `Map` 索引将翻卡开销降至单卡级别；仅对当前页（最多 60 张）通过 `directory.resolveStream` 按分片逐片流式补全未载入的录音详情（已缓存分片经 `directory.peek` 同步直出，弱网未达卡片展示微光占位态，网络失败提供原地重试且已保存收藏不受影响）。批量开包先以覆盖状态错峰入场，再自动逐张顺序翻开至最后一张（7 张及以上采用紧凑平铺网格，每页最多 60 张，翻页不再结算）。点击已翻开的真实录音或原创旋律卡均打开带平滑过渡动画的详情页。`Collection.tsx` 以录音 ID 关联曲库与进度，`galleryIndex.ts` 缓存索引并对常规 ASCII/CJK 跳过高开销 NFKC，配合 `useDeferredValue` 保证搜索输入流畅。首页专题进度仅遍历一遍已拥有集合，同录音可为多个专题计数。
4. `CardFace.tsx` 处理录音和旋律的反光与鼠标反馈。`Card.tsx` 与 `AlbumArt.tsx` 共用 `Artwork.tsx`。`covers.ts` 先按 `coverArt` 拼接固定的 Apple 官方缩略图地址（`is1-ssl.mzstatic.com`）或兼容的 Cover Art Archive 地址。浏览器按需加载，使用 `no-referrer`，加载前显示矢量图案。Vite 在构建时索引 `web/cover-art` 的原创回退资源，`cover-map.json` 可按专辑 ID 或发行信息覆盖本地索引。`ArtworkAlbums` 通过只读映射为归属明确的合作曲目复用同一封套。无匹配的发行版使用矢量底图。图像失败不影响曲库和存档。音效由 Web Audio 合成，设备不支持时仍可操作。`Melodies.tsx` 单独展示原创旋律，`melody.ts` 按种子合成短曲并管理停止和切换。
5. `progress.ts` 按录音 ID 计算进度，`Albums.tsx` 展示曲序、筛选、进度及自选弹窗。`redeemAlbum` 在一次 IndexedDB 读写事务中检查资格与归属、添加录音、记录机会使用并检查其他专辑和奖杯是否同步达标，返回本次新增的奖杯编号。
6. `DetailOverlay.tsx` 实现贯穿全项目的**一镜到底 3D 翻面展开与原路回退**（通过显式 `originFromElement` 或一次性 `captureDetailOrigin` / `consumeCapturedOrigin` 捕获点击源坐标）：从翻卡页、收藏图鉴、原创旋律、展示墙、专辑曲目、组合专题、歌手图鉴、心愿单或开包记录点击任意卡片/曲目时，精准以点击位置为起点隐藏原卡（列表行采用柔和显隐），将卡面放大飞向屏幕中央并绕 Y 轴 3D 翻面 180° 展露详情面板；落地后切换为扁平 `transform: none` 态确保文本与 Apple Music `<iframe>` 100% 锐利；关闭时重测来源位置，未完成的进入过渡直接反向播放，来源消失时改为淡出，来源仍在时，沿原轨迹 3D 翻回卡面并飞回原位后恢复原卡可见。`Collection.tsx` 中的 `Details` 左上角直接显示正方形音乐封面（`<Artwork />`），`Melodies.tsx` 提供结构一致的 `MelodyDetails`。`Listening.tsx` 从可选 `appleMusic` 字段中提取地区和单曲编号，仅构造固定的 Apple Music 站点和嵌入地址，`index.html` 提前对 `embed.music.apple.com` 与 `is1-ssl.mzstatic.com` 建立预连接；卡片详情采用 `embedded` 紧凑模式，弹窗内切换版本复用同一 `<iframe>` 节点（且保留最初点击来源坐标以便关闭原路返回）并展示柔和切曲占位，退出详情瞬间立即卸载 `<iframe>` 停止音频播放（保留框架高度平滑执行 3D 翻回动画），并将「标记喜欢」「加入歌单」「Apple Music」合并到同一行；播放队列沿用按需点击加载模式。翻卡页试听录音前停止本地旋律。`AlbumPreview.tsx` 按已核对的发行版打开官方专辑播放器。平台加载失败不阻塞开包或收藏。

## 分片读取边界

- `session.ts` 保存当前目录快照。分片路径的 `directory.entries` 和整库路径的 `catalog` 由 `recordingIndex` 统一选择。统计、奖励、专辑自选、歌手和组合专题条件、备份归属都基于整份索引，避免把未下载等同于未收录。
- `catalogShards.ts` 校验分片范围、建立录音 ID 到分片与偏移的映射，并直接复用 `locations` 校验专辑目标避免启动期重复建 `Set`。提供 `peek` 同步读取内存热分片、`resolve` 批量读取与 `resolveStream` 按卡序逐片流式回调（分片验证直接比对已校验的索引元数据并检查详情字段，避免重复执行 `isRecordingIndex`）。并发共享相同请求，详情和检索最多并行 12 个任务。内存保留最近使用的 196 个详情分片，检索数据只在搜索后驻留；`catalogLoader.ts` 复用 `TextDecoder`、十六进制查表与 Cache Storage 句柄减少重复开销。Cache Storage 中按内容寻址的历史文件受浏览器配额影响。
- `RecordingData.tsx` 为每个可见列表读取指定录音，失败可原地重试。切换筛选、专辑、歌手和页面后忽略晚到的旧结果。详情与检索不可跨目录静默回退。换版本需刷新页面。加载条件和缓存顺序见[曲库模块](modules/catalog.md)。

## 成长奖杯的统计与结算

- `trophies.ts` 中的每个目标共用一个计数规则和阈值。`trophyProgress` 计算进度，`awardTrophies` 按编号去重后调用 `gainXP`。`trophyParts` 仅在查看组合目标时生成细项。
- `drawTransaction` 复用已收藏主键与常驻曲库索引的遍历，用 `TrophyStats` 累计有效录音数、艺人集合和流派分布。批量开包中每张新增录音仅计一次，每包结束时更新总量和对应包种，再检查奖杯。整批共用一份统计，计算奖杯无需请求详情分片。持久化失败时，计数、奖励及库存一起回滚。
- 个人档案仍使用 IndexedDB v5 与 JSON 备份 v2。`game.openedByPack` 记录 17 种库存包和录音专题的次数，缺失时按零初始化。`game.trophies` 保存获得的编号。加载旧档、导入与自选按实际收藏复核达成条件，已获奖励不重复结算。详见[成长奖杯](modules/discovery.md#成长奖杯)与[导入和合并](modules/room.md#导出和恢复)。

## 本地存档升级

数据库 `100b-music` 从版本 1 升为 2 时，保留原 `owned` 表。新增 `albumRewards` 表，以 `albumId` 为主键，保存解锁时间 `unlockedAt`，使用后记录 `claimedRecordingId` 与 `claimedAt`。时间使用毫秒。资格按稳定专辑 ID 保留。浏览器能读取缺少 `albums` 字段的旧曲库，此时只展示空的专辑页，不删除已存记录。

版本 3 沿用上述两张表，录音新增可选字段 `rarity`。新增 `game` 表保存本地进度和库存，`melodies` 表保存旋律编号、种子、稀有度、时间和喜欢标记。旧卡不追补稀有度。卡包、录音、旋律与自选权益在同一事务中提交，任一写入失败都回滚。免费补给、货架和宝箱分别在事务中复核可用状态。 点击宝箱调用 `claimAllChests`，在同一读写事务中处理当前全部宝箱和所得库存。全部开包按原格式分组写入历史，无需迁移存档。

V0.4 继续沿用存档版本 3。所有旧录音和专辑 ID 原样保留，平台单曲编号只随曲库发布，不进入玩家存档。

V0.5 使用版本 4，增加 `wishes(recordingId, addedAt)` 与 `history(id, openedAt)` 两张表，为 `melodies.seed` 增加唯一索引。历史中的旋律按种子引用，导入改变显示编号后仍能关联。旧存档保留成长与累计统计，明细从首次升级后的开包开始。跨页面对同编号旋律执行喜欢操作前需检查种子。

`profile.ts` 定义存档快照、定向类型和历史容量。导出与实时订阅都由 `loadProfile` 以单个只读事务读七张表。文件内部版本独立于 IndexedDB 与曲库版本。导入前通过 `parseBackupFile` 校验，`restoreBackup` 在单一读写事务中读取原快照、按需合并、重建七张表并复核资格，返回导入前的快照供临时下载。具体规则见[收藏室与本地备份](modules/room.md)。

V0.6 保留曲库版本 1、IndexedDB 版本 4 和备份版本 1。流派与地区随曲库发布。组合专题不持久化筛选条件，历史保存当时的专题名称。

V0.7 继续沿用以上版本。勋章由当前收藏推导，临时结算单的 `achievements` 仅用于当次展示。翻卡顺序和暂停状态留在当前页面。

V0.8 将数据库升级为版本 5，新增 `playlists(id,createdAt)` 表，保存歌单名和按顺序排列的曲目引用。每个条目仅包含 `recordingId` 或 `seed`。备份升至 v2，支持 v1。曲库仍是 schemaVersion 1。Cache Storage 只保存经过校验的公开名录，不参与导出和覆盖。存档管理显示名录来源和规模。

V0.9 新增曲库索引 v2，继续发布兼容整库 v1。IndexedDB 仍为 v5、备份仍为 v2，索引、搜索数据和分片均不写入玩家备份。

V0.10 在整库 v1 和索引 v2 同步发布可选的 `latest` 录音 ID 数组。读取时验证去重和归属，浏览器用集合筛选当前上新。只更新清单时不改变详情和搜索文件哈希。数据库与备份格式不变。批量导入、缓存和万条增量验证见[曲库](modules/catalog.md)，验证脚本在 `.temp/` 下独立生成并清理测试快照。

V0.12 在 CSV 末尾新增可选第 13～14 列 `popularity`（`1..200` 整数热度评分）和 `tier`（`N / UC / R / SR / SSR / UR / SP / SSP / SEC` 九档基准评级），由 Go 写入 SQLite `recording_ratings` 表并随 v1 整库与 v2 轻索引同步发布（兼容 9/10/12 列旧 CSV，不改变原有 ID 与数据库版本 5）。抽卡事务按包种与 `tier` 建 `O(1)` 分桶池匹配同档热门曲目；本地成长表新增 `goldSupplyAt` 与 `tickets` 免费兑换券，读取旧存档和 v1/v2 备份时自动补齐 5→9 档计数与新增字段。主页升级为自定义 WebGL 3D 箔包（`packMesh3d.ts` / `Pack3D.tsx`）与全屏 3D 宝箱飞包（`ChestFly3D.tsx`），并将四大主题曲库同步扩充至与日语前 200 热门音乐人同一量级。

V0.13 参考 100B VTubers 的线上加载与动效架构进行全面性能与表现重构（数据协议与 IndexedDB v5 不变）：`web/public/pack.webp` 保留透明锯齿剪影压缩至 153 KB 并在 `index.html` 与应用启动时预加载解码；新增 `catalogIndex.ts` 预构建曲库缓存，使 `themeProgress`、`ownedCount`、`newAchievements` 降至 `O(已拥有数量)`，抽卡事务按抽中档位惰性过滤分桶彻底消除多包连开的百万次循环扫描；分片并发提升至 12 路、内存热缓存提升至 196 片并复用 Cache Storage 句柄；密集批量翻卡与图鉴网格按需请求 Apple CDN `160x160bb.jpg` 缩略图并释放静止合成层；WebGL 3D 卡包改为持久化单例池（`stage` / `flight`）+ GPU GLSL `hueRotate` 着色器与 `ResizeObserver` 尺寸同步，彻底消除切包重载与移动端 WebGL 上下文耗尽，并 1:1 复刻 100B VTubers 的交互惯性、撕封过场、动态地影、货架倾角与翻卡预热/过冲动效。

V0.14 全面统一全站交互控件与暗夜星穹视觉设计体系：新增 `CosmicSelect.tsx` 与 `ui-controls.css`，将全站 8 个模块内的 12 处原生 `<select>` 全部升级为毛玻璃自定义下拉弹层（Portal 防裁切、视口边缘自动上翻、色点/进度徽标、完整键盘与 ARIA 支持及平滑弹簧动效）；统一全站细星穹滚动条（覆盖 WebKit 与标准 `scrollbar-width/color`）、去除全部数字输入框步进箭头与搜索框原生清除图标、统一 `<progress>` 圆角荧光进度条、将概率面板 `<details>` 改造为动画折叠卡片、统一弹窗关闭按钮与可点击关闭的毛玻璃 Toast 提示，并为页面与栏目切换补充轻量 GPU 合成入场过渡以及全站空态一键重置筛选闭环。

V0.15 彻底解决首次/二次启动白屏等待、大批量开包随包数增长卡顿数秒以及若干前端交互手感与排版漂移问题，并完成全站数据计算与前端渲染系统级性能优化（数据协议、概率算法与 IndexedDB v5 不变）：
- **超大曲库秒开架构**：`main.tsx` 与 `session.ts` 将个人存档就绪与 7.7 万曲索引就绪解耦，首屏约 5ms 即直出主页 3D 舞台、市场与奖杯页；`index.html` 预载 `./catalog.index.json.gz`（898 KB），`catalogLoader.ts` 新增 SWR 缓存优先加载器 `loadDirectoryFast`（按压缩态写 Cache Storage 体积缩减约 15 倍，二次访问零网络等待并后台静默校验更新），并由独立 Web Worker（`catalogParseWorker.ts`）后台解压与 `JSON.parse`，彻底告别启动期「正在打开唱片库…」白屏与主线程掉帧。
- **瞬间批量开包与流式翻卡**：分片模式下会话开包升级为单事务瞬间提交 `drawInstantIndexedPacks`（结合全局共享 `allGroup`、单遍 `warmScopedBuckets` 预热、零数组复制虚拟 swap-pop 抽卡与按交集清理心愿单），彻底移除开包前阻塞等待全部命中分片（最高 194 片）的瓶颈；拆包 660ms 过场期间后台非阻塞预热首页分片，翻卡页仅按当前页（最多 60 张）经 `resolveStream` 逐片流式补全详情并按帧合批渲染，配合 `React.memo` 槽位与 `Map` 索引消除翻卡重渲染与线性查找，`WaveArt` 合并 SVG 路径将每张旋律卡 DOM 节点从 85 降至 13。
- **全站计算与渲染优化**：`catalogIndex.ts` 补充 `positionById`、`bySongId`、`artistGroups` 与轻量 `countUniqueSongs`，重构 `TopicBrowser`、`Artists`、`Showcase`、`Albums`、`History`、`Collection`、`tracks.ts`、`PlayerPanel`、`Explorer`、`main.tsx`（抽离 15 秒市场徽标定时器防根组件空转）及 `Pack3D`/`ChestFly3D`（后台切页暂停 rAF、零逐帧矩阵分配与色值缓存），消除全站隐藏的 7.7 万次全库扫描、超 4,800 个下拉 DOM 节点创建与冗余重渲染。
- **核心交互与视觉精修**：① 移除开包白屏光幕与突然消失下坠观感，将单包、专题与批量开包 100% 统一为「原地浮起 → 3D 翻面 → 轻柔落位」翻卡动效（`card-flip-lift-land`），全站所有卡背、已翻开卡片、图鉴卡与旋律卡共享统一的鼠标 3D 倾斜、光影反光与唱片微微旋转交互；② 重做市场领包点击反馈（`supply.css`），以稳态框体 + 斜向柔光扫过与卡包轻盈上浮取代重沉回弹缩放；③ 全局启用 `scrollbar-gutter: stable` 并将 `.game-nav` 改为对称居中且移除按下缩放，彻底根治底部 Tab 切换时的横向微偏移；④ 全项目所有入口（翻卡、图鉴、旋律、展示墙、专辑、专题、歌手、心愿单、历史）统一接入 `DetailOverlay` 一镜到底 3D 翻面展开与原路飞回动画。

V0.16 在既有数据协议与 IndexedDB v5 基础上进一步完善高频操作闭环、3D 渲染细节与成长浏览体验：WebGL 模式下彻底屏蔽旧 CSS 残留 `.burst` 与 `.release-wave` 射线，同时将 `ChestFly3D` 坐标系对齐 `documentElement.clientWidth`（消除 Windows 17px 滚动条落槽偏移）并启用加法光学拖尾；`library.ts` 新增单事务原子接口 `claimAllMarket(now)`，市场「免费补给」可领 ≥ 2 项时支持一键全领；`galleryIndex.ts` 与 `Collection.tsx` 新增零拷贝默认态的五维排序（默认/稀有度高→低/热度高→低/发行年份升降序）；`trophies.ts` 与 `TrophyPage` 为 15 项奖杯补充结构化实时进度条与计数；`sound.ts` 与 `Reveal.tsx` 实现按稀有度分级的合成翻卡和弦音效（普通双音 / SR+ 四音 / UR+ 五音琶音）；同时消除 `SaveManager` 与 `Albums` 仅剩的两处无选择器根订阅，达成全站 100% 精细 Zustand 订阅。

V0.17 聚焦真实高频浏览与检索交互体验（零数据协议变更）：`Reveal.tsx` 为 ≥ 12 张且含多档的批量开包在翻完后展示全批稀有度汇总筛选条（跨页直接正面筛选本批高阶卡且按需流式补全详情）、为超过 2 页的结果增加 `CosmicSelect` 跳页器，并补充 `Space` 键盘快捷键切换顺序/暂停翻卡；`Collection.tsx`、`main.tsx`、`Room.tsx` 与 `Artists.tsx` 打通「卡片详情歌手名 → 收藏室歌手图鉴」直达联动（自动重置旧搜索/筛选并定位滚动）；`Melodies.tsx` 新增零拷贝默认态的五维排序（默认/稀有度/BPM 升降/编号），`gallery.css` 统一图鉴双下拉桌面并排与移动端双列排版并修复 `.collection-bar button` 样式覆盖；`Albums.tsx` 新增「全部 / 可自选 / 进行中 / 已集齐」进度筛选胶囊与空态一键重置；`History.tsx` 为开包记录中的原创旋律接入一镜到底 3D 翻面详情弹窗。

V0.18 进一步打通全站探索发现闭环、优化组合专题索引性能并增强听歌与开包兑换效率（零数据协议变更）：`catalogIndex.ts` 在 `WeakMap` 缓存中新增 `baseFacets()` 与 `topicCombos()`，使 `TopicBrowser.tsx` 初始挂载零扫描且推荐组合遍历规模从 77,220 条降至 ~200 组，同时 `Collection.tsx`、`main.tsx`、`Room.tsx` 与 `TopicBrowser.tsx` 打通详情页「地区 · 流派」分类直达组合专题并支持收藏室跨栏保留组合条件；`Showcase.tsx` 支持「收藏报告 Top 3 歌手」与歌手纪念卡弹窗直达歌手图鉴；`QueuePlayer.tsx` 新增可折叠轻量曲目清单直跳（零额外分片请求）与左右方向键切歌；`PackExchange.tsx` 为各卡包补充实时持有库存徽标与兑换券充足时的快捷「换 5 包」按钮；`Explorer.tsx` 与 `session.ts` 为多包种库存新增「仅开此类 ×N」批量拆包入口并统一接入 `openedAll` 流式分页与战果筛选。

V0.19 补齐存档管理、我的歌单、奖杯、概率面板与勋章册最后一公里高频体验（零数据协议变更）：`SaveManager.tsx` 支持 HTML5 拖拽 JSON 备份文件预览并自动计算预计合并新增的录音、旋律与歌单数量；`Playlists.tsx` 与 `Room.tsx` 为歌单曲目接入一镜到底 3D 翻面详情弹窗，同时在添加曲目弹窗新增「全选本页 / 取消本页选中 / 清空已选」批量操作；`PlayerPanel.tsx` 为 `TrophyPage` 增加「全部 / 进行中 / 已达成」状态筛选胶囊与待领经验汇总，为 `Odds` 九档概率表增加非线性感知比例可视化概率条；`MedalBook.tsx` 补充总完成度进度条及各筛选态实时计数。

V0.20 聚焦超大曲库防百片并发加载、无障碍焦点闭环与零闪烁渲染细节（零数据协议变更）：`Artists.tsx` 将单歌手与心愿单曲目清单升级为每页 30 条按页懒加载（彻底避免高产歌手一次并发拉取数十至上百个分片），补充歌手完成度进度条并为 870 组歌手目录启用 `content-visibility: auto`；`DetailOverlay.tsx` 记录并在关闭落地后精准恢复焦点至原触发按钮，`Artwork.tsx` 对已命中浏览器内存缓存的封面同步标记已加载消除一镜到底首帧闪烁；新增 `useSearchShortcut.ts` 为收藏图鉴、原创旋律与歌手图鉴统一接入 `/` 快捷键聚焦搜索框与 `Escape` 失焦，`Collection.tsx` 在任意筛选激活态提供一键「重置筛选」胶囊；`History.tsx` 对超 10 张的大批次默认折叠至前 8 张并按需拉取分片（筛选稀有度命中折叠项时自动展开）。

V0.21 完善歌单双向切换、热缓存同步零闪烁与底层稳定性（零数据协议变更）：`PlaylistActions.tsx` 将 `SaveTrack` 升级为基于 Zustand `playlists` 实时统计已入歌单数（跨刷新持久准确）且弹窗中支持直接点击已加入歌单切换移出；`RecordingData.tsx` 的 `useRecordings` 优先检查 `directory.peek` 热缓存，命中全部条目时首帧同步直出跳过异步请求与占位闪烁；`Modal.tsx` 补齐关闭卸载后的焦点自动归位，实现全站所有弹层无障碍闭环；`AlbumPreview.tsx` 为 Apple Music 专辑播放器补充柔和加载态骨架占位；`Pack3D.tsx` 监听 `webglcontextlost` / `webglcontextrestored` 实现 GPU 休眠或上下文丢失时平滑降级 CSS 铝箔包并在恢复后安全重建 WebGL 资源。

V0.22 深化 Web Audio 音频引擎效率、播放进度反馈与缓存/3D 容错自愈（零数据协议变更）：`melody.ts` 为 `describeMelody`（512 条）与 `renderMelody`（16 条 `Float32Array`）引入有界 LRU 缓存实现同种子重放零主线程重算，新增 O(1) 时长计算 `melodyDuration`，并在 `playMelody` 停止节点时安全捕获浏览器 `InvalidStateError`；`sound.ts` 支持 `AudioContext` 关闭后自动重建并在振荡器播放完毕时主动 `disconnect` 节点防长会话内存滞留；`Melodies.tsx` 为旋律详情补充精确时长并新增工具栏一键「重置筛选」按钮，`QueuePlayer.tsx` 新增本地旋律播放实时进度条与起止时间；`catalogLoader.ts` 在 Cache Storage 缓存响应发生非中止/非超时的校验或解析损坏时自动调用 `cache.delete` 自愈清理；`Sky.tsx` 补齐 `[data-modal-open="true"]` 详情浮层鼠标视差屏蔽，`ChestFly3D.tsx` 监听 `webglcontextlost` 在 GPU 丢失时平滑切换至 DOM 飞包回退确保着陆与结束回调稳定完成。

V0.23 的 `Reveal` 与 `History` 通过 `useBatchLibrary` 共用页面内的收藏索引。`BatchMusic` 按原卡序匹配当前可用的录音 ID、旋律种子并去重。试听时才构建队列，未载入的录音保留轻索引，播放到该首时由 `useRecordings` 补齐。`QueuePlayer` 每页渲染最多 30 行，优先显示当前曲目和内存缓存中的曲名，旋律进度单独刷新。`BatchPlaylistDialog` 复用现有 `createPlaylist`、`addPlaylistItems` 事务，提交时复核收藏与目标歌单。曲库格式、IndexedDB v5 和备份 v2 均不变。

V0.24 的 `BatchMusic` 仅保留写入事务返回的歌单 ID，从会话订阅名称，点击「查看歌单」通过 `OpenPlaylistContext` 切到收藏室并按 ID 选中。`QueueCollection` 按当前录音 ID 或旋律种子读取实时收藏状态，`SaveTrack` 在打开弹窗时固定曲目。`playMelody` 返回停止函数并提供音频时钟位置，恢复时从指定秒数建立音源。进度组件独立刷新，拖动过程中只预览位置，松手后按需恢复音源。队列、进度和跳转目标均为临时页面状态，沿用现有曲库与存档格式。

V0.25 在 `LibraryMusic.tsx` 中共用 `MusicActions`。录音与旋律图鉴从分页前的结果取已收藏条目，专辑用目标清单与已加载录音按版本匹配。点击加入歌单时只生成录音 ID 或旋律种子，点击试听时才构造固定队列。轻索引录音由当前播放位置按需解析，随机试听只打乱队列副本。`OpenPlaylistContext` 由应用统一提供，`WaveArt` 独立于旋律图鉴供播放器和卡片共用。沿用既有 IndexedDB 事务和备份协议。

V0.26 在 `Artists.tsx` 按歌手清单顺序取已拥有的录音，使用全库 `positionById` 对齐搜索列。`QueueDrawer.tsx` 与歌单复用 `useTrackSearchData` 和 `trackTextMatcher`。队列搜索只维护命中项在原队列中的下标，渲染一页，读取轻量搜索列或热缓存。缺少搜索列的旧目录仅解析候选录音。`QueuePlayer` 保留播放游标和音源。点击「保存队列」才将完整队列按首次出现顺序转成去重的歌单条目，通过 `BatchPlaylistDialog` 和原事务新建或追加，无需变更存档或增加服务。

V0.27 在 `main.tsx` 记录一次歌单访问的来源、栏目和滚动位置。`Room.tsx` 和图鉴在访问歌单期间用 `hidden` 保留来源视图，返回时恢复滚动位置。`useSearchShortcut` 跳过隐藏的搜索框。另选栏目或刷新后释放来源，无需写入存档。`PlaylistLink.tsx` 按歌单 ID 读取最新名称和可用状态，供图鉴和播放器共同使用。选中「查看歌单」才关闭播放器。`PlaylistActions.tsx` 统一单首与批量选择界面，写入仍沿用原有事务。

V0.28 沿用原有曲库、库存事务、IndexedDB 和备份格式。市场按已保存的库存、货架与冷却时间渲染，不再维护当次访问的入库清单。专辑检索只过滤已有目录。翻卡页按卡片挂载时的揭晓状态决定是否播放入场效果。详情动画由 CSS 过渡结束事件驱动，并保留超时兜底。关闭前保留来源卡面和焦点范围，系统开启减少动态效果时立即结束过渡。

V0.29 的 `PackExchange.tsx` 与 `library.ts` 共用 `previewPackConversion`。提交时在库存事务内重新核对库存和券余额，预览过期则放弃置换。`session.ts` 只在本次会话保留 `trophyCelebration`，汇集开包回执或专辑自选产生的奖杯编号。关闭翻卡页或自选结果后再展示。`AwardStage.tsx` 用原生对话框和 Web Animations 在奖杯原位与舞台之间过渡，退出时重新测量落点，动画取消时用超时恢复交互。`trophy.css` 负责灯光和进度演出，响应减少动态效果设置。

V0.30 采用与 3D 抽卡卡包（`packMesh3d.ts` + `Pack3D.tsx`）一致的制作方式全面重制奖杯系统的全部 64 枚奖杯视觉、3D 交互与博物馆展柜 UI（零存档与概率算法变更）：在 `web/public/trophies/` 下提供 6 套 512×512 透明通道实体 3D 铂金水晶雕塑贴图（对应开包留声机圣杯、包种星环月桂典藏、录音黑胶唱臂、曲风广播电容麦、旋律竖琴高音谱号、稀有度星辉水晶尖碑），总计约 231 KB；新增 `trophyVisual.ts` 统一 64 枚奖杯雕塑映射、四档金属配色、唯一编号（`NO. 01/64`～`NO. 64/64`）与专属光晕色；新增 `trophyMesh3d.ts` 构建闭合 3D 奖杯流形网格并通过独立 WebGL 单例池（`trophy-focus` / `trophy-stage`）防止上下文泄漏；新增 `Trophy3D.tsx` 在聚焦展台与颁奖/详情舞台提供 60fps 悬浮、指针追光、拖拽 360° 惯性旋转与加法混合星光粒子特效，并支持 `webglcontextlost`/`webglcontextrestored` 与减少动态效果自动降级；重制 `TrophyArt.tsx`（淘汰旧极简几何 SVG）与 `TrophyPage.tsx`/`AwardStage.tsx`/`trophy.css`（新增四档金属统计条、星穹瞄准框聚焦展台与 64 枚悬停 3D 倾斜壁龛展柜）。

V0.31 将 3D 奖杯重构为**无玻璃外罩、无重复底座的独立实体 3D 体积挤出雕塑模型**，彻底修复 3x 高分屏移动端模糊与列表/详情视觉割裂（零存档与概率算法变更）：① `web/public/trophies/` 全部 6 套透明 WebP 雕塑贴图由 512×512 升级为 **768×768**（统一底部基线 `730/768`，去除 `pack` 底座倒影与 `record` 边缘光晕，干净镂空 `melody` 琴弦内部孔洞）；② `trophyMesh3d.ts` 移除八角玻璃外罩与重复 3D 底座，改由微拱正反雕塑面 + 40 层 XY 与 64 层 YZ 体积挤出切片（`part = 0/1`，按透明通道精确裁剪并采用统一多尺度梯度法线与平滑铸造金属侧壁，确保 0°/35°/88°/180° 任意角度呈现完整实心金属厚度且无条纹台阶）+ 黄金/虹彩专属 3D 环绕星环（`part = 2/3`）构成独立雕塑，GPU 着色器实现与 CSS 滤镜严格等价的 W3C 四档金属/未达成黑曜石调色、背面底座轮廓内嵌收藏铭刻以及 WebGL 1 非 2 的幂（NPOT）安全的 `LINEAR` + `CLAMP_TO_EDGE` 采样；③ `Trophy3D.tsx` 改为严格读取 CSS 布局尺寸（`clientWidth`/`clientHeight`）并每帧检测尺寸变更，彻底免疫 `AwardStage` WAAPI `scale()` 飞入缩放锁死低分辨率的问题，支持最高 3x DPR 锐利输出，并按 `glHost.clientWidth / host.clientWidth`（`M = 1.24`）动态锁死相机投影；④ `trophy.css` 与 `AwardStage.tsx` 将 `.trophy3d-gl-host` 对齐 `inset: -12%; width: 124%; height: 124%` 并统一列表/聚焦/舞台的 `.award-source`/`.award-slot` 底部间距与轻薄发光底座光盘，优化手机端聚焦卡瞄准角标留白，实现陈列架 → 聚焦展台 → 全屏 3D 舞台 1:1 零跳变「一镜到底」观赏体验。

V0.32 彻底淘汰 2.5D 剪影挤出片层方案，将六大类 64 枚奖杯全面升级为**真 360° 实心程序化 3D 雕塑模型 + Studio GGX PBR WebGL 1 渲染引擎**（零存档、曲库与概率算法变更）：① 新增 `trophyPrimitives.ts` 零依赖 3D 建模工具包（`MeshBuilder` 旋转体/平行传输扫掠管/四棱雕翼叶/环面/多面体切割水晶/统一八角黑曜石金属底座 `addOctagonalPedestal` 与高阶星环 `addOrbitalRings`，全外向 CCW 绕序）与 `trophySculptA.ts`/`trophySculptB.ts`，为六大类别分别构建 3,396–5,596 三角面、真实 Z 轴立体纵深（`>= 0.42`）的纯 3D 实体雕塑（中空 12 瓣留声机水晶圣杯、三环万向节与 46 枚立体月桂叶典藏、前伸 S 形机械唱臂黑胶唱盘、镂空金属格栅内悬水晶音芯的广播电容麦、9 弦天鹅颈竖琴与立体高音谱号、C6 对称六翼八棱大教堂水晶尖碑）；② 重构 `trophyMesh3d.ts` 为持久化单例池 Studio GGX PBR WebGL 1 引擎（按类别惰性构建并缓存独立 VBO/IBO 实现 0ms 切换、解析高对比棚拍软箱 HDRI 环境映射 + Cook-Torrance GGX 镜面分布 + Schlick 菲涅尔 + 6 种物理材质着色器 + ACES 色调映射与 sRGB 伽马输出，支持深度遮挡 3D 轨道星环与确定性 `renderTrophySnapshot` 烘焙接口），通过固定 `TROPHY_CAM_Z = 2.98`、`TROPHY_CENTER_Y = 0.025` 并按 `hostScale` 等比缩放 `tan(fov/2)`（基准 `28°`）确保任意深度 3D 顶点与列表缩略图亚像素 1:1 重合；③ `Trophy3D.tsx` 第 0 帧即零纹理等待直接渲染真 3D 雕塑，保留 CSS 布局尺寸 3x DPR 测量与上下文丢失自愈，并采用 `R = Rz * Rx * Ry` 转盘旋转顺序支持无限制 360° 水平旋转惯性与 ±36° 上下俯仰观赏；④ 直接由真实 `TrophyWebGLRenderer` 在无头 Chromium 下 2× 超采样（`1536×1536 → 768×768`）0° 烘焙全部 6 张透明通道 WebP 列表缩略图（`web/public/trophies/`，统一底座基线 `maxY = 703/768`，38.8–71.1 KB），同步在 `trophy.css` 中将四档金属与未达成黑曜石滤镜校准至与实时 PBR 0° 亚像素/色度 1:1 匹配、静默列表卡片静止态 `color-dodge` 扫光（仅悬停/聚焦激活，虹彩态保留动态彩虹箔）并对齐 `.award-plinth::after` 底座光盘位置。

V0.33 实现**列表已达成奖杯实时 3D 晃动动效**与**打开/收起详情全卡片 + 3D 姿态连续的整体一镜到底过渡**（零存档、曲库与概率算法变更）：① 在 `trophyMesh3d.ts` 新增共享确定性摆动函数 `trophyIdlePose`、错落相位 `trophyPhaseOffset` 与第三池槽 `'trophy-shelf'`，使聚焦展台、列表已达成奖杯与详情舞台锁定同一连续时钟与星轨相位；② 新增 `trophyShelfLive.ts`（`TrophyShelfLiveController`），仅用单个持久化离屏 WebGL 上下文 + `IntersectionObserver`（`rootMargin: '120px 0px'`）只渲染视口内可见的已达成奖杯并同步 `drawImage` 写入卡片内 DOM 2D `<canvas>`，既彻底规避多 WebGL 上下文耗尽与滚动/底栏层级错位，又支持悬停指针微倾、点击瞬时姿态捕获（`getLivePose`）与收起落点前单帧即时补绘（`paintNow`），未达成卡片与减少动态模式继续优雅保持静态 0° 烘焙图；③ 升级 `Trophy3D.tsx` 与 `AwardStage.tsx` / `trophy.css`：将 `AwardStage` 卡片背景与边框抽离为独立 `.award-shell` 层，打开（440ms `cubic-bezier(0.22, 1, 0.36, 1)`）与收起（360ms `cubic-bezier(0.32, 0.72, 0, 1)`）时清除原卡悬停倾斜并隐藏整张源卡（`.is-stage-origin`），同步驱动 `.award-shell`（非均匀缩放至精确卡框）与 `.award-figure`（均匀缩放防 3D 雕塑压扁）两层一镜到底过渡；`Trophy3D` 在 `useLayoutEffect` 首帧前同步绘制实时 3D 画面（`.is-instant` 消除 160ms 淡入残影）、入场直接继承源卡当前 `{ yaw, pitch, roll, floatY }`、收起途中（`returning`）按最短角路径平滑回正至源卡实时摆动姿态（或未达成态 0°）并在开始退场时即唤醒背景展柜继续晃动，实现打开与收起全程零跳变、零闪屏的整体一镜到底观感。

V0.34 完成**统一顶部浮动通知中枢、微信式叠加牌堆→一镜到底 FLIP 翻卡重构、统一体积光 Canvas 2D 特效引擎与 Cosmic Vinyl Atelier 全站设计及性能大改版**（零存档、曲库与概率算法变更）：① 新增 `notifications.ts`、`NotificationCenter.tsx` 与 `notifications.css`，以 `document.body` Portal + `popover="manual"` 顶层提升统一承接全站 8 类瞬时通知（经验/升级/奖杯/勋章/卡包/成功/信息/错误，自动堆叠上限 3 条、去重合并、分级定时销毁与悬停暂停），清除 `PlayerBar` 内联 `.xp-gain-pop`/`.home-milestone` 横幅与 `AwardStage` 检视态持久化 `已获得 +N XP` 胶囊，并将 `session.ts`、`PlayerPanel.tsx`、`PackExchange.tsx`、`PlaylistActions.tsx`、`BatchMusic.tsx`、`SaveManager.tsx`、`Albums.tsx` 及 `AwardStage.tsx` 颁奖提示全部汇入统一通知中枢；② 新增零依赖对象池与离屏羽化纹理的体积光 Canvas 2D 引擎 `vfxEngine.ts`（DPR `<= 2`、空闲停帧、后台暂停、减少动态效果回退），重构 `RevealFx.tsx` 为单画布 `<RevealFxStage mode="fixed" />` 沿卡缘低中心峰值防白屏过曝（`< 0.20`）与快速连翻同源合并，并将 `Trophy3D.tsx` 与 `AwardStage.tsx` 升级为背景+前景双层体积光 Canvas 替代旧版 CSS 旋转风车（`.award-rays`）与方块火花（`.award-sparks`）；③ 重构 `Reveal.tsx` / `reveal.css` / `CardFace.tsx` / `cards.css`，多卡结果默认采用窗口化 `<= 8` 卡槽的微信式叠加牌堆与交互扇形翻卡（支持点击、横划撕翻、`←`/`→`、`Space` 稀有度自适应节拍自动连翻与一镜到底 WAAPI FLIP `扇形 ↔ 平铺` 切换），平铺视图采用移动端 2 列大卡 / 平板 3 列 / 桌面 4～5 列及不透明黑曜磨砂 `.reveal-actions` 底栏，移除卡片动画 `box-shadow` 并实施 `contain: layout style paint`；④ 全站 24 份样式表、`Navigation.tsx`、`Explorer.tsx`、`Sky.tsx` 与 `main.tsx` 统一升级为 Cosmic Vinyl Atelier 深黑曜靛蓝视觉体系（`#070610` 底色、细线边框与顶部镜面高光棱边、GPU 滑动激活胶囊底栏 `.nav-pill`、宽敞移动端 2 列图鉴/旋律网格），移除全局 `box-shadow` 过渡与卡片级 `backdrop-filter`，对长列表启用 `content-visibility: auto`，并让 `Sky.tsx` 与舞台动画在 `<dialog open>`、`[data-modal-open="true"]` 或后台切页时同步彻底暂停。

V0.35 回归**宽敞平铺顺序翻卡模式**，并针对移动端批量连翻实施**立体 3D 浮空翻牌重构、60fps 显存与合成层优化及实时自动滚动跟随**（零存档、曲库与概率算法变更）：① 在 `Reveal.tsx` 与 `reveal.css` 移除扇形模式及相关拖拽/FLIP 逻辑，保留 V0.34 宽敞 2/3/4/5 列响应式网格与不透明吸底操作坞（移动端关闭吸底实时 `backdrop-filter` 模糊消除逐帧重合成）；② 升级平铺翻卡为三段式真 3D 浮空动效（蓄势微倾 → 高空 `z=76–96px` 浮空翻面 + 独立 `.flip-shadow` 动态地影 + `.flip-sheen` 镜面扫光 + R+/SR+ `.flip-rim-glow` 环光 → 缓震落位），翻开途中自动提升 `z-index: 8` 凌驾邻卡上方；③ 实施移动端 60fps 显存瘦身架构：未翻卡片惰性不挂载重型正面 `.face`（仅预热下 2 张），仅正在翻开的 1–2 张卡启用 `perspective` 与 `transform-style: preserve-3d`，落位瞬间自动 `data-settled="true"` 卸载 `.back` 并展平为纯 2D 释放 90%+ 3D 纹理显存；同时仅对高阶 `SR+`（及小批量 `R`）触发全屏 Canvas 体积光爆发，批量「全部翻开」跳过视口外卡片 3D 动画；④ 将顺序翻开节拍调整为更从容舒缓的分档节奏（普通 `420ms` / 批量 `320–360ms` / `SR 580ms` / `SSR 720ms` / `UR/SP/SSP 840ms` / `SEC 980ms`），并修复批量自动连翻缺失滚动跟踪问题——每步经 `requestAnimationFrame` 按安全区计算视口中心目标 `scrollY` 平滑滚动跟随当前翻开行。

V0.36 完成 **Apple Music / 网易云音乐风格的扁平五栏图鉴架构重构与离线中文音乐百科体系建设**（零存档、曲库与概率算法变更）：① 新增 `web/src/musicEditorial.ts` 离线中文音乐百科与档案引擎（130 组经 `catalog.index.json` 核对的精编歌手中文介绍、全部 49 张官方目标专辑中文导赏、全部 15 个地区与 11 种流派文化档案、`getArtistProfile` 全库 870 组动态小传与构成统计、`groupArtistAlbumsFromIndex` / `groupArtistAlbumsFromRecordings` 官方与派生收录专辑分组、`getAlbumEditorial` 与 `getTrackEditorialNote`），并在 `web/src/catalogIndex.ts` 的 `CatalogMeta` 中扩展惰性缓存的 `artistMeta: Map<string, ArtistMeta>` 实现 870 组歌手按地区/流派/年代的 O(1) 零主线程卡顿筛选；② 重构 `Navigation.tsx`、`navigation.css` 与 `main.tsx`：将 `Page` 扩展为 `'packs' | 'collection' | 'artists' | 'albums' | 'topics' | 'room' | 'trophies' | 'supply'`，底部 `GameNav` 保持 4 栏并在 5 个图鉴页统一高亮「图鉴」，顶部 `GalleryNav` 扁平化为单层 5 栏胶囊（`歌曲 / 歌手 / 专辑 / 分类 / 我的`，保留「专辑」自选圆点）；直接顶层挂载 `Artists` 与 `Topics`（共用 `.library-stage` 居中布局）、惰性加载 `Room`，全站打通 `showArtist` / `showAlbum` / `showTopic` 双向直达（含 `<Collection>`、`<Artists>` `onOpenAlbum` / `onOpenCategory` 与 `<Albums>` `showArtist` / `showTopic`）及全五栏统一的歌单返回现场机制；③ 全面升级五大图鉴子页：`Collection.tsx` 新增「卡片墙 ↔ 歌单列表」双视图、地区/流派快捷下拉及含音乐背景注记的增强 `Details`；`Artists.tsx` 升级为地区/风格胶囊视觉目录、分栏/全部歌手墙双模式与「单曲 / 专辑 / 歌手介绍」三栏歌手主页（专辑页兼顾官方完整专辑跳转与按需 60 曲分批水合的收录专辑分组）；`Albums.tsx` 新增地区/风格快筛、即时搜索、视觉封面切换架、49 专视觉专辑墙与全部 49 张专辑可折叠「专辑介绍」中文导赏；`TopicBrowser.tsx` 升级为「热门风格 / 音乐地区」视觉 Bento 发现页、年代快速条与激活态双栏中文音乐文化导赏横幅；`Room.tsx` 将可见个人栏目精简为 5 项（`收藏概览 / 我的歌单 / 心愿单 / 开包记录 / 存档管理`，保留 `RoomTab` 对 `'artists' | 'topics'` 的向后兼容）并升级 `Showcase.tsx` 概览完成度进度条与玻璃 Bento 统计卡。

## 权限、部署与扩展边界

免登录，无常驻应用服务。曲库默认读取站内文件，配置独立文件地址时允许访问该地址。显示封面时浏览器按需直接访问 `is1-ssl.mzstatic.com`（兼容旧版引用时访问 `coverartarchive.org` 及其跳转的归档站点）。仅在打开试听时连接 `embed.music.apple.com` 及其媒体服务，站外跳转使用 `music.apple.com`。第三方播放器访问不需要向本项目提交账户凭据。使用静态 HTTP 服务托管构建目录，资源使用相对路径。仓库内置 `.github/workflows/deploy-pages.yml`，在 `main` 分支变更 `web/**` 或工作流文件及手动触发时，通过 GitHub Actions 构建常规静态版 `web/dist/` 并发布到 GitHub Pages（HTTPS 环境下可直接使用 v2 分片曲库，不同访问地址存档相互隔离）。开发地址固定为 `http://127.0.0.1:5187/`，主机名或端口改变后存档隔离。`preview:lan` 使用 `web/scripts/preview-lan.mjs` 将常规静态构建绑定到单个本机私网 IPv4。HTTP 下无 Web Crypto 时沿用 v1 整库路径，不修改开发服务或防火墙。命令见[项目说明](../../README.md)。

后续扩库沿用稳定的歌曲、专辑与录音 ID。浏览器仍整份读取精选索引，全库文本检索时也需载入整份检索文件。录音详情按需读取，百万级底库应留在离线或服务端，继续向浏览器仅发布精选内容。旋律目前全量加载、前端分页，长期大量积累后应改为按索引分批查询。
