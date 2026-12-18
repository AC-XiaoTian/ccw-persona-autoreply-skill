import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * 1) 如果存在 assets/parts/part-XX.js，就把它们拼成 assets/ccw-worker-template.js 并删掉 parts。
 *    （第一次上传时 Worker 模板太大，拆成几段传，拼好之后就只剩完整模板文件）
 */
function assembleWorker() {
  const partsDir = path.join(ROOT, 'assets', 'parts');
  const outFile = path.join(ROOT, 'assets', 'ccw-worker-template.js');
  if (!fs.existsSync(partsDir)) return false;
  const parts = fs
    .readdirSync(partsDir)
    .filter((f) => /^part-\d+\.js$/.test(f))
    .sort();
  if (!parts.length) return false;
  const EXPECTED_PARTS = 6;
  if (parts.length < EXPECTED_PARTS) {
    console.log('parts incomplete: ' + parts.length + '/' + EXPECTED_PARTS + ', waiting for the rest');
    return false;
  }
  const text = parts.map((f) => fs.readFileSync(path.join(partsDir, f), 'utf8').replace(/\r\n/g, '\n')).join('');
  fs.writeFileSync(outFile, text, 'utf8');
  fs.rmSync(partsDir, { recursive: true, force: true });
  console.log('assembled worker template:', text.length, 'chars,', text.split('\n').length, 'lines');
  return true;
}

/**
 * 2) 把所有文档 + 脚本 + Worker 模板合并成单文件版 ccw-persona-autoreply.md
 */
function buildBundle() {
  const workerPath = path.join(ROOT, 'assets', 'ccw-worker-template.js');
  if (!fs.existsSync(workerPath)) {
    console.log('skip bundle: assets/ccw-worker-template.js not ready');
    return false;
  }
  const worker = read('assets/ccw-worker-template.js');
  if (worker.includes('```')) throw new Error('worker template contains triple backticks, cannot embed');

  const parts = [];
  parts.push(`# CCW 人设自动回复 Bot · Skill 单文件版

> 这份文件 = \`ccw-persona-autoreply-skill\` 仓库 / Skill 文件夹的完整合并版（SKILL.md + 4 份 references + 2 个 scripts + Worker 模板）。
> 把整份文件（或它的 raw 链接）发给任何 AI，并说一句：「按这个 skill，给我做一个 CCW 人设自动回复机器人」，它就能按里面的顺序读完全部内容并开工。
> 仓库地址：https://github.com/AC-XiaoTian/ccw-persona-autoreply-skill

---

# 第一部分 · SKILL.md

${read('SKILL.md')}

---

# 第二部分 · references/persona-writing.md

${read('references/persona-writing.md')}

---

# 第三部分 · references/deploy-cloudflare.md

${read('references/deploy-cloudflare.md')}

---

# 第四部分 · references/ccw-api-cheatsheet.md

${read('references/ccw-api-cheatsheet.md')}

---

# 第五部分 · references/optional-features.md

${read('references/optional-features.md')}

---

# 第六部分 · scripts/fill-template.mjs

\`\`\`js
${read('scripts/fill-template.mjs')}
\`\`\`

---

# 第七部分 · scripts/verify-cookie.mjs

\`\`\`js
${read('scripts/verify-cookie.mjs')}
\`\`\`

---

# 第八部分 · assets/ccw-worker-template.js（Worker 完整模板）

> 复制这一整段代码保存为 \`ccw-worker.js\`，再按 SKILL.md 第 5 步替换 3 个占位符和【人设区】。

\`\`\`\`js
${worker}
\`\`\`\`
`);

  const out = path.join(ROOT, 'ccw-persona-autoreply.md');
  fs.writeFileSync(out, parts.join('\n'), 'utf8');
  console.log('built bundle:', fs.statSync(out).size, 'bytes');
  return true;
}

assembleWorker();
buildBundle();
