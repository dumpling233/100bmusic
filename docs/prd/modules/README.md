# 模块索引

| 模块 | 主要路径 | 负责范围 |
| --- | --- | --- |
| [曲库](catalog.md) | `data/`、`data/covers.json`、`tools/cmd/checkcovers/`、`tools/`、`web/public/catalog.json`、`web/public/catalog.json.gz`、`tools/internal/catalog/shards.go`、`web/public/catalog.index.json`、`web/public/catalog-parts/`、`web/src/catalogLoader.ts`、`web/src/catalogShards.ts`、`web/src/RecordingData.tsx` | 曲目来源、标识、专题、专辑清单、平台单曲编号、校验、批量候选、审核与上新清单、分片与检索文件、按需加载、前端内置、压缩发布和缓存回退 |
| [开包与图鉴](collection.md) | `web/src/`、`Navigation.tsx`、`Collection.tsx`、`Albums.tsx`、`Melodies.tsx`、`WaveArt.tsx`、`Sky.tsx`、`skyField.ts`、`Artwork.tsx`、`covers.ts`、`web/public/` | 分层星空背景、远端封面、底部导航、按库存选包、全部开包、横划拆封、顺序翻卡、结果页再开、上新筛选、卡面反馈、收藏与专辑图鉴、专辑目录、原版封面与试听、自选、分页、多词搜索、按版本试听与跳转、本地存档 |
| [概率与成长](discovery.md) | `web/src/game.ts`、`trophies.ts`、`TrophyPage.tsx`、`TrophyArt.tsx`、`AwardStage.tsx`、`trophy.css`、`PlayerPanel.tsx`、`PackExchange.tsx`、`supply.css`、`melody.ts` | 稀有度、库存、市场与货架、升级、奖杯展柜与颁奖动画、一次领完宝箱、旋律发放和试听 |
| [收藏室与本地备份](room.md) | `web/src/Room.tsx`、`BatchMusic.tsx`、`LibraryMusic.tsx`、`Playlists.tsx`、`playlistPage.ts`、`PlaylistActions.tsx`、`PlaylistLink.tsx`、`QueuePlayer.tsx`、`QueueDrawer.tsx`、`QueueCollection.tsx`、`tracks.ts`、`playlist.ts`、`Showcase.tsx`、`MedalBook.tsx`、`achievements.ts`、`TopicBrowser.tsx`、`Artists.tsx`、`History.tsx`、`SaveManager.tsx`、`profile.ts`、`backup.ts`、`library.ts` | 收藏报告、勋章册、纪念卡、整批试听与加入歌单、图鉴跨页试听、歌单直达与返回、歌手跨页试听、队列检索、保存和播放控制、组合专题、歌手任务、心愿、批次记录、统计、导入导出和冲突规则 |
| [PRD Keeper 治理](prd-keeper.md) | `.agent/skills/prd-keeper/`、`docs/prd/` | 需求、架构和日志维护 |

历史变更见 [PRD 日志](../prd_log)。
