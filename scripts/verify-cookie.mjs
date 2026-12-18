#!/usr/bin/env node
/**
 * 验证一份 CCW Cookie 是否还能用（只读，不产生任何留言/关注/点赞）
 *
 * 用法：
 *   node verify-cookie.mjs "token=...; cookie-user-id=..."
 *   或先设置环境变量 CCW_COOKIE=... 再 node verify-cookie.mjs
 *
 * 判定：
 *   输出「有效 ✅」= Cookie 可用（/notification/v3/page 返回 code 200）
 *   输出「无效 ❌」= token 已失效（常见 code=1092401），需要重新登录 CCW 拿新 token
 */

import crypto from 'node:crypto';

const HOST = 'https://community-web.ccw.site';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function hmacMd5Hex(keyStr, msgStr) {
  return crypto.createHmac('md5', keyStr).update(msgStr, 'utf8').digest('hex');
}

async function send(cookie, path, payloadObj, state, useSign) {
  const payload = payloadObj === null ? null : JSON.stringify(payloadObj);
  const headers = {
    'Content-Type': 'application/json;charset=UTF-8',
    Origin: 'https://www.ccw.site',
    Referer: 'https://www.ccw.site/',
    'User-Agent': UA,
    Cookie: cookie,
    Accept: 'application/json, text/plain, */*'
  };
  if (useSign) {
    const ts = String(Date.now() - state.offset);
    headers.a = hmacMd5Hex(state.key, 'ccw' + payload + ts);
    headers.b = ts;
  }
  const res = await fetch(HOST + path, { method: 'POST', headers, body: payload });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('HTTP ' + res.status + ' 非 JSON: ' + text.slice(0, 120));
  }
}

async function main() {
  const cookie = (process.argv[2] || process.env.CCW_COOKIE || '').trim().replace(/;$/, '');
  if (!cookie) {
    console.error('缺少 Cookie。用法：node verify-cookie.mjs "token=...; cookie-user-id=..."');
    process.exit(2);
  }

  const uid = (/cookie-user-id=([0-9a-f]{24})/i.exec(cookie) || [])[1] || '';
  console.log('cookie-user-id: ' + (uid || '(缺失，建议补上：cookie-user-id=<账号 24 位 oid>)'));

  const state = { key: '', offset: 0 };

  const h = await send(cookie, '/health/check', null, state, false);
  if (!h || !Array.isArray(h.body)) {
    console.error('health/check 失败，网络或接口异常：' + JSON.stringify(h).slice(0, 160));
    process.exit(1);
  }
  state.key = h.body
    .map((s) => {
      const t = s && s.traceId;
      if (!t) return '';
      return t[parseInt(t[0], 16) + 1] || '';
    })
    .reverse()
    .join('');

  const d = await send(cookie, '/base/dateTime', {}, state, false);
  state.offset = (d && typeof d.body === 'number' ? d.body : Date.now()) - Date.now();

  const r = await send(cookie, '/notification/v3/page', { group: 'REPLY' }, state, true);

  if (String(r && r.code) === '200') {
    const items = (r.body && r.body.items) || [];
    console.log('有效 ✅  未读通知 ' + items.length + ' 条，签名 KEY 长度 ' + state.key.length);
    process.exit(0);
  }

  console.log('无效 ❌  code=' + (r && r.code) + ' msg=' + (r && r.msg));
  process.exit(1);
}

main().catch((e) => {
  console.error('出错：' + (e && e.message));
  process.exit(1);
});
