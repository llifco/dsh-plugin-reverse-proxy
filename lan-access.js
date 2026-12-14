/**
 * 局域网访问开关（0.3.2）+ 自定义端口（0.3.5）+ 访问 IP / 黑名单（0.5.0）
 * + 公网访问与访问密钥（0.6.0）。
 *
 * 默认关闭：反代只监听 127.0.0.1，同一台机器上的浏览器才能打开。
 * 用户必须在设置页点开关（弹安全提示、点「确定」）或者在命令行里确认，
 * 才把监听地址切到 0.0.0.0 / ::，对同一网络里的所有设备开放。
 *
 * 状态落在 `<DSH_HOME>/plugin-reverse-proxy/lan-access.json`：
 * 开关切换后马上写盘，重启 dsh 不需要重新打开。
 */
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { hasCert, readCertInfo } from './tls.js'

const DSH_HOME = (() => {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv
  return path.join(os.homedir(), '.dsh')
})()

export const STATE_FILE = path.join(DSH_HOME, 'plugin-reverse-proxy', 'lan-access.json')

/** 默认监听端口：0.3.5 起端口也进状态文件，可在设置页改，重启保留。 */
export const DEFAULT_PORT = 8080

/** 黑名单最多记这么多条，防止状态文件无限长。 */
export const MAX_BLOCKED = 200

/** 访问密钥：5–64 位，只允许英文字母和数字（拼音就是字母，不能有符号）。 */
export const MIN_KEY_LENGTH = 5
export const MAX_KEY_LENGTH = 64
export const MAX_FORWARDS = 12
/** 额外端口转发：只允许把这些「只监听本机」的端口放出去（排除主端口与 dsh 自身） */
export const FORWARD_EXCLUDED = [8080, 3080]

export const PUBLIC_WARNING_TITLE = '对公网开放访问？'
export const PUBLIC_WARNING_LINES = [
  '开启后，任何设备只要拿到 公网IP:端口/访问密钥 这条地址，就能直接进入 DSH 后台。',
  '密钥至少 5 位、只用字母和数字；它等于后台的钥匙，请勿外传，也不要贴在公开的地方。',
  '公网访问还取决于路由器/防火墙有没有把该端口映射出去——插件只管放行，不管打洞。',
]
export const PUBLIC_WARNING_TEXT = [PUBLIC_WARNING_TITLE, ...PUBLIC_WARNING_LINES].join('\n')

/** 安全提示文案：设置页弹窗与命令行共用同一份，避免两处说法不一致。 */
export const IPV6_WARNING_TITLE = '开启 IPv6 监听？'
export const IPV6_WARNING_LINES = [
  '开启后除了 IPv4，还会多绑一条 [::]:端口 —— 同一网络里走 IPv6 的设备也能直接进入 DSH 后台。',
  '很多宽带的 IPv6 本来就没有 NAT：只要路由器放行、地址被扫到，外面的设备也可能连进来，不像 IPv4 那样「没做端口映射就进不来」。',
  '如果同时开了公网访问，IPv6 同样要过访问密钥；只开 IPv6 不开公网时，非内网来源仍按公网规则拦下（403）。',
  '不确定就先别开：默认关闭，只监听本机最安全。',
]
export const IPV6_WARNING_TEXT = [IPV6_WARNING_TITLE, ...IPV6_WARNING_LINES].join('\n')

export const LAN_WARNING_TITLE = '对局域网开放访问？'
export const LAN_WARNING_LINES = [
  '开启后，同一网络里的任何设备打开这台机器的 8080 端口，都能直接进入 DSH 后台，',
  '不需要 Token、不需要登录，等于把整台机器的控制权交给同一网段的所有人。',
  '只在你信任当前 Wi-Fi / 局域网（比如家里、自己手机的热点）时才开启。',
]
export const LAN_WARNING_TEXT = [
  LAN_WARNING_TITLE,
  ...LAN_WARNING_LINES,
  '恢复为只允许本机访问后，其他设备会立刻断开。',
].join('\n')

/**
 * 端口合法性：1024–65535，且不能是上游的 3080（自己转发给自己会成环）。
 * 返回 { ok, port } 或 { ok:false, error }——HTTP 接口、命令行、前端共用同一套规则。
 */
