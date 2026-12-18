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
