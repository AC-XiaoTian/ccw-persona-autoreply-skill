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
