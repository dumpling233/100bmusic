# V0.12 曲库来源

[录音表](recordings.csv) 包含 **77,215 首独立歌曲、77,220 个录音版本（覆盖 870 组音乐人/作曲家，30,414 个 Apple 公开封面全覆盖）**。四大主题均衡扩充至与日本前 200 热门音乐人同一量级：
- **华语流行（`mandarin`）**：16,435 条录音（周杰伦、陈奕迅、林俊杰、G.E.M. 邓紫棋、五月天、王菲、陶喆、王力宏、孙燕姿、蔡依林、张学友、张国荣、Beyond、薛之谦、李荣浩、周深、毛不易、林宥嘉、田馥甄、告五人、草东没有派对、万能青年旅店等 200 组华语/港台/新马热门音乐人与乐队）
- **欧美经典（`global`）**：18,994 条录音（Taylor Swift、The Weeknd、Billie Eilish、Bruno Mars、Adele、Ed Sheeran、Coldplay、The Beatles、Michael Jackson、Queen、Daft Punk、Pink Floyd、Radiohead、Linkin Park、Kendrick Lamar、Lana Del Rey 等 200 组欧美热门与殿堂级音乐人）
- **日韩流行（`asia`）**：24,723 条录音（完整覆盖日本热门前 200 组音乐人/组合 + 韩国热门前 55 组 K-Pop/独立音乐人，含 BTS、BLACKPINK、IU、NewJeans、TWICE、SEVENTEEN、aespa、嵐、浜崎あゆみ、サザンオールスターズ、B'z、L'Arc-en-Ciel、乃木坂46、米津玄師、YOASOBI、Mrs. GREEN APPLE 等）
- **影视游戏（`scores`）**：17,068 条录音（180+ 组全球顶级影视、动画与游戏原声作曲家及音乐厂牌，含久石譲、Hans Zimmer、John Williams、坂本龍一、澤野弘之、梶浦由記、菅野よう子、鷺巣詩郎、植松伸夫、下村陽子、岡部啓一、目黒将司、光田康典、祖堅正慶、HOYO-MiX、塞壬唱片-MSR、Toby Fox、C418、Christopher Larkin、Ludwig Göransson、Max Richter 等）
- 保留原有 49 张完整目标专辑（600 首整专指定录音，其中 5 首歌含录音室版与现场版）。

## V0.12 四大主题 Top-200 扩库与客观热度九档评级说明

1. **多区数据拉取与去重**：通过 Apple iTunes Search/Lookup API 与 6 地区（`cn / jp / us / gb / kr / tw`）Apple Music RSS Top 100 实时榜单拉取并缓存于维护端 `.temp/catalog-cache/`；优先保留中国大陆区（`cn`）单曲编号保障国内试听可用率，同时对日本曲目合并日区（`jp`）原生标题、对欧美曲目补全美区（`us`）缺失发行，自动跳过伴奏/卡拉 OK/现场/致敬翻唱/无合法封面的非标准条目并清洗标题中的零宽字符与 BOM。
2. **客观热度评分（`popularity` 1..200）与九档基准评级（`tier`）**：综合艺人分级基准、Apple Music 艺人热门单曲排位（Top 50 实时热度序）、全球 6 区 Top 100 实时在榜加分及旗舰整专曲序加分，并在四大主题内均衡划分九档金字塔：`SEC`（Top 0.35%，272 首，如《七里香》《Billie Jean》《Lemon》《Time》《Hollow Knight》）、`SSP`（696 首）、`SP`（1,428 首）、`UR`（3,242 首）、`SSR`（8,649 首）、`SR`（22,781 首）、`R`（24,710 首）、`UC`（11,583 首）、`N`（3,859 首）。

## 日本热门前 50 音乐人全曲扩库（既有批次记录）

按 Apple [iTunes Lookup](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/LookupExamples.html) 核对并缓存于本机 `.temp/jp-lookup-cache/`，优先保留中国大陆区（`cn`）单曲编号以最大化国内试听可用率，同时以日区（`jp`）原生曲名/专辑名替代罗马音标题并补齐日区独占曲目；自动去重已有曲目、跳过纯伴奏/卡拉 OK/现场/混音等衍生条目，直接提取对应 `is1-ssl.mzstatic.com` 公开封面引用合入 [covers.json](covers.json)（新增 2,354 条发行封面），共计新增 **6,094 条日本录音室曲目**（全部写入 [latest.json](latest.json)）：

