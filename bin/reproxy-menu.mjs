#!/usr/bin/env node
/**
 * reproxy-menu — dsh-plugin-reverse-proxy 的终端交互菜单（1.1.0 起随插件附带）
 *
 * 一条命令进入命令行菜单：第一行是安全提示，下面是编号功能，
 * 输入数字就切换对应开关（关闭/开启黑名单、白名单模式、防扫描、公网……）。
 *
 * 与设置页、「/lan」斜杠命令、reproxy-lan 读写同一份状态文件
 * <DSH_HOME>/plugin-reverse-proxy/lan-access.json，改完即时生效，不用重启 dsh。
 *
 * 用法：
 *   reproxy-menu               交互菜单（默认）
 *   reproxy-menu status        只打印状态（脚本里用）
 *   reproxy-menu --help
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

const DSH_HOME = (() => {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv
  return path.join(os.homedir(), '.dsh')
})()
const STATE_FILE = path.join(DSH_HOME, 'plugin-reverse-proxy', 'lan-access.json')
const CERT_FILE = path.join(path.dirname(STATE_FILE), 'tls', 'cert.pem')
const KEY_FILE = path.join(path.dirname(STATE_FILE), 'tls', 'key.pem')
const hasCert = () => { try { return fs.existsSync(CERT_FILE) && fs.existsSync(KEY_FILE) } catch { return false } }

const DEFAULT_PORT = 8080
const MIN_PORT = 1024
const MAX_PORT = 65535
const RESERVED_PORTS = new Set([3080])
const MAX_WHITELIST = 50
const MAX_FORWARDS = 12
const KEY_RE = /^[A-Za-z0-9]{5,64}$/
const LOOPBACK = (ip) => ip === '::1' || /^127\./.test(ip)

const C = process.env.NO_COLOR ? {} : {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m',
}
const paint = (color, text) => (C[color] ? `${C[color]}${text}${C.reset}` : text)

/* ────────────────────────── 状态读写 ────────────────────────── */

const sanitizeList = (value, max) => {
  const list = Array.isArray(value) ? value : []
  const out = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const ip = item.trim()
    if (!ip || !/^[0-9a-fA-F:.]+$/.test(ip)) continue
    if (!out.includes(ip)) out.push(ip)
    if (out.length >= max) break
  }
  return out
}

const validPort = (value) => {
  const n = typeof value === 'string' ? Number(value.trim()) : Number(value)
  if (!Number.isInteger(n) || n < MIN_PORT || n > MAX_PORT || RESERVED_PORTS.has(n)) return null
  return n
}

const readRaw = () => {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

const normalize = (raw) => {
  const whitelist = sanitizeList(raw.whitelist, MAX_WHITELIST)
  const key = typeof raw.accessKey === 'string' && KEY_RE.test(raw.accessKey) ? raw.accessKey : ''
  const lanAccess = raw.lanAccess === true
  return {
    lanAccess,
    port: validPort(raw.port) ?? DEFAULT_PORT,
    blacklistEnabled: raw.blacklistEnabled === true,
    blockedIps: sanitizeList(raw.blockedIps, 200).filter((ip) => !whitelist.includes(ip)),
    whitelist,
    whitelistEnabled: raw.whitelistEnabled === true,
    scanGuard: raw.scanGuard === true,
    scanBlocked: sanitizeList(raw.scanBlocked, 200),
    publicAccess: raw.publicAccess === true && key !== '',
    accessKey: key,
    ipv6: raw.ipv6 === true && lanAccess,
    https: raw.https === true && lanAccess && hasCert(),
    forwardsEnabled: raw.forwardsEnabled === true,
    forwards: sanitizeList(raw.forwards.map?.(String), MAX_FORWARDS).map(Number).filter(Number.isInteger),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : null,
  }
}

const state = () => normalize(readRaw())

/** 写状态：保留未提到的字段，套用与插件一致的互斥规则，原子落盘。 */
const save = (patch) => {
  const raw = readRaw()
  const next = { ...normalize(raw), ...patch }
  next.whitelist = sanitizeList(next.whitelist, MAX_WHITELIST)
  next.whitelistEnabled = next.whitelistEnabled === true
  next.blacklistEnabled = next.blacklistEnabled === true
  if (next.whitelistEnabled) next.blacklistEnabled = false
  if (next.blacklistEnabled) next.whitelistEnabled = false
  next.blockedIps = sanitizeList(next.blockedIps, 200).filter((ip) => !next.whitelist.includes(ip))
  next.scanBlocked = sanitizeList(next.scanBlocked, 200).filter((ip) => next.blockedIps.includes(ip))
  next.forwards = sanitizeList(next.forwards.map?.(String), MAX_FORWARDS).map(Number).filter(Number.isInteger)
  next.https = next.https === true && next.lanAccess === true && hasCert()
  if (!validPort(next.port)) next.port = DEFAULT_PORT
  next.updatedAt = new Date().toISOString()
  next.updatedBy = 'reproxy-menu'
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
  const tmp = STATE_FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, STATE_FILE)
  return state()
}

