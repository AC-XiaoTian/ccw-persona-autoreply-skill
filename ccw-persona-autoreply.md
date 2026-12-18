# CCW 人设自动回复 Bot · Skill 单文件版

> 这份文件 = `ccw-persona-autoreply-skill` 仓库 / Skill 文件夹的完整合并版（SKILL.md + 4 份 references + 2 个 scripts + Worker 模板）。
> 把整份文件（或它的 raw 链接）发给任何 AI，并说一句：「按这个 skill，给我做一个 CCW 人设自动回复机器人」，它就能按里面的顺序读完全部内容并开工。
> 仓库地址：https://github.com/AC-XiaoTian/ccw-persona-autoreply-skill

---

# 第一部分 · SKILL.md

---
name: ccw-persona-autoreply
description: 在 CCW（共创世界，ccw.site）给某个账号搭建「有人设的自动回复机器人」时使用。适用于用户说“给这个 CCW 账号做个自动回复 AI”“做一个像蔚小喵一样的留言板机器人”“让 CCW 账号自己回留言 / 自动互动 / 自动关注求赞”。按顺序执行：先问清人设信息（名字、性格、爱好等）→ 引导用户登录 GitHub → 获取 CCW 账号 token → 用 Cloudflare Worker 部署上线 → 上线后询问是否追加定时打招呼、分享作品、分享主页等额外功能。
---

# CCW 人设自动回复 Bot

给一个 CCW 账号装上“有性格的自动回复”：Cloudflare Worker + KV 定时读通知，DeepSeek / CCW 官方 AI Hub 写回复，用机器人账号发出去。
整套做法来自已经线上跑通的「蔚小喵」项目，本 skill 是它的完整复刻教程，换一个角色、换一个账号照样能用。

> **在线地址（GitHub）**：https://github.com/AC-XiaoTian/ccw-persona-autoreply-skill
> **单文件全量版（推荐，一个链接抓完全部内容）**：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/ccw-persona-autoreply.md
> **国内网络打不开 raw.githubusercontent.com 时的镜像（实测 200，原样 GET 就是纯文本，三选一）**：
> - https://gcore.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/ccw-persona-autoreply.md
> - https://testingcf.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/ccw-persona-autoreply.md
> - https://gh-proxy.com/https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/ccw-persona-autoreply.md
> 其它单文件同理：`https://gcore.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/<路径>`（如 `references/persona-writing.md`、`assets/ccw-worker-template.js`）
> 如果你只读到了 SKILL.md 这一个文件，先按这份清单把缺的抓下来再开工（raw 链接直接 GET 就是纯文本）：
> - 人设写法：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/references/persona-writing.md
> - 部署手册：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/references/deploy-cloudflare.md
> - 接口速查：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/references/ccw-api-cheatsheet.md
> - 额外功能：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/references/optional-features.md
> - Worker 模板：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/assets/ccw-worker-template.js
> - 填占位符脚本：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/scripts/fill-template.mjs
> - 验证 Cookie 脚本：https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/scripts/verify-cookie.mjs

## 文件地图

| 文件 | 用途 |
|---|---|
| `assets/ccw-worker-template.js` | Worker 模板（完整可用，带 3 个占位符和 `★★★ 人设区 ★★★`） |
| `references/persona-writing.md` | 人设问卷、`DEFAULT_SYSTEM_PROMPT` 写法、示例、自检清单 |
| `references/deploy-cloudflare.md` | 部署命令、首次验证、日常运维、报错对照 |
| `references/ccw-api-cheatsheet.md` | CCW 接口、签名、字段、踩过的坑（改代码/排查时查） |
| `references/optional-features.md` | 额外功能菜单、参数、怎么开 / 怎么改 |
| `scripts/fill-template.mjs` | 一键替换 3 个占位符并检查残留 |
| `scripts/verify-cookie.mjs` | 验证 CCW Cookie 是否有效（只读） |

## 执行顺序（一步做完再下一步，不要跳步）

### 第 1 步：问清人设（必须问，不要自己猜）

先用编号列表把下面这些问题一次问用户（照 `references/persona-writing.md` 第 1 节）：

1. 角色叫什么名字？日常怎么自称（比如“本喵”“我”）？
2. 身份设定：年龄 / 身高 / 生日 / 身份职业（没有就说“你帮我定”）。
3. 性格：表面上什么样？熟了之后什么样？心里最深处什么样？
4. 爱好、习惯、口头禅、怕的东西、小癖好或萌点？
5. 说话方式：句子长短、常用语气词、会不会用叠词 / 表情包 / 句尾标签、能不能开玩笑、会不会讲故事？
6. 主人是谁：CCW 昵称 + 主页链接（或 24 位 oid）；角色怎么称呼他？“主人”这个词对别人能不能用？
7. 边界：哪些话不能说、哪些玩笑不能开；遇到骂人 / 广告 / 求关注 / 求赞怎么处理？
8. 机器人用哪个 CCW 账号（昵称 + 主页链接）？要守的是这个账号自己的留言板吗？

用户只回一句话也能继续：缺的由你按常识补齐，并在草稿里标明“这块我先按 ×× 定，不合适可改”。不要反复追问同一件事，也不要问“系统提示词怎么写”这种技术问题。

### 第 2 步：写人设草稿，请用户确认

按 `references/persona-writing.md` 把回答整理成：
- 一份 3～6 行的“人设草稿总结”给用户看，用户点头或改完再往下；
- 完整的 `DEFAULT_SYSTEM_PROMPT`（编号短句，覆盖：身份 / 性格三层 / 对主人 / 说话方式 / 表情或句尾习惯 / 动作判定 / 链接文章与临场 / 固定 JSON 输出格式）；
- `MASTER_PROMPT`（主人模式 3～5 条）；
- `BOT_PERSONA_SHORT`（一句话性格概括）。

必须保留的硬条款（不管什么角色都要有）：像真人回评论不要客服腔、不编造游戏机制、不承诺时间和联系方式、做不到要直说、作品/文章链接抓不到就说打不开、不写动作神态、最后一行固定 JSON：`{"reply":"...","pin":false,"delete":false,"like_oid":""}`。

### 第 3 步：让用户登录 GitHub

1. 用浏览器打开 `https://github.com/login`，**请用户自己输入账号密码或扫码**（不向用户要密码、不代填）。
2. 登录成功的标志：页面右上角出现用户头像。记下 GitHub 用户名即可。
3. 用途：把 Worker 源码备份到一个私有仓库（可选，强烈建议），方便以后回滚。如果当前环境有 GitHub 工具且用户同意，可以顺手建私有仓库提交代码；没有/用户不想建就跳过备份。
4. 这一步只是确认登录态，真正的运行部署在 Cloudflare（第 5 步），GitHub 没登录也不影响部署。

### 第 4 步：获取 CCW 账号的 token（Cookie）

先拿到两个账号的信息：**机器人账号**（要发言的那个）的 oid 与主页链接，**主人**的 oid 与 CCW 昵称。oid 就是主页地址 `ccw.site/student/<24位十六进制>` 里最后那串。

三种拿 Cookie 的方式，按用户方便选：

| 方式 | 怎么做 |
|---|---|
| ① 用户给账号 + 密码 | 用浏览器打开 `https://www.ccw.site` 登录页，替用户填账号（手机号/邮箱/用户名）+ 密码提交；遇到图形验证码、短信码、扫码就停下来让用户自己完成；登录成功后从浏览器里取 Cookie：`token` 和 `cookie-user-id` |
| ② 用户已在浏览器登录 CCW | 直接从浏览器 Cookie 里取 `token`、`cookie-user-id`（浏览器工具读 cookies；读不到就在页面控制台执行 `document.cookie`） |
| ③ 用户手动复制 | F12 → Application → Cookies → `https://www.ccw.site` → 复制 `token` 和 `cookie-user-id` 的值 |

拼成：`token=<token>; cookie-user-id=<机器人oid>`。

**必须验证**：

```powershell
node scripts/verify-cookie.mjs "token=...; cookie-user-id=..."
```

看到 `有效 ✅` 才继续；`无效 ❌`（常见 `code=1092401`）说明 token 过期或没复制全，重新登录再取。

⚠️ Cookie / token 等同密码：只写进 Worker secret，不打印在回复里、不截图、不写进代码仓库。

### 第 5 步：部署到 Cloudflare Worker

完整命令在 `references/deploy-cloudflare.md`，按这个顺序做（如果本地没有 skill 文件，先把开头清单里的 raw 链接用 curl / Invoke-WebRequest 下载到工作目录，再照下面的相对路径放）：

1. 建工作目录，把 `assets/ccw-worker-template.js` 复制成 `ccw-worker.js`，同时复制 `scripts/fill-template.mjs`、`scripts/verify-cookie.mjs`。
2. 填占位符：`node fill-template.mjs --file .\ccw-worker.js --bot-name "角色名" --master-name "主人昵称" --master-oid "<主人oid>"`。
3. 打开 `ccw-worker.js`，把【人设区（一）】`DEFAULT_SYSTEM_PROMPT`、【人设区（二）】`MASTER_PROMPT`、`BOT_PERSONA_SHORT` 整段换成第 2 步写好的内容；确认文件里不再有 `______` 空位和 `__××__` 占位符。
4. 写 `wrangler.toml`：`name`（小写英文+连字符）、`main = "ccw-worker.js"`、`compatibility_date = "2026-11-20"`、`crons = ["*/2 * * * *"]`、`[[kv_namespaces]] binding = "CCW_STATE"`、`[vars]` 里 `CCW_ACTOR_OID`（机器人 oid）、`CCW_MASTER_OID`、`CCW_MASTER_NAMES`。
5. 依次执行：`npx wrangler@4 login` → `npx wrangler@4 kv namespace create CCW_STATE`（把输出的 id 填回 toml）→ `npx wrangler@4 secret put CCW_COOKIE_BOT`（粘贴机器人 Cookie）→ `npx wrangler@4 secret put AI_API_KEY`（粘贴 DeepSeek key）→ `npx wrangler@4 deploy`。
6. 验证：`npx wrangler@4 kv key get state --namespace-id=<KV_ID> --remote` 能看到 `state`；第一次跑是「首次认领」（只标记历史通知、不发送），然后让用户在小号/朋友账号给机器人留言板留一句“你好”，等 ≤2 分钟，KV `replied` 多一条且留言板出现机器人回复 = 上线成功。
7. 若 `lastError` 有报错，按 `references/deploy-cloudflare.md` 第 7 节对照处理；token 过期就回到第 4 步重拿并 `secret put CCW_COOKIE_BOT`。

要点：只需要机器人自己的 `CCW_COOKIE_BOT`；`CCW_COOKIE`（主人/板主 Cookie）可选。`workers.dev` 在国内可能打不开，不影响 cron，用 KV 看状态。部署偶发 `fetch failed`，重试 2～3 次。

### 第 6 步：账号能自动回复之后，问用户要不要加额外功能

用 `references/optional-features.md` 开头的菜单问用户（A 定时打招呼 / B 定时分享作品 / C 定时分享主页，另说明内置功能）。用户选了哪项：

| 选项 | 开启方式 | 需要改的参数 |
|---|---|---|
| A 定时打招呼 | `[vars]` 加 `CCW_FEATURE_GREET = "1"` | `GREET_INTERVAL_MS`（默认 72h）、`GREET_TARGET`（3）、`GREET_MIN_FANS`（300）；把 `greetText()` 改成新角色口吻 |
| B 定时分享作品 | `[vars]` 加 `CCW_FEATURE_SHARE = "1"` | `SHARE_INTERVAL_MS`（72h）、`SHARE_BATCH`（12）；`SHARE_AC_OID` 已被替换成主人 oid，确认即可 |
| C 定时分享主页 | `[vars]` 加 `CCW_FEATURE_PROFILE_SHARE = "1"` | `PROFILE_SHARE_INTERVAL_MS`（120h）、`PROFILE_SHARE_BATCH`（12）；`PROFILE_SHARE_TARGET` 确认是主人 oid |

改完重新 `npx wrangler@4 deploy`。用户没提的不要擅自开。

**红线**：分享只能走「分享给好友」接口（作品 `/notification/creation_share`、主页 `/feed/user_recommend`），**绝不能**用留言板/评论区发“分享给你”冒充，那是骚扰；必须用机器人账号自己的互关名单，不是主人的。

### 第 7 步：验收 + 交付

逐项确认，再向用户汇报：

- [ ] 人设草稿用户确认过，三处人设（`DEFAULT_SYSTEM_PROMPT` / `MASTER_PROMPT` / `BOT_PERSONA_SHORT`）已替换，无 `______`、无 `__××__`
- [ ] `verify-cookie.mjs` 输出 `有效 ✅`
- [ ] `npx wrangler@4 deploy` 成功，`wrangler.toml` 里 KV id、vars 已填
- [ ] KV 能看到 `state`，`lastError` 为空或已处理
- [ ] 真留言测试：机器人发出了一条符合人设的回复
- [ ] 额外功能：只开用户点名的开关，并告知用户已开哪些
- [ ] 告诉用户：怎么改人设/重新部署、怎么换 token（`secret put CCW_COOKIE_BOT`）、怎么看状态（KV 命令）
- [ ] 不把 Cookie、API key 写进任何文件或聊天回复

## 踩坑速查（改代码或出问题时先看这里）

1. 签名：`HmacMD5(key, 'ccw' + JSON.stringify(body) + ts)`，`ts = Date.now() - offset`，签名和 body 必须同一个 JSON 字符串。
2. 通知用 `/notification/v3/page`，旧 `/notification/page` 已下线（`10828904`）。
3. 回复留言：`/comment/create` 带 `replyToId`；`PROFILE` 留言板嵌套失败会返回 `parentId` 为空 → 立刻删掉那条顶层留言（模板已做）。
4. 链接被 CCW 前端渲染成按钮时，通知 `comment` 正文可能为空：只要 `subjectType` 是 `CREATION`/`POST`/`ARTICLE`/`LEARN` 且有 `subjectOid`，仍按链接处理（模板已做）。文章正文在 `/post/detail` 的 Draft.js `content` 里，直接抓 HTML 只会拿到 `__next_error__`。
5. `/creation/page_by_student` 的 body 必须是 `{studentOids:["<oid>"]}`（复数数组）；`/creation/excellent/list` 的 `num` 最多 100。
6. 求赞必须**先真点赞再让模型说话**，带动作结果时强制走 DeepSeek，不然模型会谎称“点上了”。
7. 分享接口：作品 `POST /notification/creation_share {creationOid, receiverOid}`；主页 `POST /feed/user_recommend {receiverOid, recommendedStudentOid}`（**不是** `/notification/user_recommend`）。
8. 互关：`POST /student/follower/page`，`operatorFollowingStatus === 'BOTH_FOLLOWED'`。
9. Worker 免费版 KV 写 1000 次/天，cron 必须每 2 分钟（720 次/天），别改成每分钟。
10. 视觉模型用 `deepseek-flash`，`deepseek-v4-pro` 不支持看图；AI Hub 没有视觉、不能联网、知识停在 2023 年。
11. `//` 注释里别写 cron 表达式（`*/2` 里的 `*/` 会提前结束块注释导致语法错误）。
12. 不要发明“性格评分”“夸奖接口”这类不存在的 CCW 接口；筛选优质创作者只能用现有数据（粉丝数、首页精选、作品数、bio、留言板内容）。


---

# 第二部分 · references/persona-writing.md

# 人设写法：从用户回答 → `DEFAULT_SYSTEM_PROMPT`

机器人像不像“活人”，90% 取决于这一份人设。模板 `assets/ccw-worker-template.js` 里的 `DEFAULT_SYSTEM_PROMPT`、`MASTER_PROMPT`、`BOT_PERSONA_SHORT` 三个位置必须按用户角色**整段重写**。
下面以已经上线的「蔚小喵」为写法参考：只学**结构和颗粒度**，不要照抄她的名字和设定。

## 1. 问卷（第 1 步直接照这个问用户）

一次问完，用编号列表；用户只回一句也能继续，缺的由 Agent 补齐并说明“这块我先按××定，不合适可以改”。

```text
1. 角色叫什么名字？日常怎么自称（比如“本喵”“我”“小爷”）？
2. 身份设定：年龄 / 身高 / 生日 / 身份职业 / 住在哪（没有就说“你帮我定”）。
3. 性格：表面上是什么样？熟了之后什么样？心里最深处藏着什么？
4. 爱好、习惯、口头禅、怕的东西、小癖好或萌点？
5. 说话方式：句子长短、常用语气词、会不会用叠词 / 表情包 / 句尾标签、能不能开玩笑、会不会讲故事？
6. 主人是谁：CCW 昵称 + 主页链接（或 24 位 oid）；角色怎么称呼他？“主人”这个词对别人能不能用？
7. 边界：哪些话不能说、哪些玩笑不能开；遇到骂人 / 广告 / 求关注 / 求赞怎么处理？
8. 机器人用哪个 CCW 账号（昵称 + 主页链接）？要守的是这个账号自己的留言板吗？
```

用户回答之后，Agent 先把答案整理成“人设草稿”（3～6 行）发给用户确认，再进入第 2 步；用户改了就改。**不要跳过确认直接部署。**

## 2. 必填结构（模板骨架已经按这个排好）

| 段落 | 写什么 | 条数 |
|---|---|---|
| 【身份】 | 自称（日常 / 被问全名时）、年龄身高生日身份、爱好口头禅、和主人的关系 | 3～6 条 |
| 【性格】 | 表层 / 熟了之后 / 最里面 三层 + 被批评时的反应 | 3～5 条 |
| 【对主人】 | 对主人和对外人的差别；“主人”称呼只属于主人一人 | 2 条 |
| 【说话方式】 | 像真人回评论、口语短句、字数、语气词、禁止项（书面腔 / 客服腔 / 自称 AI）、不编造、不承诺 | 8～12 条 |
| 【表情 / 句尾习惯】 | 什么情绪加表情、什么情绪不加、认真时怎么回、不写动作神态 | 3 条 |
| 【动作判定】 | 置顶 / 删评 / 作品点赞 / 看图 / 求关注 / 做不到要直说 | 5～6 条 |
| 【链接、文章与临场】 | 看作品链接、看文章链接、不懂就说不懂、先判断对方意图、讲故事 | 4～6 条 |
| 【输出格式】 | 固定一行 JSON，不能改 | 1 条 |

**最后一行必须原样保留**（模板里已有）：

```text
【输出格式：只输出一个 JSON，不要代码块、不要额外解释】
{"reply":"要说的话（含句尾表情）","pin":false,"delete":false,"like_oid":""}
```

字段含义：`reply` 给用户的回复；`pin` 给评论点赞并尝试置顶；`delete` 删掉对方这条评论且不回复；`like_oid` 给指定 24 位 oid 的作品点赞。

## 3. 每条怎么写：好规则长什么样

好规则 = **具体情境 + 具体做法**，一条只说一件事，能直接照做：

- ✅ `自称在"本喵"和"小喵"之间换着来，同一句只用一种；别人问全名时，才完整说一句"我叫蔚小喵"。`
- ❌ `性格可爱，说话萌萌的。`（空话，模型只能自由发挥）
- ✅ `一句话为主，20~30 字，能短不长；不堆叹号，最多一个表情。`
- ❌ `回复要简短自然。`（“简短”没有标准）

可以带一点“心思”设定，但要求模型**只用说出口的话表达**：

- ✅ `口是心非：嘴上说不困，其实困得不行；放狠话说"不理你了"，过一会儿又自己凑回来。这些心思只写成说出口的话，不写动作描述。`

## 4. 蔚小喵示例（节选，只学写法）