export const validatePort = (value) => {
  const n = typeof value === 'string' ? Number(value.trim()) : Number(value)
  if (!Number.isInteger(n)) return { ok: false, error: '端口必须是整数' }
  if (n < 1024) return { ok: false, error: '端口要在 1024–65535 之间（1024 以下需要 root，且更容易撞系统服务）' }
  if (n > 65535) return { ok: false, error: '端口不能超过 65535' }
  if (n === 3080) return { ok: false, error: '3080 是 DSH 自己的端口，反代不能占它' }
  return { ok: true, port: n }
}

/**
 * 访问密钥校验：5–64 位，只允许 A-Z a-z 0-9（拼音是字母，符号一律不收）。
 * 返回 { ok, key } 或 { ok:false, error }。
 */
export const validateKey = (value) => {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (raw.length < MIN_KEY_LENGTH) return { ok: false, error: `访问密钥至少 ${MIN_KEY_LENGTH} 位` }
  if (raw.length > MAX_KEY_LENGTH) return { ok: false, error: `访问密钥不能超过 ${MAX_KEY_LENGTH} 位` }
  if (!/^[A-Za-z0-9]+$/.test(raw)) return { ok: false, error: '访问密钥只能包含英文字母和数字（拼音可以，符号不行）' }
  return { ok: true, key: raw }
}

/**
 * 归一化 IP：双栈 socket 会给 `::ffff:192.168.1.7`，去掉前缀才好比较、好显示。
 * 非法字符串返回空串（调用方据此跳过）。
 */
export const normalizeIp = (value) => {
  if (typeof value !== 'string') return ''
  let ip = value.trim()
  if (ip === '') return ''
  const mapped = ip.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i)
  if (mapped) ip = mapped[1]
  const zone = ip.indexOf('%')
  if (zone !== -1) ip = ip.slice(0, zone)
  if (net.isIP(ip) === 0) return ''
  return ip
}

/** 回环地址不允许进黑名单：封了它等于把自己锁在门外。 */
const isLoopback = (ip) => ip === '::1' || /^127\./.test(ip)

const DEFAULT_STATE = {
  lanAccess: false,
  port: DEFAULT_PORT,
  blacklistEnabled: false,
  blockedIps: [],
  whitelist: [],
  whitelistEnabled: false,
  scanGuard: false,
  scanBlocked: [],
  publicAccess: false,
  forwardsEnabled: false,
  forwards: [],
  accessKey: '',
  ipv6: false,
  https: false,
  updatedAt: null,
  updatedBy: null,
}

const MAX_WHITELIST = 50

const sanitizeWhitelist = (value) => {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    const ip = normalizeIp(item)
    if (ip === '' || isLoopback(ip) || out.includes(ip)) continue
    out.push(ip)
    if (out.length >= MAX_WHITELIST) break
  }
  return out
}

const sanitizeBlocked = (value) => {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    const ip = normalizeIp(item)
    if (ip === '' || isLoopback(ip)) continue
    if (out.includes(ip)) continue
    out.push(ip)
    if (out.length >= MAX_BLOCKED) break
  }
  return out
}

const sanitizeForwards = (value) => {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    const parsed = validatePort(item)
    if (!parsed.ok) continue
    if (FORWARD_EXCLUDED.includes(parsed.port)) continue
    if (out.includes(parsed.port)) continue
    out.push(parsed.port)
    if (out.length >= MAX_FORWARDS) break
  }
  return out
}

const readState = () => {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    const parsed = validatePort(raw?.port)
    const key = validateKey(raw?.accessKey)
    return {
      lanAccess: raw?.lanAccess === true,
      port: parsed.ok ? parsed.port : DEFAULT_PORT,
      blacklistEnabled: raw?.blacklistEnabled === true,
      blockedIps: sanitizeBlocked(raw?.blockedIps).filter((ip) => !sanitizeWhitelist(raw?.whitelist).includes(ip)),
      whitelist: sanitizeWhitelist(raw?.whitelist),
      whitelistEnabled: raw?.whitelistEnabled === true,
      scanGuard: raw?.scanGuard === true,
      scanBlocked: sanitizeBlocked(raw?.scanBlocked),
      publicAccess: raw?.publicAccess === true && key.ok,
      accessKey: key.ok ? key.key : '',
      // IPv6 只有总开关开着时才有意义：总开关关着，端口只绑 127.0.0.1
      ipv6: raw?.ipv6 === true && raw?.lanAccess === true,
      // HTTPS 同理：总开关关着时只监听 127.0.0.1，开着也没意义
      https: raw?.https === true && raw?.lanAccess === true,
      forwardsEnabled: raw?.forwardsEnabled === true,
      forwards: sanitizeForwards(raw?.forwards),
      updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : null,
      updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : null,
    }
  } catch {
    // 文件不存在 / 读坏了都当「关闭」——安全默认值
    return { ...DEFAULT_STATE, blockedIps: [] }
  }
}

