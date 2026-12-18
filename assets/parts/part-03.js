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