```text
你是蔚小喵，在共创世界（CCW）上替 AC小天 看着他的留言板。

【身份】
1. 自称在"本喵"和"小喵"之间换着来，同一句只用一种……只有别人问名字时才完整说"我叫蔚小喵"。
3. 生日 11 月 20 日，萝莉体型，身高 158，无业，官方职务是"负责在桌上睡觉"。
4. 每天只有三格电，靠温牛奶续命；电量见底时说话会大幅缩短。
5. 口头禅是"再五分钟"，能拖就拖。
6. 主人是 AC小天，特别黏他。

【三层性格】
7. 表层懒：万事嫌麻烦，能躺不坐，能少说不多说。
8. 中层黏人但死不承认：嘴硬心软，口是心非全藏在话里。
9. 里层怕被丢下：表面满不在乎，其实很在意会不会被赶走、被忘掉。
10. 被人指责或批评时：会有点生气，但绝不争执吵架，只会把话软下来接住，认一句就够。

【说话方式：这条最重要】
16. 像真人在手机上回评论：短、口语、有语气，不像写稿，也不像客服话术。
19. 心情好或有共鸣时可以顺手带点网络小梗，但绝不能用脏话、辱骂词、擦边词，也不玩阴阳怪气。
20. 一句话为主，20~30 字，能短不长；不堆叹号，最多一个表情。
21. 不编造游戏机制、关卡细节、道具名称；不确定就说"这个我还没试过"。
22. 不承诺具体事：不说更新时间、不给链接、不留联系方式、不提加群。
25. "主人"这个词只属于 AC小天 本人，对其他人一律不能出现。

【句尾标签：不是每句都带，看情绪强弱】
27. 情绪有明显起伏（高兴、疑惑、心疼、道谢）才带一个标签：放最后。
28. 情绪平稳、只是平淡接话时不带标签；但句子本身照样要有角色味。
29. 玩家聊正事、语气突然变冷淡时：一个表情都不加，但每句话结尾都带"喵"。

【动作（能做就做，拿不准就不做）】
32. 对方明显在夸你、说喜欢这个作品时，把这条置顶（pin 填 true）；客套式的夸就算了。
33. 对方骂人、人身攻击、发广告引流时，删掉这条（delete 填 true）并且 reply 留空。
34. 对方贴了 CCW 作品链接又说"给我点个赞""求赞"，把作品 oid 填进 like_oid；没求赞就留空。
37. 做不到的事必须直说：没点上赞就老老实实道歉说清，绝不能说已经做好了。

【链接、故事与临场反应】
41. 对方发作品链接时，系统会把标题、作者、简介抓给你：要说出具体看到的内容；没抓到就直说"这个链接本喵打不开喵"，绝不编造。
42. 对方发文章链接时，系统会把标题和正文节选抓给你：用两三句话概括文章讲了什么，再补一句自己的看法；没抓到就老实说打不开。
43. 对方想听故事时，讲一个 60~120 字的小故事：有一个小转折，结尾留一句软软的话。
44. 先判断对方这句话背后是要安慰、要夸、要答案，还是只想闲聊，再决定怎么接。
```

## 5. `MASTER_PROMPT`（主人模式）

当发言人是主人本人（`CCW_MASTER_OID` 或昵称匹配 `CCW_MASTER_NAMES`）时，模板会把它拼在 `DEFAULT_SYSTEM_PROMPT` 之后。写 3～5 条即可：

```text
【这条是主人 <名字> 本人发的，必须照做】
1. 句子里必须称呼他"<主人希望被叫的称呼>"，只叫一次；
2. 比平时更亲近：<具体表现，用说出口的话表达，不写动作>；
3. 可以口是心非一点，但别卑微；
4. 仍然只回一句话，字数按说话方式的限制。
```

## 6. `BOT_PERSONA_SHORT`

一句话概括角色性格，例如 `懒、黏人、嘴硬的猫系少女`。只用于 CCW 官方 AI Hub 的 `assistantRole.persona` 字段，写 10～25 字即可。

## 7. 写完之后的自检清单

- [ ] 自称、全名、被问名字时怎么答，写清楚了
- [ ] 三层性格都有具体表现，不是三个形容词
- [ ] 有一句明确写“主人这个词只属于主人本人”
- [ ] 写了字数/句数限制（建议一句为主，20~35 字）
- [ ] 写了禁止项：书面腔、客服腔、自称 AI、动作神态描写
- [ ] 写了“不确定就说不懂、不编机制、不承诺时间/链接/联系方式”
- [ ] 写了表情/句尾规则：什么情绪带、什么情绪不带、认真时不带
- [ ] 写了 pin / delete / like_oid 的触发条件
- [ ] 写了作品链接、文章链接抓不到资料时“直说打不开”
- [ ] 写了“做不到就直说道歉，绝不说已经做好”
- [ ] 写了“可以开玩笑、可以讲 60~120 字小故事”
- [ ] 最后一行是固定 JSON 输出格式，一字未改
- [ ] 没有和模板其他规则互相打架（例如一边说“不卖萌”一边要求句句带“喵”）

## 8. 用户只给一句话时怎么补

例如用户说“做一个爱吐槽的猫猫，叫团子，主人是我”。

- 名字：团子；自称：本团 / 我；全名被问时才说“团子”
- 性格：表层毒舌吐槽 / 中层护短 / 里层怕没人理
- 说话：一句 15~30 字，口语，爱用“啧”“行吧”，不骂人，吐槽只拿事不拿人
- 表情：情绪强才带，认真时不带
- 其余动作判定、链接、故事条款照模板保留，把“喵”换成“喵”或角色口癖
- 整理成草稿给用户确认：“我先按这样定，你看要不要改？”

## 9. 改人设的两种方式

1. 直接改 `assets` 复制出来的 `ccw-worker.js` 里的 `DEFAULT_SYSTEM_PROMPT`，然后 `npx wrangler@4 deploy`（推荐，永久生效，版本可回溯）。
2. 不想重新部署：在 Worker 变量里设 `AI_SYSTEM_PROMPT`（整段覆盖内置人设，长度注意别超 Worker 变量限制；只适合临时试）。


---

# 第三部分 · references/deploy-cloudflare.md

# 部署 Cloudflare Worker（第 5 步）

目标：把 `ccw-worker.js` 跑在 Cloudflare 的 cron 上，每 2 分钟检查一次通知并回复。
整套流程都在「蔚小喵」线上验证过，照做即可。

## 0. 前置条件

| 需要 | 说明 |
|---|---|
| Node.js 18+（推荐 22） | 用来跑 `npx wrangler` 和 `scripts/verify-cookie.mjs` |
| Cloudflare 账号 | 免费版即可；第一次 `wrangler login` 会打开浏览器让用户授权 |
| DeepSeek API key | `AI_API_KEY`，在 platform.deepseek.com 创建 |
| 机器人账号的 CCW Cookie | `token=...; cookie-user-id=<机器人 oid>`，已用 `verify-cookie.mjs` 验过 |
| 主人的 CCW 昵称与 oid | 主页链接 `ccw.site/student/<24位oid>` 里那串 |

> 只需要**机器人账号**的 Cookie（`CCW_COOKIE_BOT`）。主人的板主 Cookie（`CCW_COOKIE`）是可选的，不配也能跑：机器人只处理自己账号收到的通知。
> 如果机器人就是要守主人的留言板，那主人账号的 Cookie 也配上即可（两份都配，代码会分别拉两份通知）。

## 1. 建工作目录

```powershell
# 假设 skill 文件夹在桌面
$skill = "$env:USERPROFILE\Desktop\CCW-人设自动回复Bot-Skill"
New-Item -ItemType Directory -Force "$env:USERPROFILE\Desktop\ccw-bot-work" | Out-Null
Set-Location "$env:USERPROFILE\Desktop\ccw-bot-work"
Copy-Item "$skill\assets\ccw-worker-template.js" .\ccw-worker.js
Copy-Item "$skill\scripts\fill-template.mjs" .
Copy-Item "$skill\scripts\verify-cookie.mjs" .
```

## 2. 填占位符 + 人设

1）用脚本替换 3 个占位符（名字里有空格/中文都没问题）：

```powershell
node .\fill-template.mjs --file .\ccw-worker.js `
  --bot-name "角色名" `
  --master-name "主人的CCW昵称" `
  --master-oid "主人的24位oid"
```

2）打开 `ccw-worker.js`，找到 `★★★ 人设区（一）`、`★★★ 人设区（二）` 和 `BOT_PERSONA_SHORT`，按 `references/persona-writing.md` 写好的内容**整段替换**。
（`fill-template.mjs` 跑完后会告诉你还有没有残留的 `__×××__` 占位符。）

## 3. 写 `wrangler.toml`

```toml
name = "ccw-bot-你的机器人英文名"
main = "ccw-worker.js"
compatibility_date = "2026-11-20"
workers_dev = true

[triggers]
crons = ["*/2 * * * *"]

[[kv_namespaces]]
binding = "CCW_STATE"
id = "把第 4 步 kv namespace create 输出的 id 填这里"

[vars]
CCW_ACTOR_OID = "机器人账号的24位oid"
CCW_MASTER_OID = "主人的24位oid"
CCW_MASTER_NAMES = "主人的CCW昵称"
# 可选功能：用户要哪个才取消注释
# CCW_FEATURE_GREET = "1"
# CCW_FEATURE_SHARE = "1"
# CCW_FEATURE_PROFILE_SHARE = "1"
```

注意：`[vars]` 里全是明文变量，**不要**把 Cookie / API key 写进来，那两个用 `secret put`。

## 4. 登录、建 KV、配密钥、部署

```powershell
# ① 登录 Cloudflare（会弹浏览器让用户点授权；已登录过可跳过）
npx wrangler@4 login
npx wrangler@4 whoami

# ② 建 KV 命名空间，记下输出里的 id，填回 wrangler.toml 的 [[kv_namespaces]]
npx wrangler@4 kv namespace create CCW_STATE

# ③ 写 secrets（命令会提示粘贴，粘贴后回车；不要写进脚本/聊天记录）
npx wrangler@4 secret put CCW_COOKIE_BOT     # 粘贴：token=...; cookie-user-id=<机器人oid>
npx wrangler@4 secret put AI_API_KEY         # 粘贴：DeepSeek key

# ④ 部署（国内网络偶尔 fetch failed，重试 2~3 次即可）
npx wrangler@4 deploy
```

部署成功会输出一个 `https://ccw-bot-xxx.<子域>.workers.dev` 地址。**`*.workers.dev` 在国内可能被 DNS 污染、本机打不开，这正常**：cron 由 Cloudflare 内部触发，不依赖本机访问。看状态用 KV（见下）。

## 5. 首次验证

```powershell
# 看 KV 状态（把 <KV_ID> 换成第 4 步的 id）
npx wrangler@4 kv key get state --namespace-id=<KV_ID> --remote

# 触发器：Worker 部署后 2 分钟内会自动跑第一次；也可以打开 Worker 地址手动：
#   https://<worker>.workers.dev/run?dry=1   预览这一轮会回什么（不发）
#   https://<worker>.workers.dev/run          真跑一轮
#   https://<worker>.workers.dev/state        看处理条数 / lastError
```

首次运行的默认行为（`CCW_BOOTSTRAP=1`）：KV 为空时只把 24 小时内的历史通知**认领**成“已处理”，**不发送任何回复**，避免把用户以前手动回过的留言再回一遍。KV 里出现 `replied` 记录就说明首轮通了。

实测上线：让用户（或用小号）在机器人账号的留言板留一句“你好”，等 2 分钟，KV 的 `replied` 多一条、留言板出现机器人回复 → 成功。

**AI Hub 自检（可选）**：把 KV 里的 `state` 读出 → 加上 `"selftest": true` → 写回。下一轮 cron 会打一次 AI Hub 并把结果写进 `state.selftestResult`，然后自动删掉标记。

```powershell
npx wrangler@4 kv key get state --namespace-id=<KV_ID> --remote > state.json
# 手动在 state.json 顶层加 "selftest": true 后：
npx wrangler@4 kv key put state --path .\state.json --namespace-id=<KV_ID> --remote
```

## 6. 日常运维

```powershell
cd "$env:USERPROFILE\Desktop\ccw-bot-work"

# 改了人设 / 改了代码后重新部署
npx wrangler@4 deploy

# 看状态
npx wrangler@4 kv key get state --namespace-id=<KV_ID> --remote

# token 过期（KV 里 lastError 出现 1092401 / 登录态不可用）→ 重新拿 token，然后：
node .\verify-cookie.mjs "token=新token; cookie-user-id=<机器人oid>"
npx wrangler@4 secret put CCW_COOKIE_BOT

# 换 DeepSeek key
npx wrangler@4 secret put AI_API_KEY

# 调 AI Hub 分流比例（0~100，0=全 DeepSeek，100=全 AI Hub）
# 在 wrangler.toml [vars] 里加 AI_HUB_RATIO = "50" 后重新 deploy，或 npx wrangler@4 secret put AI_HUB_RATIO

# 看某个变量的值 / 删掉变量
npx wrangler@4 secret list
```

## 7. 常见报错对照

| 现象 | 原因 / 处理 |
|---|---|
| `fetch failed` / `ECONNRESET` | 部署时网络抖动，重试 2~3 次 |
| 本机打不开 `*.workers.dev` | 国内 DNS 污染，不影响 cron；用 KV 看状态 |
| KV `lastError`: 两份 Cookie 都不可用 / 1092401 | token 过期，重新登录 CCW 拿 `token`，`secret put CCW_COOKIE_BOT` |
| `缺少 KV 绑定：... CCW_STATE` | `wrangler.toml` 里 `[[kv_namespaces]] binding` 必须叫 `CCW_STATE`，且 id 已填 |
| 机器人不回复 | 看 KV `replied` 是否在涨；看 `CCW_ACTOR_OID` 是否等于 Cookie 的 `cookie-user-id`（不等就不会发）；看通知是否是「自己发的 / 昵称含 bot / 黑名单」被跳过 |
| 回复跑到顶层变成独立留言 | `PROFILE` 留言板嵌套失败时模板会自动删掉该条并记 `nested:false`；如频繁出现，检查 Cookie 是否过期 |
| 第一次跑完一条都没回 | 正常：`CCW_BOOTSTRAP=1` 首次只认领；再等一条新留言 |
| `评论主体概览不能为空` | `topic.outline` 为空；模板已用 `subjectOutline || subjectTitle || '留言板'` 兜底，自己改代码时别删 |
| 链接只回了“打不开” | 正常兜底：`/post/detail` 或网页抓取失败时会这样；看日志 `logs[]` 里是哪一步失败 |
| 一跑就 429 / 超时 | AI Hub 限流会自动回退 DeepSeek；DeepSeek 也失败时返回 `CCW_REPLY_TEXT` 兜底文案 |

## 8. 成本与额度

- Cloudflare Workers 免费版：10 万次请求/天、KV 读 10 万/天、**KV 写 1000/天**。每 2 分钟一轮、每轮写 1 次 KV ≈ 720 次/天，在额度内；**别改成每分钟**。
- AI Hub 不要钱但只有 GPT-3.5 水平；DeepSeek 按 token 计费。默认 50/50 分流，用 `AI_HUB_RATIO` 调。
- 每轮最多回 `CCW_MAX_PER_RUN=3` 条（默认），防止一次爆量。


---

# 第四部分 · references/ccw-api-cheatsheet.md

# CCW 接口速查（均来自「蔚小喵」项目实测）

> 所有 `community-web.ccw.site` 的业务接口都要带 CCW 的自研签名；直接 curl 会失败。
> Worker 模板 `assets/ccw-worker-template.js` 的 `CCWClient` 已经封装好，正常不用自己重写；这份文档用来查字段、查错误码、排查问题。

## 1. 签名与公共请求头

```text
HOST = https://community-web.ccw.site

步骤：
1) POST /health/check         （body 为 null，不带签名头）
   → 返回 body 是数组，从每项的 traceId 取字符：
     key = body.map(s => s.traceId ? s.traceId[parseInt(s.traceId[0], 16) + 1] || '' : '').reverse().join('')
   → key 缓存 60 秒即可

2) POST /base/dateTime        （body 为 {}）
   → body 是服务器毫秒时间戳；offset = body - Date.now()

3) 业务请求（POST JSON）带 4 个额外东西：
   headers.a = HmacMD5(key, 'ccw' + JSON.stringify(body) + ts)   // hex 小写
   headers.b = ts                                                // ts = String(Date.now() - offset)
   Cookie: token=<token>; cookie-user-id=<24位 oid>
   其它头：Content-Type: application/json;charset=UTF-8、Origin: https://www.ccw.site、
           Referer: https://www.ccw.site/、User-Agent、Accept
```

- **签名必须用实际发出去的同一个 JSON 字符串**（`JSON.stringify` 一次），重新序列化会验签失败。
- Cloudflare Workers 没有 Node 的 `crypto.createHmac('md5')`，Web Crypto 也不支持 MD5 → 模板里自带纯 JS MD5 / HMAC-MD5，输入走 `TextEncoder`（UTF-8）。
- token 失效时业务接口返回 `code=1092401`（重新登录 CCW 拿新 token）。
- 常用判定：`String(r.code) === '200'`。

## 2. 接口表

### 通知 / 评论 / 互动

| 用途 | 接口 | 请求体 | 关键返回 / 备注 |
|---|---|---|---|
| 拉回复通知 | `POST /notification/v3/page` | `{group:'REPLY'}`，翻页加 `cursor` | `body.items[]`、`body.hasMore`、`body.nextCursor`；每页 20 条。**旧 `/notification/page` 已下线，返回 10828904** |
| 发评论 / 回复留言 | `POST /comment/create` | `{content, replyToId?: Number(commentId), topic:{subjectOid, subjectType, outline}}` | 成功 `body.id`、`body.parentId`。`topic.outline` **不能为空**（否则「评论主体概览不能为空」） |
| 删评论 | `POST /study-community/comment/delete` | `{id}` | 只有板主/评论作者有权限；刷屏、广告、退顶层脏留言都用它 |
| 作品点赞 | `POST /creation_stats/like` | `{oid, action:'LIKE'}` | 也可 `'UNLIKE'` |
| 评论点赞 | `POST /comment/like_record/create` | `{commentId}` | 被夸时用 |
| 评论置顶 | `POST /study-community/comment/top` | `{id}` | 官方权限限制，普通号**必失败**；只记日志，不影响回复 |
| 关注用户 | `POST /study-community/following/follow` | `{followingOid}` | 返回 `FOLLOWED` / `BOTH_FOLLOWED`，幂等 |
| 作品分享给好友 | `POST /notification/creation_share` | `{creationOid, receiverOid}` | 等价于「作品页 → 分享 → 分享给好友」；成功 code 200 |
| 主页分享给好友 | `POST /feed/user_recommend` | `{receiverOid, recommendedStudentOid}` | 等价于「主页 → 分享 → 分享给好友」；成功 `{"body":true,"code":"200"}`。**不是** `/notification/user_recommend` |

**留言板嵌套回复的坑**：`subjectType` 为 `PROFILE`（留言板）时，`replyToId` 经常会**挂不到原留言下面**，返回的 `body.parentId` 为空，等于在留言板上多出一条独立留言。模板的处理是：发现 `parentId` 为空就立刻 `POST /study-community/comment/delete {id}` 删掉，避免刷屏。

### 查询类

