# 可复用坑点

维护本项目时发现的可复用问题记录在这里。

## 当前坑点

- 不要从项目名推断产品模块。
- 不要把默认 README 模板当作产品需求。
- 没有代码或用户明确要求时，不要编造 API 契约、数据结构、权限或外部服务。
- PRD 缺失或存在 `待确认` 时，不要直接跳过 PRD；先补齐本次任务相关范围的 Baseline PRD。
- 根入口文件必须保持薄壳。
- 当前行为写入 PRD 或模块文档。
- 历史决策写入独立 PRD 日志文件。
- PRD 路径变化时，同步更新 Skill、路由、入口、PRD 索引和日志规则。
- PRD 文档必须以中文为主要文本；路径、命令、文件名、变量名、函数名和专有工具名可以保留英文。

## 曲库发布与本地存档

- Windows 上静态资源可能被正在运行的开发服务短暂占用。重复发布应跳过相同内容，有变化时先写同目录临时文件，再有限重试替换。禁止在失败时截断已发布文件。若长期占用导致重试仍失败，可暂停本项目开发服务，重新发布后再启动。
- 收藏由浏览器来源与录音 ID 共同决定。用不同域名或端口测试时不要判定数据丢失。重命名文案时不要重建录音 ID。

- 普通构建和内置构建共享输出目录，最后执行的构建决定曲库加载方式。检查独立更新前，先看存档管理的曲库来源。内置版只替换公共 JSON 不会改变界面数据。
- 歌单和历史使用旋律种子关联收藏。合并存档后序号可能重排，不能用显示序号代替种子。
- 分片模式下，已加载的录音详情可能只覆盖当前页。全库计数、资格和备份校验使用 `recordingIndex`，展示详情用 `useRecordings` 或 `RecordingRows`。切换索引时不要混用不同版本的搜索文件和分片。发布新索引后需为旧页面和旧缓存保留对应哈希文件。
- 底部固定导航（`.game-nav`）禁止依赖 `left: 50%; transform: translateX(-50%)` 且须在 `html` 设置 `scrollbar-gutter: stable`，否则短页与长页切换时滚动条显隐会导致底栏出现 3～8px 横向偏移；改用 `left: 0; right: 0; margin-inline: auto;`。
- 3D 翻面展开的详情弹窗（`DetailOverlay`）落地进入静止 `open` 态后必须移除 `transform-style: preserve-3d` 并复位 `transform: none`，否则内嵌 Apple Music 跨域 `<iframe>` 在 Chromium OOPIF 合成器下会出现光栅模糊；关闭时先用单帧 `closing-prep` 还原 3D 180° 再翻回原位。计算一镜到底终点坐标时必须以 `.detail-overlay.getBoundingClientRect()`（不含滚动条）而非 `window.innerWidth` 为中心基准，并在测量前清除原卡 `data-inspecting` 倾斜且于整个关闭期间锁定 `body { overflow: hidden }`，避免 Windows 17px 滚动条导致终点偏左约 8.5px 后瞬移对齐。
- 详情展开途中关闭时，保留当前过渡值直接回退，不能先强制写入终点。筛选、切换版本或删除条目可能让来源节点失效，退出前需重测目标并允许淡出。翻页和筛选可能重新挂载已揭晓卡片，避免重复播放入场与翻面。
- 向 Web Worker 使用 Transferable（`[bytes]`）转移 `ArrayBuffer` 前，必须先对小体积压缩缓冲留存 `bytes.slice(0)` 副本，既可保证 `worker.onerror` 时无损回退主线程解析，也可直接以压缩原字节写入 Cache Storage（898 KB 替代 13 MB）。
- 既有单测大量使用 `expect(show).toHaveBeenCalledWith(record)` 精确断言单参回调；为全局卡片点击透传来源坐标时，应通过一次性 `captureDetailOrigin` / `consumeCapturedOrigin` 旁路传递，避免向公共 `show(record)` 回调强行追加第二参数破坏调用契约。
- `styles.css` 在 `main.tsx` 中晚于子组件 CSS 引入，`.foil { transform: rotateZ(6deg); }` 会覆盖同优先级的 `.pack3d-btn { transform: none; }` 导致整个 WebGL 按钮及 2D 特效画布整体歪斜 6°；WebGL 覆盖必须用 `.foil.pack3d-btn.is-webgl` 提高优先级，且所有叠在 3D 卡包上的光学特效都必须经 `proj * model` 投影对齐、使用 `globalCompositeOperation = 'lighter'` 加法混合并预留大画幅避免方框硬裁切。
- `packMesh3d.ts` 的正面图有透明留边。用贴图透明度裁掉整个片元会让侧视时的边界再次断开。改卡包贴图或网格时要同时检查左右 90°、顶封撕开和回弹。封边与相邻面必须使用相同的位置、`aSide` 和 `aSeal`，否则静止时闭合的边也会在动画中裂开。
- WebGL 1（GLSL ES 1.00）中顶点着色器默认浮点精度为 `highp`，若片元着色器声明 `precision mediump float;` 且两者共用同一 uniform（如 `uTime`），ANGLE/Chromium 会在 `linkProgram` 阶段直接报错失败；所有共用 uniform 的 WebGL 1 着色器对必须统一声明 `precision highp float;`，且半透明外罩应排在不透明实体（底座、3D 星环）之后绘制以保证 `DEPTH_TEST` 与 `BLEND` 正确遮挡。
- WebGL 1 上传非 2 的幂（NPOT，例如 `768×768`）贴图时禁止调用 `gl.generateMipmap` 且须设置 `TEXTURE_MIN_FILTER = gl.LINEAR` 与 `CLAMP_TO_EDGE`，否则该纹理会被 WebGL 1 判定为不完整并渲染为纯黑。
- 当 WebGL 容器位于 WAAPI `transform: scale(...)` 入场动画节点内部时，测量画布物理分辨率必须使用 CSS 布局尺寸（`clientWidth` / `clientHeight`）并在渲染循环中复查，禁止使用 `getBoundingClientRect()`；`ResizeObserver` 不会因 CSS transform 重触发，用外接矩形会把 WebGL 缓冲永久锁死在动画首帧的缩小尺寸导致高分屏明显模糊。
- 当实时 3D WebGL 容器需要相对 1:1 烘焙列表图外扩留白（如 `.trophy3d-gl-host` 采用 `hostScale = 1.24` 容纳旋转与星环）且追求全深度 0° 亚像素重合时，必须保持相机距离 `camZ` 不变、仅将 `tan(fov/2)` 按 `hostScale` 等比缩放；若改为拉远 `camZ` 会改变透视比例导致不同深度 `z` 顶点错位。
- 3D 展柜列表卡片的 `mix-blend-mode: color-dodge` 扫光层（`.trophy-art-sheen`）在静止态须对青铜/白银/黄金及未达成态保持 `opacity: 0`（仅在 `:hover`/`:focus-visible` 激活，虹彩态保留动态彩虹箔）；否则静止叠加会漂白列表青铜与黄金卡片，点击切入实时 WebGL 舞台时产生明显色度与亮度跳变。
- 360° 交互观赏物体的转盘旋转矩阵应采用 `R = Rz * Rx * Ry`（先绕物体自身竖直 Y 轴做无限制 `yaw` 自转，再绕屏幕水平 X 轴做 `pitch` 俯仰），避免旋转至侧面或背面后上下俯仰引发模型横向滚转歪斜。
- 列表网格中同时展示数十枚实时 3D 动画卡片（如奖杯陈列架已达成卡片）时，禁止为每张卡创建独立 `WebGLRenderingContext`（浏览器上限仅 8～16 个会触发上下文强制丢失），也不宜用全局 fixed WebGL 遮罩覆盖滚动容器（易与底栏 `z-index` 和卡片悬停倾斜脱节）；正确做法是共用单个离屏 WebGL 渲染池配合 `IntersectionObserver` 仅绘制视口可见项，在同帧 `requestAnimationFrame` 内同步 `ctx2d.drawImage(glCanvas, ...)` 到每张卡片的 DOM 2D `<canvas>`。
- 卡片展开至不同宽高比详情弹窗的「整体一镜到底」过渡，必须将背景壳体（`.award-shell`）与 3D 主体（`.award-figure`）分离为兄弟图层并用同一时长与缓动曲线同步驱动：壳体按 `scale(sx, sy)` 变形匹配卡框、3D 主体按等比 `scale(s)` 缩放防止 3D 雕塑压扁变形；测量源坐标前必须清除源卡悬停倾斜并移除 CSS transition，且详情打开首帧需在 `useLayoutEffect` 同步绘制当前姿态（关闭落点前同步 `paintNow` 补绘源卡），才能彻底消除起手与收尾的残影或角度跳变。
- 原生 `<dialog>.showModal()` 处于浏览器 Top Layer，任何仅靠 `z-index` 堆叠在 `document.body` 下的浮动通知都会被模态弹窗遮挡；全站浮动通知容器应启用 `popover="manual"` 并在有通知时调用 `showPopover()` 将其提升至 Top Layer（无支持时优雅回退 `z-index`），确保颁奖/模态弹窗开启期间顶部通知仍清晰可见且不阻挡交互。
- 叠在卡片正面之上的前景 Canvas 2D 光效若使用 `globalCompositeOperation = 'lighter'` 加法混合，严禁在卡片中心反复叠加高透明度光幕与闪光，否则单张高阶卡或快速连翻会立刻累加溢出为遮挡封面与标题的纯白光团；正确做法是将中心闪光峰值压低至 `< 0.20` 且快速衰减（`~260ms`），把体积光幕与粒子环绕推至卡缘外廓，并对同源快速连续爆发执行合并与并发池上限裁剪，锚定半径须按当前卡片槽位宽度而非外层舞台宽计算。
- 位于可滚动卡片网格上方的 `position: sticky` 操作栏（如 `.reveal-actions`）不得仅裸放半透明按钮，否则下方滚过的卡片标题与封面会直接透过按钮产生重影；必须为吸底操作栏包裹高不透明度磨砂容器并赋予次按钮纯实色底面，同时禁止在全局通配选择器（如 `button, ::before, ::after`）或重复列表卡片上使用 `backdrop-filter` 与动画 `box-shadow` 过渡以防滚动与翻卡掉帧。