- 覆盖 50 组日本近期热门音乐人及组合：Mrs. GREEN APPLE（+150）、YOASOBI（+56）、米津玄師（+99）、Official髭男dism（+102）、Vaundy（+117）、back number（+172）、Ado（+104）、King Gnu（+84）、藤井風（+57）、あいみょん（+119）、RADWIMPS（+238）、ヨルシカ（+141）、ずっと真夜中でいいのに。（+110）、Creepy Nuts（+80）、BUMP OF CHICKEN（+194）、Eve（+211）、Aimer（+128）、LiSA（+140）、宇多田ヒカル（+118）、ONE OK ROCK（+158）、優里（+53）、緑黄色社会（+106）、マカロニえんぴつ（+109）、Saucy Dog（+70）、SEKAI NO OWARI（+111）、星野源（+124）、椎名林檎（+179）、スピッツ（+280）、Mr.Children（+226）、Perfume（+149）、サカナクション（+131）、milet（+96）、幾田りら（+41）、キタニタツヤ（+87）、なとり（+40）、imase（+59）、tuki.（+25）、ちゃんみな（+109）、羊文学（+104）、結束バンド（+26）、ReoNa（+112）、菅田将暉（+74）、MY FIRST STORY（+116）、SUPER BEAVER（+166）、sumika（+135）、Novelbright（+91）、DISH//（+167）、秦基博（+145）、ASIAN KUNG-FU GENERATION（+165）、ポルノグラフィティ（+220）。

---

以下保留 V0.11 原有 1,205 条核心录音与 49 张完整专辑来源说明：

