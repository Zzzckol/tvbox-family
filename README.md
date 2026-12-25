# 家庭电视点播配置工程（TCL / Android TV）

面向客厅 Android TV（实测环境：OK影视 5.1.6、影视仓 TV 6.2.19）的夸克优先点播配置仓库，通过 GitHub Actions 每日同步校验上游 `qist/tvbox` 并发布到 GitHub Pages。

## 一、电视端填写的线上地址

| 用途 | 适用客户端 | 接口地址 |
|---|---|---|
| 夸克精搜单仓（首选） | OK影视 5.1.6+ | `https://zzzckol.github.io/tvbox-family/family_quark.json` |
| 原生兼容单仓 | 影视仓 TV 6.2.19 | `https://zzzckol.github.io/tvbox-family/family_native.json` |
| 双线路多仓入口 | 支持多仓的客户端 | `https://zzzckol.github.io/tvbox-family/storehouse.json` |

电视首选 OK影视填 `family_quark.json`；若旧壳不支持点击夸克分享唤醒网盘选集，改填 `family_native.json`。两套仓均已附带免扫码秒播直连备用站（`厂长 · 秒播直连`、`去看吧 · 动漫直连`），当夸克登录态过期或个别番剧分享被清理时，无需换仓即可在顶部站点栏切换观看。

## 二、仓库文件与职责

| 文件 | 作用 |
|---|---|
| `build_quark_family.py` | 拉取上游 `qist/tvbox` 的 `jsm.json`，校验镜像 `spider.jar` 的 MD5 与域名白名单，抽取纯正则 HLS 切片去广告规则，生成三份 JSON；加 `--publish` 离线打包 `dist/` |
| `family.js` | 精搜主站脚本，同时兼容旧版 QuickJS 对象接口、`__JS_SPIDER__` 与新版 `catvod` `Spider` 类接口，无需额外部署后端 |
| `family_quark.json` | 6 站：夸克精搜兼豆瓣首页（唯一快搜站）、厂长秒播直连、去看吧动漫直连、配置中心、夸克网盘、手机推送 |
| `family_native.json` | 13 站：木偶/玩偶/多多三站原生快搜，花卷/爱盼网盘普通搜，厂长/去看吧/稀饭动漫/爱看秒播直连，配置中心、夸克网盘、手机推送、原版豆瓣 |
| `storehouse.json` | 汇总精搜仓与原生兼容仓两条 HTTPS 线路 |
| `.github/workflows/sync-tvbox.yml` | 每日北京时间 04:00（UTC 20:00）同步上游、跑离线回归并部署 GitHub Pages |
| `tests/check.mjs`、`tests/live.py` | 离线全功能断言与无代理实网回放校验（覆盖剧集、4K 电影、日漫/国漫、双译名、死链过滤与海报解码） |

工程只做家庭点播，不引入第三方解析接口、直播源、代理规则或自动点击脚本；仅从上游提取纯声明式 `#EXT-X-DISCONTINUITY` 正则去广告规则与统计域名屏蔽列表，供播放器在播放直连备用源时自动剔除插播切片。

## 三、核心检索、画质与动漫适配机制

1. **三站聚合与防限流缓存**：精搜站并发检索木偶、玩偶、多多三个网盘源与豆瓣建议接口，单次请求开启 `async: true`、超时设为 6.5 秒。内置 8 分钟内存缓存（夸克链接验活缓存 30 分钟），遥控器从首页海报点入后返回重选可秒开，避免连续请求触发源站苹果 CMS 搜索冷却限制。
2. **客厅向首页栏目**：首页提供 `热播剧集`、`高分热映电影`、`热门动漫`、`热播综艺`、`高分纪录片` 及两档省流小图栏目。`热门动漫` 与 `高分热映电影` 优先拉取豆瓣实时榜单（国漫与日漫同榜、院线热映与高分佳片优先），接口受限时自动回退 `search_subjects` 标签列表。
3. **防搜空与季数排序**：指定年份、地区或季数（如 `信号 2016 韩剧`）时严格核对字段；仅带类型限定（如 `鬼灭之刃 动漫`）时保留前缀篇章（`游郭篇`、`刀匠村篇`、`柱训练篇`）；从混合剧集墙点入纪录片或动漫若无同类型结果，自动放宽类型复查。未指定季数时默认按第 1 季优先排列，支持 `航海王/海贼王`、`胆大党/当哒当`、`Signal/信号` 等双译名联合检索与豆瓣封面匹配。
4. **夸克死链自动剔除**：打开详情页时并发调用夸克公开接口 `sharepage/token`（无需登录账号，单次超时 2.2 秒，网络异常自动放行），在展示选集前直接剔除 `41010`（违规失效）、`41012`（取消分享）等死链；若所有夸克链接均失效，详情简介直接提示切换同仓直连备用站。
5. **电视端画质标签与硬解建议**：脚本在清洗群号与推广词前先提取 `4K`、`1080P`、`杜比视界`、`HDR`、`原盘`、`60帧`、`全景声`、`国语/粤语` 等规格标签，回填到线路名与多目录选集按钮上（如 `哪吒之魔童闹海 [4K·杜比视界·60帧]` 与 `哪吒之魔童闹海 [1080P]`），消除同名盲选。
   - **TCL 电视播放建议**：在 OK影视「设置 → 点播」中优先选 `ExoPlayer` 并开启音频软解兜底；若个别 MKV 封装的杜比视界（Profile 5）片源出现画面偏绿/偏紫，在详情页直接切到标有 `[4K·HDR]` 或 `[1080P]` 的按钮即可正常播放；播放 20GB 以上 4K 60帧原盘需登录夸克 SVIP 账号以启用原画直连。
6. **字幕组与长篇动漫集号清洗**：兼容 `第03集`、`全12话`、`第10期`、`S02E10`、`EP03`、`[ANi] 番名 - 01 [1080P].mp4`、`[12v2]` 以及破千集中文数字（如 `第一千一百八十集`），自动剔除 `.srt/.ass/.pdf/.url/.apk` 与引流假视频。

## 四、自动部署与备用托管

1. **GitHub Pages（已启用）**：推送到 `main` 分支或每日定时任务触发 `.github/workflows/sync-tvbox.yml`，校验通过后自动将相对路径替换为线上完整 HTTPS 地址并发布至 `https://zzzckol.github.io/tvbox-family/`。当上游 `spider.jar` MD5 未同步、站点结构变更或 `tests/check.mjs` 断言失败时，工作流立即中止，不会覆盖线上可用版本。
2. **Cloudflare Pages 备用镜像（可选）**：若家庭宽带晚高峰访问 `github.io` 偶发连接重置，可在 Cloudflare Workers & Pages 连接本仓库 `main` 分支，构建命令填 `node tests/check.mjs && python3 build_quark_family.py --publish`，输出目录填 `dist`，环境变量设置 `TV_BASE_URL=https://你的自定义域名或项目名.pages.dev`。

## 五、本地验证命令

需要 Python 3.11+ 与 Node 22+（`tests/live.py` 另需 `requests` 与 `Pillow`）：

```powershell
python build_quark_family.py
node --check family.js
node tests/check.mjs
python tests/live.py
```

本地生成静态发布目录：

```powershell
python build_quark_family.py --publish --base-url "https://zzzckol.github.io/tvbox-family"
```