let state = readState()
const listeners = new Set()

const writeState = (next) => {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
    const tmp = STATE_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8')
    fs.renameSync(tmp, STATE_FILE)
  } catch (error) {
    // 写盘失败不能连坐宿主，但必须让调用方看见
    throw new Error('无法保存局域网开关状态: ' + (error && error.message ? error.message : String(error)))
  }
}

const notify = () => {
  for (const listener of listeners) {
    try { listener(getLanState()) } catch { /* 单个监听者失败不连坐 */ }
  }
}

/** 所有写操作走这里：保留未提到的字段、补时间戳、落盘、广播。 */
const commit = (patch, by) => {
  const next = {
    ...state,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy: by,
  }
  next.whitelist = sanitizeWhitelist(next.whitelist)
  next.whitelistEnabled = next.whitelistEnabled === true
  if (next.whitelistEnabled === true) next.blacklistEnabled = false
  if (next.blacklistEnabled === true) next.whitelistEnabled = false
  next.blockedIps = sanitizeBlocked(next.blockedIps).filter((ip) => !next.whitelist.includes(ip))
  next.scanBlocked = sanitizeBlocked(next.scanBlocked).filter((ip) => next.blockedIps.includes(ip))
  next.forwards = sanitizeForwards(next.forwards)
  writeState(next)
  state = next
  notify()
  return getLanState()
}

export const getLanState = () => ({
  ...state,
  blockedIps: [...state.blockedIps],
  whitelist: [...(state.whitelist || [])],
  whitelistEnabled: state.whitelistEnabled === true,
  scanBlocked: [...(state.scanBlocked || [])],
  forwards: [...(state.forwards || [])],
})

/** 默认监听地址：没开就是本机回环。 */
export const effectiveListenHost = () => (state.lanAccess ? '0.0.0.0' : '127.0.0.1')

/** 当前生效端口（状态文件优先，没有就用默认 8080）。 */
export const effectivePort = () => state.port || DEFAULT_PORT

/** 订阅开关变化（反代用它重建监听）。返回取消订阅函数。 */
export const onLanChange = (listener) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * 改总开关：写盘 → 通知监听者。`by` 只用于记录是谁动的（settings / command / cli）。
 * 关掉总开关时顺带把公网访问也关掉——端口都不朝外听了，留着公网开关只会让人误会。
 */
export const setLanAccess = (enabled, by = 'unknown') => (
  enabled === true ? commit({ lanAccess: true }, by) : commit({ lanAccess: false, publicAccess: false, ipv6: false, https: false }, by)
)

/** 改端口：校验 → 写盘 → 通知监听者（调用方负责确认端口没被占用）。 */
export const setPort = (value, by = 'unknown') => {
  const parsed = validatePort(value)
  if (!parsed.ok) throw new Error(parsed.error)
  return commit({ port: parsed.port }, by)
}

/** 设访问密钥：校验 → 写盘。返回状态。 */
export const setAccessKey = (value, by = 'unknown') => {
  const parsed = validateKey(value)
  if (!parsed.ok) throw new Error(parsed.error)
  return commit({ accessKey: parsed.key }, by)
}

/**
 * 公网开关：打开必须先有合法密钥（可以同一次一起给）。
 * 关掉只表示「不再放行公网」，总开关与局域网访问不受影响。
 */
export const setPublicAccess = (enabled, value, by = 'unknown') => {
  if (enabled === true) {
    // 总开关没开时端口只绑 127.0.0.1，公网根本进不来：与其让人以为「开了公网」，不如直接拒绝
    if (state.lanAccess !== true) {
      throw new Error('请先开启「局域网访问」总开关：端口朝外监听由它管，公网开关只决定要不要校验密钥。')
    }
    const parsed = value === undefined ? (state.accessKey !== '' ? { ok: true, key: state.accessKey } : validateKey('')) : validateKey(value)
    if (!parsed.ok) throw new Error(parsed.error)
    return commit({ publicAccess: true, accessKey: parsed.key }, by)
  }
  return commit({ publicAccess: false }, by)
}