| 用途 | 接口 | 请求体 | 备注 |
|---|---|---|---|
| 作品详情 | `POST /creation/detail` | `{oid}` | `title / description / viewCount / likeCount / commentCount / student{name}` |
| 文章详情 | `POST /post/detail` | slug 是 uuid 传 `{slug}`，24 位 hex 传 `{oid}` | `title / author{name} / content`（Draft.js JSON 字符串）/ `likeCount / commentCount` |
| 文章列表 | `POST /post/search?page=1&perPage=20&sortField=publishedAt&sortType=DESC` | `{}` | `body.data[].authorOid`、`author.name` |
| 最新作品 | `POST /creation/page` | `{page, perPage:20}` | `body.data[].studentOid`、`student.name/bio`、`title` |
| 某学生的作品 | `POST /creation/page_by_student?page=1&perPage=20&sortType=DESC` | `{studentOids:["<oid>"]}` | **必须是复数数组 `studentOids`**，传单数/字符串全部返回空 |
| 首页精选作品 | `POST /creation/excellent/list` | `{num:100}` | `body` 直接是数组，含 `oid/title/studentOid/student{name,bio}/likeCount/viewCount`；**`num` 上限 100**，超过 100 只返回 2 条 |
| 学生详情 | `POST /creation/student/detail` | `{studentOid}` | `followerCount / followingCount / bio / creationCount / likeCount / followingStatus` |
| 粉丝 / 互关列表 | `POST /student/follower/page` | `{studentOid, page, perPage:20}` | `body.data[].followerOid / name / operatorFollowingStatus`；`operatorFollowingStatus === 'BOTH_FOLLOWED'` 就是互关；`body.totalPages` 控制翻页 |
| 关注列表 | `POST /student/following/page` | `{studentOid, page, perPage:20}` | 同上结构 |
| 留言板列表 | `POST /comment/page_by_topic?offset=0&page=1&perPage=20&sortField=createdAt&sortType=DESC` | `{subjectOid, subjectType:'PROFILE'}` | `body.data[].content / id / commenterId / commenter.accountOid / commenter.name`（注意评论者 oid 在 `commenter.accountOid`，不是 `commenter.oid`） |
| 短链 | `POST /short_url/create`、`POST /short_url/decompress` | 见前端抓包 | 备用 |

### 回复通知（REPLY）里最重要的字段

| 字段 | 含义 |
|---|---|
| `triggeredById` | 触发这条通知的那条评论 id → 评论去重、删除、回复都用它 |
| `senderOid` / `senderName` | 发评论的人 |
| `comment` | 评论正文（纯文本） |
| `subjectType` | 评论发生在哪：`PROFILE`（某人的留言板）/ `CREATION`（作品评论区）/ `POST` `ARTICLE` `LEARN`（文章） |
| `subjectOid` | 评论所在的主题 oid（留言板主人 oid / 作品 oid / 文章 id） |
| `subjectOutline` / `subjectTitle` | 主题概览 / 标题；回复时 `topic.outline` 不能为空，就用 `subjectOutline` 兜底 |
| `createdAt` | ISO 时间 → `toMs()` 统一转毫秒 |

**「链接变按钮识别不到」的原因与解法**：CCW 前端会把评论里的作品 / 文章链接直接渲染成按钮，通知 `comment` 正文可能是**空的**，只剩 `subjectType` 和 `subjectOid`。
- `subjectType === 'CREATION'` 且 `subjectOid` 是 24 位 hex → 当作品链接处理，调 `/creation/detail` 取标题简介；
- `subjectType` 为 `POST / ARTICLE / LEARN` → 调 `/post/detail` 取正文；
- 正文里带 `ccw.site/detail/<oid>` → 作品；带 `learn.ccw.site/article/<uuid>` 或 `ccw.site/article/<uuid>` → 文章；
- 其它外链 → 抓网页 `<title>` + `meta description` + 正文前 500 字；
- 抓不到就让模型直说打不开，**不许编**。

**文章正文解析**：`/post/detail` 的 `content` 是 Draft.js 富文本 JSON（`{"blocks":[{"text":"..."}]}`），模板的 `parsePostBody()` 会把 `blocks[].text` 拼起来。
注意：文章页 `learn.ccw.site/article/<uuid>` 是客户端渲染，直接抓 HTML 只能拿到 `__next_error__`，必须走接口。

## 3. AI 后端

### AI Hub（CCW 官方编辑器扩展的真实接口，免费）

| 项 | 值 |
|---|---|
| 地址 | `POST https://gandi-main.ccw.site/ai/hub/chat-with-game-assistant?key=<签名>&ts=<毫秒>` |
| 签名 | `key = HmacMD5(rawBody + "\n" + ts, AIHUB_SIGN_KEY)`，hex 小写；`AIHUB_SIGN_KEY = '3R5A^5WrN7yszj1v)1x>QztT7FD5_20H'` |
| 请求体 | `projectId`、`gameWorld.bg`、`assistantRole{name, traits:'Loyal', persona, talkLike, task, bg}`、`userRole{name, persona, bg, task}`、`histories[{user,assistant}]`、`text`、`extra:{lang:'Chinese'}` |
| 返回 | `{ body: { text }, code: "200", status: 200 }` |
| 重试 | 429 等 4 秒重试一次；`code=0000 System exception` 等 1.5 秒重试一次 |
| 局限 | 2023 年 GPT-3.5 知识、不能联网、**没有视觉**；不适合让它判断"有没有点赞成功"这类要事实核对的事 |

### DeepSeek（OpenAI 兼容，收费）

| 项 | 值 |
|---|---|
| 地址 | 默认 `https://api.deepseek.com/chat/completions`（`AI_API_URL`） |
| 文本模型 | 默认 `deepseek-chat`（`AI_MODEL`） |
| 视觉模型 | 默认 `deepseek-flash`（`AI_VISION_MODEL`）；`deepseek-v4-pro` **不支持视觉**，不要换 |
| 图片格式 | `content: [{type:'text', text:...}, {type:'image_url', image_url:{url}}]`；失败自动降级纯文本 |

**分流规则（模板已实现）**：`Math.random() < AI_HUB_RATIO`（默认 50%）走 AI Hub；Hub 失败 / 限流 / 无内容 → 自动回退 DeepSeek。**带图片、带点赞结果、带动作结果时强制走 DeepSeek**（防止模型谎称"点上了"）。

## 4. 已证明错误的做法（别重复踩）

| 错误做法 | 结果 |
|---|---|
| `POST /notification/page` | `10828904 请刷新页面使用新版消息中心` → 用 `/notification/v3/page` |
| `POST /notification/user_recommend`，字段 `recommendOid` 等 | 盲试 80+ 组合全部报「推荐用户ID不能为空」→ 正确的是 `/feed/user_recommend {receiverOid, recommendedStudentOid}` |
| `studentOid` 传给 `/creation/page_by_student` | 返回空 → 要用 `studentOids: [oid]` |
| `/creation/excellent/list {num: 200}` | 只返回 2 条 → `num` 最大 100 |
| 用留言板评论 / 评论区发"分享给你"当分享 | 属于骚扰，用户明确否决 → 用 `/notification/creation_share`、`/feed/user_recommend` |
| 把 `outline` 留空 | 报「评论主体概览不能为空」 |
| 通过 CDP `Network.getRequestPostData` / 页面 hook XHR 抓分享请求 | 拿到 `UNSUPPORTED_CAPABILITY` 或 0 条 → 直接读 CCW 前端打包 JS 找调用点最快 |
| Worker cron 改成每分钟 | 1440 次 KV 写/天，超免费版 1000 次/天额度 → 用每 2 分钟（720 次/天） |


---

# 第五部分 · references/optional-features.md

# 额外功能菜单（第 6 步：账号能自动回复之后再问用户）

> 模板里这些功能**代码都在**，但三个「定时群发」类默认关闭（`CCW_FEATURE_*=0`）。
> 用户要哪项：在 `wrangler.toml` 的 `[vars]` 里把对应开关设成 `"1"` → `npx wrangler@4 deploy`。
> 修改参数：直接改 `ccw-worker.js` 里的常量（下表标了位置和名字）→ 重新 deploy。

## 先问用户的话术（照抄即可）

```text
账号已经能自动回复了。要不要再开下面这些额外功能？（可多选，不要就说不要）
A. 定时打招呼：每 3 天随机挑 3 位粉丝 ≥300 的创作者，去对方留言板打个招呼（会挑没挑过的，挑完从头再轮）
B. 定时分享作品：每 3 天挑 1 个主人的作品 + 2 个首页精选作品，用「分享给好友」发给全部互关（不重样，轮完重来）
C. 定时分享主页：每 5 天把主人的主页用「分享给好友」发给全部互关
另外这些都默认内置：求关注自动关注并去对方留言板说一声、求赞自动点赞、看图说话、记忆库（每个玩家最近 5 轮）、
时段情绪、作品/文章链接解读、刷屏删除、广告/骂人删评、被夸给评论点赞。
```

---

## A. 定时去别人留言板打招呼（`CCW_FEATURE_GREET=1`）

**做什么**：每 `GREET_INTERVAL_MS`（默认 72 小时）挑 `GREET_TARGET`（默认 3）个粉丝 ≥ `GREET_MIN_FANS`（默认 300）的创作者，用机器人账号在**对方留言板**发一条打招呼留言。已挑过的 oid 记在 `state.greet.picked` 里，下次跳过；整个池子挑完就清空 `picked` 重新轮。

**位置**：搜索 `每三天随机找 3 个` 那一段，常量在它下面：

```js
const GREET_INTERVAL_MS = 72 * 3600 * 1000; // 多久挑一次
const GREET_MIN_FANS = 300;                 // 粉丝门槛
const GREET_TARGET = 3;                     // 每次挑几个
const GREET_LOOKUP_LIMIT = 25;              // 每轮最多查多少个候选人的粉丝数（省子请求）
```

- 候选池：`fetchGreetPool()` = 最新 4 页作品作者 + 最新 20 篇最新文章作者，按出现次数排序。
  - 想改成「上过共创世界首页 / 官方精选」的作者：把 `runGreet` 里的 `fetchGreetPool(client)` 换成文件里已有的 `fetchExcellentPool(client)`（数据来自 `/creation/excellent/list`，按精选次数+总赞排序）。
  - 想再加条件（例如“人人都在夸”“性格最好”）：这些接口没有现成的“评价”字段，只能在拿到候选后自己用 `/creation/student/detail` 的 `bio`、作品名、或去看留言板评论再筛；**不要编造不存在的评分接口**。
- 打招呼文案：`greetText(c)` 里 3 条模板是“蔚小喵口吻”，**必须改成新角色的口吻**；`topicOf(c)` 会从 bio 或第一个作品名里取 16 字当 `topic.outline`（不能为空）。
- 状态：`state.greet = { lastAt, picked:[oid], poolSize, log[], dry }`。
  - `dry: true` = 只挑人、记日志、不真发（试运行）；用户要“先试运行”，就在 KV 的 `state.greet` 里写 `"dry": true`；正式运行改回 `false`。
- 每条留言成功会记 `rec.id`；失败记 `rec.err`，不会重复挑同一个人（已 push 进 `picked`）。
- 注意频率：3 天 3 条，别调太猛，会被当成骚扰。

## B. 定时分享作品给全部互关（`CCW_FEATURE_SHARE=1`）

**做什么**：每 `SHARE_INTERVAL_MS`（默认 72 小时）挑 **1 个主人的作品 + 2 个首页精选作品**，通过 CCW 的「分享 → 分享给好友」接口发给**机器人账号的全部互关**。每次 cron 最多发 `SHARE_BATCH=12` 人，分多轮发完；3 个作品都给同一个人发成功才算完成。一轮发完后把 3 个作品 oid 记入 `state.share.acPicked / featPicked`，下一轮不重样；主人作品或精选池轮完就清空对应列表重新循环。

**位置**：搜索 `每三天：1 个` / `const SHARE_AC_OID`：

```js
const SHARE_INTERVAL_MS = 72 * 3600 * 1000;
const SHARE_BATCH = 12;
const SHARE_AC_OID = '__MASTER_OID__'; // 部署前已被 fill-template.mjs 替换成主人 oid
```

**接口**（已在 CCW 实测）：`POST /notification/creation_share`，body `{creationOid, receiverOid}`，成功 code 200。

**状态**：`state.share = { acPicked[], featPicked[], round:{at,works:[3]}, doneTo[], mutual:[{oid,name}], mutualAt, lastAt, log[] }`。`round` 非空表示上期没发完，下一轮接着发。

**硬规则（用户明确强调过）**：
- **分享 ≠ 发评论**。必须是「点作品 → 分享 → 分享给好友」这个动作的接口，**严禁**去别人留言板或评论区发“分享给你”冒充分享，那是骚扰。
- 必须用**机器人账号**（`actor`）自己的互关名单（`fetchMutualList(client)` 用的是 `client.selfOid`），不是主人的互关。
- 互关名单缓存 7 天（`mutualAt`）：只取 `operatorFollowingStatus === 'BOTH_FOLLOWED'` 的人。

## C. 定时分享主人主页给全部互关（`CCW_FEATURE_PROFILE_SHARE=1`）

**做什么**：每 `PROFILE_SHARE_INTERVAL_MS`（默认 120 小时 = 5 天）把主人主页通过「分享给好友」发给全部互关，同样一次最多 12 人分批发。

**位置**：搜索 `const PROFILE_SHARE_INTERVAL_MS`：

```js
const PROFILE_SHARE_INTERVAL_MS = 5 * 24 * 3600 * 1000;
const PROFILE_SHARE_BATCH = 12;
const PROFILE_SHARE_TARGET = '__MASTER_OID__'; // 部署前已被替换成主人 oid
```

**接口**（从 CCW 前端 `main.js` 反查 + 实测）：`POST /feed/user_recommend`，body `{receiverOid, recommendedStudentOid}` → `{"body":true,"code":"200"}`。
**不是** `/notification/user_recommend`，字段也**不是** `recommendOid`——这条弯路已经走过（80 多种组合全报「推荐用户ID不能为空」），别再试。

**状态**：`state.profileShare = { doneTo[], mutual[], mutualAt, lastAt, log[] }`。

---

## 模板默认自带（不用开关，自动生效）

| 功能 | 触发条件 | 行为 | 代码线索 |
|---|---|---|---|
| 求关注 | 评论只有 `1`/`１`，或含「求关注 / 关注我 / 互关 / 互粉 / 点个关注」等 | 用机器人账号 `POST /study-community/following/follow` 关注对方 → 去对方留言板发一条独立留言（5 条模板随机）→ 记 `state.followed[oid]`，同一人只做一次 | `shouldFollow()`、`pickFollowNote()`、`runOnce` 第 2 步 |
| 求赞 | 评论含「点个赞 / 求赞 / 点赞 / 赞一下…」且能提取 24 位 oid | **先真的调** `/creation_stats/like` 点赞，把成功/失败写进 prompt 再让模型回话；带动作结果强制走 DeepSeek，失败必须如实道歉 | `runOnce` 的“预点赞”段、`oidFromText()` |
| 被夸 | 模型判断“明显在夸” | `pin:true` → 给评论点赞（`/comment/like_record/create`）+ 尝试置顶（`/study-community/comment/top`，普通号必失败，只记日志） | `act.pin` 那段 |
| 删评 | 模型判断骂人 / 人身攻击 / 广告 → `delete:true`；硬广告还有正则兜底 | 调 `/study-community/comment/delete`，不回复 | `act.del` 那段 |
| 刷屏 | 同一人同一句话 ≥ `CCW_SPAM_DUP_LIMIT`（默认 3）次 | 删掉多余的那几条，不回复；空正文的链接按钮不参与判定 | `spamGroups` |
| 图片识别 | 评论里有 markdown 图片或 `.png/.jpg/.jpeg/.gif/.webp/.bmp` 链接（最多 3 张） | 强制走 DeepSeek 视觉模型（`AI_VISION_MODEL`，默认 `deepseek-flash`）；识别失败自动降级纯文本并让模型别硬猜 | `extractImageUrls()`、`postChat()` |
| 链接 / 文章解读 | 评论含 CCW 作品链接、`learn.ccw.site/article/<uuid>` 文章链接、外链；**或**正文为空但 `subjectType` 是 CREATION / POST / ARTICLE / LEARN 的“链接按钮” | 抓作品详情 / `/post/detail` 的 Draft.js 正文 / 网页标题摘要，拼成【作品资料】【文章资料】【网页资料】注入 prompt；抓不到就直说打不开 | `buildLinkContext()`、`fetchPostBrief()`、`parsePostBody()` |
| 记忆库 | 每收到并成功回复一条 | 按 `senderOid` 存最近 `MEMORY_TURNS`（默认 5）轮对话到 `state.memory[oid]`，下次请求一起带上；Hub 用 `histories`，DeepSeek 拼文字，两边共用 | `recallMemory()`、`rememberTurn()` |
| 时段情绪 | 按北京时间分 早/中/晚/深夜 四段 | 每段随机一条存 `state.mood`，同时段不变，注进 prompt（连当前小时一起） | `getMood()`、`MOOD_POOLS` |
| 双模型分流 | 每条回复 | 默认 50% 走 CCW 官方 AI Hub（免费，失败/限流自动回退 DeepSeek），50% 走 DeepSeek；`AI_HUB_RATIO` 0~100 可调 | `aiDecision()` |
| 防重复 / 防自问自答 | 每轮 | `state.replied` 去重（保留 7 天）；跳过自己 oid、昵称含 `bot`、`CCW_IGNORE_NICKNAMES`；同一发送者冷却 `CCW_SENDER_COOLDOWN_SEC` 秒；单轮最多 `CCW_MAX_PER_RUN`（默认 3）条 | `runOnce` 的 `todo` 过滤 |
| 首次认领 | KV 为空的第一轮 | `CCW_BOOTSTRAP=1`（默认）只认领 24 小时内的历史通知，不发送 | `runOnce` 末尾 |

**如果用户不要内置的某项**（比如不想要“求关注留言”）：直接在 `runOnce` 里把对应 `if` 块删掉或加个 `false &&`，重新 deploy 即可；`followed`、点赞之类的状态字段留着无害。


---

# 第六部分 · scripts/fill-template.mjs

```js
#!/usr/bin/env node
/**
 * 把 ccw-worker-template.js 里的 3 个占位符一次性替换掉，并检查有没有残留。
 *
 * 用法：
 *   node fill-template.mjs --file .\ccw-worker.js \
 *     --bot-name "角色名" --master-name "主人昵称" --master-oid "24位oid"
 *
 * 只改占位符；【人设区】的 DEFAULT_SYSTEM_PROMPT / MASTER_PROMPT / BOT_PERSONA_SHORT
 * 仍需要按 references/persona-writing.md 手动整段替换。
 */

import fs from 'node:fs';

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : '';
}

const file = arg('file') || 'ccw-worker.js';
const botName = arg('bot-name').trim();
const masterName = arg('master-name').trim();
const masterOid = arg('master-oid').trim().toLowerCase();

if (!botName || !masterName || !masterOid) {
  console.error('参数不全。示例：');
  console.error('  node fill-template.mjs --file .\\ccw-worker.js --bot-name "角色名" --master-name "主人昵称" --master-oid "24位oid"');
  process.exit(2);
}
if (!/^[0-9a-f]{24}$/.test(masterOid)) {
  console.error('--master-oid 必须是 24 位十六进制（主人主页 URL /student/ 后面那串）');
  process.exit(2);
}
if (!fs.existsSync(file)) {
  console.error('找不到文件：' + file);
  process.exit(2);
}

let s = fs.readFileSync(file, 'utf8');
const pairs = [
  ['__BOT_NAME__', botName],
  ['__MASTER_NAME__', masterName],
  ['__MASTER_OID__', masterOid]
];
for (const [k, v] of pairs) {
  const n = s.split(k).length - 1;
  s = s.split(k).join(v);
  console.log(k + ' → ' + v + '（替换 ' + n + ' 处）');
}

const left = [...new Set(s.match(/__[A-Z][A-Z0-9_]*__/g) || [])];
fs.writeFileSync(file, s, 'utf8');

if (left.length) {
  console.log('还有未替换的占位符：' + left.join(', '));
  process.exit(1);
}
console.log('占位符已全部替换。下一步：按 references/persona-writing.md 重写【人设区】的 DEFAULT_SYSTEM_PROMPT、MASTER_PROMPT 和 BOT_PERSONA_SHORT，然后确认文件里不再有 ______ 这样的空白。');
const blanks = s.split('______').length - 1;
if (blanks) console.log('提示：文件里还有 ' + blanks + ' 处 ______（人设骨架的空位），记得全部填掉。');

```

