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