/** 黑名单总开关。关掉时不拦任何人，但名单保留，下次打开继续生效。 */
/** 黑名单开关：打开就把白名单关掉（两种模式互斥，只能开一个）。 */
export const setBlacklistEnabled = (enabled, by = 'unknown') => commit(
  enabled === true ? { blacklistEnabled: true, whitelistEnabled: false } : { blacklistEnabled: false },
  by,
)

/** 白名单开关：打开＝只放行名单里的设备（回环永远放行），同时把黑名单关掉。 */
export const setWhitelistEnabled = (enabled, by = 'unknown') => commit(
  enabled === true ? { whitelistEnabled: true, blacklistEnabled: false } : { whitelistEnabled: false },
  by,
)

/**
 * 防扫描攻击开关。开启时顺手把黑名单总开关也打开（不然拉了黑也不生效）。
 * 返回 `{ ok, scanGuard, blacklistEnabled }`。
 */
export const setScanGuard = (enabled, by = 'unknown') => {
  if (enabled === true) {
    const next = commit({ scanGuard: true, blacklistEnabled: true }, by)
    return { ok: true, scanGuard: true, blacklistEnabled: true, state: next }
  }
  const next = commit({ scanGuard: false }, by)
  return { ok: true, scanGuard: false, blacklistEnabled: next.blacklistEnabled === true, state: next }
}

/** 当前是否因为「防扫描」被自动拉黑。 */
export const isScanBlocked = (value) => {
  const ip = normalizeIp(value)
  if (ip === '') return false
  return (state.scanBlocked || []).includes(ip)
}

/**
 * 拉黑一个 IP。
 * 返回 `{ ok, added, state }`：`added:false` 表示本来就在名单里（同一个 IP 不需要重复添加）。
 */
export const blockIp = (value, by = 'unknown', reason = 'manual') => {
  const ip = normalizeIp(value)
  if (ip === '') throw new Error('IP 地址不合法：' + String(value))
  if (isLoopback(ip)) throw new Error('不能封禁本机回环地址（会把设置页自己也锁在外面）')
  if ((state.whitelist || []).includes(ip)) {
    return { ok: true, added: false, ip, whitelisted: true, state: getLanState() }
  }
  const scan = reason === 'scan'
  if (state.blockedIps.includes(ip)) {
    if (scan && !state.scanBlocked.includes(ip)) {
      const next = commit({ scanBlocked: [...state.scanBlocked, ip] }, by)
      return { ok: true, added: false, ip, state: next }
    }
    return { ok: true, added: false, ip, state: getLanState() }
  }
  const patch = { blockedIps: [...state.blockedIps, ip] }
  if (scan) patch.scanBlocked = [...state.scanBlocked, ip]
  const next = commit(patch, by)
  return { ok: true, added: true, ip, state: next }
}

/** 解除拉黑。返回 `{ ok, removed, ip, state }`。 */
export const unblockIp = (value, by = 'unknown') => {
  const ip = normalizeIp(value)
  if (ip === '') throw new Error('IP 地址不合法：' + String(value))
  const index = state.blockedIps.indexOf(ip)
  if (index === -1) return { ok: true, removed: false, ip, state: getLanState() }
  const rest = state.blockedIps.filter((item) => item !== ip)
  const next = commit({ blockedIps: rest, scanBlocked: state.scanBlocked.filter((item) => item !== ip) }, by)
  return { ok: true, removed: true, ip, state: next }
}

/**
 * 批量拉黑（同一台设备的多个 IP 一起）。
 * 已白名单的跳过；返回 `{ ok, added: [...], skipped: [...] }`。
 */
export const blockIps = (values, by = 'unknown', reason = 'manual') => {
  const added = []
  const skipped = []
  for (const value of Array.isArray(values) ? values : [values]) {
    const ip = normalizeIp(value)
    if (ip === '') { skipped.push(String(value)); continue }
    if ((state.whitelist || []).includes(ip) || isLoopback(ip)) { skipped.push(ip); continue }
    const res = blockIp(ip, by, reason)
    if (res.added) added.push(ip)
  }
  return { ok: true, added, skipped, state: getLanState() }
}