歌名、艺人、发行年份和曲序按下表的 [MusicBrainz 核心数据（CC0）](https://musicbrainz.org/doc/MusicBrainz_Database) 和 Apple Music 公开发行版核对。专题划分、内部编号、简体中文展示和版本标签由项目维护。正式曲库只保存曲目资料、跳转编号和封面引用，不保存歌词、第三方专辑图片或音频文件。

## 试听和版本对应

- 第十列 `appleMusic` 记录小写地区码和单曲数字 ID。可在 [Apple Music 官方嵌入播放器](https://artists.apple.com/support/1117-apple-music-marketing-tools)中试听或打开单曲页。按艺人、发行版、曲序及标题核对，不能仅按歌名匹配。平台可能调整曲库或地区可用性，单曲 ID 不作为项目收藏主键。
- 本期 961 条使用中国大陆区编号，191 条使用美国区，53 条使用台湾区。地区表示已核对的来源，实际播放由平台决定。新增录音无法核对单曲时可留空，前端仅显示站外搜索。
- 试听所用发行版可能包含额外曲目或采用再版母带。例如《21》按标准版 11 首计算，《Interstellar》只取标准版的前 16 首，均不纳入平台额外曲目。《Abbey Road》和《First Love》可对应同一录音的再制版。专辑目标以本地录音清单为准。
- 《以父之名》《晴天》《你听得到》《她的睫毛》《爱情悬崖》各有两版。现场版取自[2004 无与伦比演唱会](https://music.apple.com/cn/album/535913600)，不能点亮《叶惠美》中的录音室版。合唱及合作曲的艺人字段以该专辑主艺人为主。

## 编目规则

- `songId` 标识歌曲，`recordingId` 标识具体录音。修改显示文字时保留这两个编号，同一录音在不同平台发行也共用编号。
- `year` 取所列专辑的首发年。部分歌曲已在此前以单曲发行，部分核对页为后续再版。需要交叉核对时，表中年份链接指向首发记录。
- `track` 按专辑曲序从 1 开始。黑胶跨面连续计数，例如《A Night at the Opera》的 B4 是第 11 首。多碟样本仅选第一碟。
- 华语曲目以简体中文展示。《叶惠美》按[2003 年发行版的音频 CD](https://musicbrainz.org/release/fef45c86-f6f3-3921-ad0e-888046f33f4b)收录 11 首，不计附赠 VCD。中文名按下表所列版本核对。
- 《Palette》采用 [2017 年数字版](https://musicbrainz.org/release/aff45e25-c258-45a1-bd01-fcebff8f2987)的英文曲名，`artist` 统一填写专辑主艺人 IU。第 2 首《Palette》由 G-Dragon 参与演唱，第 4 首《Can’t Love You Anymore》由 IU 和 오혁 合唱。
- [专辑目标表](albums.json) 只包含已收齐曲目的发行版。每个 `albumId` 对应一份按曲序排列的 `recordingIds` 清单，长度应为 `trackCount`。更新显示文字时保留原有专辑编号。其余专辑仅选取部分曲目。

[《晴天》录音室版](https://musicbrainz.org/recording/729c6839-a400-41aa-aeb1-dfe657dc8be2)与[2004 年现场版](https://musicbrainz.org/recording/4e7860ff-72d1-408b-8001-ca5558906942)共享歌曲编号 `jay-sunny-day`。只有前者属于《叶惠美》。

## 组合专题与封面

- `genre` 是主要风格或原声用途，`region` 是音乐市场分区，二者均由项目编目。新马指新加坡与马来西亚，欧洲大陆为英国以外的欧洲分区。影视和游戏原声参考作品的主要制作市场。合作发行归入一个分区，分类不用于判断艺人国籍，也不等于链接中的商店地区码。
- 年代根据表中发行年份向下取整到十年。部分欧美专辑保留英文标题，日文艺名沿用已有分组。对部分发行版省略宣传后缀和冗长副标题，艺人按专辑主署名统一。歌曲标题中的合作信息可保留。
- 专辑封套可使用项目本地提供的授权素材，LIVE 与《七里香》为项目原创示例。程序也可按艺人、发行名和年份生成矢量封套。外部跳转使用已核对的单曲编号，播放器内展示由平台负责。参见 [Apple 官方检索说明](https://performance-partners.apple.com/search-api)。
- [Cover Art Archive](https://musicbrainz.org/doc/Cover_Art_Archive) 提供发行版与发行组的封面。封面映射用艺人、专辑名和年份匹配，以 `release/<MBID>` 或 `release-group/<MBID>` 引用 [官方 API](https://musicbrainz.org/doc/Cover_Art_Archive/API) 的 `front-250` 正面缩略图。发行组使用该组的代表封面，可能与个别再版封套不同。维护工具只用 HEAD 核对响应状态和图片类型，无法据此确认图像内容或使用授权。

## 按发行版核对

| 专题 | 艺人 | 专辑及曲目来源 | 年份 | 收录曲序 |
| --- | --- | --- | ---: | ---: |
| mandarin | 周杰伦 | [叶惠美](https://musicbrainz.org/release/faf326c3-22aa-4f5f-baf7-121d37a9fa66) | 2003 | 1–11（完整） |
| mandarin | 周杰伦 | [2004无与伦比演唱会](https://musicbrainz.org/release/7e9aceef-7d2c-46fc-a797-c7c806a0a0c1) | 2004 | 1、3–5、13 |
| mandarin | 王菲 | [唱游](https://musicbrainz.org/release/800a08fd-8e63-4007-8c77-1956f3bd7779) | 1998 | 1–3、7–10 |
| mandarin | 周杰伦 | [范特西](https://music.apple.com/cn/album/535739206) | 2001 | 1–10（完整） |
| mandarin | 孙燕姿 | [风筝](https://music.apple.com/cn/album/297994281) | 2001 | 1–10（完整） |
| mandarin | 五月天 | [自传](https://music.apple.com/cn/album/1158763922) | 2016 | 1–3、6–8、10、12–13 |
| mandarin | 陈奕迅 | [黑·白·灰](https://music.apple.com/cn/album/542923554) | 2003 | 1–10（完整） |
| mandarin | 蔡依林 | [舞娘](https://music.apple.com/tw/album/1725224566) | 2006 | 1–5、7–8、11 |
| mandarin | 陶喆 | [太平盛世](https://music.apple.com/cn/album/905206649) | 2005 | 2–8、11–12 |
| mandarin | 邓紫棋 | [新的心跳](https://music.apple.com/cn/album/1053567923) | 2015 | 1–4、6–7、9–10 |
| mandarin | 梁静茹 | [勇气](https://music.apple.com/cn/album/1692291088) | 2000 | 1–10（完整） |
| mandarin | 张学友 | [吻别](https://music.apple.com/cn/album/1443431909) | 1993 | 1–4、6、8–10 |
| global | Adele | [21](https://musicbrainz.org/release/57440dfc-191c-32bd-ada0-14ac366c2a12) | 2011 | 1–11（完整） |
| global | Taylor Swift | [1989](https://musicbrainz.org/release/68c45fc5-db7f-4b25-8863-79deffc41e6c) | [2014](https://musicbrainz.org/release-group/4d9ec1c2-58ec-48a4-aa0a-916718adead0) | 1–3、6、8–9、13 |
| global | The Beatles | [Abbey Road](https://musicbrainz.org/release/ffd6ebf5-10c1-3cca-915e-04c0aba926f3) | 1969 | 1–2、4–5、7、14、16 |
| global | Michael Jackson | [Thriller](https://musicbrainz.org/release/d57c1641-f9e7-4a40-b6d9-e156e3230137) | 1982 | 1–9（完整） |
| global | Queen | [A Night at the Opera](https://musicbrainz.org/release/1e14b2d6-8652-3dcc-b60b-4fb5fe79e024) | 1975 | 1、3–5、9、11 |
| global | Coldplay | [Parachutes](https://musicbrainz.org/release/c120169a-3b0f-4951-85aa-94ba64678bcb) | [2000](https://musicbrainz.org/release-group/1dc4c347-a1db-32aa-b14f-bc9cc507b843) | 1–2、4–6 |
| global | Daft Punk | [Discovery](https://musicbrainz.org/release/098060d4-ba3c-469d-88b0-08642261c7ab) | 2001 | 1–14（完整） |
| global | Fleetwood Mac | [Rumours](https://musicbrainz.org/release/081ea37e-db59-4332-8cd2-ad020cb93af6) | 1977 | 2、4–7、11 |
| global | Bruno Mars | [24K Magic](https://music.apple.com/cn/album/1161503945) | 2016 | 1–9（完整） |
| global | Radiohead | [In Rainbows](https://music.apple.com/cn/album/1109714933) | 2007 | 1–10（完整） |
| global | Norah Jones | [Come Away with Me](https://music.apple.com/cn/album/1624173298) | 2002 | 1、5–7、11、14 |
| global | Billie Eilish | [HIT ME HARD AND SOFT](https://music.apple.com/cn/album/1739659134) | 2024 | 3–6、10 |
| global | a-ha | [Hunting High and Low](https://music.apple.com/cn/album/1037562339) | 1985 | 1、3、5–6、10 |
| asia | IU | [Palette](https://musicbrainz.org/release/aff45e25-c258-45a1-bd01-fcebff8f2987) | 2017 | 1–10（完整） |
| asia | NewJeans | [OMG](https://musicbrainz.org/release/5c9de548-68ef-424d-915d-a7973024d839) | 2023 | 2 |
| asia | BTS | [BE](https://musicbrainz.org/release/75622cd1-7bf0-497d-a2ad-76a1dcb5d578) | 2020 | 1–8（完整） |
| asia | 宇多田ヒカル | [First Love](https://musicbrainz.org/release/4202c672-402d-3629-8078-e51bdaf1b77a) | 1999 | 1–7、9、11 |
| asia | YOASOBI | [THE BOOK](https://musicbrainz.org/release/450414d2-94f7-411d-bad5-e0b89055024b) | 2021 | 1–9（完整） |
| asia | 米津玄師 | [STRAY SHEEP](https://musicbrainz.org/release/8b6206c8-2a76-4e84-acbe-6588935d6316) | 2020 | 1–15（完整） |
| asia | TWICE | [Formula of Love: O+T=<3](https://music.apple.com/us/album/1591509653) | 2021 | 1–10、14–15 |
| asia | BLACKPINK | [THE ALBUM](https://music.apple.com/us/album/1533894050) | 2020 | 1–3、5、7–8 |
| asia | 藤井風 | [HELP EVER HURT NEVER](https://music.apple.com/cn/album/1505498769) | 2020 | 1–5、7–11 |
| asia | Aimer | [daydream](https://music.apple.com/cn/album/1538258997) | 2016 | 1–10、12–13 |
| asia | Red Velvet | [Perfect Velvet](https://music.apple.com/cn/album/1314273377) | 2017 | 1–5、7–9 |
| scores | 久石譲 | [Spirited Away Soundtrack](https://musicbrainz.org/release/300c5b5e-f2ec-42b9-be93-d87d84a546eb) | 2001 | 1–5、7、10、16、18–20 |
| scores | Hans Zimmer | [Inception](https://musicbrainz.org/release/4b925986-3704-4138-9947-ea777c50c401) | 2010 | 1–12（完整） |
| scores | Hans Zimmer | [Interstellar](https://musicbrainz.org/release/480c236e-2fee-4d1b-b760-c7c82296ed31) | 2014 | 1–16（完整） |
| scores | C418 | [Minecraft – Volume Alpha](https://musicbrainz.org/release/f9dd7e1c-7e8a-4379-88b5-09bfecdfa45e) | [2011](https://musicbrainz.org/series/c865de2f-9c4a-4da4-b4b4-15e8d5a3dc9b) | 1、3、5–9、11–13、18–19、22 |
| scores | Lena Raine | [Celeste: Original Soundtrack](https://musicbrainz.org/release/4b80b61a-3a53-4a7f-8a40-2971ea81a171) | 2018 | 1–9 |
| scores | 植松伸夫 | [FINAL FANTASY VII: Original Soundtrack](https://musicbrainz.org/release/fef00efe-6bed-481c-badf-b67ab1c1e02b) | [1997](https://musicbrainz.org/release-group/7fab854c-8d2f-31f3-aa82-ad7cbf7532eb) | 1–3、5–6、9–12、20–23 |
| scores | Christopher Larkin | [Hollow Knight: Original Soundtrack](https://musicbrainz.org/release/96695b41-4f84-4a5a-ba11-0de31016ee9a) | 2017 | 1–26（完整） |

## V0.6 新增发行版

以下 80 个发行版均按中国大陆区 Apple Music 的发行信息与可用曲目编号核对，共新增 600 首歌。每个专题各新增 75 首整专曲目和 75 首精选单曲。曲序按原发行版编号保留，缺号不前移，例如《黑色柳丁》和《神秘嘉宾》。24 张新增完整专辑的目标均与对应发行版的曲目总数、连续曲序一致。

| 专题 | 艺人 | 专辑及曲目来源 | 年份 | 收录曲序 |
| --- | --- | --- | ---: | ---: |
| mandarin | 周杰伦 | [11月的萧邦](https://music.apple.com/cn/album/536009641) | 2005 | 1–12（完整） |
| mandarin | 周杰伦 | [七里香](https://music.apple.com/cn/album/536114662) | 2004 | 1–10（完整） |
| mandarin | 王力宏 | [盖世英雄](https://music.apple.com/cn/album/1134353291) | 2005 | 1–10（完整） |
| mandarin | 李荣浩 | [李荣浩](https://music.apple.com/cn/album/935650862) | 2014 | 1–10（完整） |
| mandarin | 林俊杰 | [伟大的渺小](https://music.apple.com/cn/album/1321044887) | 2017 | 1–11（完整） |
| mandarin | 徐佳莹 | [寻人启事](https://music.apple.com/cn/album/877943519) | 2014 | 1–11（完整） |
| mandarin | 苏打绿 | [你在烦恼什么](https://music.apple.com/cn/album/1461040610) | 2011 | 1–11（完整） |
| mandarin | 陶喆 | [黑色柳丁](https://music.apple.com/cn/album/914664926) | 2002 | 1、4、6、8、9 |
| mandarin | Tank | [延长比赛](https://music.apple.com/cn/album/550971809) | 2007 | 2、4、5、8、10 |
| mandarin | 蔡依林 | [看我72变](https://music.apple.com/cn/album/320494434) | 2003 | 1、2、3、5、11 |
| mandarin | 飞儿乐团 | [飞儿乐团](https://music.apple.com/cn/album/255920685) | 2004 | 2、3、5、6、8 |
| mandarin | 林宥嘉 | [神秘嘉宾](https://music.apple.com/cn/album/547510844) | 2008 | 1、2、4、7、11 |
| mandarin | 潘玮柏 | [我的麦克风](https://music.apple.com/cn/album/1442272218) | 2003 | 1、2、3、5、7 |
| mandarin | 邓紫棋 | [摩天动物园](https://music.apple.com/cn/album/1491477494) | 2019 | 1、3、4、8、12 |
| mandarin | 方大同 | [橙月](https://music.apple.com/cn/album/313404785) | 2008 | 1、2、5、7、11 |
| mandarin | 梁静茹 | [燕尾蝶<下定爱的决心>](https://music.apple.com/cn/album/558471475) | 2004 | 1、3、4、8、11 |
| mandarin | 田馥甄 | [My Love](https://music.apple.com/cn/album/544154095) | 2011 | 1、3、4、5、6 |
| mandarin | 信乐团 | [海阔天空](https://music.apple.com/cn/album/1063534779) | 2004 | 1、3、5、7、9 |
| mandarin | 五月天 | [后 青春期的诗](https://music.apple.com/cn/album/1081381033) | 2008 | 1、3、10、11、12 |
| mandarin | 陈奕迅 | [U 87](https://music.apple.com/cn/album/1443374875) | 2005 | 2、3、4、5、6 |
| mandarin | 张学友 | [饿狼传说](https://music.apple.com/cn/album/1443792605) | 1994 | 1、2、4、6、9 |
| mandarin | 薛之谦 | [意外](https://music.apple.com/cn/album/1788255148) | 2013 | 1、2、3、6、9 |
| global | Coldplay | [A Rush of Blood to the Head](https://music.apple.com/cn/album/1122775993) | 2002 | 1–11（完整） |
| global | Daft Punk | [Random Access Memories](https://music.apple.com/cn/album/617154241) | 2013 | 1–13（完整） |
| global | Arcade Fire | [Funeral](https://music.apple.com/cn/album/1249417623) | 2004 | 1–10（完整） |
| global | The Smiths | [The Queen Is Dead](https://music.apple.com/cn/album/800092985) | 1986 | 1–10（完整） |
| global | Sarah McLachlan | [Surfacing](https://music.apple.com/cn/album/388153718) | 1997 | 1–10（完整） |
| global | Taylor Swift | [folklore](https://music.apple.com/cn/album/1524793738) | 2020 | 1–16（完整） |
| global | Pink Floyd | [Wish You Were Here](https://music.apple.com/cn/album/1065973975) | 1975 | 1–5（完整） |
| global | Coldplay | [Viva La Vida or Death and All His Friends](https://music.apple.com/cn/album/1122773394) | 2008 | 1、3、5、7、8 |
| global | R.E.M. | [Around the Sun](https://music.apple.com/cn/album/1440951459) | 2004 | 1、2、3、4、5 |
| global | Arcade Fire | [The Suburbs](https://music.apple.com/cn/album/1252757950) | 2010 | 1、2、4、6、15 |
| global | Ed Sheeran | [÷ (Deluxe)](https://music.apple.com/cn/album/1193701079) | 2017 | 2、4、5、6、7 |
| global | Pharrell Williams | [G I R L](https://music.apple.com/cn/album/863835302) | 2014 | 1、2、5、6、7 |
| global | Jason Derulo | [Everything Is 4](https://music.apple.com/cn/album/982388022) | 2015 | 1、2、3、6、8 |
| global | Portishead | [Dummy](https://music.apple.com/cn/album/1440653096) | 1994 | 1、2、5、8、11 |
| global | Beck | [Sea Change](https://music.apple.com/cn/album/1440733298) | 2002 | 1、2、3、4、5 |
| global | Jack Johnson | [On and On](https://music.apple.com/cn/album/1440853796) | 2003 | 1、3、4、5、6 |
| global | Colbie Caillat | [Coco](https://music.apple.com/cn/album/1440745265) | 2007 | 1、2、4、6、7 |
| global | The Marías | [Submarine](https://music.apple.com/cn/album/1733730985) | 2024 | 1、2、3、4、8 |
| global | Cutting Crew | [Broadcast](https://music.apple.com/cn/album/724597652) | 1986 | 1、2、3、4、6 |
| global | Beyoncé | [Dangerously in Love](https://music.apple.com/cn/album/201274359) | 2003 | 1、2、3、5、6 |
| global | Imagine Dragons | [Evolve](https://music.apple.com/cn/album/1411625594) | 2017 | 1、3、4、5、10 |
| global | Linkin Park | [Meteora (Deluxe Edition)](https://music.apple.com/cn/album/590423275) | 2003 | 3、7、9、10、13 |
| asia | Official髭男dism | [Editorial](https://music.apple.com/cn/album/1578260038) | 2021 | 1–14（完整） |
| asia | King Gnu | [Tokyo Rendez-Vous](https://music.apple.com/cn/album/1538287743) | 2017 | 1–8（完整） |
| asia | Aimer | [Walpurgis](https://music.apple.com/cn/album/1546316228) | 2021 | 1–14（完整） |
| asia | f(x) | [Red Light](https://music.apple.com/cn/album/896036646) | 2014 | 1–11（完整） |
| asia | IU | [LILAC](https://music.apple.com/cn/album/1560113132) | 2021 | 1–10（完整） |
| asia | Red Velvet | [Chill Kill](https://music.apple.com/cn/album/1715049812) | 2023 | 1–10（完整） |
| asia | IRENE | [Like A Flower](https://music.apple.com/cn/album/1780617007) | 2024 | 1–8（完整） |
| asia | 米津玄師 | [LOST CORNER](https://music.apple.com/cn/album/1759899363) | 2024 | 2、4、5、7、12、13、14、18 |
| asia | 藤井風 | [LOVE ALL SERVE ALL](https://music.apple.com/cn/album/1611482396) | 2022 | 1、2、6、7、11 |
| asia | SawanoHiroyuki[nZk] | [o1](https://music.apple.com/cn/album/1537253796) | 2015 | 2、3、4、9、12、13 |
| asia | EGOIST | [Extra terrestrial Biological Entities](https://music.apple.com/cn/album/1537442937) | 2012 | 2、3、4、11、12 |
| asia | supercell | [ZIGAEXPERIENTIA](https://music.apple.com/cn/album/1538273933) | 2013 | 4、7、10、11、12、13 |
| asia | Sayuri | [ミカヅキの航海](https://music.apple.com/cn/album/1538114023) | 2017 | 1、2、5、9、11 |
| asia | Suchmos | [THE ANYMAL](https://music.apple.com/cn/album/1538175315) | 2019 | 1、2、3、4、5 |
| asia | SIRUP | [cure](https://music.apple.com/cn/album/1553832332) | 2021 | 2、3、4、7、8 |
| asia | TAEYEON | [Something New](https://music.apple.com/cn/album/1399531834) | 2018 | 1、2、3、5 |
| asia | 少女时代 | [Mr.Mr.](https://music.apple.com/cn/album/826334410) | 2014 | 1、2、3、6 |
| asia | WENDY | [Like Water](https://music.apple.com/cn/album/1560769290) | 2021 | 1、2、3、5 |
| asia | SUNMI | [WARNING](https://music.apple.com/cn/album/1435849476) | 2018 | 1、2、3、4 |
| asia | NewJeans | [Get Up](https://music.apple.com/cn/album/1695951888) | 2023 | 1、2、3、4、6 |
| asia | NewJeans | [New Jeans](https://music.apple.com/cn/album/1635469682) | 2022 | 1、2、4 |
| asia | BTS | [MAP OF THE SOUL : 7](https://music.apple.com/cn/album/1599362484) | 2020 | 2、3、7、11、13、18 |
| scores | Ludwig Göransson | [Oppenheimer](https://music.apple.com/cn/album/1697599270) | 2023 | 1–24（完整） |
| scores | Thomas Newman | [1917](https://music.apple.com/cn/album/1489939478) | 2019 | 1–19（完整） |
| scores | Gareth Coker | [Ori and the Blind Forest](https://music.apple.com/cn/album/971519718) | 2015 | 1–32（完整） |
| scores | Thomas Newman | [The Shawshank Redemption](https://music.apple.com/cn/album/331545598) | 1994 | 1、2、3、4、7、11、21 |
| scores | John Williams | [Home Alone](https://music.apple.com/cn/album/1049526462) | 1990 | 1、2、3、4、5、7、9 |
| scores | Austin Wintory | [Abzu](https://music.apple.com/cn/album/1138476050) | 2016 | 1、2、3、5、9、12、18 |
| scores | Austin Wintory | [Journey](https://music.apple.com/cn/album/1553230092) | 2012 | 1、2、5、7、10、17、18 |
| scores | Ramin Djawadi | [Game of Thrones: Season 7](https://music.apple.com/cn/album/1454453530) | 2017 | 1、2、3、4、6、8、12 |
| scores | Howard Shore | [The Lord of the Rings: The Fellowship of the Ring](https://music.apple.com/cn/album/323714092) | 2001 | 1、2、3、5、8、11、12 |
| scores | 久石譲 | [幽灵公主 动画电影原声带](https://music.apple.com/cn/album/883500999) | 1997 | 1、2、3、7、8、20、31 |
| scores | 下村陽子 | [Piano Collections FINAL FANTASY XV](https://music.apple.com/cn/album/1202085061) | 2017 | 1、2、3、5、7、8、10 |
| scores | Gustavo Santaolalla | [The Last of Us](https://music.apple.com/cn/album/655118434) | 2013 | 1、3、4、5、6、8、11 |
| scores | Justin Hurwitz | [La La Land (Original Motion Picture Score)](https://music.apple.com/cn/album/1440885386) | 2016 | 1、2、3、4、5、9 |
| scores | Hans Zimmer | [Dune](https://music.apple.com/cn/album/1583651332) | 2021 | 1、3、4、6、8、9 |

## V0.10 新增发行版

按下表的 Apple Music 发行版及 [iTunes Lookup](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/LookupExamples.html) 返回的单曲编号、标题与曲序核对。V0.10 新增 88 条录音，四个专题各 22 首。其中 44 首来自 4 张完整专辑，另 44 首从 6 张专辑中选取。华语曲目采用台湾区发行版，项目显示简体中文。其余采用美国区发行版，日语歌曲沿用该版曲名。

| 专题 | 艺人 | 专辑及曲目来源 | 年份 | 收录曲序 |
| --- | --- | --- | ---: | ---: |
| mandarin | 周杰伦 | [八度空间](https://music.apple.com/tw/album/536161722) | 2002 | 1–10（完整） |
| mandarin | 告五人 | [我肯定在几百年前就说过爱你](https://music.apple.com/tw/album/1546062804) | 2019 | 1–3、6、7、11 |
| mandarin | 孙燕姿 | [逆光](https://music.apple.com/tw/album/905226289) | 2007 | 2–7 |
| global | Adele | [25](https://music.apple.com/us/album/1544494115) | 2015 | 1–11（完整） |
| global | Paramore | [After Laughter](https://music.apple.com/us/album/1227049864) | 2017 | 1–10、12 |
| asia | YOASOBI | [THE BOOK 2](https://music.apple.com/us/album/1593439698) | 2021 | 1–8（完整） |
| asia | RADWIMPS | [Human Bloom](https://music.apple.com/us/album/1523038202) | 2016 | 1、2、5、6、8、12、14 |
| asia | IVE | [I've IVE](https://music.apple.com/us/album/1680047093) | 2023 | 1–3、5、7、8、11 |
| scores | Klaus Badelt | [Pirates of the Caribbean: The Curse of the Black Pearl](https://music.apple.com/us/album/1440649561) | 2003 | 1–15（完整） |
| scores | 久石譲 | [My Neighbor Totoro (Original Soundtrack)](https://music.apple.com/us/album/882410520) | 1988 | 1、2、10、13、15、17、19 |

歌手图鉴沿用专辑主艺人分组。《Pirates of the Caribbean: The Curse of the Black Pearl》第 5 首《Swords Crossed》的单曲署名为 Hans Zimmer，归入 Klaus Badelt。《My Neighbor Totoro》第 19 首由 Joe Hisaishi 和 Azumi Inoue 共同署名，归入久石譲。

## V0.11 新增发行版

按下表的 Apple Music 发行版与 [iTunes Lookup](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/LookupExamples.html) 核对。[本期上新](latest.json) 112 条录音，四个专题各 28 首。56 首来自 4 张完整专辑，另 56 首选自 10 张发行版。台湾区单曲编号新增 23 条，美国区新增 89 条。华语曲名采用简体中文，S.H.E 的美国区英文曲名按[华研国际音乐《Super Star》](https://www.him.com.tw/CN/albumcon.php?cid=113)核对原名。LE SSERAFIM《UNFORGIVEN》第 8 首的单曲署名含 Nile Rodgers，按专辑主艺人归入 LE SSERAFIM。

| 专题 | 艺人 | 专辑及曲目来源 | 年份 | 收录曲序 |
| --- | --- | --- | ---: | ---: |
| mandarin | 李健 | [依然](https://music.apple.com/tw/album/905188240) | 2011 | 1–11（完整） |
| mandarin | 光良 | [童话](https://music.apple.com/tw/album/165274168) | 2005 | 2、3、4、6、9、11 |
| mandarin | 周深 | [深的深](https://music.apple.com/tw/album/1320755336) | 2017 | 1、2、5、6、9、10 |
| mandarin | S.H.E | [Super Star](https://music.apple.com/us/album/468831125) | 2003 | 1、2、4、5、7 |
| global | Avril Lavigne | [Let Go](https://music.apple.com/us/album/315025768) | 2002 | 1–13（完整） |
| global | Owl City | [Ocean Eyes](https://music.apple.com/us/album/1469550485) | 2009 | 3、4、5、9、11 |
| global | Westlife | [Coast to Coast (Expanded Edition)](https://music.apple.com/us/album/255641168) | 2000 | 1、2、6、9、11 |
| global | ABBA | [Arrival (Bonus Track Version)](https://music.apple.com/us/album/1440820126) | 1976 | 2、3、5、6、10 |
| asia | LE SSERAFIM | [UNFORGIVEN](https://music.apple.com/us/album/1682502020) | 2023 | 1–13（完整） |
| asia | Younha | [YOUNHA 6th Album 'END THEORY'](https://music.apple.com/us/album/1594292081) | 2021 | 2、3、4、6、9、10、11 |
| asia | ONE OK ROCK | [Ambitions](https://music.apple.com/us/album/1176157333) | 2017 | 2、3、4、6、9、10、13、14 |
| scores | Michael Giacchino | [The Incredibles (Music from the Motion Picture)](https://music.apple.com/us/album/1440781795) | 2004 | 1–19（完整） |
| scores | Alan Silvestri | [Forrest Gump (Original Motion Picture Score)](https://music.apple.com/us/album/203797180) | 1994 | 1、4、16、21 |
| scores | John Powell | [How To Train Your Dragon (Music From the Motion Picture)](https://music.apple.com/us/album/1440755293) | 2010 | 1、8、11、15、23 |

## 仅用于本机规模测试的数据

[规模测试](../web/qa/scale.test.ts) 读取 Bogdanov 等人（2019）的 [MTG-Jamendo 数据集](https://github.com/MTG/mtg-jamendo-dataset#license)中固定版本的 [raw.meta.tsv](https://github.com/MTG/mtg-jamendo-dataset/blob/9694effe4964cecb7c85c0905f72d5a649e5114e/data/raw.meta.tsv)。元数据按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 授权，遵循原项目的非商业研究与学术用途限制。测试对元数据做字段筛选、去重、格式转换和抽样，测试用曲序、版本与分类仅为占位值。样本只在本机临时目录使用，不下载音频，不计入上表或随网站发布。