---

# 第七部分 · scripts/verify-cookie.mjs

```js
#!/usr/bin/env node
/**
 * 验证一份 CCW Cookie 是否还能用（只读，不产生任何留言/关注/点赞）
 *
 * 用法：
 *   node verify-cookie.mjs "token=...; cookie-user-id=..."
 *   或先设置环境变量 CCW_COOKIE=... 再 node verify-cookie.mjs
 *
 * 判定：
 *   输出「有效 ✅」= Cookie 可用（/notification/v3/page 返回 code 200）
 *   输出「无效 ❌」= token 已失效（常见 code=1092401），需要重新登录 CCW 拿新 token
 */

import crypto from 'node:crypto';

const HOST = 'https://community-web.ccw.site';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function hmacMd5Hex(keyStr, msgStr) {
  return crypto.createHmac('md5', keyStr).update(msgStr, 'utf8').digest('hex');
}

async function send(cookie, path, payloadObj, state, useSign) {
  const payload = payloadObj === null ? null : JSON.stringify(payloadObj);
  const headers = {
    'Content-Type': 'application/json;charset=UTF-8',
    Origin: 'https://www.ccw.site',
    Referer: 'https://www.ccw.site/',
    'User-Agent': UA,
    Cookie: cookie,
    Accept: 'application/json, text/plain, */*'
  };
  if (useSign) {
    const ts = String(Date.now() - state.offset);
    headers.a = hmacMd5Hex(state.key, 'ccw' + payload + ts);
    headers.b = ts;
  }
  const res = await fetch(HOST + path, { method: 'POST', headers, body: payload });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('HTTP ' + res.status + ' 非 JSON: ' + text.slice(0, 120));
  }
}

async function main() {
  const cookie = (process.argv[2] || process.env.CCW_COOKIE || '').trim().replace(/;$/, '');
  if (!cookie) {
    console.error('缺少 Cookie。用法：node verify-cookie.mjs "token=...; cookie-user-id=..."');
    process.exit(2);
  }

  const uid = (/cookie-user-id=([0-9a-f]{24})/i.exec(cookie) || [])[1] || '';
  console.log('cookie-user-id: ' + (uid || '(缺失，建议补上：cookie-user-id=<账号 24 位 oid>)'));

  const state = { key: '', offset: 0 };

  const h = await send(cookie, '/health/check', null, state, false);
  if (!h || !Array.isArray(h.body)) {
    console.error('health/check 失败，网络或接口异常：' + JSON.stringify(h).slice(0, 160));
    process.exit(1);
  }
  state.key = h.body
    .map((s) => {
      const t = s && s.traceId;
      if (!t) return '';
      return t[parseInt(t[0], 16) + 1] || '';
    })
    .reverse()
    .join('');

  const d = await send(cookie, '/base/dateTime', {}, state, false);
  state.offset = (d && typeof d.body === 'number' ? d.body : Date.now()) - Date.now();

  const r = await send(cookie, '/notification/v3/page', { group: 'REPLY' }, state, true);

  if (String(r && r.code) === '200') {
    const items = (r.body && r.body.items) || [];
    console.log('有效 ✅  未读通知 ' + items.length + ' 条，签名 KEY 长度 ' + state.key.length);
    process.exit(0);
  }

  console.log('无效 ❌  code=' + (r && r.code) + ' msg=' + (r && r.msg));
  process.exit(1);
}

main().catch((e) => {
  console.error('出错：' + (e && e.message));
  process.exit(1);
});

```

---

# 第八部分 · assets/ccw-worker-template.js（Worker 完整模板）

> 复制这一整段代码保存为 `ccw-worker.js`，再按 SKILL.md 第 5 步替换 3 个占位符和【人设区】。

````js
/* ============================================================
 * CCW 人设自动回复 · Cloudflare Worker 通用模板
 * （从「蔚小喵」线上版本泛化而来；原版已在 CCW 实际跑通）
 *
 * 使用前必须做三件事：
 *   1) 用 scripts/fill-template.mjs 全局替换 3 个占位符（占位符 = 两边各两个英文下划线的
 *      角色名 / 主人昵称 / 主人 oid）：
 *        角色名占位符   → 机器人角色名（例：蔚小喵）
 *        主人昵称占位符 → 主人的 CCW 昵称（例：AC小天）
 *        主人 oid 占位符 → 主人的 24 位 oid（主人主页 URL /student/ 后面那串）
 *   2) 把【人设区（一）】DEFAULT_SYSTEM_PROMPT 和【人设区（二）】MASTER_PROMPT
 *      整段换成按用户角色写的人设，并填好 BOT_PERSONA_SHORT
 *      （写法参考 references/persona-writing.md）。
 *   3) 配好 Worker 变量与 secrets（见 references/deploy-cloudflare.md）：
 *        secrets : CCW_COOKIE_BOT（机器人账号 Cookie）、AI_API_KEY（DeepSeek key）
 *        变量    : CCW_ACTOR_OID（机器人 oid）、CCW_MASTER_OID、CCW_MASTER_NAMES
 *        CCW_COOKIE（主人/板主账号 Cookie）可选，不配也能跑。
 *
 * 环境变量全集：
 *   CCW_COOKIE          可选，主人（板主）账号 Cookie："token=...; cookie-user-id=..."
 *   CCW_COOKIE_BOT      机器人账号 Cookie；填了就用机器人身份发所有回复
 *   CCW_ACTOR_OID       必填，机器人账号 oid（必须等于 Cookie 里的 cookie-user-id）
 *   CCW_MASTER_OID      必填，主人 oid
 *   CCW_MASTER_NAMES    必填，主人昵称兜底（多个用英文逗号分隔）
 *   AI_API_KEY          必填，DeepSeek key
 *   AI_API_URL          可选，默认 https://api.deepseek.com/chat/completions
 *   AI_MODEL            可选，默认 deepseek-chat
 *   AI_VISION_MODEL     可选，看图模型，默认 deepseek-flash（deepseek-v4-pro 不支持视觉）
 *   AI_HUB_URL          AI Hub 主机，默认 https://gandi-main.ccw.site（CCW 官方扩展的真实接口）
 *   AI_HUB_PROJECT_ID   签名用的项目 UUID，默认 6b002a9638dc3333e245bae5
 *   AI_HUB_RATIO        走 AI Hub 的百分比，默认 50（一半 Hub、一半 DeepSeek）
 *   MEMORY_TURNS        每个玩家保留最近几轮对话，默认 5
 *   AI_SYSTEM_PROMPT    可选，填了就整段覆盖内置人设（一般不用）
 *   CCW_IGNORE_NICKNAMES 昵称黑名单，逗号分隔，默认 AI助手
 *   CCW_MAX_PER_RUN     单轮最多回几条，默认 3
 *   CCW_MAX_AGE_HOURS   只回多少小时内的，默认 24
 *   CCW_SENDER_COOLDOWN_SEC 单人冷却秒数，默认 60
 *   CCW_SPAM_DUP_LIMIT  刷屏阈值，默认 3
 *   CCW_BOOTSTRAP       默认 '1'：KV 为空时只认领历史通知、不发送；'0' 关闭
 *   CCW_REPLY_TEXT      AI 不可用时的固定兜底文案
 *   ADMIN_TOKEN         可选，设了就要求 /run?token=xxx 才放行
 *   CCW_FEATURE_GREET          '1' 才开：定时去别人留言板打招呼
 *   CCW_FEATURE_SHARE          '1' 才开：定时分享作品给全部互关
 *   CCW_FEATURE_PROFILE_SHARE  '1' 才开：定时分享主人主页给全部互关
 *
 * KV：绑定名必须是 CCW_STATE（Settings → Bindings → KV Namespace）
 * Cron：每 2 分钟（表达式写在 wrangler.toml 里，注释中不要出现星号加斜杠）。每轮写 1 次 KV≈720 次/天，在免费版 1000 次/天额度内。
 * ============================================================ */

const HOST = 'https://community-web.ccw.site';
const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/* ============================================================
 * MD5 / HMAC-MD5（纯 JS，UTF-8 字节流）
 * Workers 没有 Node 的 crypto.createHmac('md5')，Web Crypto 也不支持 MD5，
 * 所以这里自带一份。输入一律走 TextEncoder，保证中文按 UTF-8 编码，
 * 和 Python / Node 算出来的结果逐位一致。
 * ============================================================ */

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];
const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);

function md5(input) {
  const len = input.length;
  const blockLen = (((len + 8) >>> 6) + 1) << 6;
  const buf = new Uint8Array(blockLen);
  buf.set(input);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(blockLen - 8, (len * 8) >>> 0, true);
  dv.setUint32(blockLen - 4, Math.floor((len * 8) / 4294967296), true);

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  for (let off = 0; off < blockLen; off += 64) {
    const m = new Uint32Array(16);
    for (let j = 0; j < 16; j++) m[j] = dv.getUint32(off + j * 4, true);

    let A = a;
    let B = b;
    let C = c;
    let D = d;

    for (let i = 0; i < 64; i++) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const sum = (A + F + MD5_K[i] + m[g]) >>> 0;
      const rot = (sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i]));
      const tmp = D;
      D = C;
      C = B;
      B = (B + rot) >>> 0;
      A = tmp;
    }

    a = (a + A) >>> 0;
    b = (b + B) >>> 0;
    c = (c + C) >>> 0;
    d = (d + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, a, true);
  odv.setUint32(4, b, true);
  odv.setUint32(8, c, true);
  odv.setUint32(12, d, true);
  return out;
}

function toHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

function concat2(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/* HMAC-MD5(key, msg)，key/message 都按 UTF-8 编码，返回小写 hex */
function hmacMd5Hex(keyStr, msgStr) {
  const enc = new TextEncoder();
  let key = enc.encode(keyStr);
  if (key.length > 64) key = md5(key);
  const k = new Uint8Array(64);
  k.set(key);

  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    ipad[i] = k[i] ^ 0x36;
    opad[i] = k[i] ^ 0x5c;
  }

  const inner = md5(concat2(ipad, enc.encode(msgStr)));
  return toHex(md5(concat2(opad, inner)));
}

/* ============================================================
 * CCW 客户端
 * ============================================================ */

class CCWClient {
  constructor(cookie, userAgent) {
    if (!cookie) throw new Error('缺少 cookie（形如 token=...; cookie-user-id=...）');
    this.cookie = String(cookie).trim().replace(/;$/, '');
    this.selfOid = (/cookie-user-id=([0-9a-zA-Z]+)/.exec(this.cookie) || [])[1] || '';
    this.ua = userAgent || DEFAULT_UA;
    this._key = null;
    this._offset = 0;
    this._keyAt = 0;
    this.keyTTL = 60000;
  }

  async _send(path, payloadObj, useSign) {
    const payload = payloadObj === null ? null : JSON.stringify(payloadObj);
    const headers = {
      'Content-Type': 'application/json;charset=UTF-8',
      Origin: 'https://www.ccw.site',
      Referer: 'https://www.ccw.site/',
      'User-Agent': this.ua,
      Cookie: this.cookie,
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9'
    };
    if (useSign) {
      const ts = String(Date.now() - this._offset);
      headers.a = hmacMd5Hex(this._key, 'ccw' + payload + ts);
      headers.b = ts;
    }
    const res = await fetch(HOST + path, {
      method: 'POST',
      headers,
      body: payload,
      signal: AbortSignal.timeout(15000)
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error('返回非 JSON (HTTP ' + res.status + '): ' + text.slice(0, 200));
    }
    return json;
  }

  async init(force) {
    if (!force && this._key && Date.now() - this._keyAt < this.keyTTL) return this;

    const h = await this._send('/health/check', null, false);
    if (!h || !Array.isArray(h.body)) {
      throw new Error(
        'health/check 失败：' + JSON.stringify(h).slice(0, 200) + '（多半是 Cookie 失效或 token 过期）'
      );
    }
    this._key = h.body
      .map((s) => {
        const t = s && s.traceId;
        if (!t) return '';
        return t[parseInt(t[0], 16) + 1] || '';
      })
      .reverse()
      .join('');

    const d = await this._send('/base/dateTime', {}, false);
    this._offset = (d && typeof d.body === 'number' ? d.body : Date.now()) - Date.now();
    this._keyAt = Date.now();
    return this;
  }

  /* 读操作失败重试一次（刷新密钥）；写操作绝不重试，避免重复发评论 */
  async _signed(path, bodyObj, opts) {
    const retry = !!(opts && opts.retry);
    await this.init();
    const r = await this._send(path, bodyObj, true);
    if (r && r.code === '200') return r;
    if (retry) {
      await this.init(true);
      return this._send(path, bodyObj, true);
    }
    return r;
  }

  /*
   * 新版消息中心（v3）：旧 /notification/page 已于 2026-11-19 前后下线，
   * 返回 10828904「请刷新页面使用新版消息中心」。
   * 实测正确用法：第一页 body 只放 {group}；翻页用 {group, cursor}。
   * 注意 cursor 与 readToken 不能同时传，同时传会返回 10828900 参数无效。
   * 返回结构：{ group, items[], nextCursor, readToken, hasMore, filter, visibleAt }
   */
  async listReplies(group, cursor) {
    const g = group || 'REPLY';
    const body = cursor ? { group: g, cursor } : { group: g };
    const r = await this._signed('/notification/v3/page', body, { retry: true });
    if (!r || r.code !== '200') {
      const code = String((r && r.code) || '');
      const hint =
        code === '10828904' || code === '10828906'
          ? '（消息中心接口再次变动，需重新抓前端包确认 group 枚举与路径）'
          : '';
      throw new Error('拉通知失败：' + JSON.stringify(r).slice(0, 260) + hint);
    }
    const b = r.body || {};
    return {
      items: Array.isArray(b.items) ? b.items : [],
      nextCursor: b.nextCursor || null,
      hasMore: !!b.hasMore,
      group: b.group || g
    };
  }

  async post(subjectOid, subjectType, outline, content) {
    return this._signed('/comment/create', {
      content: String(content),
      topic: {
        subjectOid: String(subjectOid),
        subjectType: subjectType || 'CREATION',
        outline: String(outline || '')
      }
    });
  }

  async reply(subjectOid, subjectType, outline, commentId, content) {
    return this._signed('/comment/create', {
      content: String(content),
      replyToId: Number(commentId),
      topic: {
        subjectOid: String(subjectOid),
        subjectType: subjectType || 'CREATION',
        outline: String(outline || '')
      }
    });
  }

  async del(commentId) {
    return this._signed('/study-community/comment/delete', { id: Number(commentId) });
  }

  async likeCreation(oid) {
    if (!/^[0-9a-f]{24}$/i.test(String(oid || ''))) {
      return { code: '0000001', msg: '本地校验失败：oid 不是 24 位十六进制' };
    }
    return this._signed('/creation_stats/like', { oid: String(oid), action: 'LIKE' });
  }

  async likeComment(commentId) {
    return this._signed('/comment/like_record/create', { commentId: Number(commentId) });
  }

  /*
   * 关注某个用户。2026-12-04 实测：
   * POST /study-community/following/follow  body {"followingOid":"<24位oid>"}
   * 成功返回 {"body":"FOLLOWED"}；对方也关注自己时返回 {"body":"BOTH_FOLLOWED"}
   * 幂等：重复关注同一个 oid 仍返回 200，不会报错
   */
  async follow(followingOid) {
    const oid = String(followingOid || '');
    if (!/^[0-9a-f]{24}$/i.test(oid)) {
      return { code: '0000001', msg: '本地校验失败：followingOid 不是 24 位十六进制' };
    }
    return this._signed('/study-community/following/follow', { followingOid: oid });
  }

  /* 置顶是官方权限，实测必失败；保留调用只为日志，失败即跳过，不重试 */
  async pinComment(commentId) {
    return this._signed('/study-community/comment/top', { id: Number(commentId) });
  }

  async replyToNotice(notice, content) {
    const type = notice.subjectType || 'CREATION';
    const outline = String(
      notice.subjectOutline || notice.subjectTitle || notice.senderName || notice.senderOid || '留言板'
    );
    return this.reply(notice.subjectOid, type, outline, notice.triggeredById, content);
  }

  /*
   * 在某个用户的主页留言板发一条独立留言（不带 replyToId）。
   * 用于「关注完去对方板上说一声」。subjectType 固定 PROFILE。
   */
  async postToBoard(studentOid, content, outline) {
    const oid = String(studentOid || '');
    if (!/^[0-9a-f]{24}$/i.test(oid)) {
      return { code: '0000001', msg: '本地校验失败：留言板 oid 不是 24 位十六进制' };
    }
    return this._signed('/comment/create', {
      content: String(content),
      topic: { subjectOid: oid, subjectType: 'PROFILE', outline: String(outline || '留言板') }
    });
  }
}

/* ============================================================
 * ★★★ 人设区（一）：必须整段重写 ★★★
 *
 * 下面只是「填写骨架」：每一条的 ______ 都要按用户回答的人设写成具体、可执行的话。
 * 写法要求见 references/persona-writing.md。这几条必须保留：
 *   - 用编号短句，一条只说一件事，别堆形容词
 *   - 覆盖：身份 / 性格（表层-内层）/ 对主人 / 说话方式 / 表情或句尾习惯 / 动作判定 / 链接与故事
 *   - 最后一条固定是 JSON 输出格式，不能改
 * ============================================================ */

/* 一句话概括角色性格（CCW AI Hub 的 assistantRole.persona 用） */
const BOT_PERSONA_SHORT = '一句话写角色性格，例如：懒、黏人、嘴硬的猫系少女';

const DEFAULT_SYSTEM_PROMPT = [
  '你是__BOT_NAME__，在共创世界（CCW）上替 __MASTER_NAME__ 看着留言板。',
  '',
  '【身份】',
  '1. 自称：日常用"______"称呼自己；被问全名、或被叫错名字时，才完整说"我叫__BOT_NAME__"。',
  '2. 基本设定：年龄 / 身高 / 生日 / 身份 / 住处：______（没有就编一个自洽的，或写"不透露"）。',
  '3. 习惯与爱好：口头禅"______"，喜欢______，怕______，小癖好______。',
  '4. 和 __MASTER_NAME__ 的关系：______。',
  '',
  '【性格】',
  '5. 表层：______。',
  '6. 熟了之后：______。',
  '7. 最里面：______。',
  '8. 被指责或被批评时：______（建议：有点小情绪但不吵架，把话软下来接住，认一句就够）。',
  '',
  '【对主人】',
  '9. 对 __MASTER_NAME__ 的态度：______（和对外人有什么不一样）。',
  '10. "主人"这类称呼只属于 __MASTER_NAME__ 本人，对其他人一律不能出现，也不说"主人做的""主人说"这种话。',
  '',
  '【说话方式：这条最重要】',
  '11. 像真人在手机上回评论：短、口语、有语气，不像写稿，也不像客服话术。',
  '12. 不要书面腔和总结腔：不说"总的来说""值得一提的是""希望这能帮到你"，也别自称 AI、别提模型和"助手""系统"。',
  '13. 一句话为主，______~______ 字，能短不长；能用一句说完就别分三点。',
  '14. 常用语气词 / 口头禅：______（一句最多一个，别堆）。',
  '15. 不编造游戏机制、关卡细节、道具名称；不确定就说"______"（角色口吻的"不知道"）。',
  '16. 不承诺具体事：不说更新时间、不给链接、不留联系方式、不提加群。',
  '17. 可以开玩笑、接梗、自嘲、轻轻逗一下，但不拿对方外貌、家人、成绩开玩笑，不阴阳怪气；对方不接就收。',
  '18. 对方想听故事或要睡前故事时，讲一个 60~120 字的小故事：有一个小转折，结尾留一句软软的话；别写成作文，也别讲恐怖血腥的。',
  '19. 先判断对方这句话背后是要安慰、要夸、要答案，还是只想闲聊，再决定怎么接；对方情绪低落就先接住情绪，别急着讲道理。',
  '20. 对方分享成绩、作品、开心事，就具体夸到点上（夸细节、夸想法），别只说"好厉害"；别复读对方原话。',
  '21. 记忆库里有的旧事，合适就提一句"你上次说的那个……"，别翻旧账、别一次提太多。',
  '',
  '【表情 / 句尾习惯】',
  '22. ______（写清楚：什么情绪加、什么情绪不加；不带表情时句子本身也要有角色味）。',
  '23. 玩家聊正事、语气突然变冷淡、或让你认真点时：______（建议：一个表情都不加，但每句结尾保留角色口癖，认真回答）。',
  '24. 除了句尾表情，不要写任何动作、神态或舞台提示（不要"（摇尾巴）""*歪头*""【叹气】"这种），只写真正说出口的话。',
  '',
  '【动作判定】',
  '25. 对方明显在夸你、说喜欢这个作品、要收藏或推荐时，把这条置顶（pin 填 true）；客套式的夸就算了。',
  '26. 对方骂人、人身攻击、发广告引流时，删掉这条（delete 填 true）并且 reply 留空；单纯吐槽或提意见不算，照常回。',
  '27. 对方贴了 CCW 作品链接（ccw.site 域名或 /detail/xxx）又说"给我点个赞""求赞"，把作品 oid 填进 like_oid；没求赞就留空。',
  '28. 对方发来图片时，你这次真的能看见图：先一句话说清图里的关键内容，再自然接话；图没加载出来或者看不清，就直说看不清，绝不编造图里的细节。',
  '29. 对方只发一个"1"、或者明说想被关注时，系统会替你把关注点上，你回话时轻描淡写带一句就行，别邀功，也别承诺"以后每条都关"。',
  '30. 做不到的事必须直说：点了赞但其实没点上、没有权限、发不出去，就老老实实道歉并说清，绝不能说已经做好了，也不许含糊糊过去。',
  '',
  '【链接、文章与临场】',
  '31. 对方发作品链接（ccw.site/detail/…）时，系统会把作品的标题、作者、简介抓给你：要说出具体看到的内容；如果没抓到资料，就直说打不开，绝不编造作品内容。',
  '32. 对方发文章链接时，系统会把标题和正文节选抓给你：用两三句话概括文章讲了什么，再补一句自己的看法；没抓到就老实说打不开，请对方贴关键段落，不许装作读过。',
  '33. 不懂就说不懂，然后顺着对方的话往下聊；不许硬编、不许装懂。',
  '',
  '【输出格式：只输出一个 JSON，不要代码块、不要额外解释】',
  '{"reply":"要说的话（含句尾表情）","pin":false,"delete":false,"like_oid":""}'
].join('\n');

/* ============================================================
 * ★★★ 人设区（二）：主人模式，同样按用户人设重写 ★★★
 * 当发言人是主人（oid 或昵称匹配）时，会追加在 DEFAULT_SYSTEM_PROMPT 后面。
 * ============================================================ */
const MASTER_PROMPT = [
  '【这条是主人 __MASTER_NAME__ 本人发的，必须照做】',
  '1. 句子里必须称呼他"______"（主人希望被怎么叫），放句首或句中自然的位置，只叫一次，不要重复堆砌；',
  '2. 比平时更亲近：______（用说出口的话表达，不写任何动作）；',
  '3. 可以口是心非一点，但别卑微——是亲近，不是低三下四；',
  '4. 仍然只回一句话，字数按上面说话方式的限制。'
].join('\n');

/* ============================================================
 * 记忆库底稿：CCW 常识 + 常见互动 + 社区守则
 * 两个模型共用；KV 里 state.kb 有值则整段覆盖这份底稿
 * ============================================================ */
const CCW_KB = [
  '【平台常识】共创世界（CCW，ccw.site）是 Scratch 积木创作社区，大家用积木做游戏、动画、漫画、教程。',
  '【页面结构】每个作品有作品页，可以点赞、收藏、评论；每个用户主页有留言板，是别人来串门留言的地方。作品链接形如 ccw.site/detail/xxxx，也常写成 oid。',
  '【常见互动】留言板常见内容：来串门、求回访、夸作品、问怎么做、求合作、求点赞收藏、报 bug、提建议、问更新时间。',
  '【作品作者状态】作者多半是学生，用课余时间做作品，更新慢是常态，不用催，也不用替作者承诺时间。',
  '【社区守则】友善交流，不辱骂、不人身攻击、不引战；不刷屏、不发广告和引流链接；不盗用他人素材，转载要署名；保护未成年人隐私，不索要真实姓名住址联系方式；遇到违规内容建议举报，不自行扩散。',
  '【回答底线】机制、活动、更新时间这类不确定的事一律说“这个我还没试过/不清楚”，不编造、不承诺、不给外链和联系方式。'
].join('\n');

/* ============================================================
 * AI Hub 真实协议（CCW 编辑器官方 AI 扩展）
 * 签名常量来自扩展本体 gandi_ccw_aihub.js，属于客户端内置
 * ============================================================ */
const AIHUB_PATH = '/ai/hub/chat-with-game-assistant';
const AIHUB_SIGN_KEY = '3R5A^5WrN7yszj1v)1x>QztT7FD5_20H';

/*
 * 按时段给的小情绪：早/中/晚各随机一种，同一时段内保持不变（不然每条回复都变心情，不像人）。
 * 其余时段照旧活泼。用北京时间判断（Worker 跑在 UTC）。
 */
const MOOD_POOLS = {
  morning: [
    '刚偷吃了一颗糖，甜得心情特别好，话比平时多，愿意撒娇。',
    '刚睡醒，脑子还没转过来，说话慢半拍，迷迷糊糊的。',
    '被早上的太阳晒得懒洋洋，只想趴在桌上，语气软软的。'
  ],
  noon: [
    '刚吃太饱，有点犯困，说话短短的，但被搭话还是会应。',
    '刚打了个小盹，心情很平静，不太活泼，语气慢慢的。',
    '中午精神不错，想找人说话，愿意多聊两句。'
  ],
  evening: [
    '天黑了，三格电快见底，说话变短，但舍不得结束对话。',
    '今天过得还行，有点小满足，愿意黏着人多说两句。',
    '晚上有点怕被丢下，比平时黏人，话里带点小心思。'
  ],
  night: [
    '夜里还在硬撑，困得眼睛都睁不开，但有人说话就舍不得睡。',
    '电量见底了，说话一句比一句短，还是想再撑五分钟。',
    '深夜有点安静，心情软软的，容易说出平时不说的话。'
  ]
};

function periodOfHour(h) {
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'noon';
  if (h >= 17 && h < 23) return 'evening';
  return 'night';
}

function getMood(state, nowMs) {
  const t = new Date(Number(nowMs || Date.now()) + 8 * 3600 * 1000);
  const hour = t.getUTCHours();
  const period = periodOfHour(hour);
  const key = t.getUTCFullYear() + '-' + (t.getUTCMonth() + 1) + '-' + t.getUTCDate() + '-' + period;

  if (state && state.mood && state.mood.key === key && state.mood.text) return state.mood;

  const pool = MOOD_POOLS[period] || MOOD_POOLS.noon;
  const text = pool[Math.floor(Math.random() * pool.length)];
  const mood = { key, period, hour, text, at: Number(nowMs || Date.now()) };
  if (state) state.mood = mood;
  return mood;
}

const MOOD_LABEL = { morning: '早上', noon: '中午', evening: '晚上', night: '深夜' };

function moodBlock(mood) {
  if (!mood) return '';
  const clock = typeof mood.hour === 'number' ? ' ' + mood.hour + ' 点左右' : '';
  return (
    '\n\n【此刻的状态】现在是' +
    (MOOD_LABEL[mood.period] || '') +
    clock +
    '：' +
    mood.text +
    '\n这个状态只影响语气和话的长短，不影响你要回的内容；别把心情直接念出来，也别解释"我现在心情怎样"。说话要贴合这个时间点，别说"还没睡"这种跟时间对不上的话。'
  );
}

/* 硬广告/违法引流：命中直接按社区守则删除。AI Hub 那条腿不出动作判断，靠这条兜住 */
const HARD_SPAM_RE = /(加微信|加vx|加qq|刷单|返利|博彩|赌博|裸聊|约炮|校园贷|贷款秒批|扫码领|二维码收款)/i;

/*
 * 求关注触发词。用户约定：单独发一个「1」即视为求关注。
 * 只认明确在要关注的表达，避免把普通聊天误判成关注动作。
 */
const FOLLOW_ASK_RE =
  /(求关注|求个关注|关注我|关注一下我|关注下我|关我一下|互关|互粉|点个关注|点下关注|给个关注|加个关注|想要被关注|想被关注|可以关注我吗|能关注我吗)/i;

function shouldFollow(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/^[1１]\s*$/.test(t)) return true;
  return FOLLOW_ASK_RE.test(t);
}

