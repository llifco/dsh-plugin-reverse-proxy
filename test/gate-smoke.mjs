// 发布前冒烟：确保「patch 门控」与「运行时白名单」两套版本表永远一致。
//
// 背景（2026-12-13 事故）：cordis.patch.yml 里补了 rc.4/rc.5，但
// vendor/skip/compatibility.js 的 pairs 没补，结果插件在 rc.4/rc.5 上启动即抛
// gate backstop 错误，DSH 起不来。以后升级 DSH 版本，两处必须一起改，本脚本负责
// 在发布前把两处对不齐的情况拦下来。
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import { COMPATIBILITY_PROFILES, GATE_VERSIONS, resolveActiveCompatibilityProfile } from '../vendor/skip/compatibility.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const patchText = readFileSync(join(root, 'cordis.patch.yml'), 'utf8');

// cordis.patch.yml 里的 pairs 是内联 JSON：{"id":...,"pairs":[{"runtime":..,"connection":..},...]}
const patchPairs = [...patchText.matchAll(/"pairs":\[([^\]]*)\]/g)]
  .map((m) => JSON.parse(`[${m[1]}]`))
  .map((pairs) => pairs.map((p) => `${p.runtime}|${p.connection}`).sort().join(','));
assert.ok(patchPairs.length > 0, 'cordis.patch.yml 里找不到 pairs');
const patchKey = patchPairs[0];
for (const key of patchPairs) assert.equal(key, patchKey, 'cordis.patch.yml 各处的 pairs 不一致');

const profilePairs = COMPATIBILITY_PROFILES
  .filter((p) => p.status === 'active')
  .flatMap((p) => p.pairs.map((pair) => `${pair.runtime}|${pair.connection}`))
  .sort()
  .join(',');

assert.equal(patchKey, profilePairs, 'patch 门控与运行时白名单的版本对不一致，插件会在某些版本上启动即崩');

for (const pair of COMPATIBILITY_PROFILES.find((p) => p.status === 'active').pairs) {
  assert.ok(GATE_VERSIONS.includes(pair.runtime), `GATE_VERSIONS 缺 ${pair.runtime}`);
  let resolved;
  for (const host of ['web']) {
    resolved = resolveActiveCompatibilityProfile(pair.runtime, pair.connection, host);
    assert.equal(resolved?.id, 'carrier-neutral-v4', `(${pair.runtime}, ${host}) 无法解析到 profile`);
  }
}
// 未适配的版本必须解析为 undefined（fail-closed，而不是误命中）
// 0.2.x 适配已取消：0.2.2 任一小版本都不再命中；未适配的新版本也一律休眠。
assert.equal(resolveActiveCompatibilityProfile('0.2.2-rc.6', '0.2.2-rc.6', 'web'), undefined);
assert.equal(resolveActiveCompatibilityProfile('0.2.2-rc.5', '0.2.2-rc.5', 'web'), undefined);
assert.equal(resolveActiveCompatibilityProfile('0.2.2-rc.3', '0.2.2-rc.3', 'web'), undefined);
assert.equal(resolveActiveCompatibilityProfile('0.3.0-rc.5', '0.3.0-rc.5', 'web'), undefined);

console.log(`gate smoke ok: ${GATE_VERSIONS.join(', ')}`);
