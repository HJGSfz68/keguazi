# 嗑瓜子 — 影视搜索播放站

基于 Cloudflare Pages 的影视搜索与在线播放站（开源版）。
后端全部逻辑在单文件 `_worker.js`（高级模式），前端为无框架 SPA，AES 密钥只存在 Worker 端。

> 免责声明：本项目仅为接口学习与技术演示，不存储任何影视资源，数据来自第三方公开接口，请于 24 小时内自行判断是否保留。

## 功能

-   关键词搜索（电影/剧集/动漫/综艺/短剧），海报网格 + 分页
-   在线播放（hls.js，m3u8 加密流经代理重写可播），全集合集列表（一次拉全 + 逐页兜底）
-   微信 / QQ 内置浏览器访问提示（`inapp-guard.js`）：命中 UA 后在页面最上层弹出不可关闭的引导浮层——提示点击右上角「···」选择「在浏览器打开」，避免内置 WebView 限制视频播放、全屏与画中画
-   **自研自定义播放器 `player.js`**（不再使用浏览器原生 controls）：
    -   播放控制：中央大播放/重播按钮、播放/暂停、上一集/下一集、自动下一集（播完自动切下一集，最后一集显示重播）
    -   进度条：点击/拖动跳转、已播 + 缓冲进度显示、悬停时间气泡、拖拽时时间预览
    -   音量：静音开关 + 音量滑块（记忆上次音量与静音状态）
    -   倍速：0.5x–2.0x 共 7 档（`Shift+,` / `Shift+.` 微调，记忆跨集生效，兼容旧键 `gz_playback_rate`）
    -   清晰度：多码率 HLS 源自动出现「自动 + 各档位」菜单，自动档实时显示当前档位，按档位记忆（单码率源隐藏）
    -   播放列表：播放器内选集面板（当前集高亮、自动滚动定位、点击切集），与页面下方选集网格双向同步；**就地切集**——在播放器内选集 / 上一集 / 下一集（含自动下一集）只替换片源，不重新渲染页面、不跳回顶部、不退出全屏，地址栏 hash 同步替换（刷新/分享仍指向当前集）
    -   全屏：按钮 / `F` 键（iOS 自动降级为系统全屏），画中画 `P` 键；双击画面为播放/暂停（不再触发全屏）
    -   画面手势（触摸 / 鼠标通用）：左侧上下滑调亮度（CSS filter，HUD 显示百分比）、右侧上下滑调音量（同步滑块并持久化）、中间左右滑快退/快进（拖动中进度条预览、松手跳转）、单击/双击播放暂停、长按后**按住即 3× 加速、松手立即恢复正常播放速度**（播放器左上角显示「正在3s加速」角标并带按住时长进度条；加速中大幅滑动即取消并恢复，不写入倍速偏好）
    -   快捷键：`空格/K` 播放暂停、`←/→` ±5s、`J/L` ±10s、`↑/↓` 音量、`M` 静音、`N/B` 切集、`0-9` 百分比跳转、`E` 播放列表、`?` 快捷键面板、`Esc` 关闭面板
    -   断点续播：按「影片 + 集」本地记忆播放位置，重进自动续播并提示；播完自动清除
    -   错误恢复：网络/解码错误自动重试一次，失败显示浮层（重试 / 下一集）
    -   移动端适配：紧凑控制栏、触摸拖动进度条、控件自动隐藏
-   播放器倍速/音量/清晰度/进度记忆：localStorage 持久化；观看记录独立保存在 `gz_watch_history`（最多 50 条）
-   观看记录（浏览器本地 localStorage）：首页「继续观看」一键续播上次那集，封面自动缓存到浏览器本地（IndexedDB，30 天），回首页秒出图；支持单条删除 / 一键清空，最多 50 条
-   首页热搜词、播放页推荐、图片代理（防盗链绕过）
- 三层缓存：内存 30min 新鲜 / 6h 陈旧兜底+后台刷新，上游间歇限流时站点仍可用
- 自带 `debug.html` 一键诊断页（7 项检查）

## 部署到 Cloudflare Pages

### 方式 A: Dashboard 拖拽上传（最简单）

进入本仓库下载的文件夹（能看到 `index.html` 和 `_worker.js` 的那层），
拖进 Dashboard → Workers & Pages → Create → Pages → Upload assets。
`_worker.js` 是普通文件，拖拽同样生效。

### 方式 B: wrangler 直传

```bash
npm install -g wrangler
wrangler login
wrangler pages deploy . --project-name <你的项目名>
```

### 方式 C: Git 连接（推荐用本仓库，改完推上去自动重新部署）

