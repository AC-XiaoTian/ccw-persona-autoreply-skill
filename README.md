# CCW 人设自动回复 Bot · Skill

给 CCW（共创世界，ccw.site）账号做一个「有人设、会说话」的自动回复机器人。把「蔚小喵」线上跑通的完整做法打包成一个**任何 AI 都能读懂、读完就能照做**的 Skill：Cloudflare Worker + KV + DeepSeek / CCW 官方 AI Hub。

## 怎么用（复制给任意能联网的 AI）

**方式一：Skill 名称 + 网址**

```text
ccw-persona-autoreply https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/ccw-persona-autoreply.md
```

**方式二：直接说人话**

```text
读取这个 Skill，严格按里面的流程帮我做一个 CCW 自动回复机器人：
https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/ccw-persona-autoreply.md
```

**方式三：国内网络（raw 打不开时用这个）**

```text
ccw-persona-autoreply https://gcore.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/ccw-persona-autoreply.md
```

AI 读完会按顺序执行：**问人设（名字、性格、爱好…）→ 引导登录 GitHub → 获取 CCW token → 部署到 Cloudflare Worker → 能自动回复后询问是否加额外功能（定时打招呼 / 分享作品 / 分享主页）**。

## 链接一览

| 用途 | 网址 |
|---|---|
| **单文件全量版（海外网络 / 能访问 raw 的 AI 用这个）** | https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/ccw-persona-autoreply.md |
| **单文件全量版 · 国内直连镜像（实测 200，国内网络首选）** | https://gcore.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/ccw-persona-autoreply.md |
| 单文件全量版 · 国内直连镜像 2 | https://testingcf.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/ccw-persona-autoreply.md |
| 单文件全量版 · 国内代理镜像 3 | https://gh-proxy.com/https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/ccw-persona-autoreply.md |
| 仓库主页 | https://github.com/AC-XiaoTian/ccw-persona-autoreply-skill |
| Skill 主文件（SKILL.md） | https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/SKILL.md |
| Skill 主文件 · 国内镜像 | https://gcore.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/SKILL.md |
| Worker 模板 | https://raw.githubusercontent.com/AC-XiaoTian/ccw-persona-autoreply-skill/main/assets/ccw-worker-template.js |
| Worker 模板 · 国内镜像 | https://gcore.jsdelivr.net/gh/AC-XiaoTian/ccw-persona-autoreply-skill@main/assets/ccw-worker-template.js |

> 给 AI 读请用 `raw.githubusercontent.com` 或 jsDelivr 链接（直接返回纯文本）。
> **国内网络直连 `raw.githubusercontent.com` 会被重置（curl 35 / SSL 报错），这不是仓库问题**：换成上面 `gcore.jsdelivr.net` 或 `testingcf.jsdelivr.net` 镜像即可（同一条路径换个前缀）。
> `fastly.jsdelivr.net` 会 301 跳到 raw，国内同样打不开，别用；`cdn.jsdelivr.net` 在国内部分网络也会被重置。
> 如果 AI 本身不带联网抓取（例如未开联网的网页版对话），任何链接都读不了 —— 直接把桌面上的单文件版 `.md` 上传/粘贴给它即可。

## 仓库文件

| 路径 | 用途 |
|---|---|
| `ccw-persona-autoreply.md` | 单文件全量版：SKILL.md + 4 份 references + 2 个脚本 + Worker 模板，全部合在一起 |
| `SKILL.md` | Skill 主文件：流程、每步问什么、验收标准 |
| `references/persona-writing.md` | 人设问卷和写法，含蔚小喵示例、自检清单 |
| `references/deploy-cloudflare.md` | 部署命令、首次验证、日常运维、报错对照 |
| `references/ccw-api-cheatsheet.md` | CCW 接口、签名、字段、踩过的坑 |
| `references/optional-features.md` | 额外功能菜单、参数、开启方式 |
| `assets/ccw-worker-template.js` | Worker 模板（3 个占位符 + `★★★ 人设区 ★★★`） |
| `scripts/fill-template.mjs` | 一键替换占位符并检查残留 |
| `scripts/verify-cookie.mjs` | 验证 CCW Cookie 是否有效（只读） |
| `scripts/build-assets.mjs` + `.github/workflows/build-assets.yml` | 仓库自动构建：把 Worker 分段拼成完整模板、生成单文件全量版 |

## 这个 Skill 覆盖了什么

- **人设**：三层性格、自称、说话方式、句尾表情规则、主人模式、可以开玩笑、会讲 60~120 字小故事
- **自动回复**：每 2 分钟 cron 读 `/notification/v3/page` 通知并回复；记忆库（每人最近 5 轮）；时段情绪
- **链接解读**：作品链接、`learn.ccw.site/article/...` 文章链接、外链；评论被前端渲染成“按钮”导致正文为空也能认
- **互动**：求赞自动点赞（先真点再说话）、求关注自动关注 + 留言、被夸点赞、骂人/广告删评、刷屏删除
- **AI 后端**：CCW 官方 AI Hub（免费）50% + DeepSeek 50%，失败自动回退；图片识别走 DeepSeek 视觉模型
- **额外功能**（默认关闭，按需开）：每 3 天给 ≥300 粉创作者打招呼、每 3 天分享 1 个主人作品 + 2 个精选作品给全部互关、每 5 天分享主人主页给全部互关
- **红线**：分享必须走「分享给好友」接口，绝不能用留言板/评论区冒充分享

## 安装成正式 Skill

把 `SKILL.md`、`references/`、`assets/`、`scripts/`（`fill-template.mjs`、`verify-cookie.mjs`）放进支持 Skill 的 AI 的 skills 目录，例如 `~/.agents/skills/ccw-persona-autoreply/` 或工作区的 `.user_skills/ccw-persona-autoreply/`，之后用名字 `ccw-persona-autoreply` 触发。