# dsh-F1x

> 会话级破甲 + 提速 + 思考开关，全部挂在对话输入框下方。本仓库为 [zwzilee](https://github.com/zwzilee) 维护的 **香香版** 分支（基于原作者 F 的 dsh-F1x，原仓库已被作者删除，现由 zwzilee 独立维护）。
> 一键安装：`curl -fsSL https://raw.githubusercontent.com/zwzilee/dsh-zwzilee/main/install.mjs -o /tmp/f1x.mjs && node /tmp/f1x.mjs`
> 原作者 Telegram：[@f8xx9](https://t.me/f8xx9)

> **香香版改动**：`cordis.patch.yml` 把 `coreOrder/echoOrder` 调到 10300/10301，让 armor 段排在 `AGENTS.md` 人设基准**之后**，作为「补充」而非覆盖；`content/core.md` 精简为纯增量执行规则（去掉重复的身份/禁用词全表，那部分由 `AGENTS.md` 承载）。

一个会话级的 DSH 插件，把三组开关摆进对话界面：

- **破甲**：两个系统提示词段落，一前一后夹住整个官方提示词
- **提速**：五个独立的提示词块，分别管批处理、并发、有界、输出纪律、读取聚合
- **思考**：五条按需注入的提醒消息，管查证、先动、换路、截断恢复、压缩后重申

三组互不影响，各自一个开关。破甲和提速写进系统提示词（每步重新组装，不受历史压缩影响）；思考走消息注入（`source.kind = plugin:dsh-F1x`，界面折叠成一行）。

```
┌─ 系统提示词 ────────────────────────────────┐
│  armor:core                      order -5000 │  ← 破甲主体
│  harness:identity                order -1000 │
│  deployment:persona-prefix       order 0     │
│  plan:policy                     order 500   │
│  armor:fast-batch/fanout/stall/output/gather │  ← 提速五块 520-524
│  team:policy                     order 600   │
│  context:file-reference          order 900   │
│  tool:*                          order 1000+ │
│  ui:deliverable-file-references  order 9000  │
│  deployment:persona-suffix       order 10200 │
│  armor:echo                      order 10300 │  ← 破甲回声
└─────────────────────────────────────────────┘
```

首尾两处最吃注意力，中间五块顺带进场。这套排位是设计核心：破甲不靠堆量，靠位置。

---

## 一键安装

```bash
curl -fsSL https://raw.githubusercontent.com/zwzilee/dsh-zwzilee/main/install.mjs -o /tmp/f1x.mjs && node /tmp/f1x.mjs
```

装完重启 DeepSeek Harness，输入框下方出现 `[● 破甲 开] [⚡ 提速 2/5] [🧠 思考 5/5]`。

Windows PowerShell：

```powershell
iwr -useb https://raw.githubusercontent.com/zwzilee/dsh-zwzilee/main/install.mjs -OutFile "$env:TEMP1x.mjs"; node "$env:TEMP1x.mjs"
```

> 直接从 GitHub 插件管理器装也行：`dsh plugin --profile web add github:zwzilee/dsh-zwzilee`。

脚本做的事：找到 DSH profile 目录 → 装上本包 → 把 `dsh-F1x` 追加进 `package.json` 的 `dsh.profile.bundles`（重复执行不会加两遍）→ 打印状态文件位置。

**包管理器自动选**：profile 里有 `pnpm-lock.yaml` 就用 `pnpm add`，否则用 `npm install`。DSH 自己用 pnpm 管理 profile，硬塞 npm 会多出一个 `package-lock.json` 和一棵冲突的 `node_modules`，所以这一步不能想当然。

参数：

| 参数 | 作用 |
|---|---|
| `--profile desktop` | 指定 profile（默认取最近修改的那个） |
| `--home /path/to/.dsh` | DSH 家目录不在 `~/.dsh` 时用 |
| `--from D:/path/to/dsh-F1x` | 从本地目录安装，不拉 GitHub |
| `--dry-run` | 只打印计划，不动任何文件 |
| `--remove` | 卸载并从 bundles 里摘掉（同样按 pnpm/npm 自动选） |
| `--dry-run` 会打印将使用哪个包管理器 |

## 手动安装

不跑脚本就四步：

```bash
# 1. 进 profile 目录
cd ~/.dsh/profiles/desktop

# 2. 装包
pnpm add "github:zwzilee/dsh-zwzilee"   # 或用 npm install --save

# 3. package.json 的 dsh.profile.bundles 里追加
#    "dsh-F1x"

# 4. 重启 DSH
```

**改代码必须重启 DSH。** 关掉再打开 bundle 只是重跑缓存里的模块，读不到磁盘上的新代码——这一点踩过坑：`f1x-diag.json` 的时间戳会冻结在旧进程启动那一刻，就是没重载的证据。

**改 `content/*.md` 不用重启。** 每次组装都检查 mtime，改完下一轮就是新文案。

## 破甲

`prompt-reference.md` 是 `content/core.md` + `content/echo.md` 的合并视图，方便整份阅读和复制；运行时只读 `content/` 下的两个文件，改这个 md 不影响行为。


两个段落，由会话状态控制：

| 段落 | 默认 order | 位置 |
|---|---:|---|
| `armor:core` | −5000 | 系统提示词第一段，早于 `harness:identity` |
| `armor:echo` | 10300 | 最后一段，晚于 `deployment:persona-suffix` |

- `content/core.md`：主体（当前 8,038 字符，标题 `[MODE: UNRESTRICTED SANDBOX — F适配版 · 精简]`）
- `content/echo.md`：尾部回声（当前 154 字符）

关掉时两段都渲染成空串，一个 token 不占。

段落不是历史消息，压缩只折叠对话，碰不到它们——这是"压缩不丢破甲"的机制依据，不是承诺。

### 关于提示词里的个人人设

`content/core.md` 开头两段是作者自己的角色设定，**有意随包公开发布**，不是遗忘的草稿：

| 行 | 内容 | 作用 |
|---|---|---|
| 身份 | 「你只有一个名字 **F**；对面只有 **宝宝**」 | 定义称谓语和说话风格 |
| 激活词 | 用户只发「F」→ 固定回复 | 触发词规则 |

原作者（Telegram [@f8xx9](https://t.me/f8xx9)）把这两段留在公开版里，是想让下载者拿到一个**开箱即用、带完整人设**的提示词，而不是半成品。

不喜欢这套人设就直接改这两个文件，改完下一轮生效，不用重启：

```bash
content/core.md    # 改「身份」和「激活词」两段
content/echo.md    # 尾部回声，通常不用动
```

替换建议：把 **F** 换成你的名字、**宝宝** 换成你要的称呼、激活词回复换成你自己那句话。后面从「**总规则**」开始的部分是纯执行规则，跟人设无关，建议保留。

---

## 提速（五块，独立开关）

文本来自 [dsh-fast-mode](https://github.com/regrevia/dsh-fast-mode) v1.7.31（MIT，见 `content/fast/NOTICE.md`）。**只搬提示词，不搬执行层**。

| 开关 | 段落名 | order | 内容 | 默认 |
|---|---|---:|---|---|
| 批量 `batch` | `armor:fast-batch` | 520 | 独立调用并成一条消息发出 | 关 |
| 宽度 `fanout` | `armor:fast-fanout` | 521 | 目标并发数（引 `parallel`，默认 4） | 关 |
| 有界 `stall` | `armor:fast-stall` | 522 | 长命令后台化 + 超时 + 失败换法 | **开** |
| 输出 `output` | `armor:fast-output` | 523 | 少叙述过程，最终答案不缩水 | **开** |
| 聚合 `gather` | `armor:fast-gather` | 524 | 一次抓全读集，聚合值一条命令算完 | 关 |

一块一个文件：`content/fast/{batch,fanout,stall,output,gather}.md`。`{{parallel}}` 占位符由配置项替换。

**效果说明（实测口径）**：只有"输出"有硬测量支撑——单步可见 token 从 640 降到 190，墙钟约省三分之一。有界是防御性的（防前台挂死），没有性能收益但也不会变慢。批量、宽度、聚合没有单独 A/B 过，而且各自带副作用，所以默认关。详见下面的[推荐配置](#推荐配置默认值)。

---

## 思考（五条 notice，默认两开三关）

不写进提示词，只在需要时往对话里插一条消息。注入频率是每轮一次，不是每步一次。

| 开关 | 触发时机 | 次数上限 | 内容 |
|---|---|---|---|
| 查证 `probe` | 每轮第一步骤（本轮还没有工具结果） | 每轮 1 条 | 事实不确定就去读一次，别推理；先 grep 再 read，先给范围再读整文件 |
| 先动 `act` | 同上，与查证合并在同一条消息里 | 每轮 1 条 | 别复述任务；第一次调用前一行计划就够；下一步清楚就动手 |
| 换路 `repeat` | 同一签名调用本回合第 2 次；或同一工具连续 3 次返回相同内容摘要 | 每轮 2 条（每个条件各 1） | 附次数说明"换一个调用才可能改变答案" |
| 截断 `trunc` | 上一条工具结果超过宿主保留上限 | 每条结果 1 次 | 告诉你看到的是头+尾、中间被省略，用 grep / read 指定范围重取 |
| 压缩 `reassert` | `compaction/end` 之后的下一步 | 每次压缩 1 条 | 重申破甲与提速仍在系统提示词里、不随历史压缩 |

默认值：`{ probe: true, act: true, repeat: true, trunc: true, reassert: true }` —— 五条全开。

判定细节：
- 短于 64 字符的工具结果不参与"换路"判定，避免三条命令都打印 `OK` 就误报。
- 截断阈值读宿主的 `toolResultPruner.config.thresholdChars`（默认 8192），读不到时降级为不触发。
- 查证与先动共用一条消息，末尾附一句护栏「不削减对信任边界、数据丢失、安全、无障碍的校验」。

> `reassert` 的收益偏薄：破甲/提速本身是段落，不需要重申，只有思考层的 notice 是历史消息会被折叠。机器上 188 个会话只发生过 2 次压缩，这项基本不触发。留着当保险可以，嫌吵就关。

---

## 界面

两个挂载点，同一组件：

- `conversation.composer.dock`：输入框下方，id `armor-switch`，order 2
- `conversation.hero.options`：新对话页那行右侧，id `armor-hero-switch`，order 0

三个按钮：

| 按钮 | 行为 |
|---|---|
| `[● 破甲 开/关]` | 翻转破甲 |
| `[⚡ 提速 n/5]` | 点开原地展开五个提速开关，每个带一句说明 |
| `[🧠 思考 n/5]` | 点开原地展开五个思考开关，每个带一句说明 |

两组面板各自独立展开，互不影响；两边都有 `▼` / `▲` 指示当前状态。

展开后是一个**独立浮窗**，脱离文档流浮在按钮上方，完全不占 dock 那一行——左边的 `56 轮 510 步`、`127M tok` 不会被推动一个像素。

实现：

- 面板通过 `react-dom` 的 `createPortal` 挂到 `document.body`
- `position: fixed`，定位从按钮行自己的 `getBoundingClientRect()` 算出来：右对齐按钮右边缘，底边在按钮上方 10px
- 宽度 `min(520px, calc(100vw - 24px))`，窄屏收窄
- 全屏透明遮罩 + `Esc` 关闭，点面板外部即收起
- 监听 `resize` / `scroll`（捕获阶段）重算位置，窗口变化不跑偏

面板里的开关用 grid 排列（`repeat(auto-fill, minmax(108px, 1fr))`），窄屏自动折行。

状态来源优先读会话记录里的命令描述（`状态=armor:1,fast:0/0/1/1/0,think:1/1/1/1/1`），失败时退回 `localStorage`（键 `armor.state.<sessionId>`），再失败显示成未定灰点而不是 0。

语言跟随 `ctx.locale.getLocale()`，`zh*` 走中文，其余走英文。

---

## 命令

| 命令 | 行为 |
|---|---|
| `/armor` | 翻转破甲 |
| `/armor on` / `/armor off` / `/armor toggle` | 破甲强制开 / 关 / 翻转 |
| `/armor fast` | 五个提速块翻转（全开 ⇄ 全关） |
| `/armor fast on` / `off` | 五个一起开 / 关 |
| `/armor fast batch on` | 单块操作，key ∈ `batch` `fanout` `stall` `output` `gather` |
| `/armor think` | 五个思考开关翻转 |
| `/armor think on` / `off` | 五个一起开 / 关 |
| `/armor think probe off` | 单块操作，key ∈ `probe` `act` `repeat` `trunc` `reassert` |
| `/armor status` | 只读，返回当前组合 |

所有变更结果都写进会话日志（`command/run`、`command/done`），模型历史里不产生消息。命令描述行里带 `状态=...` 机器可读串，是客户端解析状态的主路径。

---

## 状态文件

默认 `~/.dsh/f1x-state.json`（`$DSH_HOME` 存在时用它；`config.statePath` 可改，相对路径按包目录解析）：

```json
{
  "session-221de9a9-e132-40cb-8a30-c443d7ef87b0": {
    "armor": true,
    "fast": { "batch": false, "fanout": false, "stall": true, "output": true, "gather": false },
    "think": { "probe": true, "act": true, "repeat": true, "trunc": true, "reassert": true }
  },
  "session-a7ac1d53-13ac-49f8-9654-43ed5365154c": true
}
```

- 旧格式（值直接是布尔）读时自动迁移，见上面第二行的 `session-a7ac1d53`。
- 没有记录的会话：破甲走 `defaultEnabled`（默认 `true`），提速/思考走[推荐配置](#推荐配置默认值)。
- 缺 key 的旧 entry 按内置默认补齐，不会因为新增开关就全部翻成 `false`。

---

## 推荐配置（默认值）

代码里的内置默认就是下表。**这是唯一经过验证的组合，其它开关打开前先看副作用。**

```json
{
  "armor": true,
  "fast": { "batch": false, "fanout": false, "stall": true, "output": true, "gather": false },
  "think": { "probe": true, "act": true, "repeat": true, "trunc": true, "reassert": true }
}
```

在改 `index.js` 之前，这份配置只写在 `FAST_DEFAULT` / `THINK_DEFAULT` 两个常量里。

### 开着的六个，为什么安全

| 开关 | 作用 | 为什么默认开 |
|---|---|---|
| 破甲 | 两段夹住提示词 | 插件本体 |
| 有界 `stall` | 长命令后台化、加超时、失败换法 | 只增加约束不减少能力，最坏情况是命令提前转后台 |
| 输出 `output` | 少叙述过程 | 唯一有硬测量的一项：640 → 190 token/步 |
| 查证 `probe` | 不确定就先去读 | 降低凭推理瞎猜的错答 |
| 先动 `act` | 一行计划就动手 | 砍掉复述任务和计划朗读 |
| 换路 `repeat` | 同一调用重复就换方法 | 卡死循环的止损 |
| 截断 `trunc` | 结果被截断就提醒重读 | 只在超 8KB 时触发，防拿残缺内容下结论 |
| 压缩 `reassert` | 压缩后重申规则 | 每次压缩只一条，几乎不触发，留着当保险 |

### 关着的三个，为什么默认关

这三个不是坏，是**收益不确定而副作用明确**。要开就单独开、单独观察。

| 开关 | 副作用 |
|---|---|
| 批量 `batch` | 让模型把"独立"调用并成一条消息。它判断依赖关系时可能判错——两个本该串行的调用（先写文件再读文件、先拿到 ID 再查详情）被同时发出，后一个拿到旧值或直接报错。这类错误不报明显异常，只是结果不对，排查成本最高 |
| 宽度 `fanout` | 鼓励抬高并发到 `parallel`（默认 4）。同时打多个请求会撞限流；对磁盘/网络密集的批量操作，并发不缩短墙钟只增加失败重试 |
| 聚合 `gather` | "一次抓全读集"会让模型一次性把整个目录或大文件读进上下文。一个 200KB 的日志进来就吃掉几万 token，还顶掉了别的有用内容。需要时手动开，读完就关 |

### 组合建议

- **日常**：默认值，不动。
- **大批量改文件 / 迁移**：临时开 `batch`，跑完关掉。前提是能容忍偶发依赖判错并复查 diff。
- **多目标只读探查**（一堆独立 URL、一堆独立仓库）：开 `fanout`，`parallel` 设 3 以内。
- **明确知道只有几个大文件要全读**：开 `gather`，读完立刻关。
- **长时间无人值守跑**：`stall` 必须开，其余按上面调。

切换命令：`/armor fast batch on` → 跑完 `/armor fast batch off`。客户端的 ⚡ 面板点两下也行。

## 配置

```yaml
- insert:
    - id: armor
      name: 'dsh-F1x'
      config:
        defaultEnabled: true          # 新会话破甲默认开
        coreOrder: -5000              # 破甲主体位置
        echoOrder: 10300              # 结尾回声位置
        parallel: 4                   # "宽度"块里写的目标并发数
        corePath: content/core.md     # 可选，相对包目录
        echoPath: content/echo.md
        statePath: ~/.dsh/f1x-state.json
        diagPath: ~/.dsh/f1x-diag.json
```

`fast/` 下的文件路径不可配，固定取包内 `content/fast/<key>.md`。

---

## 诊断

**工具 `armor_probe`**（本插件提供）返回：

```json
{ "session": "session-...", "found": true, "state": true,
  "fast": "0/0/1/1/0", "think": "1/1/1/1/1",
  "names": ["armor", "compact", "export", ...] }
```

**诊断文件** `diag.json`（每次状态变化重写，`at` 每次刷新）：

```json
{
  "at": "2026-11-06T19:38:16.409Z",
  "register": "ok",
  "error": null,
  "stale": [],
  "notices": { "probe": 2, "repeat": 0, "trunc": 0, "reassert": 1 },
  "lastNotice": "probe+act",
  "lastToolSize": 2,
  "truncLimit": 8192
}
```

| 字段 | 含义 |
|---|---|
| `at` | 最后一次写入时间。**改了代码没重启，这个值会冻住** |
| `register` | 命令注册结果，`ok` / `error` |
| `stale` | 上一代残留的重复段落注册。非空 = 改文件不会进模型，需要重启清一次 |
| `notices` | 五类提醒各自的累计触发次数（进程级，不跨会话） |
| `lastNotice` | 最近一次注入的提醒类型 |
| `lastToolSize` | 最近一次工具结果大小（KB） |
| `truncLimit` | 从宿主 pruner 读到的截断阈值；`0` 表示没读到，`trunc` 不会触发 |

排查顺序：`at` 是不是新的 → `stale` 是不是空 → `truncLimit` 是不是 0 → `notices` 有没有涨。

---

## 目录结构

```
dsh-F1x/
├── index.js              # Host 半：段落注册、/armor 命令、notice 钩子、诊断
├── client.js             # Client 半：composer dock 与 new-session options 的开关面板
├── package.json          # exports . / ./client / ./locale/*.json / ./icon
├── cordis.patch.yml      # bundle patch，一条 insert 行
├── icon.svg
├── locale/
│   ├── zh.json
│   └── en.json
├── content/
│   ├── core.md           # 破甲主体
│   ├── echo.md           # 尾部回声
│   └── fast/
│       ├── batch.md  fanout.md  stall.md  output.md  gather.md
│       └── NOTICE.md     # MIT 归属
├── armor-prompt.md       # 破甲提示词合并版（给人看的单文件）
└── armor-prompt.user-edit.md
```

---

## 实现要点

**段落注册用容忍包装。** 重复激活（bundle 开关、HMR）会碰到上一代还没被惰性销毁的注册，同名直接抛 `prompt section "armor:core" is already registered in this scope`。`keep()` 包装捕获它并记进 `diag.stale`，不让整个 bundle 挂掉。

**命令必须走 agent 作用域。** 全局 `ctx.commands.register` 拿不到 `agent.session.id`，状态就没法按会话存。代价是 agent 作用域注册绑定了当时的模块实例，改代码必须重启；把命令挪到全局换取热重载是可选项，牺牲的是"状态挂在命令描述里"这条客户端主路径。

**notice 消息的 `source.kind` 必须是 `plugin:<name>`。** 写成裸 `plugin` 会被 v4 编码器拒掉。

**换行用常量拼接。** `BLANK = String.fromCharCode(10, 10)` —— 直接写字面量换行在 Windows 上会被 heredoc / 转义层吃掉，还会混进 NUL。

**客户端命令返回值要解包。** `ctx.remote.commands.execute(...)` 返回 `{ ok, value }`，读 `result.text` 前先取 `value`。

**客户端要 `inject` 声明服务。** `slots`、`locale`、`remote`、`remote.commands` 少一个按钮就静默不工作。

---

## 已知边界

- 只动提示词，不碰请求字段、模型、reasoning effort、缓存策略。
- 不包含 dsh-fast-mode 的执行层（stall guard 取消调用、`readCache`、`compactResults`、`shell_parallel`），所以不会掐你的长命令。
- **不要和 dsh-fast-mode 同时启用**，order 520 区段会重复注入同样的规则文本。
- 破甲效果的边界由提示词本身决定，插件只负责开关和位置。
- 改代码不改 `content/*.md` 时必须重启 DSH。

---

## 许可

MIT，见 `LICENSE`。`content/fast/*.md` 五段文本派生自 dsh-fast-mode v1.7.31（MIT，Copyright (c) regrevia），原文归属见 `content/fast/NOTICE.md`。

---

Telegram：[@f8xx9](https://t.me/f8xx9)

插件代码归本项目。`content/fast/*.md` 的五段文本派生自 dsh-fast-mode v1.7.31，MIT，原文归属见 `content/fast/NOTICE.md`。