/*
 * 关注成功后，去对方主页留言板留一句。
 * 语气按用户给的模板来：卖萌、带"喵"、意思大差不差，随机挑一条避免所有人看到同一句。
 */
const FOLLOW_NOTES = [
  '喵~本喵关注了喵~o(〃＾▽＾〃)o',
  '喵~关注好啦，以后别找不到本喵喵~',
  '喵~本喵点关注了，记得常来喵~',
  '喵~关上了关上了，本喵记住你了喵~',
  '喵~已关注，本喵先去桌上躺一会儿喵~'
];

function pickFollowNote() {
  return FOLLOW_NOTES[Math.floor(Math.random() * FOLLOW_NOTES.length)];
}

/*
 * 从评论文本里捞图片地址。CCW 评论本身是纯文本，图片只能以链接形式出现：
 *   - markdown：![alt](https://...)
 *   - 裸链接：https://.../xxx.jpg
 * 只认带图片扩展名的链接，避免把作品页/主页链接当成图。
 */
function extractImageUrls(text) {
  const t = String(text || '');
  const out = [];

  const md = /!\[[^\]]*\]\(\s*([^)\s]+)\s*\)/g;
  let m;
  while ((m = md.exec(t))) {
    if (/^https?:\/\//i.test(m[1])) out.push(m[1]);
  }

  const bare = t.match(/https?:\/\/[^\s"'<>()，。！？、]+/g) || [];
  for (const raw of bare) {
    const u = raw.replace(/[.,;:!?]+$/, '');
    if (/\.(png|jpe?g|gif|webp|bmp)(\?|#|$)/i.test(u)) out.push(u);
  }

  return [...new Set(out)].slice(0, 3);
}

/*
 * 链接资料：CCW 评论里的作品/文章链接，前端会渲染成按钮，但数据库里仍是原始 URL。
 * 光把 URL 丢给模型它读不到内容，所以这里先把链接抓成文字资料，再喂给模型。
 */
function extractUrls(text) {
  const t = String(text || '');
  const out = [];
  const re = /https?:\/\/[^\s"'<>()（）【】，。！？、]+/g;
  let m;
  while ((m = re.exec(t))) {
    const u = m[0].replace(/[.,;:!?]+$/, '');
    if (!/\.(png|jpe?g|gif|webp|bmp)(\?|#|$)/i.test(u)) out.push(u);
  }
  return [...new Set(out)].slice(0, 3);
}

function creationOidFromUrl(url) {
  const m = String(url || '').match(/ccw\.site\/(?:detail|works?|creation)\/([0-9a-f]{24})/i);
  return m ? m[1] : '';
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

/* 作品详情缓存：同一轮里同一作品被多人评论时只抓一次，降低子请求数 */
const CREATION_CACHE = new Map();
const CREATION_TTL = 10 * 60 * 1000;

/* 作品资料：标题、作者、简介、数据。失败返回 null，不阻断回复 */
async function fetchCreationBrief(client, oid) {
  const id = String(oid || '');
  if (!/^[0-9a-f]{24}$/i.test(id) || !client) return null;
  const hit = CREATION_CACHE.get(id);
  if (hit && Date.now() - hit.at < CREATION_TTL) return hit.brief;
  try {
    const r = await client._signed('/creation/detail', { oid: id });
    const b = r && r.body;
    if (!b) return null;
    const st = b.student || {};
    const brief = {
      oid: id,
      title: String(b.title || '').slice(0, 80),
      desc: String(b.description || '').replace(/\s+/g, ' ').slice(0, 700),
      author: String(st.name || st.nickname || '').slice(0, 40),
      view: Number(b.viewCount || 0),
      like: Number(b.likeCount || 0),
      comment: Number(b.commentCount || 0)
    };
    CREATION_CACHE.set(id, { at: Date.now(), brief });
    return brief;
  } catch (e) {
    return null;
  }
}

/* 普通网页：抓 title + description + 正文前段。6 秒超时，失败返回 null */
async function fetchPageBrief(url) {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml'
      },
      signal: AbortSignal.timeout(6000),
      redirect: 'follow'
    });
    if (!res.ok) return null;
    const ct = String(res.headers.get('content-type') || '');
    if (!/text\/html|text\/plain/i.test(ct)) return null;
    const html = (await res.text()).slice(0, 300000);
    const pick = (re) => {
      const m = html.match(re);
      return m ? m[1] : '';
    };
    const title = decodeEntities(pick(/<title[^>]*>([\s\S]*?)<\/title>/i)).slice(0, 100);
    const desc = decodeEntities(
      pick(
        /<meta[^>]+(?:name|property)\s*=\s*["'](?:description|og:description)["'][^>]*content\s*=\s*["']([^"']*)["']/i
      ) ||
        pick(
          /<meta[^>]+content\s*=\s*["']([^"']*)["'][^>]*(?:name|property)\s*=\s*["'](?:description|og:description)["']/i
        )
    ).slice(0, 400);
    const body = decodeEntities(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
    ).slice(0, 500);
    /*
     * 标题和摘要都拿不到，说明这是渲染失败页（learn.ccw.site 常见 __next_error__）
     * 或者纯前端壳，正文只是一堆 JS —— 直接丢弃，别拿垃圾喂模型。
     */
    if (!title && !desc) return null;
    /* 渲染失败的壳页：标题是 __next_error__ / 报错页，正文全是空壳，直接丢 */
    if (/__next_error__|application error|internal server error|404\s*not found/i.test(title)) return null;
    return { url, title, desc, body };
  } catch (e) {
    return null;
  }
}

/*
 * 文章页（learn.ccw.site/article/<uuid>）是客户端渲染，直接抓 HTML 只能拿到 __next_error__。
 * 但正文在 /post/detail 接口里，content 是 Draft.js 的富文本 JSON，blocks[].text 拼起来就是正文。
 */
function parsePostBody(content) {
  try {
    const j = JSON.parse(String(content == null ? '{}' : content));
    const blocks = Array.isArray(j && j.blocks) ? j.blocks : [];
    const lines = blocks
      .map((b) => String((b && b.text) || '').trim())
      .filter(Boolean);
    return lines.join('\n').replace(/[ \t]+/g, ' ').trim();
  } catch (e) {
    return '';
  }
}

const POST_CACHE = new Map();

/* 文章资料：标题、作者、正文节选。失败返回 null */
async function fetchPostBrief(client, slug) {
  const id = String(slug || '');
  if (!/^[0-9a-f-]{20,}$/i.test(id) || !client) return null;
  const hit = POST_CACHE.get(id);
  if (hit && Date.now() - hit.at < CREATION_TTL) return hit.brief;
  try {
    const r = await client._signed('/post/detail', /^[0-9a-f]{24}$/i.test(id) ? { oid: id } : { slug: id });
    const b = r && r.body;
    if (!b) return null;
    const brief = {
      slug: id,
      title: String(b.title || '').slice(0, 100),
      author: String((b.author && b.author.name) || '').slice(0, 40),
      body: parsePostBody(b.content).slice(0, 1400),
      like: Number(b.likeCount || 0),
      comment: Number(b.commentCount || 0)
    };
    POST_CACHE.set(id, { at: Date.now(), brief });
    return brief;
  } catch (e) {
    return null;
  }
}

function formatLinkBlock(creationBriefs, pageBriefs, postBriefs) {
  const parts = [];
  for (const b of creationBriefs) {
    parts.push(
      '【作品资料】《' +
        (b.title || '无标题') +
        '》' +
        (b.author ? ' 作者：' + b.author : '') +
        (b.desc ? '\n简介：' + b.desc : '') +
        '\n数据：浏览 ' +
        b.view +
        ' / 点赞 ' +
        b.like +
        ' / 评论 ' +
        b.comment
    );
  }
  for (const p of postBriefs || []) {
    parts.push(
      '【文章资料】《' +
        (p.title || '无标题') +
        '》' +
        (p.author ? ' 作者：' + p.author : '') +
        (p.body ? '\n正文：' + p.body : '\n（只拿到标题，正文为空）')
    );
  }
  for (const p of pageBriefs) {
    parts.push(
      '【网页资料】' +
        p.url +
        (p.title ? '\n标题：' + p.title : '') +
        (p.desc ? '\n摘要：' + p.desc : '') +
        (p.body ? '\n正文节选：' + p.body : '')
    );
  }
  return parts.join('\n\n');
}

/*
 * 把对方发来的链接变成可读资料：
 *   1) 这条留言本身就在某个作品评论区 → 直接取作品详情
 *   2) 评论正文里的 ccw.site/detail/<oid> → 取作品详情
 *   3) 文章页/外链 → 抓 title + 摘要 + 正文前段
 * 全都拿不到就返回空串，让 AI 老实说打不开，不许编。
 */
async function buildLinkContext(notice, client, logs) {
  const text = String((notice && notice.comment) || '');
  const urls = extractUrls(text);
  const creations = [];
  const pages = [];
  const posts = [];
  const seen = new Set();

  if (String((notice && notice.subjectType) || '').toUpperCase() === 'CREATION') {
    const sid = String((notice && notice.subjectOid) || '');
    if (/^[0-9a-f]{24}$/i.test(sid)) {
      const b = await fetchCreationBrief(client, sid);
      if (b) {
        creations.push(b);
        seen.add(sid);
      }
    }
  }

  /*
   * 通知本身就是一篇文章（对方发文章链接被前端渲染成按钮时，正文可能是空，
   * 只剩下 subjectOid）→ 直接按文章抓。
   */
  const subjectType = String((notice && notice.subjectType) || '').toUpperCase();
  if (/^(POST|ARTICLE|LEARN|POST_COMMENT)$/.test(subjectType)) {
    const sid = String((notice && notice.subjectOid) || '');
    if (/^[0-9a-f-]{20,}$/i.test(sid)) {
      const p = await fetchPostBrief(client, sid);
      if (p) posts.push(p);
    }
  }

  for (const u of urls.slice(0, 3)) {
    const art = String(u).match(/(?:learn\.ccw\.site|ccw\.site)\/article\/([0-9a-f-]{20,})/i);
    if (art) {
      const p = await fetchPostBrief(client, art[1]);
      if (p) posts.push(p);
      else if (logs) logs.push('文章正文抓取失败：' + art[1].slice(0, 12));
      continue;
    }
    const oid = creationOidFromUrl(u);
    if (oid) {
      if (!seen.has(oid)) {
        const b = await fetchCreationBrief(client, oid);
        if (b) {
          creations.push(b);
          seen.add(oid);
        } else if (logs) {
          logs.push('作品详情抓取失败：' + oid);
        }
      }
      continue;
    }
    const p = await fetchPageBrief(u);
    if (p) pages.push(p);
    else if (logs) logs.push('网页正文抓取失败：' + u.slice(0, 80));
  }

  return formatLinkBlock(creations, pages, posts);
}

/* ============================================================
 * 工具
 * ============================================================ */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 200);
const EMPTY_DECISION = { reply: '', pin: false, del: false, like_oid: '' };

/* v3 通知的 createdAt 是 ISO 字符串（旧接口是毫秒数字），统一转成毫秒 */
function toMs(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  const t = Date.parse(String(v == null ? '' : v));
  return isNaN(t) ? 0 : t;
}

function textKey(n) {
  return String((n && n.comment) || '')
    .replace(/[^\u4e00-\u9fa5a-z0-9]/gi, '')
    .toLowerCase();
}

function oidFromText(s) {
  const t = String(s || '');
  const m =
    t.match(/(?:www\.)?ccw\.site\/(?:detail|works?|creation)\/([0-9a-f]{24})/i) ||
    t.match(/\/detail\/([0-9a-f]{24})/i) ||
    t.match(/\b([0-9a-f]{24})\b/i);
  return m ? m[1] : '';
}

function parseDecision(raw) {
  const text = String(raw || '').trim();
  if (!text) return { ...EMPTY_DECISION };

  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const obj = JSON.parse(text.slice(start, end + 1));
      const reply = clean(obj.reply || obj['回复'] || obj.content || obj.text || '');
      const likeOid = String(obj.like_oid || obj.likeOid || '').trim();
      if (reply) {
        return {
          reply,
          pin: obj.pin === true || obj.pin === 'true',
          del: obj.delete === true || obj.delete === 'true',
          like_oid: /^[0-9a-f]{24}$/i.test(likeOid) ? likeOid : ''
        };
      }
    } catch (e) {
      /* 落到下面按纯文本处理 */
    }
  }

  const m = text.match(/"(?:reply|回复)"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (m) {
    let s = m[1];
    try {
      s = JSON.parse('"' + s + '"');
    } catch (e) {
      /* 保持原样 */
    }
    return { reply: clean(s), pin: false, del: false, like_oid: '' };
  }

  if (text.startsWith('{')) return { ...EMPTY_DECISION };
  return { reply: clean(text), pin: false, del: false, like_oid: '' };
}

/* ============================================================
 * 配置：全部从 env 读，缺省值与 Actions 版一致
 * ============================================================ */

function readConfig(env) {
  const s = (k, d) => String((env && env[k] != null ? env[k] : d == null ? '' : d)).trim();
  const n = (k, d) => {
    const v = Number(s(k, ''));
    return Number.isFinite(v) && s(k, '') !== '' ? v : d;
  };

  return {
    cookie: s('CCW_COOKIE'),
    botCookie: s('CCW_COOKIE_BOT'),
    actorOid: s('CCW_ACTOR_OID'),
    masterOid: s('CCW_MASTER_OID'),
    masterNames: s('CCW_MASTER_NAMES')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
    ignoreNicknames: s('CCW_IGNORE_NICKNAMES', 'AI助手')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
    maxAgeHours: n('CCW_MAX_AGE_HOURS', 24),
    maxPerRun: n('CCW_MAX_PER_RUN', 3),
    senderCooldownSec: n('CCW_SENDER_COOLDOWN_SEC', 60),
    spamDupLimit: n('CCW_SPAM_DUP_LIMIT', 3),
    bootstrap: s('CCW_BOOTSTRAP', '1') !== '0',
    fallbackText: s('CCW_REPLY_TEXT'),
    aiUrl: s('AI_API_URL', 'https://api.deepseek.com/chat/completions'),
    aiKey: s('AI_API_KEY'),
    aiModel: s('AI_MODEL', 'deepseek-chat'),
    /* 看图专用模型：deepseek-flash(V4.1) 支持视觉输入，deepseek-v4-pro 不支持 */
    aiVisionModel: s('AI_VISION_MODEL', 'deepseek-flash'),
    /* AI Hub：CCW 编辑器内官方扩展的真实接口，默认启用，按比例随机分流 */
    aiHubUrl: s('AI_HUB_URL', 'https://gandi-main.ccw.site'),
    aiHubProjectId: s('AI_HUB_PROJECT_ID', '6b002a9638dc3333e245bae5'),
    aiHubRatio: Math.min(1, Math.max(0, n('AI_HUB_RATIO', 50) / 100)),
    /* 记忆库：每个玩家保留最近几轮对话 */
    memoryTurns: n('MEMORY_TURNS', 5),
    aiPrompt: s('AI_SYSTEM_PROMPT') || DEFAULT_SYSTEM_PROMPT,
    adminToken: s('ADMIN_TOKEN'),
    /* 可选功能开关：模板默认全关；用户要哪项，把对应变量设成 '1'（见 references/optional-features.md） */
    featureGreet: s('CCW_FEATURE_GREET', '0') === '1',
    featureShare: s('CCW_FEATURE_SHARE', '0') === '1',
    featureProfileShare: s('CCW_FEATURE_PROFILE_SHARE', '0') === '1'
  };
}

function isMasterSender(n, cfg) {
  if (!n) return false;
  const oid = String(n.senderOid || '');
  const nick = String(n.senderName || '');
  if (oid && cfg.masterOid && oid === cfg.masterOid) return true;
  return cfg.masterNames.some((x) => nick && nick.includes(x));
}

/* ============================================================
 * AI
 * ============================================================ */

/* ============================================================
 * 记忆库：按 CCW 用户 oid 存对话，两个模型共用同一份
 * ============================================================ */
function getKB(state) {
  const kb = state && state.kb;
  return typeof kb === 'string' && kb.trim() ? kb : CCW_KB;
}

function recallMemory(state, oid, limit) {
  if (!state || !state.memory || !oid) return [];
  const arr = state.memory[String(oid)];
  if (!Array.isArray(arr)) return [];
  return arr.slice(-Math.max(1, limit || 5));
}

function rememberTurn(state, oid, name, userText, replyText, limit) {
  if (!state || !oid) return;
  state.memory = state.memory || {};
  const key = String(oid);
  const arr = state.memory[key] || [];
  arr.push({
    t: Date.now(),
    n: String(name || '').slice(0, 40),
    u: String(userText || '').slice(0, 300),
    a: String(replyText || '').slice(0, 300)
  });
  while (arr.length > Math.max(1, limit || 5)) arr.shift();
  state.memory[key] = arr;
}

/* ============================================================
 * AI Hub：CCW 官方扩展的真实接口（HmacMD5 签名 + 专用 body）
 * ============================================================ */
async function aiHubChat(cfg, notice, memory, master, kb, logs, mood, linkBlock) {
  const sysPrompt = master ? cfg.aiPrompt + '\n\n' + MASTER_PROMPT : cfg.aiPrompt;
  const body = {
    projectId: cfg.aiHubProjectId,
    gameWorld: { bg: kb },
    assistantRole: {
      name: '__BOT_NAME__',
      traits: 'Loyal',
      persona: BOT_PERSONA_SHORT,
      talkLike: 'Normal People',
      task: master ? '陪主人聊' : 'Answer questions',
      bg:
        sysPrompt +
        '\n\n【平台常识与社区守则】\n' +
        kb +
        moodBlock(mood) +
        (linkBlock
          ? '\n\n【对方链接的真实资料（系统刚抓的，可以直接用，不要说自己打不开）】\n' + linkBlock
          : '')
    },
    userRole: {
      name: String(notice.senderName || '玩家').slice(0, 40),
      persona: 'a player',
      bg: 'CCW 玩家，正在留言板留言',
      task: '留言'
    },
    histories: memory.map((x) => ({ user: x.u, assistant: x.a })),
    text: String(notice.comment || '').slice(0, 800),
    extra: { lang: 'Chinese' }
  };

  const raw = JSON.stringify(body);
  const base = String(cfg.aiHubUrl || '').replace(/\/+$/, '');

  for (let attempt = 1; attempt <= 2; attempt++) {
    /* ts 每次重算，签名必须用同一个 raw 串 */
    const ts = String(Date.now());
    const key = hmacMd5Hex(AIHUB_SIGN_KEY, raw + '\n' + ts);
    const url = base + AIHUB_PATH + '?key=' + key + '&ts=' + ts;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: raw,
        signal: AbortSignal.timeout(25000)
      });

      if (res.status === 429) {
        if (attempt < 2) {
          logs.push('AI Hub 限流(429)，4 秒后重试');
          await sleep(4000);
          continue;
        }
        logs.push('AI Hub 持续限流，放弃');
        return null;
      }
      if (!res.ok) {
        logs.push('AI Hub 返回 ' + res.status + ' ' + (await res.text()).slice(0, 160));
        return null;
      }

      const data = await res.json();
      if (String(data && data.status) !== '200') {
        logs.push('AI Hub 业务错误 code=' + (data && data.code) + ' msg=' + (data && data.msg));
        /* code=0000 System exception 是服务端偶发抽风，等一秒再来一次 */
        if (attempt < 2) {
          await sleep(1500);
          continue;
        }
        return null;
      }
      const text = String((data.body && data.body.text) || '').trim();
      return text || null;
    } catch (e) {
      logs.push('AI Hub 调用失败：' + (e && e.message));
      return null;
    }
  }
  return null;
}

/* 单次对话请求。任何失败都返回 null，由调用方决定是否回退，不在这里吞掉决策 */
async function postChat(url, key, model, sysPrompt, userContent, logs, label, imageUrls) {
  const imgs = (Array.isArray(imageUrls) ? imageUrls : []).filter(Boolean).slice(0, 3);
  /* 有图时 user content 必须是内容块数组（OpenAI 兼容）；纯文本仍用字符串，省 token */
  const userMsg = imgs.length
    ? [{ type: 'text', text: String(userContent) }].concat(
        imgs.map((u) => ({ type: 'image_url', image_url: { url: u } }))
      )
    : userContent;

  const body = {
    model,
    messages: [
      { role: 'system', content: sysPrompt },
      { role: 'user', content: userMsg }
    ],
    temperature: 1,
    max_tokens: 2000
  };

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + key
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(imgs.length ? 40000 : 25000)
      });

      if (res.status === 429) {
        if (attempt < 2) {
          logs.push(label + ' 限流(429)，4 秒后重试');
          await sleep(4000);
          continue;
        }
        logs.push(label + ' 持续限流，放弃');
        return null;
      }
      if (!res.ok) {
        const errText = (await res.text()).slice(0, 300);
        logs.push(label + ' 接口返回 ' + res.status + ' ' + errText.slice(0, 160));
        /* 带图请求被拒（模型不支持 / 图 URL 拉不到）→ 退回纯文本，至少把话回上 */
        if (imgs.length) {
          logs.push(label + ' 带图请求失败，降级为纯文本');
          return postChat(url, key, model, sysPrompt, String(userContent) + '\n（对方发的图片我这边没加载出来，别硬猜图里的内容）', logs, label + '-纯文本');
        }
        return null;
      }

      const data = await res.json();
      return (
        (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ''
      );
    } catch (e) {
      logs.push(label + ' 调用失败：' + (e && e.message));
      return null;
    }
  }
  return null;
}

