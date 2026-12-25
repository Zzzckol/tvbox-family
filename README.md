+# TCL 家庭点播工程｜维护说明
+
+**首选 OK影视 5.1.6 + `family_quark.json`；如果点击分享没有弹出夸克选集，改填 `family_native.json`。** 影视仓 TV 6.2.19 优先原生兼容仓，支持多线路的版本可填 `storehouse.json` 后选第二条。两仓独立切换，不会同时发起搜索。家人安装、扫码和排障见上一级 `03_接口清单与TCL免U盘安装指南.md`。
+
+## 一、文件与实际链路
+
+| 文件 | 用途 |
+|---|---|
+| `build_quark_family.py` | 默认从 qist/tvbox 的 [jsm.json](https://github.com/qist/tvbox/blob/master/jsm.json) 重建三份 JSON；`--publish` 离线生成 `dist/`，不重新抓站 |
+| `family_quark.json` | 4 站：夸克精搜兼豆瓣首页、配置中心、个人夸克网盘、手机推送；仅第一站可搜索 |
+| `family.js` | 精搜站的完整 JS 模块。由 `type:3` 的 `api` 加载，`ext.sources` 提供两个域名；无需另装 drpy 或后端服务 |
+| `family_native.json` | 7 站：木偶、玩偶、多多、配置中心、夸克网盘、手机推送、上游豆瓣。前两站快搜，多多普通搜。默认打开木偶，原版豆瓣可手动切换 |
+| `storehouse.json` | 两条 `urls` 线路，不混入未核验 HTTP 仓。若客户端要求另一种多仓格式，直接填单仓 |
+| `.github/workflows/sync-tvbox.yml` | 每日同步、离线回归、发布试打包，仅在三份 JSON 变化时提交 |
+| `tests/check.mjs`、`tests/live.py` | 离线模拟与真实页面回放；不上传到 Pages，不读取夸克账号 |
+
+旧配置将 11 个网盘候选和 9 个直连站全部开快搜，新版不再让它们竞争同一屏。两仓都只做点播，不复制上游第三方解析、直播、弹幕、代理规则或随机壁纸；直播交给独立 App。两仓共用上游 `spider.jar`，**不是完全离线或私有镜像**。脚本核对 GitHub 声明与镜像文件的 MD5，只用于发现版本不同步，不能证明代码安全。仅用可信上游和有权访问的内容；上游 [README](https://github.com/qist/tvbox/blob/master/README.md) 有地域和使用限制，请在使用前确认适用性。
+
+### 精搜、去重和防串片
+
+1. `home` / `category` 返回海报，卡片 ID 用 `msearch:片名 剧集` 或 `msearch:片名 电影`。电视支持该协议时跳到搜索；不支持或搜空，手输片名。`search` 也可从遥控器搜索直接进入。
+2. `信号` 按片名精确、前缀、包含分层，同层优先剧集，兼顾 4K 和全集标注；不相关的插入结果和明确标为 115 等其他盘的分类不参排。`Signal` 映射到 `信号`。`信号 2016 韩剧` 只发片名给站点，本地严格核对片名、年份、韩国和剧集；不符合或字段缺失就不显示，不拿电影补位。支持 `日剧`、`美剧`、`电影`、`综艺`、`短剧`、`第2季` 等；限定词用空格。要扩大范围，逐个去掉条件。
+3. 木偶和玩偶各取首个搜索页，豆瓣 `j/subject_suggest` 同时查询；异步宿主用 `Promise.all`，只有同步 `req` 的宿主可能串行。搜索不逐片抓详情，不验证每个分享。按规范标题、年、地区、类型、季合并；关键字段缺失则分开。只取前 15 组，每组最多 4 个详情入口。相同五项的不同作品仍可能误并，要看演员、实际目录；不宣称全库精确检索。豆瓣仅在同名同年且集数特征符合、唯一命中时补海报，不凭 `type=movie` 判类型，不据此伪造集数。
+4. `detail` 只打开所选组的详情，提取 `module-row-info` 里的 HTTPS 夸克分享，按分享 ID 去重；没有夸克就提示切仓，不把其他网盘冒充夸克。`4K` 来自源站标签，搜索卡表示组内有此标注，详情看具体线路，并非实测码率。`play` 返回 `push://https://pan.quark.cn/s/…`，由客户端转给 `push_agent` / `csp_Push`。不在 JS、GitHub 或 Pages 里登录夸克。
+5. 请求传入 `timeout:4500`，精搜站 `timeout:12`，原生搜索站 `15`（原为 `60`）。具体网络超时、搜索总时限、是否按本站顺序显示取决于壳；不是 4.5 秒必返承诺。单站网络错误或豆瓣异常可降级。站点切换不会延续精搜排序。
+
+### 清洗覆盖面与可执行替代
+
+- JS 只改可见文字和条目次序，不改分享目标。处理中文数字、季/集、`S02E03`、`EP03`、全/更新至、上下篇和花絮；去群号、推广、网址、常见编码和重复链接；忽略说明文档、字幕、安装包等。单一站外分享可能是整季目录，即使网页写“第1集”也只标“打开夸克分享”。
+- 上游 `drpy_js_豆瓣` 虽有 drpy 前缀，当前实际为 `js/豆瓣.js` 导入 `lib/dual.js` 的模块。自定义 JS 使用随包客户端的 `assets/js/lib/spider.js` 所识别的默认对象接口，并非给 JAR 注入脚本。FongMi 的 [推送路由](https://github.com/FongMi/TV/blob/release/app/src/main/java/com/fongmi/android/tv/playback/vod/VodPlaybackController.java) 和 [SiteApi](https://github.com/FongMi/TV/blob/release/app/src/main/java/com/fongmi/android/tv/api/SiteApi.java) 是实现参考，不保证每个分支相同。`rules` 并非通用 `vod_play_url` 后处理钩子；JAR 打开分享后的目录、分集、排序及个人盘列表不再经过 JS。无法让闭源 JAR 统一清洗；也不要把分享页当作视频直链。
+- **自有资源逐集清洗**：在仅家庭内网提供的精搜 JSON 副本里，将 `sites[0].ext` 换成如下结构（示意 ID，换成各集独立的授权分享）。保留 `sources:{}` 时仅查这份清单，不发送检索词给外站；要联合搜索就保留原 `sources` 两项。不要将真实私有链接提交仓库或放到公网；自动同步会重建仓库内 JSON。只有整季目录时，可在自己的盘里整理为 `第2季/第01集.mkv` 并移出说明文件，不能修改别人的分享。
+
+```json
+{
+  "sources": {},
+  "catalog": [{
+    "name": "示例剧 第二季", "year": "2024", "area": "韩国", "kind": "剧集", "count": "全2集",
+    "files": [
+      {"name":"第二季/示例剧.S02E02.HEVC.mkv", "url":"https://pan.quark.cn/s/example02"},
+      {"name":"第二季/第1集.1080p.mp4", "url":"https://pan.quark.cn/s/example01"}
+    ]
+  }]
+}
+```
+
+### 海报策略
+
+原站 `picOf` 先取 `pic.normal` 再取 `large`，并加 Referer，不等于所有图片都是小图。新版改用 `movie.douban.com/j/search_subjects` 热门剧/电影，每页 12 张，首屏推荐失败尝试按时间。只改豆瓣图片的 `*_ratio_poster` 路径，保留 `@Referer=https://movie.douban.com/`。默认中图、详情大图、省流分类小图；不是把缩略图本地放大。图片由客户端加载，JS 收不到单张失败通知，省流需手动切。原榜单和复杂分类仍可尝试兼容仓“豆瓣 · 原版”。原随机壁纸抽样为 1920×1080，与海报无关，现不发请求。
+
+## 二、上游取舍与实测记录（2026-12-25）
+
+本机网络抽样，包含代理和缓存影响。原 11 站在上游均为 type 3；前 7 站共 19 个 `ext.site` 入口，其余 4 个没有公开地址。仅请求正常公开页面；入口响应不等于 JAR 登录、可播放或永久可用。
+
+| 候选 | 观察与处理 |
+|---|---|
+| 木偶 `PanWebShare` | `123` 与 `666` 两入口同内容，`.site` 跳无关页、`.asia` TLS 异常。保留 `123.666291.xyz`；《信号》5 块中 ID 1485 有夸克，9120 只有 115 |
+| 玩偶 `Wogg` | 主域 403，两条 `.cf` TLS 异常；`woggpan.888484.xyz` 标题含“维护中”，但实搜 23 块，75901 和 137094 有不同夸克分享。保留这一入口 |
+| 多多 `PanWebShare` | 三域返回相同 4 个结果，综艺占前三中两位，ID 2447 的 4K 详情样本无明文夸克。只保留 `.cc` 作原生普通搜，排除同名 `YunDuo` |
+| 闪电 `PanWebShare` | HTTP 双入口分别读超时、响应中断，不纳入 |
+| 虎斑、快映 `PanWebShare` | 各自两条 HTTP 地址跳到各自同一终点且组内响应相同；网页提示勿抓取，未继续检索，不纳入 |
+| 花卷 `PanWebShareHJ` | 两入口分别代理连接失败、TLS 异常，未判定永久下线 |
+| 爱盼 `AiPan`、趣盘 `QuPanSo`、盘搜 `PanSou`、觅盘 `MiPan` | 仅有 JAR 类入口，无法从配置检查真实搜索、重复与登录状态；后三者上游原本关闭快搜。四者不进入默认仓，不报假成功率 |
+
+本次上游 154 站。实网回放《信号》首位为 **信号【2016 · 韩国 · 剧集 · 全16集】**，严格筛选仅 1 组、3 个不同夸克分享；豆瓣另有 2008 同名候选，2016 剧的 `episode=16`，两者都写 `type=movie`。同名电影混排另用离线输入验证。《星际穿越 电影》匹配 2014 美国电影、两条夸克线路，木偶标 4K。豆瓣《信号》小/中/大图实解码 270×390、540×780、1042×1506；首页中图抽样 12/12 可解码，总计约 1 MB。未在 TCL 上验收推送、扫码、选集及正片解码。
+
+## 三、GitHub + Cloudflare Pages
+
+1. 新建 GitHub 仓库，建议私有，默认分支 `main`。上传**本目录内容**到仓库根，包括 `.github/workflows`、`.gitignore`、`tests` 和已生成 JSON，不传 APK、账号或父目录。若上传整个外层目录，工作流将不能直接识别。
+2. 启用 Actions，允许工作流写入仓库；手动运行 `Sync Quark-First Family TVBox Config`。每天 UTC 20:00（北京时间次日 04:00，可能排队）或手动触发。若受分支保护，改用获准的合并流程。上游站点缺失、接口改变、镜像 MD5 不符或回归失败时不提交；检查日志后再跑，域名变化需人工复测。公开仓长期无活动可能暂停计划任务。
+3. Cloudflare → Workers & Pages → 创建 Pages → 连接 Git → 选仓库和 `main`。框架选无，根目录为仓库根，构建命令 `node tests/check.mjs && python3 build_quark_family.py --publish`，输出目录 **`dist`**。构建环境用 Node 24、Python 3.13（可设 `NODE_VERSION=24`、`PYTHON_VERSION=3.13`）。这里的 `python3` 是 Pages Linux 环境，不是本机命令。
+4. 在 Pages 的生产环境设置 `TV_BASE_URL`，如 `https://你的项目.pages.dev` 或已经生效的自定义 HTTPS 域名，不含文件名。未设时用 `CF_PAGES_URL`，可能指向某次部署预览，建议设固定生产地址。改域名后重新部署。GitHub 私有不代表 Pages 私有，确认发布目录只有三份 JSON 和一个 JS，不含任何凭据。
+5. 访问 `<根地址>/family_quark.json`、`/family_native.json`、`/storehouse.json`、`/family.js`，均须 200 且不是登录/验证 HTML；确认精搜 `api` 和两条 `urls` 已是 HTTPS 完整地址。电视填固定生产地址。仓库里的 `./` 是模板，别直接复制到不支持相对路径的壳。后续检查 Actions 提交和 Pages 部署两处状态；若未联动，手动重新部署最新提交。电视更新接口或重开，必要时清接口缓存，不清应用数据。
+6. 出问题先换原生仓；上游 JAR 同时失效时两仓都可能受影响，回滚 Pages 只能回退本工程，不能回退上游文件。若有可信旧部署，可在 Pages 的部署记录回滚并复测。不要关闭 TLS 或校验来强行发布。
+
+## 四、本机复验（在本目录打开 PowerShell）
+
+```powershell
+$py = 'C:\Users\Administrator\.workbuddy\binaries\python\envs\default\Scripts\python.exe'
+& $py build_quark_family.py
+node --check family.js
+node tests/check.mjs
+& $py tests/live.py
+```
+
+前两种脚本环境只需 Python 3.11+ 标准库和 Node 22.7+（推荐 24+）。`tests/live.py` 另需 `requests` 和 `Pillow`，用当前样本详情 ID 取公开 HTML、豆瓣 JSON 和图片，在内存中交给同一个 JS 接口回放，不打印分享地址。页面变化或网络波动可令测试失败，先逐项查 HTTP 结果，再核对 ID 和网页结构；不作为定时 CI 强制条件。若需本机生成部署包，另运行 `& $py build_quark_family.py --publish --base-url 'https://你的实际域名'`，只上传 `dist/` 的内容。
