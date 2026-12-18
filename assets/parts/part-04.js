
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