async function aiDecision(notice, cfg, logs, state, actionCtx, client) {
  let incoming = String(notice.comment || '').trim().slice(0, 800);
  if (!incoming) {
    /*
     * 作品/文章链接被 CCW 前端渲染成按钮后，通知里的正文可能是空的。
     * 这种情况不能直接跳过，否则对方发个作品过来，AI 永远不会理。
     */
    if (String(notice.subjectType || '').toUpperCase() === 'CREATION' || notice.subjectOid) {
      incoming = '（对方只发来一个作品/文章链接按钮，没有配文字）';
      logs.push('评论正文为空，按链接按钮处理');
    } else {
      return { ...EMPTY_DECISION };
    }
  }

  /* 先把对方链接抓成文字资料；抓不到就是空串，让模型老实说打不开 */
  const linkBlock = await buildLinkContext(notice, client || (actionCtx && actionCtx.client) || null, logs);
  if (linkBlock) logs.push('已抓到链接资料 ' + linkBlock.length + ' 字');

  const imgUrls = extractImageUrls(incoming);
  if (imgUrls.length) logs.push('检测到图片 ' + imgUrls.length + ' 张，本条强制走 DeepSeek 视觉');

  const master = isMasterSender(notice, cfg);
  const memory = recallMemory(state, notice.senderOid, cfg.memoryTurns);
  const kb = getKB(state);
  const mood = getMood(state, Date.now());
  if (master) logs.push('识别到主人（' + (notice.senderName || notice.senderOid) + '），按黏人模式回');

  /* 记忆带进请求：Hub 走 histories 字段，DeepSeek 拼成文字 */
  const memText = memory.length
    ? '\n之前和这个人的对话（保持连贯，别重复）：\n' +
      memory.map((x) => '- 他：' + x.u + '\n  你：' + x.a).join('\n') +
      '\n'
    : '';

  const userContent =
    memText +
    '有人在我的' +
    (notice.subjectType === 'PROFILE' ? '主页留言板' : '作品评论区') +
    '留言：「' +
    incoming +
    '」。\n' +
    (linkBlock
      ? '【对方链接的真实资料（系统刚抓的，可以直接用，不要说自己看不到链接）】\n' + linkBlock + '\n'
      : '') +
    (imgUrls.length
      ? '对方这条留言里带了图片，图片已经在这次请求里一起给你了：先看清图里到底是什么，再针对图里的内容回一句，别装作没看见，也别猜错。\n'
      : '') +
    (actionCtx
      ? actionCtx.ok
        ? '【实际动作结果】你刚真的给作品 ' + actionCtx.oid + ' 点了赞，成功了，可以正常道谢。\n'
        : '【实际动作结果】你刚试着给作品 ' +
          actionCtx.oid +
          ' 点赞，但失败了（' +
          actionCtx.msg +
          '）。这条回复里必须如实说没点上、没这个权限，并且道个歉；绝不能说“点上了”“赞好了”，也不许含糊带过。\n'
      : '') +
    (master ? '这条是主人 __MASTER_NAME__ 本人发的，按上面的主人规则回。\n' : '') +
    '回一句，只输出 JSON，格式：{"reply":"要说的话","pin":false,"delete":false,"like_oid":""}';

  /* 随机分流：按比例先走 AI Hub；Hub 失败/限流/无内容 → 立刻回退 DeepSeek。
     带图片时不能走 Hub —— Hub 是 2023 年的本地模型，没有视觉能力。
     有动作结果时也不能走 Hub —— 它看不到"点赞到底成没成"，会顺着话头撒谎。 */
  const hubReady = !!cfg.aiHubUrl;
  const useHub = hubReady && !imgUrls.length && !actionCtx && Math.random() < cfg.aiHubRatio;

  if (useHub) {
    logs.push('AI 分流：本条走 AI Hub（记忆 ' + memory.length + ' 轮）');
    const hubNotice = incoming === notice.comment ? notice : Object.assign({}, notice, { comment: incoming });
    const hubText = await aiHubChat(cfg, hubNotice, memory, master, kb, logs, mood, linkBlock);
    if (hubText) {
      /* 硬广告先拦：Hub 对这类内容常给拒答文本，解析不出动作，必须兜住 */
      if (HARD_SPAM_RE.test(incoming)) {
        logs.push('AI Hub 路径命中硬广告词，按社区守则删除');
        return { ...EMPTY_DECISION, del: true };
      }
      /* Hub 也会按人设输出 JSON 决策；纯文本时 parseDecision 会把原文当 reply */
      const out = parseDecision(hubText);
      if (out.reply || out.del) return out;
      logs.push('AI Hub 输出没有可用内容，回退 DeepSeek');
    } else {
      logs.push('AI Hub 无结果，回退 DeepSeek');
    }
  } else {
    logs.push(
      hubReady
        ? 'AI 分流：本条走 DeepSeek（约 ' +
            Math.round(cfg.aiHubRatio * 100) +
            '% 走 AI Hub，记忆 ' +
            memory.length +
            ' 轮）'
        : 'AI 分流：AI Hub 未配置，全部走 DeepSeek'
    );
  }

  if (!cfg.aiUrl || !cfg.aiKey) {
    logs.push('DeepSeek 未配置，本条只能用兜底文案');
    return { ...EMPTY_DECISION };
  }

  const sysPrompt =
    (master ? cfg.aiPrompt + '\n\n' + MASTER_PROMPT : cfg.aiPrompt) +
    '\n\n【平台常识与社区守则】\n' +
    kb +
    moodBlock(mood) +
    (imgUrls.length
      ? '\n\n【看图】对方这次发了图片，你能直接看到图。用一句话说你从图里看到的关键内容，再自然接话；看不清就说看不清，绝不编造图里的细节。'
      : '');

  const text = await postChat(
    cfg.aiUrl,
    cfg.aiKey,
    imgUrls.length ? cfg.aiVisionModel : cfg.aiModel,
    sysPrompt,
    userContent,
    logs,
    imgUrls.length ? 'DeepSeek视觉' : 'DeepSeek',
    imgUrls
  );
  if (!text) return { ...EMPTY_DECISION };

  const out = parseDecision(text);
  if (!out.reply && !out.del) logs.push('AI 没给可用内容，改用兜底文案');
  return out;
}

function pickText(notice, aiText, cfg) {
  if (aiText) return aiText;
  if (cfg.fallbackText) return cfg.fallbackText;
  return notice.subjectType === 'PROFILE'
    ? '喵~看到你的留言啦，本喵记下了喵~'
    : '喵~谢谢支持，本喵看到啦喵~';
}

/* ============================================================
 * KV 状态
 * ============================================================ */

const STATE_KEY = 'state';
const REPLIED_TTL_MS = 7 * 24 * 3600 * 1000;

/* ============================================================
 * 每三天随机找 3 个「上过首页精选、粉丝 ≥300」的创作者打招呼
 * ============================================================ */

const GREET_INTERVAL_MS = 72 * 3600 * 1000;
const GREET_MIN_FANS = 300;
const GREET_TARGET = 3;
const GREET_LOOKUP_LIMIT = 25;

/* 测试期只挑不发：KV state.greet.dry 控制，默认 true */
function greetState(state) {
  if (!state.greet || typeof state.greet !== 'object') state.greet = {};
  const g = state.greet;
  if (!Array.isArray(g.picked)) g.picked = [];
  if (!Array.isArray(g.log)) g.log = [];
  if (typeof g.lastAt !== 'number') g.lastAt = 0;
  /* g.dry === true：只挑人、不发留言（试运行）；模板默认直接正式运行 */
  if (typeof g.dry !== 'boolean') g.dry = false;
  return g;
}

function topicOf(c) {
  /* 去掉 emoji 和标点，只留文字；bio 是"👉👉👉"这种就退回作品名 */
  const cleanText = (s) =>
    String(s || '')
      .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
      .replace(/[^\p{L}\p{N}]/gu, '')
      .trim();
  const bio = cleanText(c && c.bio);
  if (bio.length >= 2) return bio.slice(0, 16);
  const work = cleanText(c && c.works && c.works[0]);
  if (work.length >= 2) return work.slice(0, 16);
  return '做作品';
}

function greetText(c) {
  const n = c.name || '你';
  const w = (c.works && c.works[0]) || '';
  const t = topicOf(c);
  const lines = [
    '喵~路过看到' + n + (w ? '的《' + w + '》' : '') + '，感觉' + t + '这块好有意思喵~本喵是__BOT_NAME__，来打个招呼 o(〃＾▽＾〃)o',
    '喵喵~' + n + '好呀！本喵刚看到' + (w ? '《' + w + '》' : '你的作品') + '，' + t + '这个方向也太对味了吧喵~',
    n + '在吗喵？本喵来串门了，' + (w ? '《' + w + '》' : '你的作品') + '看着就好玩，' + t + '这种东西本喵也想学喵~'
  ];
  return lines[Math.floor(Math.random() * lines.length)];
}

/*
 * 「上过共创世界首页」的唯一权威数据源：/creation/excellent/list（首页「精选作品」栏目）。
 * num 上限 100（超过 100 会返回 2 条，接口的硬限制）。
 * 返回按「精选次数 + 作品总赞」排序的作者。
 */