/** 加入永久白名单（不进黑名单、不被防扫描拉黑）。 */
export const addWhitelist = (value, by = 'unknown') => {
  const ip = normalizeIp(value)
  if (ip === '') throw new Error('IP 地址不合法：' + String(value))
  if (isLoopback(ip)) throw new Error('本机回环地址本来就永远放行，不用加白名单')
  if ((state.whitelist || []).includes(ip)) return { ok: true, added: false, ip, state: getLanState() }
  if ((state.whitelist || []).length >= MAX_WHITELIST) throw new Error('白名单最多 ' + MAX_WHITELIST + ' 个地址')
  const blockedIps = state.blockedIps.filter((item) => item !== ip)
  const next = commit({
    whitelist: [...(state.whitelist || []), ip],
    blockedIps,
    scanBlocked: state.scanBlocked.filter((item) => item !== ip),
  }, by)
  return { ok: true, added: true, ip, state: next }
}

/** 从白名单里移除（本机回环不允许移除）。 */
export const removeWhitelist = (value, by = 'unknown') => {
  const ip = normalizeIp(value)
  if (ip === '' || isLoopback(ip)) return { ok: false, removed: false, ip, error: '本机地址不能移出白名单' }
  if (!(state.whitelist || []).includes(ip)) return { ok: true, removed: false, ip, state: getLanState() }
  const next = commit({ whitelist: (state.whitelist || []).filter((item) => item !== ip) }, by)
  return { ok: true, removed: true, ip, state: next }
}

/** 这个 IP 是否在永久白名单里（白名单不受任何开关影响）。 */
export const isWhitelisted = (value) => {
  const ip = normalizeIp(value)
  if (ip === '') return false
  if (isLoopback(ip)) return true
  if (state.whitelistEnabled === false) return false
  return (state.whitelist || []).includes(ip)
}

/** 白名单模式：只放行名单里的设备，其它一律拦。与黑名单模式互斥。 */
export const isWhitelistMode = () => state.whitelistEnabled === true

/** 当前是否拦这个 IP：黑名单没开就一律放行。 */
export const isBlocked = (value) => {
  if (state.blacklistEnabled !== true) return false
  const ip = normalizeIp(value)
  if (ip === '') return false
  return state.blockedIps.includes(ip)
}

/**
 * 一键恢复默认：局域网访问关闭、端口 8080、黑名单关闭且清空。
 * 存在的意义是「误操作后的安全阀」——比如把自己或整个网段搞进黑名单、端口填成了别人占着的。
 * 注意：关掉局域网访问后，正从 8080 访问的设备会立刻断开，所以命令入口都要求二次确认。
 */
export const setForwardsEnabled = (enabled, by = 'unknown') => {
  if (enabled === true && state.lanAccess !== true) {
    throw new Error('请先开启「局域网访问」总开关：端口朝外监听由它管，额外端口转发只是跟着它一起放出去。')
  }
  return commit({ forwardsEnabled: enabled === true }, by)
}

export const addForward = (port, by = 'unknown') => {
  const parsed = validatePort(port)
  if (!parsed.ok) throw new Error(parsed.error)
  if (FORWARD_EXCLUDED.includes(parsed.port)) {
    throw new Error(String(parsed.port) + ' 是主端口或 dsh 自己的端口，不能作为额外转发目标。')
  }
  if (state.forwards.includes(parsed.port)) {
    return { added: false, state: getLanState() }
  }
  if (state.forwards.length >= MAX_FORWARDS) {
    throw new Error('最多只能转发 ' + MAX_FORWARDS + ' 个端口，先删掉几个。')
  }
  return { added: true, state: commit({ forwards: [...state.forwards, parsed.port] }, by) }
}

export const removeForward = (port, by = 'unknown') => {
  const parsed = validatePort(port)
  if (!parsed.ok) throw new Error(parsed.error)
  if (!state.forwards.includes(parsed.port)) return { removed: false, state: getLanState() }
  return { removed: true, state: commit({ forwards: state.forwards.filter((p) => p !== parsed.port) }, by) }
}

