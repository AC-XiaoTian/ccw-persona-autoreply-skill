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
