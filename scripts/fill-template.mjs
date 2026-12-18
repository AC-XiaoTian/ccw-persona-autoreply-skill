#!/usr/bin/env node
/**
 * 把 ccw-worker-template.js 里的 3 个占位符一次性替换掉，并检查有没有残留。
 *
 * 用法：
 *   node fill-template.mjs --file .\ccw-worker.js \
 *     --bot-name "角色名" --master-name "主人昵称" --master-oid "24位oid"
 *
 * 只改占位符；【人设区】的 DEFAULT_SYSTEM_PROMPT / MASTER_PROMPT / BOT_PERSONA_SHORT
 * 仍需要按 references/persona-writing.md 手动整段替换。
 */

import fs from 'node:fs';

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : '';
}

const file = arg('file') || 'ccw-worker.js';
const botName = arg('bot-name').trim();
const masterName = arg('master-name').trim();
const masterOid = arg('master-oid').trim().toLowerCase();

if (!botName || !masterName || !masterOid) {
  console.error('参数不全。示例：');
  console.error('  node fill-template.mjs --file .\\ccw-worker.js --bot-name "角色名" --master-name "主人昵称" --master-oid "24位oid"');
  process.exit(2);
}
if (!/^[0-9a-f]{24}$/.test(masterOid)) {
  console.error('--master-oid 必须是 24 位十六进制（主人主页 URL /student/ 后面那串）');
  process.exit(2);
}
if (!fs.existsSync(file)) {
  console.error('找不到文件：' + file);
  process.exit(2);
}

let s = fs.readFileSync(file, 'utf8');
const pairs = [
  ['__BOT_NAME__', botName],
  ['__MASTER_NAME__', masterName],
  ['__MASTER_OID__', masterOid]
];
for (const [k, v] of pairs) {
  const n = s.split(k).length - 1;
  s = s.split(k).join(v);
  console.log(k + ' → ' + v + '（替换 ' + n + ' 处）');
}

const left = [...new Set(s.match(/__[A-Z][A-Z0-9_]*__/g) || [])];
fs.writeFileSync(file, s, 'utf8');

if (left.length) {
  console.log('还有未替换的占位符：' + left.join(', '));
  process.exit(1);
}
console.log('占位符已全部替换。下一步：按 references/persona-writing.md 重写【人设区】的 DEFAULT_SYSTEM_PROMPT、MASTER_PROMPT 和 BOT_PERSONA_SHORT，然后确认文件里不再有 ______ 这样的空白。');
const blanks = s.split('______').length - 1;
if (blanks) console.log('提示：文件里还有 ' + blanks + ' 处 ______（人设骨架的空位），记得全部填掉。');