/* ────────────────────────── 运行中的插件接口 ────────────────────────── */

const api = async (pathname, init = {}) => {
  const port = state().port
  try {
    const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers || {}) },
      signal: AbortSignal.timeout(4000),
    })
    return await res.json()
  } catch {
    return null
  }
}

/* ────────────────────────── 小工具 ────────────────────────── */

const on = (flag) => paint(flag ? 'green' : 'dim', flag ? '开' : '关')
const maskKey = (key) => (key ? key.slice(0, 2) + '***' + key.slice(-1) : '-')
const randomKey = () => {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'
  let out = ''
  while (out.length < 12) out += alphabet[Math.floor(Math.random() * alphabet.length)]
  return out
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY === true })

// 行队列：终端里一次粘贴多行（比如「3 回车 yes 回车」）也不会丢行——多余的行先存着，问的时候依次取。
const pendingLines = []
let waitingFor = null
rl.on('line', (line) => {
  const text = line.trim()
  if (waitingFor) {
    const resolve = waitingFor
    waitingFor = null
    resolve(text)
  } else {
    pendingLines.push(text)
  }
})
const ask = (prompt) => new Promise((resolve) => {
  process.stdout.write(prompt)
  if (pendingLines.length) return resolve(pendingLines.shift())
  waitingFor = resolve
})
const confirm = async (prompt) => {
  const answer = await ask(`${paint('yellow', '⚠ ')}${prompt}（输入 ${paint('bold', 'yes')} 继续，其他任意输入取消）：`)
  return answer === 'yes'
}

const statusLine = () => {
  const s = state()
  return [
    `局域网 ${on(s.lanAccess)}`,
    `黑名单 ${on(s.blacklistEnabled)}`,
    `白名单模式 ${on(s.whitelistEnabled)}`,
    `防扫描 ${on(s.scanGuard)}`,
    `公网 ${on(s.publicAccess)}`,
    `IPv6 ${on(s.ipv6)}`,
    `HTTPS ${on(s.https)}`,
    `端口 ${s.port}`,
  ].join(paint('dim', ' · '))
}

const printStatus = () => {
  const s = state()
  console.log(paint('bold', '══ 当前状态 ══'))
  console.log(`局域网访问　：${s.lanAccess ? `已开启（监听 0.0.0.0:${s.port}）` : `已关闭（只监听 127.0.0.1:${s.port}）`}`)
  console.log(`黑名单　　　：${s.blacklistEnabled ? `已开启（${s.blockedIps.length} 个 IP）` : `已关闭（名单里 ${s.blockedIps.length} 个）`}`)
  console.log(`白名单模式　：${s.whitelistEnabled ? `已开启（只放行 ${s.whitelist.length} 个 IP）` : `已关闭（名单里 ${s.whitelist.length} 个）`}`)
  console.log(`防扫描攻击　：${s.scanGuard ? '已开启' : '已关闭'}`)
  console.log(`公网访问　　：${s.publicAccess ? `已开启（密钥 ${maskKey(s.accessKey)}）` : '已关闭'}`)
  console.log(`IPv6 监听　 ：${s.ipv6 ? '已开启' : '已关闭'}`)
  console.log(`HTTPS 访问　：${s.https ? '已开启（自签证书，访问地址用 https://）' : (hasCert() ? '已关闭（访问地址用 http://）' : '已关闭（还没生成自签证书）')}`)
  console.log(`端口转发　　：${s.forwardsEnabled ? '已开启' : '已关闭'}${s.forwards.length ? `（${s.forwards.join(', ')}）` : '（未添加端口）'}`)
  if (s.updatedAt) console.log(paint('dim', `上次修改：${s.updatedAt}（${s.updatedBy || '未知'}）`))
  console.log(paint('dim', `状态文件：${STATE_FILE}`))
}

