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
