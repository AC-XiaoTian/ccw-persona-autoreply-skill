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