/* ────────────────────────── 各功能动作 ────────────────────────── */

const toggleBlacklist = async () => {
  const s = state()
  if (s.blacklistEnabled) {
    save({ blacklistEnabled: false })
    console.log(paint('green', `✓ 黑名单已关闭（名单里 ${s.blockedIps.length} 个 IP 保留，下次开启继续生效）`))
  } else {
    save({ blacklistEnabled: true })
    console.log(paint('green', `✓ 黑名单已开启（${s.blockedIps.length} 个 IP 立刻开始拦）`))
  }
}

const toggleWhitelist = async () => {
  const s = state()
  if (s.whitelistEnabled) {
    save({ whitelistEnabled: false })
    console.log(paint('green', '✓ 白名单模式已关闭（名单保留；黑名单回到原来的开关状态）'))
    return
  }
  console.log(paint('yellow', '开启后只有白名单里的设备能进后台，其他设备一律 403；127.0.0.1 永久放行。'))
  console.log(paint('yellow', `当前白名单：${s.whitelist.length ? s.whitelist.join(', ') : '（空）'}`))
  if (!(await confirm('确定开启白名单模式吗'))) return console.log('已取消，什么都没改。')
  if (!s.whitelist.length) console.log(paint('yellow', '⚠ 白名单是空的：除了本机，别的设备会全部进不来；先选 10 添加自己的 IP 更稳。'))
  save({ whitelistEnabled: true })
  console.log(paint('green', '✓ 白名单模式已开启（黑名单开关已自动关闭）'))
}

const toggleScan = async () => {
  const s = state()
  if (s.scanGuard) {
    save({ scanGuard: false })
    console.log(paint('green', '✓ 防扫描攻击已关闭（已拉黑的 IP 保留）'))
    return
  }
  console.log(paint('yellow', '开启后：扫描器指纹（sqlmap/Kali 等）、敏感路径探测（/.env、/wp-admin）、'))
  console.log(paint('yellow', '短时间大量 404 会触发自动拉黑；黑名单总开关会一并打开。本机 127.0.0.1 永不拦。'))
  if (!(await confirm('确定开启防扫描攻击吗'))) return console.log('已取消，什么都没改。')
  save({ scanGuard: true, blacklistEnabled: true })
  console.log(paint('green', '✓ 防扫描攻击已开启（黑名单也一并打开）'))
}

const toggleLan = async () => {
  const s = state()
  if (s.lanAccess) {
    console.log(paint('yellow', '关闭后其他设备会立刻断开，只有本机能打开后台。'))
    if (!(await confirm('确定关闭局域网访问吗'))) return console.log('已取消，什么都没改。')
    save({ lanAccess: false })
    console.log(paint('green', '✓ 局域网访问已关闭（只监听 127.0.0.1）'))
    return
  }
  console.log(paint('yellow', `开启后同一网络的任何设备都能打开这台机器的 ${s.port} 端口，不需要 Token，`))
  console.log(paint('yellow', '等于把整台机器的控制权交给同一网段；只在自己信任的 Wi-Fi 里开。'))
  if (!(await confirm('确定对局域网开放访问吗'))) return console.log('已取消，什么都没改。')
  save({ lanAccess: true })
  console.log(paint('green', `✓ 局域网访问已开启（0.0.0.0:${s.port}）`))
}

const togglePublic = async () => {
  const s = state()
  if (s.publicAccess) {
    save({ publicAccess: false })
    console.log(paint('green', '✓ 公网访问已关闭（密钥保留，局域网访问不受影响）'))
    return
  }
  console.log(paint('yellow', '开启后，任何设备只要拿到「公网IP:端口/访问密钥」就能进入后台，不需要 Token。'))
  console.log(paint('yellow', '还取决于路由器有没有把端口映射出去——插件只放行、不打洞。'))
  if (!(await confirm('确定对公网开放访问吗'))) return console.log('已取消，什么都没改。')
  let key = s.accessKey
  if (!key) {
    key = randomKey()
    console.log(paint('green', `已自动生成访问密钥：${key}（记下来，地址里要用）`))
  } else {
    console.log(paint('dim', `沿用现有访问密钥：${maskKey(key)}`))
  }
  save({ lanAccess: true, publicAccess: true, accessKey: key })
  console.log(paint('green', '✓ 公网访问已开启（局域网访问也一并打开）'))
  const data = await api('/reproxy-lan/addresses')
  if (data?.rows) {
    console.log(paint('bold', '可访问地址：'))
    for (const row of data.rows) console.log(`  ${row.label}：${row.url || row.hint || '（无）'}`)
  }
}