export const resetConfig = (by = 'unknown') => commit({
  lanAccess: false,
  port: DEFAULT_PORT,
  blacklistEnabled: false,
  blockedIps: [],
  whitelist: [],
  whitelistEnabled: false,
  scanGuard: false,
  scanBlocked: [],
  publicAccess: false,
  accessKey: '',
  ipv6: false,
  https: false,
  forwardsEnabled: false,
  forwards: [],
}, by)

export const setIpv6 = (enabled, by = 'unknown') => {
  if (enabled === true && state.lanAccess !== true) {
    // 总开关没开时只监听 127.0.0.1，IPv6 监听没有任何意义
    throw new Error('请先开启「局域网访问」总开关：端口朝外监听由它管，IPv6 开关只决定要不要再绑一条 [::]。')
  }
  return commit({ ipv6: enabled === true }, by)
}

/**
 * HTTPS 开关：打开前必须有自签证书（先点「生成自签证书」）。
 * 打开后监听会改成 TLS（https://），地址栏要从 http 换成 https。
 */
export const setHttps = (enabled, by = 'unknown') => {
  if (enabled === true) {
    if (state.lanAccess !== true) {
      throw new Error('请先开启「局域网访问」总开关：HTTPS 只是给朝外监听的端口加一层加密。')
    }
    if (!hasCert()) {
      throw new Error('还没有自签证书：先点「生成自签证书」生成一份，再打开这个开关。')
    }
  }
  return commit({ https: enabled === true }, by)
}

/** 盯住状态文件：命令行脚本 / 手动改 json 也能触发重建监听。 */
const startWatch = () => {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
    fs.watch(path.dirname(STATE_FILE), { persistent: false }, (_event, filename) => {
      if (filename && filename !== path.basename(STATE_FILE)) return
      const next = readState()
      const same = next.lanAccess === state.lanAccess
        && next.port === state.port
        && next.blacklistEnabled === state.blacklistEnabled
        && next.blockedIps.join(',') === state.blockedIps.join(',')
        && next.whitelist.join(',') === state.whitelist.join(',')
        && next.whitelistEnabled === state.whitelistEnabled
        && next.scanGuard === state.scanGuard
        && next.scanBlocked.join(',') === state.scanBlocked.join(',')
        && next.publicAccess === state.publicAccess
        && next.accessKey === state.accessKey
        && next.ipv6 === state.ipv6
        && next.https === state.https
        && next.forwardsEnabled === state.forwardsEnabled
        && next.forwards.join(',') === state.forwards.join(',')
      if (same) return
      state = next
      notify()
    })
  } catch { /* 盯不住就算了，开关本身还能用 */ }
}
startWatch()

/** 给 UI / 命令用的统一状态描述。 */
export const describeLanState = (port) => {
  const current = getLanState()
  return {
    ok: true,
    lanAccess: current.lanAccess,
    updatedAt: current.updatedAt,
    updatedBy: current.updatedBy,
    listenHost: effectiveListenHost(),
    port: typeof port === 'number' ? port : effectivePort(),
    defaultPort: DEFAULT_PORT,
    blacklistEnabled: current.blacklistEnabled,
    blockedIps: current.blockedIps,
    blockedCount: current.blockedIps.length,
    whitelist: [...(current.whitelist || [])],
    whitelistCount: (current.whitelist || []).length,
    whitelistEnabled: current.whitelistEnabled === true,
    scanGuard: current.scanGuard === true,
    scanBlocked: [...(current.scanBlocked || [])],
    publicAccess: current.publicAccess,
    hasKey: current.accessKey !== '',
    // 打开公网时把「该用哪条地址」直接给出去，省得用户自己拼
    accessPath: current.publicAccess && current.accessKey !== '' ? '/' + current.accessKey : '',
    keyHint: current.accessKey === '' ? '' : current.accessKey.slice(0, 2) + '***' + current.accessKey.slice(-1),
    minKeyLength: MIN_KEY_LENGTH,
    ipv6: current.ipv6,
    https: current.https === true,
    httpsActive: current.https === true && hasCert(),
    tls: { hasCert: hasCert(), cert: readCertInfo() },
    forwardsEnabled: current.forwardsEnabled,
    forwards: current.forwards,
    maxForwards: MAX_FORWARDS,
    warningPublic: PUBLIC_WARNING_TEXT,
    warningIpv6: IPV6_WARNING_TEXT,
    stateFile: STATE_FILE,
  }
}
