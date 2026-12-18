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