const toggleIpv6 = async () => {
  const s = state()
  if (s.ipv6) {
    console.log(paint('yellow', '关闭后只绑 IPv4，走 IPv6 的设备会立刻断开。'))
    if (!(await confirm('确定关闭 IPv6 监听吗'))) return console.log('已取消，什么都没改。')
    save({ ipv6: false })
    console.log(paint('green', '✓ IPv6 监听已关闭'))
    return
  }
  if (!s.lanAccess) return console.log(paint('red', '✗ 请先开启「局域网访问」（菜单 4），IPv6 要先有朝外的端口。'))
  console.log(paint('yellow', `开启后多绑一条 [::]:${s.port}。很多宽带的 IPv6 没有 NAT，外面的设备也可能连进来；`))
  console.log(paint('yellow', '开公网访问时同样要过密钥，不确定就先别开。'))
  if (!(await confirm('确定开启 IPv6 监听吗'))) return console.log('已取消，什么都没改。')
  save({ ipv6: true })
  console.log(paint('green', `✓ IPv6 监听已开启（[::]:${s.port}，监听会在 1 秒内重建）`))
}

const toggleForward = async () => {
  const s = state()
  if (s.forwardsEnabled) {
    save({ forwardsEnabled: false })
    console.log(paint('green', '✓ 端口转发已关闭（端口列表保留）'))
    return
  }
  if (!s.lanAccess) return console.log(paint('red', '✗ 请先开启「局域网访问」（菜单 4），转发的端口要跟着它一起朝外监听。'))
  if (!s.forwards.length) return console.log(paint('yellow', '还没添加要转发的端口，先用 `reproxy-lan forward add <端口>` 加几个。'))
  console.log(paint('yellow', `开启后这些端口会跟着朝外监听：${s.forwards.join(', ')}（访问方式 http://<IP>:${s.port}/@<端口>/）`))
  if (!(await confirm('确定开启端口转发吗'))) return console.log('已取消，什么都没改。')
  save({ forwardsEnabled: true })
  console.log(paint('green', '✓ 端口转发已开启'))
}

const changePort = async () => {
  const s = state()
  const answer = await ask(`当前端口 ${s.port}，新端口（1024–65535，回车取消）：`)
  if (!answer) return console.log('已取消，什么都没改。')
  const port = validPort(answer)
  if (!port) return console.log(paint('red', '✗ 端口要是 1024–65535 的整数，且不能占 3080（DSH 自己）。'))
  if (port === s.port) return console.log('端口没变。')
  save({ port })
  console.log(paint('green', `✓ 端口已改为 ${port}（监听自动重建，重启 dsh 也保留）`))
  console.log(paint('yellow', '⚠ 手机/浏览器上的旧地址会失效，记得改成新端口。'))
}

const menuBlocked = async () => {
  for (;;) {
    const s = state()
    console.log(paint('bold', `══ 黑名单（开关 ${s.blacklistEnabled ? '开' : '关'}，${s.blockedIps.length} 个） ══`))
    if (!s.blockedIps.length) console.log('  （空）')
    s.blockedIps.forEach((ip, i) => {
      const tag = s.scanBlocked.includes(ip) ? paint('red', ' [攻击行为]') : ''
      console.log(`  ${String(i + 1).padStart(2)}. ${ip}${tag}`)
    })
    const answer = await ask('输入编号移除某个 IP；a 清空全部；回车返回：')
    if (!answer) return
    if (answer === 'a') {
      if (!(await confirm('确定清空整个黑名单吗'))) continue
      save({ blockedIps: [], scanBlocked: [] })
      console.log(paint('green', '✓ 黑名单已清空（黑名单开关状态不变）'))
      continue
    }
    const index = Number(answer) - 1
    if (!Number.isInteger(index) || index < 0 || index >= s.blockedIps.length) {
      console.log(paint('red', '✗ 没有这个编号。'))
      continue
    }
    const ip = s.blockedIps[index]
    save({ blockedIps: s.blockedIps.filter((item) => item !== ip) })
    console.log(paint('green', `✓ 已把 ${ip} 移出黑名单`))
  }
}

