// 发布前冒烟：确保入口真正 import 的本地文件都进了 npm 包。
//
// 背景（2026-12-13 Issue #1）：index.js 引用了 adb-link.js / mdns-adb.js，
// 但 package.json 的 files 漏列，装上 npm 包启动即找不到模块。以后加文件别忘了。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const toRel = (p) => relative(root, p).split(sep).join('/');

// npm pack --dry-run --json 给出权威的文件清单
const out = execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: root, encoding: 'utf8' });
const covered = new Set(JSON.parse(out)[0].files.map((f) => toRel(join(root, f.path))));

const entries = ['index.js', 'lan-access.js', ...readdirSync(join(root, 'bin')).map((f) => `bin/${f}`)];
const check = (file, text) => {
  const missing = [];
  for (const m of text.matchAll(/from '(\.\.?\/[^']+)'/g)) {
    const abs = join(root, dirname(file), m[1]);
    if (!existsSync(abs)) continue; // 外部依赖
    const rel = toRel(abs);
    if (!covered.has(rel)) missing.push(`${file} -> ${rel}`);
  }
  return missing;
};
const missing = [];
for (const file of entries) missing.push(...check(file, readFileSync(join(root, file), 'utf8')));
// 被引用的本地模块再往下引用的也要在包里
for (const dep of ['adb-link.js', 'mdns-adb.js']) {
  missing.push(...check(dep, readFileSync(join(root, dep), 'utf8')));
}
assert.deepEqual(missing, [], `有本地 import 没打进 npm 包：\n${missing.join('\n')}`);
console.log(`pack smoke ok: 包内 ${covered.size} 个文件，入口依赖齐全`);
