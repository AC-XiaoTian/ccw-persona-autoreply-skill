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