const menuWhitelist = async () => {
  for (;;) {
    const s = state()
    console.log(paint('bold', `══ 白名单（模式 ${s.whitelistEnabled ? '开' : '关'}，${s.whitelist.length} 个） ══`))
    if (!s.whitelist.length) console.log('  （空；127.0.0.1 永久放行，不占名额）')
    s.whitelist.forEach((ip, i) => console.log(`  ${String(i + 1).padStart(2)}. ${ip}`))
    const answer = await ask('输入编号移除；直接输入 IP 添加；回车返回：')
    if (!answer) return
    if (/^[0-9]+$/.test(answer)) {
      const index = Number(answer) - 1
      if (index < 0 || index >= s.whitelist.length) { console.log(paint('red', '✗ 没有这个编号。')); continue }
      const ip = s.whitelist[index]
      if (LOOPBACK(ip)) { console.log(paint('red', '✗ 127.0.0.1 永久放行，不能移除。')); continue }
      save({ whitelist: s.whitelist.filter((item) => item !== ip) })
      console.log(paint('green', `✓ 已把 ${ip} 移出白名单`))
      continue
    }
    if (!/^[0-9a-fA-F:.]+$/.test(answer)) { console.log(paint('red', '✗ IP 看起来不合法。')); continue }
    if (s.whitelist.includes(answer)) { console.log('这个 IP 已经在白名单里了。'); continue }
    if (s.whitelist.length >= MAX_WHITELIST) { console.log(paint('red', `✗ 白名单最多 ${MAX_WHITELIST} 个。`)); continue }
    save({ whitelist: [...s.whitelist, answer], blockedIps: s.blockedIps.filter((ip) => ip !== answer) })
    console.log(paint('green', `✓ ${answer} 已加入白名单（黑名单与防扫描都不会再拦它）`))
  }
}

const showAddresses = async () => {
  const data = await api('/reproxy-lan/addresses')
  if (!data?.rows) return console.log(paint('red', '✗ 取不到地址：反代插件没响应，或状态文件端口不对。'))
  console.log(paint('bold', '══ 可访问地址 ══'))
  for (const row of data.rows) console.log(`  ${row.label}：${row.url || row.hint || '（无）'}`)
  console.log(paint('dim', `提示：公网地址要真能连进来，还得在路由器把 ${state().port} 端口映射到这台机器。`))
}

const showScanLog = async () => {
  const data = await api('/reproxy-lan/scanlog')
  if (!data) return console.log(paint('red', '✗ 取不到拦截记录：反代插件没响应。'))
  const hits = data.hits || []
  if (!hits.length) return console.log('还没有拦截记录。')
  console.log(paint('bold', `══ 最近 ${hits.length} 条拦截 ══`))
  for (const hit of hits) {
    console.log(`  ${(hit.at || '').slice(11, 19)}  ${hit.ip}  ${paint('red', hit.why || '')}`)
    if (hit.path) console.log(paint('dim', `    路径：${hit.path}`))
    if (hit.ua) console.log(paint('dim', `    UA  ：${hit.ua}`))
  }
}

const clearSeen = async () => {
  const data = await api('/reproxy-lan/clear', { method: 'POST', body: '{}' })
  if (!data) return console.log(paint('red', '✗ 清除失败：反代插件没响应。'))
  console.log(data.ok ? paint('green', `✓ 已清除 ${data.cleared ?? 0} 条访问记录（黑名单保留）`) : paint('red', `✗ 清除失败：${data.error || '未知原因'}`))
}

const resetAll = async () => {
  console.log(paint('red', '重置会恢复默认：局域网关、端口 8080、公网关且密钥清空、IPv6 关、HTTPS 关、'))
  console.log(paint('red', '黑名单关且名单清空、白名单模式关（名单保留）。正在从外网/局域网连着的设备会立刻断开。'))
  if (!(await confirm('确定恢复默认配置吗'))) return console.log('已取消，什么都没改。')
  save({
    lanAccess: false, port: DEFAULT_PORT, blacklistEnabled: false, blockedIps: [], scanBlocked: [],
    whitelistEnabled: false, publicAccess: false, accessKey: '', ipv6: false, https: false,
    forwardsEnabled: false,
  })
  console.log(paint('green', '✓ 已恢复默认配置'))
}