1. Fork/推送到你的 GitHub 仓库
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git
3. 构建设置：Framework preset **None**，Build command **留空**，Build output directory **/**
4. 之后每次 `git push`，Pages 自动重新部署

### 部署后自检

打开 `https://你的域名/debug.html` → 开始诊断，7 项全绿即可用。
最常见问题：部署根选错（站点挂在子路径下）——必须部署含 index.html 的文件夹本身。

## 本地开发

```bash
npm install -g wrangler
wrangler pages dev . --port 8788   # http://localhost:8788
```

## 文件结构与职责（改哪里看这张表）

| 文件 | 职责 | 什么时候动它 |
|---|---|---|
| `_worker.js` | 全部后端：AES 加解密、白名单、缓存、m3u8 重写、静态资源服务 | **换源改顶部配置区**；改缓存/代理逻辑 |
| `app.js` | 前端 SPA：路由、搜索页/结果页/播放页、观看记录、在 `viewPlay` 中挂载 `GzPlayer` | 上游接口路径/字段名变了才需要改 |
| `player.js` | 自研播放器组件（`gzp-1.3.0`）：HLS 装载、自定义控制栏、进度/音量/亮度/倍速/清晰度/播放列表/全屏/快捷键/画面手势/按住加速松手恢复/断点续播/错误重试/就地切集；对外 `GzPlayer.mount(box, opts)`、实例方法 `switchEpisode(i, info)` | 改播放器交互/样式逻辑时 |
| `inapp-guard.js` | 微信 / QQ 内置浏览器检测与「请使用浏览器打开」引导浮层；自包含样式与交互，仅 `index.html` 在 `<body>` 开头引入 | 改引导文案 / 判定规则时（改后升 `?v=`） |
| `index.html` | SPA 入口 + 顶栏；依次加载 `inapp-guard.js`、hls.js、`version.js`、`player.js`、`app.js` | 基本不动；改样式引用后要升 `?v=` |
| `style.css` | 全部样式（含 `.gz-*` 播放器样式） | 调布局/配色 |
| `version.js` | 构建标记 `APP_BUILD`，诊断页用来识别前端版本 | 每次改前端后同步升版本号 |
| `debug.html` | 7 项自动诊断页 | 一般不动 |
| `wrangler.toml` | 声明部署根为 `./` | 不动 |
| `.assetsignore` | 部署时排除元文件（README 等） | 不动 |

### 播放器接入方式（改播放页看这里）

-   挂载点：`app.js` 的 `viewPlay()` 中 `<div class="player-box" id="playerBox"></div>`，由 `GzPlayer.mount(box, opts)` 接管；旧的原生 `<video controls>` 与 `.player-bar` 下拉框已移除。
-   入参：`src`（经 `/api/proxy` 包装的 m3u8）、`poster`、`title`、`subtitle`、`episodes`（全集名）、`currentIndex`、`resumeKey`（`vodId:vurlId`，断点续播键）、`onSelectEpisode(i)`（切集回调）。
-   就地切集：播放器内选集面板、上一集/下一集、播完自动下一集，以及页面下方选集网格，统一调用 `app.js` 的 `switchEpisodeInPlace(i)` → `playerInst.switchEpisode(i, { src, poster, title, subtitle, resumeKey })`；只替换片源（重建 HLS）并同步标题、集标签、选集高亮、观看记录，`history.replaceState` 更新地址栏 hash，不触发 `hashchange` / 不重渲染 / 不滚动页面 / 不打断全屏。
-   手势：`player.js` 在 `.gz-video` 上处理 Pointer Events（`touch-action: none`），顶部标题渐变层与控制栏不拦截；HUD 元素 `.gz-hud` 显示亮度/音量/进度/快进状态，按住加速时左上角角标 `.gz-boost` 显示「正在3s加速」+ 按住时长进度（3 秒填满）；亮度只作用于当前播放会话（`filter: brightness()`），音量/倍速沿用原有 localStorage 键。
-   播放器偏好存储键：`gz_playback_rate`（兼容旧版）、`gz_player_volume`、`gz_player_muted`、`gz_player_quality`、`gz_player_positions`。

## 换源指南（上游网站失效时看这里）

### 什么时候需要换源

- 首页热搜/搜索一直报「上游接口繁忙」且持续数小时
- `debug.html` 第④项（上游连通性）或第⑤项（搜索）变红
- 用 curl 直接打旧网关也超时/404（确认不是限流）

```bash
# 先确认旧网关是否真挂了（超时/拒连=挂了，慢=只是限流）
curl -m 15 -X POST "https://<旧网关域名>/gz/Pc/Search/ShowHots" \
  -H "Content-Type: application/json" -d '{"params":"..."}'
```

### 换源三步

**第 1 步：扒新上游的三个参数**

对新源头站（网页版）按 F12 → Network → XHR，随便触发一次搜索，观察请求：

1. **网关地址**：请求的 host（如 `https://xxx.com`）
2. **请求格式**：body 形如 `{"params":"<hex密文>"}` → AES-128-CBC，密文 hex 编码
3. **密钥和 IV**：在源头站前端 JS 里搜 `CryptoJS` / `AES` / `enc.Hex` 附近，找到 32 位 hex 字符串的 key 和 iv（也可能在请求拦截器里拼接）

验证方法（本地 node）：

```js
const crypto = require("crypto");
const d = crypto.createDecipheriv("aes-128-cbc",
  Buffer.from("新KEY_HEX"), Buffer.from("新IV_HEX"));
console.log(Buffer.concat([d.update(Buffer.from("响应data字段的hex","hex")), d.final()]).toString());
```

**第 2 步：只改 `_worker.js` 顶部配置区**

打开 `_worker.js`，顶部有醒目的「换源配置区」注释框，只改这一块：

```js
const UPSTREAM = "https://新网关域名";        // [1] 网关
const AES_KEY  = "新32位hex";                 // [2] 密钥
const AES_IV   = "新32位hex";                 // [2] IV
const ALLOW = new Set([ ... ]);              // [3] 白名单路径（新站路径不同就同步换）
```

其余代码（缓存/代理/静态服务）**不用动**——AES 参数和网关都是配置注入的。

**第 3 步：验证 + 部署**

```bash
wrangler pages dev . --port 8788
# 打开 http://localhost:8788/debug.html → 7 项全绿
wrangler pages deploy .
```

### 上游接口路径也变了怎么办

新站的路径/字段名若不同（如 `/Pc/Search/...` 变成 `/Api/Search/...`）：

1. `_worker.js` 配置区：更新 `ALLOW` 白名单
2. `app.js`：全局搜索旧路径名（如 `GetConditionList`），替换为新路径；字段名变化同样映射
3. `debug.html`：第④⑤项测试用的路径同步换
4. 版本号：`index.html` 里 `?v=bN` +1，`version.js` 和 `app.js` 头部 `APP_BUILD` 同步升

## 用 AI 工具更新（提示词模板直接抄）

仓库文件少、职责单一，任何 AI（Claude/ChatGPT/Copilot）都能改。两种场景：

### 场景 1：只换网关域名/密钥（最常见）

> 我的影视站在 `_worker.js`。源头站更换了，新参数：
> 网关=`https://xxxx.com`，AES key=`xxxx`，AES iv=`xxxx`，接口路径不变。
> 请只修改 `_worker.js` 顶部「换源配置区」的三个常量，其余代码不要动。改完告诉我怎么本地验证和部署。

### 场景 2：新站协议全变（路径/加密方式/字段都不同）

> 我的影视站需要更换数据源。旧实现见 `_worker.js`（后端代理）和 `app.js`（前端）。
> 新源头站信息：
> - 网关：`https://xxxx.com`
> - 加密：`（如 AES-128-CBC key=xxx iv=xxx，请求 {"params":"hex"}，响应 data 字段 hex 密文；或明文 JSON 等）`
> - 接口：搜索=`POST /xxx`（参数...）、详情=`...`、全集列表=`...`、热搜=`...`
> - 关键响应字段：`（贴一段新站的真实响应 JSON）`
> 请更新：① `_worker.js` 配置区与加密/转发逻辑 ② `app.js` 里的接口路径与字段映射 ③ `debug.html` 测试路径 ④ 版本号全部升一档（index.html 的 ?v=、version.js、app.js 头部 APP_BUILD）。改完给出 wrangler 本地验证步骤。

### 更新后必做清单（AI 与人都照此核对）

- [ ] `_worker.js` 本地 `wrangler pages dev` 起来后 `/debug.html` 7 项全绿
- [ ] `index.html` 的 `?v=bN` 已 +1（浏览器不缓存旧前端）
- [ ] `version.js` 与 `app.js` 头部 `APP_BUILD` 同步升
- [ ] 部署后线上 `/debug.html` 再跑一遍

## 常见问题

- **搜索报 `Unexpected end of JSON input`**：`_worker.js` 没部署上（检查部署根，跑 `/debug.html`）
- **播放页显示「播放器脚本未加载（player.js）」**：部署时漏了 `player.js`，需把整个文件夹（含 index.html、app.js、player.js、style.css、version.js、_worker.js）一起部署
- **报「上游接口繁忙」**：上游间歇限流，等几分钟；缓存层会在 6 小时内兜底旧数据
- **视频黑屏有声音/无声音**：视频 CDN 与 API 网关独立，API 挂了不影响已拿到 m3u8 的播放
- **改了前端没变化**：`?v=` 没升，浏览器还在用缓存；`index.html` 中 `style.css`、`version.js`、`player.js`、`inapp-guard.js`、`app.js` 的 `?v=` 以及 `version.js` / `app.js` 头部 `APP_BUILD` 要同步升

## License

MIT
