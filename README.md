# 待办清单 · 项目 / 事项

一个两级结构的 TODO 应用：**项目 → 事项**。左侧选项目，右侧管事项；改动即时写入 SQLite，一键导出 Excel。

> 当前版本 **v1.9.0**（2026-12-08）· 需求基线见 [docs/需求规格说明书-v1.9.md](docs/需求规格说明书-v1.9.md)

![界面预览](docs/preview.png)

## 功能

**项目（第一级）**

- 新建 / 编辑 / 删除项目，支持名称、描述、截止日期
- 背景主题色：16 色 + 默认，侧栏色条、内容区顶栏与进度条同步换色
- 状态四档：未开始、进行中、已搁置、已完成，下拉即时切换
- 进度双模式：默认按 `已完成事项 / 全部事项` 自动汇总；也可手动填写（如 60%），手动值优先并标「手动」，可一键恢复自动
- 一键「全部完成」把项目下所有事项收尾；「重新开始」把状态拨回进行中

**事项（第二级）**

- 输入框回车即加，支持优先级（高中低）、截止日期、备注
- **粘贴图片**：新建事项、事项备注、进展输入框、项目描述都能直接 `Ctrl+V` 粘图；缩略图可预览（灯箱）与删除，单张 25MB、不限张数
- **子事项**：事项下可挂子事项（两级），子事项独立拥有完成状态、进展、优先级、颜色与标签；列表按「子事项 1/3」展开收起，详情弹窗内可直接增删
- **TOP3 重点**：主页顶部全局 TOP3 栏，最多 3 个事项（`#1~#3` 琥珀高亮，点击切换项目、✕ 取消）；事项行星标一键标记；报告里同步展示
- 标签与颜色：16 个内置图形标签（旗子、对勾、叉号、星标、疑问、注意、时钟、日历、书签、灵感、紧急、闪电、目标、文档、关注、清单），每个事项可单独配色；列表行左侧 3px 主题色条 + 标题左侧标签色块，无标签也能看出颜色
- 勾选完成、双击编辑、删除；已完成事项自动沉到底部
- 筛选：全部 / 进行中 / 已完成，带实时计数
- 进展记录：每条事项可多次追加进展 comment，永久累计；列表只显示最新一条（多条标 `+N`），详情里查看全部并可单条删除
- 顶部搜索同时过滤项目与事项（按 `/` 快速聚焦）

**数据与导出**

- 每次改动立即落库，侧栏显示「已自动保存 · 时:分:秒」
- 导出 Excel：`项目总览`（含进度来源、主题色、合计行公式）+ `事项明细`（含标签、颜色、最新进展、进展条数）+ `进展明细`（一条进展一行，带时间戳、完整不截断），均带表头样式、冻结首行、自动筛选
- 多标签页 / 多设备同时打开时，每 30 秒自动同步一次

**报告（周报 / 月报）**

- 顶栏「报告」：选期间（本周一 ~ 今天 / 本月 1 号 ~ 今天）与范围（全部项目 / 单个项目）
- 内容规则：**无变动的项目明确写「本期无进展」**；有进展的项目**按事项逐条**列出（本期完成 / 进行中 + 最新进展 / 本期新增）；另有一节**汇总本期推进过的所有事项**
- 四种风格一键生成下载：
  - **简报** `.md`：整体情况 + 本期推进汇总 + 分项目逐条 + 需要关注，适合贴邮件 / IM
  - **台账** `.xlsx`：报告概览 / 项目台账 / 事项台账 / 本期推进 / 进展流水 五张表
  - **看板** `.html`：统计卡片 + 本期推进汇总 + 项目进度与逐条进展，可打印为 PDF
  - **PPT** `.pptx`：封面汇总 + **每个项目一页** + 风险页，直接用于周会

## 快速开始

需要 Node.js **≥ 22.5**（依赖内置 `node:sqlite`，无需编译原生模块）。

```powershell
npm install
npm start
```

打开 <http://127.0.0.1:3100>。首次启动会写入 3 个示例项目，可随意删除。