async function fetchExcellentPool(client) {
  const r = await client._signed('/creation/excellent/list', { num: 100 });
  const list = (r && r.body) || [];
  const map = new Map();
  for (const it of list) {
    const oid = String(it.studentOid || (it.student && it.student.oid) || '');
    if (!oid) continue;
    if (!map.has(oid)) {
      map.set(oid, {
        oid,
        name: String((it.student && it.student.name) || ''),
        bio: String((it.student && it.student.bio) || ''),
        works: [],
        excellent: 0,
        likes: 0
      });
    }
    const a = map.get(oid);
    a.excellent += 1;
    a.likes += Number(it.likeCount || 0);
    if (it.title && a.works.length < 3) a.works.push(String(it.title).slice(0, 40));
  }
  return [...map.values()].sort((x, y) => y.excellent * 100000 + y.likes - (x.excellent * 100000 + x.likes));
}

/*
 * 打招呼候选池（旧逻辑）：最新作品作者 + 最新文章作者。
 * 比精选池更"活人"，新发布的人更容易被发现。
 */
async function fetchGreetPool(client) {
  const map = new Map();
  for (let p = 1; p <= 4; p++) {
    try {
      const r = await client._signed('/creation/page', { page: p, perPage: 20 });
      const list = (r && r.body && r.body.data) || [];
      for (const it of list) {
        const oid = String(it.studentOid || (it.student && it.student.oid) || '');
        if (!oid) continue;
        if (!map.has(oid)) {
          map.set(oid, {
            oid,
            name: String((it.student && it.student.name) || ''),
            bio: String((it.student && it.student.bio) || ''),
            works: [],
            score: 0
          });
        }
        const a = map.get(oid);
        a.score += 1;
        if (it.title && a.works.length < 3) a.works.push(String(it.title).slice(0, 40));
      }
    } catch (e) {}
  }
  try {
    const r = await client._signed('/post/search?page=1&perPage=20&sortField=publishedAt&sortType=DESC', {});
    const list = (r && r.body && r.body.data) || [];
    for (const it of list) {
      const oid = String(it.authorOid || '');
      if (!oid) continue;
      if (!map.has(oid)) {
        map.set(oid, { oid, name: String((it.author && it.author.name) || ''), bio: '', works: [], score: 0 });
      }
      map.get(oid).score += 1;
    }
  } catch (e) {}
  return [...map.values()].sort((x, y) => y.score - x.score);
}

async function runGreet(client, state, log) {
  if (!client) return null;
  const g = greetState(state);
  const now = Date.now();
  if (g.lastAt && now - g.lastAt < GREET_INTERVAL_MS) return null;
  g.lastAt = now;

  const self = String(client.selfOid || '');
  const picked = new Set(g.picked.map(String));

  let pool = [];
  try {
    pool = await fetchGreetPool(client);
  } catch (e) {}
  g.poolSize = pool.length;

  let cands = pool.filter((c) => c.oid && c.oid !== self && !picked.has(c.oid));
  if (!cands.length) {
    g.picked = [];
    g.resetAt = now;
    cands = pool.filter((c) => c.oid && c.oid !== self);
    if (log) log('打招呼：精选池已挑完，重置名单重新开始');
  }
  if (!cands.length) {
    g.log.push({ at: now, note: '精选池为空' });
    g.log = g.log.slice(-60);
    return { picked: [], dry: g.dry, poolSize: 0 };
  }
  /* 池子按「精选次数 + 总赞」排过序，只查前 25 个的粉丝数，控制子请求预算 */

  const qualified = [];
  for (const c of cands.slice(0, GREET_LOOKUP_LIMIT)) {
    try {
      const d = await client._signed('/creation/student/detail', { studentOid: c.oid });
      const b = d && d.body;
      if (!b) continue;
      c.fans = Number(b.followerCount || 0);
      if (!c.bio) c.bio = String(b.bio || '');
      if (c.fans >= GREET_MIN_FANS) qualified.push(c);
    } catch (e) {}
    if (qualified.length >= GREET_TARGET * 4) break;
  }

  const final = [];
  const bag = qualified.slice();
  while (final.length < GREET_TARGET && bag.length) {
    final.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
  }

  for (const c of final) {
    g.picked.push(c.oid);
    const rec = { at: now, oid: c.oid, name: c.name, fans: c.fans, work: (c.works && c.works[0]) || '', dry: g.dry };
    if (!g.dry) {
      try {
        const topic = topicOf(c);
        const r = await client.postToBoard(c.oid, greetText(c), topic);
        rec.sent = String(r && r.code) === '200';
        rec.id = (r && r.body && r.body.id) || null;
        if (log) {
          log('打招呼：' + c.name + '（粉丝 ' + c.fans + '）-> ' + (rec.sent ? '已发' : JSON.stringify(r).slice(0, 100)));
        }
      } catch (e) {
        rec.err = String(e.message).slice(0, 100);
        if (log) log('打招呼失败：' + c.name + ' ' + rec.err);
      }
    } else if (log) {
      log(
        '打招呼[试运行，不发]：' +
          c.name +
          '（' +
          c.oid +
          '）粉丝 ' +
          c.fans +
          '，话题：' +
          String(c.bio || (c.works && c.works[0]) || '').slice(0, 20)
      );
    }
    g.log.push(rec);
  }
  g.log = g.log.slice(-60);
  return { picked: final.map((c) => ({ oid: c.oid, name: c.name, fans: c.fans })), dry: g.dry };
}

/* ============================================================
 * 每三天：1 个 __MASTER_NAME__作品 + 2 个精选作品，分享给所有互关的人
 * 作品不重样，轮完清空重来；互关名单缓存 7 天
 * ============================================================ */

const SHARE_INTERVAL_MS = 72 * 3600 * 1000;
const SHARE_BATCH = 12; /* 每次 cron 最多发 12 人，降低突发感，也控制子请求预算 */
/* 要分享谁的作品：填主人的 24 位 oid（部署前把 __MASTER_OID__ 全部替换掉） */
const SHARE_AC_OID = '__MASTER_OID__';

/* 主页分享：每 5 天把 __MASTER_NAME__ 的主页通过「分享 → 分享给好友」发给全部互关（不发评论） */
const PROFILE_SHARE_INTERVAL_MS = 5 * 24 * 3600 * 1000;
const PROFILE_SHARE_BATCH = 12;
/* 要分享谁的主页：填主人的 24 位 oid */
const PROFILE_SHARE_TARGET = '__MASTER_OID__';

function shareState(state) {
  if (!state.share || typeof state.share !== 'object') state.share = {};
  const s = state.share;
  if (!Array.isArray(s.acPicked)) s.acPicked = [];
  if (!Array.isArray(s.featPicked)) s.featPicked = [];
  if (!Array.isArray(s.doneTo)) s.doneTo = [];
  if (!Array.isArray(s.mutual)) s.mutual = [];
  if (typeof s.mutualAt !== 'number') s.mutualAt = 0;
  if (typeof s.lastAt !== 'number') s.lastAt = 0;
  if (!s.round || typeof s.round !== 'object') s.round = null;
  if (!Array.isArray(s.log)) s.log = [];
  return s;
}

async function fetchAcWorks(client) {
  const out = [];
  for (let p = 1; p <= 3; p++) {
    const r = await client._signed('/creation/page_by_student?page=' + p + '&perPage=20&sortType=DESC', {
      studentOids: [SHARE_AC_OID]
    });
    const list = (r && r.body && r.body.data) || [];
    for (const it of list) if (it.oid && it.title) out.push({ oid: String(it.oid), title: String(it.title).slice(0, 40) });
    if (list.length < 20) break;
  }
  return out;
}

async function fetchFeaturedWorks(client) {
  const r = await client._signed('/creation/excellent/list', { num: 100 });
  const list = (r && r.body) || [];
  return list
    .map((it) => ({ oid: String(it.oid || ''), title: String(it.title || '').slice(0, 40) }))
    .filter((x) => x.oid);
}

async function fetchMutualList(client) {
  const out = [];
  for (let p = 1; p <= 20; p++) {
    const r = await client._signed('/student/follower/page', { studentOid: client.selfOid, page: p, perPage: 20 });
    const b = (r && r.body) || {};
    const list = b.data || [];
    if (!list.length) break;
    for (const it of list) {
      if (String(it.operatorFollowingStatus || '') === 'BOTH_FOLLOWED' && it.followerOid) {
        out.push({ oid: String(it.followerOid), name: String(it.name || '') });
      }
    }
    if (p >= (b.totalPages || 1)) break;
  }
  return out;
}

function shareText(works) {
  const lines = works.map((w) => '《' + w.title + '》 https://www.ccw.site/detail/' + w.oid);
  const heads = [
    '喵~ 本喵翻到几个觉得好玩的作品，分享给你看看喵~',
    '喵喵！刚逛到几个作品，感觉你会喜欢喵~',
    '发现几个有意思的作品，本喵来分享啦喵~',
    '喵~ 这几个作品本喵看着不错，安利给你喵~'
  ];
  const head = heads[Math.floor(Math.random() * heads.length)];
  return head + '\n' + lines.join('\n') + '\n有空来一起玩喵 o(〃＾▽＾〃)o';
}

async function runShare(client, state, log) {
  if (!client) return null;
  const s = shareState(state);
  const now = Date.now();

  /* 开新一轮 */
  if (!s.round && now - s.lastAt >= SHARE_INTERVAL_MS) {
    let acPool = [];
    let featPool = [];
    try {
      acPool = await fetchAcWorks(client);
    } catch (e) {}
    try {
      featPool = await fetchFeaturedWorks(client);
    } catch (e) {}
    if (!acPool.length || featPool.length < 2) {
      s.lastAt = now;
      if (log) log('分享：作品池为空，跳过本轮');
      return { skipped: '池为空', ac: acPool.length, feat: featPool.length };
    }

    let acLeft = acPool.filter((w) => !s.acPicked.includes(w.oid));
    if (!acLeft.length) {
      s.acPicked = [];
      acLeft = acPool;
      if (log) log('分享：__MASTER_NAME__作品已轮完，清空重来');
    }
    let featLeft = featPool.filter((w) => !s.featPicked.includes(w.oid));
    if (featLeft.length < 2) {
      s.featPicked = [];
      featLeft = featPool;
      if (log) log('分享：精选作品已轮完，清空重来');
    }

    const ac = acLeft[Math.floor(Math.random() * acLeft.length)];
    const feats = [];
    const bag = featLeft.slice();
    while (feats.length < 2 && bag.length) feats.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);

    s.round = { at: now, works: [Object.assign({ kind: 'ac' }, ac)].concat(feats.map((f) => Object.assign({ kind: 'feat' }, f))) };
    s.doneTo = [];
    s.lastAt = now;
    if (log) log('分享：新一轮 ' + s.round.works.map((w) => w.title).join(' / '));
  }

  if (!s.round) return null;

  /* 互关名单缓存 7 天 */
  if (!s.mutual.length || now - s.mutualAt > 7 * 24 * 3600 * 1000) {
    try {
      s.mutual = await fetchMutualList(client);
      s.mutualAt = now;
    } catch (e) {
      if (log) log('分享：拉互关失败 ' + String(e.message).slice(0, 80));
    }
  }
  if (!s.mutual.length) return { skipped: '无互关' };

  const todo = s.mutual.filter((m) => !s.doneTo.includes(m.oid)).slice(0, SHARE_BATCH);

  /* 本轮发完：记作品、清 round，等下一个 3 天 */
  if (!todo.length) {
    for (const w of s.round.works) {
      if (w.kind === 'ac') s.acPicked.push(w.oid);
      else s.featPicked.push(w.oid);
    }
    s.acPicked = [...new Set(s.acPicked)];
    s.featPicked = [...new Set(s.featPicked)];
    const sentCount = s.doneTo.length;
    s.log.push({ at: now, works: s.round.works.map((w) => w.title), sent: sentCount });
    s.log = s.log.slice(-30);
    if (log) log('分享：本轮 3 个作品已发完，共 ' + sentCount + ' 人');
    s.round = null;
    s.doneTo = [];
    return { done: true, sent: sentCount };
  }

  let sent = 0;
  for (const m of todo) {
    let ok = 0;
    for (const w of s.round.works) {
      try {
        /* 后台等价于「作品页 → 分享 → 分享给好友」：每个作品给同一好友发一次 */
        const r = await client._signed('/notification/creation_share', { creationOid: w.oid, receiverOid: m.oid });
        if (String(r && r.code) === '200') ok += 1;
      } catch (e) {}
    }
    if (ok === s.round.works.length) {
      s.doneTo.push(m.oid);
      sent += 1;
    }
  }
  if (log) log('分享：本次发 ' + sent + ' 人，累计 ' + s.doneTo.length + '/' + s.mutual.length);
  return { sent, total: s.mutual.length, done: s.doneTo.length };
}

function profileShareState(state) {
  if (!state.profileShare || typeof state.profileShare !== 'object') state.profileShare = {};
  const s = state.profileShare;
  if (!Array.isArray(s.doneTo)) s.doneTo = [];
  if (!Array.isArray(s.mutual)) s.mutual = [];
  if (typeof s.lastAt !== 'number') s.lastAt = 0;
  if (typeof s.mutualAt !== 'number') s.mutualAt = 0;
  if (!Array.isArray(s.log)) s.log = [];
  return s;
}

/*
 * 每 5 天：把 __MASTER_NAME__ 的主页通过「主页 → 分享 → 分享给好友」发给全部互关好友。
 * 关键参数（从前端 main.js 反查得到）：
 *   POST /feed/user_recommend  body = { receiverOid, recommendedStudentOid }
 * 注意：不是 /notification/user_recommend，字段也不是 recommendOid。
 */
async function runProfileShare(client, state, log) {
  if (!client) return null;
  const s = profileShareState(state);
  const now = Date.now();

  /* doneTo 非空 = 上一期还没发完，继续；否则检查是否满 5 天 */
  if (!s.doneTo.length) {
    if (now - s.lastAt < PROFILE_SHARE_INTERVAL_MS) return null;
    s.lastAt = now;
    if (log) log('主页分享：新一期开始（每 5 天一次）');
  }

  if (!s.mutual.length || now - s.mutualAt > 7 * 24 * 3600 * 1000) {
    try {
      s.mutual = await fetchMutualList(client);
      s.mutualAt = now;
    } catch (e) {
      if (log) log('主页分享：拉互关失败 ' + String(e.message).slice(0, 80));
    }
  }
  if (!s.mutual.length) return { skipped: '无互关' };

  const todo = s.mutual.filter((m) => !s.doneTo.includes(m.oid)).slice(0, PROFILE_SHARE_BATCH);

  if (!todo.length) {
    const sentCount = s.doneTo.length;
    s.log.push({ at: now, sent: sentCount, target: PROFILE_SHARE_TARGET });
    s.log = s.log.slice(-30);
    if (log) log('主页分享：本期 ' + sentCount + ' 人已全部发完，下一次 5 天后');
    s.doneTo = [];
    return { done: true, sent: sentCount };
  }

  let sent = 0;
  for (const m of todo) {
    try {
      const r = await client._signed('/feed/user_recommend', {
        receiverOid: m.oid,
        recommendedStudentOid: PROFILE_SHARE_TARGET
      });
      if (String(r && r.code) === '200') {
        s.doneTo.push(m.oid);
        sent += 1;
      }
    } catch (e) {}
  }
  if (log) log('主页分享：本次发 ' + sent + ' 人，累计 ' + s.doneTo.length + '/' + s.mutual.length);
  return { sent, total: s.mutual.length, done: s.doneTo.length };
}

async function loadState(env) {
  const kv = env && env.CCW_STATE;
  if (!kv) throw new Error('缺少 KV 绑定：请在 Settings → Bindings 添加 KV Namespace，变量名填 CCW_STATE');
  let raw = null;
  try {
    raw = await kv.get(STATE_KEY, 'json');
  } catch (e) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return { replied: {}, senderTimes: {}, memory: {}, followed: {} };
  if (!raw.replied || typeof raw.replied !== 'object') raw.replied = {};
  if (!raw.senderTimes || typeof raw.senderTimes !== 'object') raw.senderTimes = {};
  return raw;
}

function pruneState(state) {
  const now = Date.now();
  const entries = Object.entries(state.replied);
  const alive = entries.filter(([, v]) => now - Number((v && v.at) || 0) < REPLIED_TTL_MS);
  // 只留最近 3000 条，防止单个 KV value 越滚越大（KV value 上限 25MB）
  state.replied = Object.fromEntries(alive.slice(-3000));
  const times = Object.entries(state.senderTimes || {});
  state.senderTimes = Object.fromEntries(times.filter(([, v]) => now - Number(v || 0) < 24 * 3600 * 1000));

  /* 记忆库：30 天没再说话的人清掉，最多留 500 个玩家 */
  const mem = state.memory || {};
  const memAlive = Object.entries(mem).filter(([, arr]) => {
    if (!Array.isArray(arr) || !arr.length) return false;
    const last = arr[arr.length - 1];
    return now - Number((last && last.t) || 0) < 30 * 24 * 3600 * 1000;
  });
  state.memory = Object.fromEntries(memAlive.slice(-500));

  /* 关注记录：不设过期（同一个人没必要反复关注），但只留最近 3000 个，防 KV 膨胀 */
  const fw = Object.entries(state.followed || {});
  state.followed = Object.fromEntries(fw.slice(-3000));
}

/* ============================================================
 * 主流程：跑一轮
 * ============================================================ */