- 批量平铺翻卡网格（最高 60 张）在 3x DPR 移动端禁止同时为所有卡片保持 `transform-style: preserve-3d` 并同时挂载正反双面 DOM（120 层高分纹理会吃爆移动 GPU 显存导致连翻卡顿）；应采用未翻卡惰性不挂载正面（仅预热下 2 张）、仅正在翻开的 1–2 张卡启用 `perspective` + `preserve-3d`、动画落位后立即 `data-settled="true"` 卸载 `.back` 并展平为 2D，同时移动端吸底操作坞禁用实时 `backdrop-filter` 模糊并仅对高阶卡触发全屏 Canvas 爆发。

- 开包记录仅保留最近 100 批，且批次与单包并非一一对应。长期的分包种目标须在开包事务中按实际包数累计，不能从历史卡片或库存变动倒推。合并备份时与成长数据取同一份，不叠加次数。
- 轻索引 `RecordingIndex` 不含 `album`、`coverArt`、`track` 与 `version` 字段；实现歌手收录专辑分组时，不得直接拿 `RecordingIndex[]` 聚合专辑名，须区分 `groupArtistAlbumsFromIndex`（仅按年代/年份分桶）与 `groupArtistAlbumsFromRecordings`（在 `useRecordings` / `RecordingRows` 分批水合完整 `Recording[]` 后再按真实专辑名、封面与曲序分组）。
- `web/src/albums.css` 中的 `.tracks-title [role='group']` 是跨模块共享样式，同时被 `Albums.tsx`、`Artists.tsx`（录音清单）和 `TopicBrowser.tsx`（专题曲目）的「全部 / 未收集」分段开关复用；重构 `Albums.tsx` 局部类名（如改为 `.tracks-filter-group`）时必须同时保留 `.tracks-title [role='group']` 规则或各自独立定义样式，防止其他页面的筛选按钮退化为无边框粘连纯文本。

## 记录门槛

- 只有未来可能重复出现的问题才写入本文件。
- 记录必须抽象成脱离本次会话仍然成立的经验。
- 过期坑点要删除，不要让本文件变成流水账。
- 一次性任务过程写入 `docs/prd/prd_log/YYYYMMDD-{git-user}.md`。