### 桌面快捷方式

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
```

桌面会生成 **MyTODO**，双击即可：检查依赖 → 启动服务 → 就绪后自动打开浏览器。

- 服务已在运行时，双击只打开页面，不会重复启动
- 关闭启动窗口或按 Ctrl+C 即停止服务
- 项目目录搬家后重跑一次上面命令，快捷方式自动指向新位置
- 图标由 `scripts/make_icon.py` 生成，改颜色或对勾后重跑该脚本即可；也可直接替换 `assets/icon.ico` 后重跑快捷方式脚本
- 需要换端口时，用 `start.ps1 -Port 3200`，或先设环境变量 `PORT`

常用环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3100` | 监听端口 |
| `HOST` | `127.0.0.1` | 改成 `0.0.0.0` 可供局域网访问 |
| `DB_FILE` | `data/todo.db` | 数据库文件路径 |

## 目录结构

```
TODO/
├─ server.mjs              HTTP 服务：静态资源 + REST API + Excel 导出
├─ lib/
│  ├─ db.mjs               SQLite 建表、校验、CRUD 与统计汇总
│  ├─ excel.mjs            exceljs 生成双工作表工作簿
│  └─ report.mjs           周报/月报：4 种风格（md / xlsx / html / pptx）
├─ public/
│  ├─ index.html           页面骨架
│  ├─ styles.css           样式（含暗色模式、响应式）
│  └─ app.js               渲染与交互逻辑
├─ scripts/
│  ├─ start.ps1            快捷方式入口：检查依赖 → 启动服务 → 打开浏览器
│  ├─ open-when-ready.ps1  等端口就绪后唤起默认浏览器
│  ├─ install-shortcut.ps1 在桌面创建 MyTODO 快捷方式
│  ├─ make_icon.py         生成 assets/icon.ico
│  └─ export.mjs           命令行导出（服务不必启动）
├─ assets/
│  ├─ icon.ico             Windows 图标（16–256 共 7 档）
│  └─ icon.png             512px 预览图
├─ tests/
│  ├─ smoke.mjs            接口 / 数据库 / Excel 回读
│  └─ ui-smoke.mjs         真实浏览器交互（CDP 驱动）
├─ data/todo.db            运行时自动生成（WAL 模式）
├─ data/uploads/           图片附件（YYYY/MM/DD/<uuid>.ext）
├─ docs/
│  ├─ preview.png          界面截图
│  ├─ 需求规格说明书-v1.0.md   1.0 需求归档（冻结）
│  ├─ 需求规格说明书-v1.1.md   1.1 增量规格 + 全量功能清单
│  └─ 需求规格说明书-v1.2.md   1.2 主题色与标签规格
├─ archive/                发布归档（本地 `npm run archive` 生成，不入库）
├─ examples/               导出样例
└─ CHANGELOG.md            版本记录
```

## 数据模型

```
projects 1 ──── N tasks 1 ──── N task_comments      (外键级联删除)
                  │
                  └── parent_id 自引用：子事项（仅两级）
```

| 表 | 字段 |
| --- | --- |
| `projects` | `id, name, description, status, due_date, progress_manual, color, sort_order, created_at, updated_at` |
| `tasks` | `id, project_id, parent_id, title, done, priority, due_date, note, color, icon, top_rank, sort_order, created_at, completed_at` |
| `task_comments` | `id, task_id, body, created_at` |
| `attachments` | `id, project_id, task_id, comment_id, path, mime, bytes, width, height, created_at` |

- 状态取值：`todo` / `active` / `paused` / `done`
- 优先级取值：`high` / `medium` / `low`
- 颜色：`color` 为 `#RRGGBB`，为空表示跟随默认主题色 / 标签内置色
- 标签：`icon` 取自 16 个内置 key（`flag`、`check`、`cross`…），为空表示无标签
- TOP3：`top_rank` 取 1–3，空表示未标记；同一名次唯一，最多 3 个事项
- 进度：`progress_manual` 为空时按事项自动计算，有值时以手动值为准
- 日期统一 `YYYY-MM-DD` 字符串，避免时区偏移
- 备份直接复制 `data/`（含 `uploads/` 图片目录）；只备份 `todo.db` 会丢图片