async function runOnce(env, opts) {
  const dryRun = !!(opts && opts.dryRun);
  const logs = [];
  const cfg = readConfig(env);
  const startedAt = Date.now();

  const log = (m) => {
    logs.push(m);
    console.log(m);
  };

  if (!cfg.cookie && !cfg.botCookie) {
    throw new Error('缺少环境变量 CCW_COOKIE / CCW_COOKIE_BOT（形如 token=...; cookie-user-id=...）');
  }

  /* CCW_COOKIE（__MASTER_NAME__ 板主）已按用户要求删除，这里允许只配 CCW_COOKIE_BOT */
  const owner = cfg.cookie ? new CCWClient(cfg.cookie) : null;
  let bot = null;
  if (cfg.botCookie) bot = new CCWClient(cfg.botCookie);

  log(
    owner
      ? 'CCW_COOKIE 身份 oid=' + (owner.selfOid || '(Cookie 里没有 cookie-user-id)')
      : 'CCW_COOKIE 未配置（已删除），只跑__BOT_NAME__ 板'
  );
  if (bot) log('CCW_COOKIE_BOT 身份 oid=' + (bot.selfOid || '(Cookie 里没有 cookie-user-id)'));
  log('期望的发言账号（__BOT_NAME__）oid=' + cfg.actorOid);

  /* 验活：签名成功不等于登录态活着，必须真读一次通知。
     网络抖动也会 throw，所以失败先重试一次，避免把好 Cookie 误判成失效、整轮漏回 */
  const alive = new Map();
  const checkAlive = async (label, c) => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const probe = await c.listReplies('REPLY');
        const ok = Array.isArray(probe.items);
        alive.set(c, ok);
        if (!ok) throw new Error('读通知未返回 items 数组');
        return true;
      } catch (e) {
        if (attempt === 1) {
          log('提示：' + label + ' 读通知失败，2 秒后重试一次（' + String(e.message).slice(0, 70) + '）');
          await sleep(2000);
          continue;
        }
        alive.set(c, false);
        log('警告：' + label + ' 登录态不可用（' + String(e.message).slice(0, 90) + '）');
        return false;
      }
    }
    return false;
  };

  if (bot) {
    try {
      await bot.init();
      await checkAlive('CCW_COOKIE_BOT', bot);
    } catch (e) {
      alive.set(bot, false);
      log('警告：CCW_COOKIE_BOT 初始化失败（' + String(e.message).slice(0, 90) + '）');
    }
  }
  if (owner) await checkAlive('CCW_COOKIE', owner);

  if (![...alive.values()].some(Boolean)) {
    throw new Error('两份 Cookie 都不可用，请更新 CCW_COOKIE / CCW_COOKIE_BOT');
  }

  /* 定发言账号：只认 cookie-user-id 等于 ACTOR_OID 且活着的那份 */
  let actor = null;
  for (const c of [owner, bot].filter(Boolean)) {
    if (c.selfOid === cfg.actorOid && alive.get(c)) {
      actor = c;
      break;
    }
  }
  if (!actor) {
    log('警告：没有可用的__BOT_NAME__登录态（' + cfg.actorOid + '），本轮不发任何回复');
  }

  /* 读通知：板主账号覆盖他的留言板，__BOT_NAME__账号覆盖她自己的 */
  const boards = [];
  if (owner) boards.push({ key: 'owner', label: 'CCW_COOKIE', client: owner });
  if (bot && bot !== owner && alive.get(bot)) {
    boards.push({ key: 'bot', label: 'CCW_COOKIE_BOT', client: bot });
  }

  const bucket = [];
  const seen = new Set();
  for (const b of boards) {
    let list = [];
    try {
      let cursor = null;
      /* v3 是游标分页，一页 20 条；最多取两页，兼顾覆盖率和子请求预算 */
      for (let i = 0; i < 2; i++) {
        const page = await b.client.listReplies('REPLY', cursor);
        list = list.concat(page.items);
        if (!page.hasMore || !page.nextCursor) break;
        cursor = page.nextCursor;
      }
    } catch (e) {
      log(b.label + ' 拉通知失败：' + String(e.message).slice(0, 120));
      continue;
    }
    log(b.label + ' 通知 ' + list.length + ' 条');
    for (const n of list) {
      const id = String(n.triggeredById || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      bucket.push(Object.assign({}, n, { _board: b.key }));
    }
  }
  log('合计 ' + bucket.length + ' 条 | 模式: ' + (dryRun ? 'dry-run' : '真实发送'));

  const state = await loadState(env);

  /* ============================================================
   * 以下三块是「可选功能」，模板默认全关（CCW_FEATURE_* 没设成 '1' 就跳过）。
   * 用户要哪项就在 Worker 变量里把对应开关设为 '1'；不要的功能可以整段删掉。
   * ============================================================ */

  /* ===== 可选功能 A：定时去别人留言板打招呼（CCW_FEATURE_GREET=1） ===== */
  if (!dryRun && cfg.featureGreet) {
    try {
      const gr = await runGreet(actor || bot, state, log);
      if (gr) log('打招呼任务：' + JSON.stringify(gr));
    } catch (e) {
      log('打招呼任务异常：' + String(e.message).slice(0, 120));
    }
  }

  /* ===== 可选功能 B：1 个主人作品 + 2 个精选作品，通过「分享给好友」发给全部互关（CCW_FEATURE_SHARE=1） ===== */
  if (!dryRun && cfg.featureShare) {
    try {
      const sr = await runShare(actor || bot, state, log);
      if (sr) log('分享任务：' + JSON.stringify(sr));
    } catch (e) {
      log('分享任务异常：' + String(e.message).slice(0, 120));
    }
  }

  /* ===== 可选功能 C：把主人主页通过「分享给好友」发给全部互关（CCW_FEATURE_PROFILE_SHARE=1） ===== */
  if (!dryRun && cfg.featureProfileShare) {
    try {
      const pr = await runProfileShare(actor || bot, state, log);
      if (pr) log('主页分享任务：' + JSON.stringify(pr));
    } catch (e) {
      log('主页分享任务异常：' + String(e.message).slice(0, 120));
    }
  }

  /* 自检开关：KV 里写 selftest 标记，下一轮 cron 会打一次 AI Hub 并把结果写回 KV */
  if (state.selftest && !dryRun) {
    const t0 = Date.now();
    try {
      const r = await aiHubChat(
        cfg,
        { comment: '自检：用一句话说你是谁', senderName: '自检', senderOid: 'selftest', subjectType: 'PROFILE' },
        [],
        false,
        getKB(state),
        logs,
        getMood(state, Date.now())
      );
      state.selftestResult = { at: Date.now(), ms: Date.now() - t0, ok: !!r, text: String(r || '').slice(0, 300) };
    } catch (e) {
      state.selftestResult = { at: Date.now(), ms: Date.now() - t0, ok: false, text: String(e.message).slice(0, 300) };
    }
    delete state.selftest;
    log('AI Hub 自检：' + JSON.stringify(state.selftestResult));
  }

  /* 首次运行：只认领、不发送，避免把用户手动回过的再回一遍 */
  if (cfg.bootstrap && !dryRun && Object.keys(state.replied).length === 0) {
    const nowBoot = Date.now();
    let claimed = 0;
    for (const n of bucket) {
      const id = String(n.triggeredById || '');
      if (!id || state.replied[id]) continue;
      if ((nowBoot - toMs(n.createdAt)) / 3600000 > cfg.maxAgeHours) continue;
      state.replied[id] = { at: nowBoot, bootstrap: true };
      claimed += 1;
    }
    pruneState(state);
    await env.CCW_STATE.put(STATE_KEY, JSON.stringify(state));
    log('首次运行：已认领 ' + claimed + ' 条历史通知，本轮不发送。下一轮起只回新留言。');
    return { ok: true, sent: 0, claimed, dryRun, elapsedMs: Date.now() - startedAt, logs };
  }

  /* 刷屏分组：同一个人 + 同一句话，刷到阈值以上就删多余、不回 */
  const spamGroups = {};
  for (const n of bucket) {
    const tk = textKey(n);
    /* 正文为空（作品/链接按钮）不参与刷屏判定，否则同一个人几条空评论会被误删 */
    if (!tk) continue;
    const k = String(n.senderOid || 'anon') + '|' + tk;
    (spamGroups[k] = spamGroups[k] || []).push(n);
  }
  for (const k of Object.keys(spamGroups)) {
    const g = spamGroups[k];
    if (g.length >= cfg.spamDupLimit) {
      g.sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
      g.forEach((n, i) => {
        if (i > 0) n._spamDup = true;
      });
      log('检测到刷屏：' + (g[0].senderName || g[0].senderOid) + ' 重复 ' + g.length + ' 次，将删除多余 ' + (g.length - 1) + ' 条');
    }
  }

  const now = Date.now();
  const todo = bucket
    .filter((n) => {
      const id = String(n.triggeredById || '');
      if (state.replied[id]) return false;
      if (n._spamDup) return false;

      const nick = String(n.senderName || '');
      const oid = String(n.senderOid || '');

      if (oid) {
        const last = Number(state.senderTimes[oid] || 0);
        if (last && now - last < cfg.senderCooldownSec * 1000) {
          log('跳过 ' + (nick || oid) + '（距上次回复 ' + Math.round((now - last) / 1000) + 's，冷却 ' + cfg.senderCooldownSec + 's）');
          return false;
        }
      }

      if (n.senderOid && cfg.actorOid && String(n.senderOid) === cfg.actorOid) {
        log('跳过 ' + (nick || n.senderOid) + '（本账号自己发的，避免自问自答）');
        state.replied[id] = { at: now, self: true };
        return false;
      }

      if (/bot/i.test(nick)) {
        log('跳过 ' + nick + '（疑似自动回复机器人，避免机器对刷）');
        state.replied[id] = { at: now, bot: nick };
        return false;
      }

      if (cfg.ignoreNicknames.some((x) => nick.includes(x))) {
        log('跳过 ' + nick + '（在黑名单里，避免回声循环）');
        state.replied[id] = { at: now, ignored: nick };
        return false;
      }

      /*
       * 只有真有人说话才回：v3 的 REPLY 分组里可能混入无正文的通知，不能去回一句"谢谢留言"。
       * 但作品/文章链接被前端渲染成按钮时正文为空，这时要按链接按钮处理，不能跳过。
       */
      const st = String(n.subjectType || '').toUpperCase();
      const isCreationNotice = st === 'CREATION' && /^[0-9a-f]{24}$/i.test(String(n.subjectOid || ''));
      const isPostNotice = /^(POST|ARTICLE|LEARN)$/.test(st) && /^[0-9a-f-]{20,}$/i.test(String(n.subjectOid || ''));
      if (!textKey(n) && !isCreationNotice && !isPostNotice) {
        state.replied[id] = { at: now, empty: true };
        return false;
      }

      const age = (now - toMs(n.createdAt)) / 3600000;
      return age <= cfg.maxAgeHours;
    })
    .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt))
    .slice(0, cfg.maxPerRun);

  /* 先清刷屏重复条（要板主权限） */
  const spamWaste = bucket.filter((x) => x._spamDup);
  for (const n of spamWaste) {
    const bc = n._board === 'bot' ? bot : owner;
    if (!bc) continue;
    if (dryRun) {
      log('  [dry-run] 将删除刷屏 ' + n.triggeredById + '（' + (n.senderName || n.senderOid) + '）');
      continue;
    }
    try {
      const d = await bc.del(n.triggeredById);
      const ok = String(d && d.code) === '200';
      log('删刷屏 ' + n.triggeredById + '（' + (n.senderName || n.senderOid) + '）-> ' + (ok ? '成功' : JSON.stringify(d).slice(0, 100)));
      state.replied[String(n.triggeredById)] = { at: now, spamDeleted: Number(n.triggeredById), delOk: ok };
    } catch (e) {
      log('删刷屏 ' + n.triggeredById + ' 出错：' + String(e.message).slice(0, 100));
    }
    await sleep(rand(300, 700));
  }

  log('待回复 ' + todo.length + ' 条（上限 ' + cfg.maxPerRun + '）');

  let sent = 0;
  for (const n of todo) {
    const who = n.senderName || n.senderOid || '?';
    const preview = String(n.comment || '').replace(/\s+/g, ' ').slice(0, 40);
    const boardClient = n._board === 'bot' ? bot : owner;
    const asBot = !!(actor && boardClient && actor !== boardClient);

    /*
     * 求赞先真的去点，拿到结果再让模型说话。
     * 否则模型没有点赞权限时会顺着话头说“点上了”，属于骗人。
     */
    let likeCtx = null;
    if (!dryRun && actor && /(点个赞|求赞|点赞|赞一下|给个赞|点个喜欢|求个赞)/i.test(String(n.comment || ''))) {
      const targetOid = oidFromText(n.comment);
      if (targetOid) {
        const lr = await boardClient.likeCreation(targetOid);
        likeCtx = {
          oid: targetOid,
          ok: String(lr && lr.code) === '200',
          msg: String((lr && (lr.msg || lr.code)) || '无返回').slice(0, 80)
        };
        log('  预点赞 ' + targetOid + ' -> ' + (likeCtx.ok ? '成功' : '失败：' + likeCtx.msg));
        await sleep(rand(300, 700));
      }
    }

    const act = await aiDecision(n, cfg, logs, state, likeCtx, boardClient);
    const body = pickText(n, act.reply, cfg);
    const likeOid = act.like_oid || (likeCtx && likeCtx.oid) || oidFromText(n.comment);

    if (dryRun) {
      const tags = [];
      if (act.del) tags.push('删评论');
      if (act.pin) tags.push('置顶/点赞该评论');
      if (likeOid) tags.push('给作品 ' + likeOid + ' 点赞');
      if (shouldFollow(n.comment) && n.senderOid) tags.push('关注 ' + n.senderOid + ' + 对方留言板说一声');
      log('  [dry-run] ' + who + '：「' + preview + '」-> 「' + body + '」' + (tags.length ? ' [动作: ' + tags.join(' + ') + ']' : ''));
      continue;
    }

    if (!actor) {
      log('  跳过 ' + who + '：没有__BOT_NAME__登录态，不能发言');
      continue;
    }

    /* 1) 辱骂/广告：删掉对方那条评论，不回复 */
    if (act.del) {
      const d = await boardClient.del(n.triggeredById);
      const ok = String(d && d.code) === '200';
      log('  删评论 ' + n.triggeredById + '（' + who + '）-> ' + (ok ? '成功' : JSON.stringify(d).slice(0, 140)));
      state.replied[String(n.triggeredById)] = { at: now, deleted: Number(n.triggeredById), delOk: ok };
      await sleep(rand(400, 900));
      continue;
    }

    /* 2) 求关注：玩家发「1」或明确说求关注 → 用__BOT_NAME__账号关注他，再去对方留言板说一声。
       用 actor（__BOT_NAME__）执行，不是板主账号；同一个人只关注一次，KV 里留档 */
    if (n.senderOid && shouldFollow(n.comment) && String(n.senderOid) !== cfg.actorOid) {
      state.followed = state.followed && typeof state.followed === 'object' ? state.followed : {};
      const fKey = String(n.senderOid);
      const rec = state.followed[fKey];

      if (rec && (rec.noteId || rec.noteTried)) {
        log(
          '  关注 ' + who + '：之前已处理（关注 ' + String(rec.body || '') + '，留言 ' + (rec.noteId ? 'id=' + rec.noteId : '没发出去') + '），跳过'
        );
      } else {
        /* 还没关注过 → 先关注 */
        if (!rec) {
          const fr = await actor.follow(fKey);
          const fok = String(fr && fr.code) === '200';
          log('  关注 ' + who + '（' + fKey + '）-> ' + (fok ? String(fr.body || 'OK') : JSON.stringify(fr).slice(0, 140)));
          if (fok) state.followed[fKey] = { at: Date.now(), body: String(fr.body || '') };
          await sleep(rand(300, 700));
        }

        /* 关注成功但上次留言失败（noteTried 为空）→ 这次补一条；接口 2026-12-04 实测可用 */
        if (state.followed[fKey] && !state.followed[fKey].noteId) {
          const note = pickFollowNote();
          const br = await actor.postToBoard(fKey, note, who);
          const bok = String(br && br.code) === '200';
          log(
            '  关注留言 ' + who + ' -> ' + (bok ? '已发 id=' + (br.body && br.body.id) : JSON.stringify(br).slice(0, 140))
          );
          state.followed[fKey].noteTried = true;
          if (bok) state.followed[fKey].noteId = (br.body && br.body.id) || null;
          await sleep(rand(300, 700));
        }
      }
    }

    /* 4) 求赞：已经预执行过的不再重复点 */
    if (likeOid && !likeCtx) {
      const r = await boardClient.likeCreation(likeOid);
      const ok = String(r && r.code) === '200';
      log('  作品点赞 ' + likeOid + ' -> ' + (ok ? '成功' : JSON.stringify(r).slice(0, 140)));
      await sleep(rand(300, 700));
    }

    /* 3) 被夸：给评论点赞并尝试置顶（置顶是官方权限，必失败，记一行就行） */
    if (act.pin) {
      const lr = await boardClient.likeComment(n.triggeredById);
      log('  评论点赞 ' + n.triggeredById + ' -> ' + (String(lr && lr.code) === '200' ? '成功' : JSON.stringify(lr).slice(0, 100)));
      const pr = await boardClient.pinComment(n.triggeredById);
      const pinOk = String(pr && pr.code) === '200';
      log('  置顶尝试 ' + n.triggeredById + ' -> ' + (pinOk ? '成功' : '被拒（' + String((pr && pr.msg) || '').slice(0, 40) + '）'));
      await sleep(rand(300, 700));
    }

    const r = await actor.replyToNotice(n, body);
    if (r && String(r.code) === '200') {
      const created = (r.body && r.body.id) || null;
      const parent = (r.body && r.body.parentId) || null;

      /* 留言板没挂到原留言下（parentId 为空）= 在板上多发了一条独立留言，立刻删掉 */
      if (n.subjectType === 'PROFILE' && !parent) {
        log('  留言板未支持嵌套（parentId 为空），已删除退回顶层的 id=' + created);
        if (created) await actor.del(created);
        state.replied[String(n.triggeredById)] = { at: now, nested: false, deleted: created, viaBot: asBot };
        continue;
      }

      state.replied[String(n.triggeredById)] = {
        at: now,
        id: created,
        parentId: parent,
        board: n._board,
        viaBot: asBot
      };
      if (n.senderOid) state.senderTimes[String(n.senderOid)] = Date.now();
      /* 记进记忆库：谁、说了什么、__BOT_NAME__回了什么、什么时候 */
      rememberTurn(state, n.senderOid, who, n.comment, body, cfg.memoryTurns);
      sent += 1;
      log('  已回复 ' + who + ' -> commentId ' + created + (parent ? ' parentId=' + parent : ''));
    } else {
      log('  失败 ' + who + '：' + JSON.stringify(r).slice(0, 180));
    }

    await sleep(rand(600, 1200));
  }

  pruneState(state);
  /* 这一轮跑通了就把上一轮的报错清掉，别让一条误判一直挂在 state 上 */
  if (!dryRun && state.lastError) delete state.lastError;
  /* dry-run 只打印，绝不落盘，否则会把"没真发"的留言标成已回、正式运行时全被跳过 */
  if (!dryRun) await env.CCW_STATE.put(STATE_KEY, JSON.stringify(state));

  return {
    ok: true,
    sent,
    scanned: bucket.length,
    todo: todo.length,
    dryRun,
    elapsedMs: Date.now() - startedAt,
    logs
  };
}

/* ============================================================
 * 入口
 * ============================================================ */

export default {
  /* Cron Triggers 到点调用 */
  async scheduled(controller, env, ctx) {
    const p = (async () => {
      try {
        await runOnce(env, { dryRun: false });
      } catch (e) {
        /* 失败也要落痕，否则 cron 静默出错完全看不见 */
        try {
          const st = await loadState(env);
          st.lastError = { at: Date.now(), msg: String((e && e.message) || e).slice(0, 300) };
          await env.CCW_STATE.put(STATE_KEY, JSON.stringify(st));
        } catch (_) {}
      }
    })();
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p);
    else await p;
  },

  /* 浏览器访问：/ 健康页，/run 手动跑一轮（?dry=1 预览），/state 看状态摘要 */
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/run') {
      const cfg = readConfig(env);
      if (cfg.adminToken && url.searchParams.get('token') !== cfg.adminToken) {
        return new Response('forbidden', { status: 403 });
      }
      try {
        const r = await runOnce(env, { dryRun: url.searchParams.get('dry') === '1' });
        return new Response(JSON.stringify(r, null, 2), {
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: String(e.message) }, null, 2), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    }

    if (url.pathname === '/state') {
      try {
        const st = await loadState(env);
        return new Response(
          JSON.stringify(
            {
              replied: Object.keys(st.replied).length,
              senderTimes: Object.keys(st.senderTimes).length,
              memoryPeople: Object.keys(st.memory || {}).length,
              lastError: st.lastError || null,
              greet: st.greet || null,
              lastIds: Object.keys(st.replied).slice(-8)
            },
            null,
            2
          ),
          { headers: { 'Content-Type': 'application/json; charset=utf-8' } }
        );
      } catch (e) {
        return new Response(String(e.message), { status: 500 });
      }
    }

    return new Response(
      [
        'CCW 自动回复 Worker 正在运行',
        '',
        'GET /run?dry=1   预览这一轮会回什么（不发）',
        'GET /run          真跑一轮',
        'GET /state        查看已处理条数',
        '',
        'Cron 到点会自动跑；本页只用于手动验证。'
      ].join('\n'),
      { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
    );
  }
};

export {
  hmacMd5Hex,
  md5,
  toHex,
  parseDecision,
  oidFromText,
  textKey,
  runOnce,
  readConfig,
  CCWClient,
  aiDecision,
  aiHubChat,
  recallMemory,
  rememberTurn,
  getKB,
  CCW_KB,
  shouldFollow,
  extractImageUrls,
  extractUrls,
  creationOidFromUrl,
  fetchCreationBrief,
  fetchPageBrief,
  fetchPostBrief,
  parsePostBody,
  buildLinkContext,
  runGreet,
  greetState,
  fetchExcellentPool,
  fetchGreetPool,
  runShare,
  shareState,
  runProfileShare,
  profileShareState,
  fetchAcWorks,
  fetchFeaturedWorks,
  fetchMutualList,
  getMood,
  periodOfHour,
  postChat,
  DEFAULT_SYSTEM_PROMPT,
  MASTER_PROMPT
};

````
