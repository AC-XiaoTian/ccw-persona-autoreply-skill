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