## HTTP API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/state` | 全量数据：项目（含 `total/done/remaining/progress/auto_progress/progress_source`）+ 事项 + 进展 |
| GET | `/api/health` | 健康检查，返回数据库路径 |
| POST | `/api/projects` | 新建项目 |
| PATCH | `/api/projects/:id` | 改名称 / 描述 / 状态 / 截止日期 / 主题色（`color`） / 手动进度（`progress_manual`，传 `null` 恢复自动） |
| DELETE | `/api/projects/:id` | 删除项目及其事项（进展一并级联删除） |
| POST | `/api/projects/:id/tasks` | 在项目下新建事项（含 `icon`、`color`；传 `parent_id` 即创建子事项） |
| PATCH | `/api/tasks/:id` | 改标题 / 完成 / 优先级 / 截止日期 / 备注 / 标签 / 颜色 / TOP3 名次（`top_rank`，传 `null` 取消） / 所属项目 |
| DELETE | `/api/tasks/:id` | 删除事项 |
| POST | `/api/tasks/:id/comments` | 追加一条进展记录（可带 `attachment_ids`，允许纯图片） |
| DELETE | `/api/comments/:id` | 删除单条进展 |
| POST | `/api/attachments?task_id=<id>` / `?project_id=<id>` | 上传图片（原始二进制，`Content-Type: image/*`，≤25MB），返回 `{ id, path, url, width, height }` |
| DELETE | `/api/attachments/:id` | 删除图片（同时删磁盘文件） |
| GET | `/uploads/<path>` | 读取图片（仅限 `data/uploads` 内） |
| POST | `/api/projects/:id/complete` | 全部事项完成 + 项目置为已完成 |
| POST | `/api/projects/:id/reopen` | 项目状态回到进行中 |
| POST | `/api/projects/:id/clear-completed` | 清除该项目已完成事项 |
| GET | `/api/export.xlsx` | 下载 Excel（`Content-Disposition` 带中文文件名） |
| GET | `/api/report?style=brief\|ledger\|board\|slides&period=week\|month&project=<id>` | 生成报告：简报 `.md` / 台账 `.xlsx` / 看板 `.html` / PPT `.pptx` |

校验失败统一返回 `4xx` + `{ "error": "中文原因" }`。

## 导出与测试

```powershell
npm run export                # 导出到 exports/，服务无需运行
npm run archive               # 打包发布归档到 archive/（自动读取 package.json 版本号）
npm test                      # 接口 + 数据库 + Excel 回读（需服务已启动）
```

浏览器交互测试需要先启动一个开调试端口的 Edge：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new `
  --remote-debugging-port=9222 --user-data-dir="$PWD\tests\out\cdp-profile" about:blank
npm run test:ui               # 另开一个终端
```

覆盖：首屏渲染、弹窗建项目、回车新增、勾选落库、自动/手动进度、进展追加与「只显示最新一条」、导出接口、无 JS 异常、临时数据清理。

## 文档

- [需求规格说明书 v1.0](docs/需求规格说明书-v1.0.md)：1.0 冻结基线
- [需求规格说明书 v1.1](docs/需求规格说明书-v1.1.md)：1.1 增量规格 + 全量功能清单
- [需求规格说明书 v1.2](docs/需求规格说明书-v1.2.md)：1.2 项目主题色 + 事项标签/颜色
- [需求规格说明书 v1.5](docs/需求规格说明书-v1.5.md)：1.5 周报/月报三种风格
- [需求规格说明书 v1.6](docs/需求规格说明书-v1.6.md)：1.6 周报内容重构 + PPT（每项目一页）
- [需求规格说明书 v1.7](docs/需求规格说明书-v1.7.md)：1.7 子事项（两级）
- [需求规格说明书 v1.8](docs/需求规格说明书-v1.8.md)：1.8 TOP3 重点
- [需求规格说明书 v1.9](docs/需求规格说明书-v1.9.md)：1.9 图片粘贴
- [更新日志](CHANGELOG.md)
- 版本归档：本地执行 `npm run archive` 生成 `archive/MyTODO-v<版本>.zip`（构建产物，不入库）

## 后续可扩展

- 事项拖拽排序（表里已预留 `sort_order`）
- 附件 / 子任务 / 标签
- 登录与多用户（`projects` 加 `owner_id`）
- 图表化周报（按 `completed_at` 统计完成趋势）

## 许可

[MIT](LICENSE) © 2026 sonicKe