/* ────────────────────────── 菜单 ────────────────────────── */

const item = (n, text, hint = '') => console.log(`  ${paint('cyan', String(n).padStart(2))}) ${text}${hint ? paint('dim', '  ' + hint) : ''}`)

const render = () => {
  const s = state()
  process.stdout.write('\x1b[2J\x1b[H')
  console.log(paint('yellow', '⚠ 安全提示：下面的开关改完立刻生效——关掉局域网访问会让别的设备当场断开，'))
  console.log(paint('yellow', '  黑/白名单和公网开关决定谁能进后台；本机 127.0.0.1 永远能进。拿不准按 0 退出。'))
  console.log(paint('dim', '─'.repeat(64)))
  console.log(` 状态：${statusLine()}`)
  console.log(paint('dim', '─'.repeat(64)))
  item(1, s.blacklistEnabled ? '关闭黑名单' : '开启黑名单', `(${s.blockedIps.length} 个 IP)`)
  item(2, s.whitelistEnabled ? '关闭白名单模式' : '开启白名单模式', `(${s.whitelist.length} 个 IP)`)
  item(3, s.scanGuard ? '关闭防扫描攻击' : '开启防扫描攻击')
  item(4, s.lanAccess ? '关闭局域网访问' : '开启局域网访问', `(0.0.0.0:${s.port})`)
  item(5, s.publicAccess ? '关闭公网访问' : '开启公网访问', `(密钥 ${maskKey(s.accessKey)})`)
  item(6, s.ipv6 ? '关闭 IPv6 监听' : '开启 IPv6 监听')
  item(7, s.forwardsEnabled ? '关闭端口转发' : '开启端口转发', s.forwards.length ? `(${s.forwards.join(', ')})` : '')
  item(8, `修改监听端口`, `(当前 ${s.port})`)
  item(9, `黑名单名单（查看 / 移除）`)
  item(10, `白名单名单（查看 / 添加 / 移除）`)
  item(11, '查看可访问地址')
  item(12, '查看拦截记录')
  item(13, '清除最近访问记录（黑名单保留）')
  item(14, '恢复默认配置（危险）')
  item(0, '退出')
  console.log(paint('dim', '─'.repeat(64)))
}

const actions = {
  1: toggleBlacklist,
  2: toggleWhitelist,
  3: toggleScan,
  4: toggleLan,
  5: togglePublic,
  6: toggleIpv6,
  7: toggleForward,
  8: changePort,
  9: menuBlocked,
  10: menuWhitelist,
  11: showAddresses,
  12: showScanLog,
  13: clearSeen,
  14: resetAll,
}

const main = async () => {
  const args = process.argv.slice(2)
  if (args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
    console.log(`用法：reproxy-menu [status|--help]
  （无参数）   进入交互菜单：第一行安全提示，输入编号切换开关
  status      只打印当前状态
与设置页、/lan 斜杠命令、reproxy-lan 读写同一份状态文件。`)
    return 0
  }
  if (args[0] === 'status' || args[0] === '--status') {
    printStatus()
    return 0
  }
  if (!process.stdin.isTTY) {
    console.log(paint('yellow', '非交互环境（stdin 不是终端），只打印状态；要菜单请在 SSH 里直接运行 reproxy-menu。'))
    printStatus()
    return 0
  }
  for (;;) {
    render()
    const answer = await ask(paint('bold', '输入编号回车：'))
    if (answer === '' || answer === '0' || answer.toLowerCase() === 'q') break
    const action = actions[answer]
    if (!action) { console.log(paint('red', '✗ 没有这个编号。')); await ask(paint('dim', '按回车继续…')); continue }
    console.log()
    try {
      await action()
    } catch (error) {
      console.log(paint('red', `✗ 出错：${error?.message || error}`))
    }
    if (![9, 10].includes(Number(answer))) await ask(paint('dim', '按回车返回菜单…'))
  }
  console.log('再见～（上面的改动都已即时生效）')
  return 0
}

main().then((code) => {
  rl.close()
  process.exitCode = code
}).catch((error) => {
  console.error('reproxy-menu 出错：', error)
  rl.close()
  process.exitCode = 1
})
