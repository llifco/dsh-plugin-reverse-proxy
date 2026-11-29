/**
 * 手机 ADB 连接（无线调试）。
 *
 * 安卓 11 起「无线调试」用配对码配对（adb pair），配对后才能 adb connect。
 * 这里只做最小闭环：配对 → 找到可连的端口 → 连接 → 用 adb devices 验证。
 * 状态落在 <DSH_HOME>/plugin-reverse-proxy/adb.json（和 lan-access.json 同一个目录）。
 */
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { execFile } from 'node:child_process'
import { STATE_FILE } from './lan-access.js'

const ADB_FILE = path.join(path.dirname(STATE_FILE), 'adb.json')

const DEFAULT_STATE = {
  enabled: false,
  ip: '',
  port: 0,
  connectPort: 0,
  paired: false,
  lastError: '',
  connectedAt: '',
}

let state = { ...DEFAULT_STATE }
let loaded = false

function load() {
  if (loaded) return
  loaded = true
  try {
    const raw = JSON.parse(fs.readFileSync(ADB_FILE, 'utf8'))
    state = {
      enabled: raw?.enabled === true,
      ip: typeof raw?.ip === 'string' ? raw.ip : '',
      port: Number.isInteger(raw?.port) ? raw.port : 0,
      connectPort: Number.isInteger(raw?.connectPort) ? raw.connectPort : 0,
      paired: raw?.paired === true,
      lastError: typeof raw?.lastError === 'string' ? raw.lastError : '',
      connectedAt: typeof raw?.connectedAt === 'string' ? raw.connectedAt : '',
    }
  } catch {
    state = { ...DEFAULT_STATE }
  }
}

function save() {
  try {
    fs.mkdirSync(path.dirname(ADB_FILE), { recursive: true })
    const tmp = ADB_FILE + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2))
    fs.renameSync(tmp, ADB_FILE)
  } catch {
    /* 落盘失败不影响本次使用 */
  }
}

function run(args, timeout = 20000) {
  return new Promise((resolve) => {
    execFile('adb', args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err && typeof err.code === 'number' ? err.code : err ? 1 : 0,
        stdout: String(stdout || ''),
        stderr: String(stderr || (err && err.message ? err.message : '')),
      })
    })
  })
}

const LOG_FILE = path.join(path.dirname(ADB_FILE), 'adb.log')
const LOG_MAX = 200

function appendLog(entry) {
  const line = { at: new Date().toISOString(), ...entry }
  try {
    fs.appendFileSync(LOG_FILE, JSON.stringify(line) + '\n')
    // 文件太大就只留最后 200 行
    const stat = fs.statSync(LOG_FILE)
    if (stat.size > 128 * 1024) {
      const lines = fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-LOG_MAX)
      fs.writeFileSync(LOG_FILE, lines.join('\n') + '\n')
    }
  } catch {
    /* 日志写不进去不影响功能 */
  }
  return line
}

/** 外部（比如自动发现）往日志里补一条。 */
export function adbLogAdd(entry) {
  return appendLog(entry)
}

/** 读最近 N 条连接日志（给界面和排查用）。 */
export function adbLog(limit = 50) {
  try {
    const lines = fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').filter(Boolean)
    return lines.slice(-limit).map((l) => {
      try { return JSON.parse(l) } catch { return { raw: l } }
    })
  } catch {
    return []
  }
}

let availableCache = null

/** adb 有没有装（装不上就没法用，界面上要说清楚）。 */
export async function adbAvailable() {
  if (availableCache !== null) return availableCache
  const r = await run(['version'], 5000)
  availableCache = r.ok && /Android Debug Bridge/i.test(r.stdout + r.stderr)
  return availableCache
}

/** 解析 adb devices -l：只留状态是 device 的（unauthorized/offline 不算连上）。 */
export async function adbDevices() {
  const r = await run(['devices', '-l'], 8000)
  if (!r.ok) return []
  const out = []
  for (const line of r.stdout.split('\n')) {
    const text = line.trim()
    if (text === '' || text.startsWith('List of devices') || text.startsWith('*')) continue
    const parts = text.split(/\s+/)
    if (parts.length < 2) continue
    const serial = parts[0]
    const status = parts[1]
    const model = /(?:^|\s)model:(\S+)/.exec(text)
    out.push({ serial, status, model: model ? model[1].replace(/_/g, ' ') : '' })
  }
  return out
}

/** 先自己摸一下端口，好把「手机不在线」和「端口变了」分开说清楚（adb 的报错太含糊）。 */
function probePort(host, port, timeout = 2500) {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port })
    let done = false
    const finish = (state) => {
      if (done) return
      done = true
      try { sock.destroy() } catch { /* ignore */ }
      resolve(state)
    }
    sock.setTimeout(timeout)
    sock.once('connect', () => finish('open'))
    sock.once('timeout', () => finish('timeout'))
    sock.once('error', (err) => {
      const code = String((err && err.code) || '')
      if (code === 'ECONNREFUSED') return finish('refused')
      if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH' || code === 'EHOSTDOWN') return finish('unreachable')
      finish('timeout')
    })
  })
}

function reachHint(host, port, state) {
  if (state === 'unreachable') {
    return '这台机器根本连不到 ' + host + '（网络上找不到它）——手机大概换了 IP、或者不在这台机器的同一个 Wi-Fi 里。去手机的「无线调试」页看一眼「IP 地址和端口」，把 IP 填过来；或者点「自动发现」。'
  }
  if (state === 'refused') {
    return '手机在线，但 ' + host + ':' + port + ' 这个端口没在听——「无线调试」重新开过端口就变了，回手机上看一眼现在那个端口。'
  }
  if (state === 'timeout') {
    return '连 ' + host + ':' + port + ' 超时了，多半是路由器/中继把这两台设备隔开了（AP 隔离），或者手机锁屏后熄了无线调试。'
  }
  return ''
}

function bad(message) {
  return { ok: false, error: message }
}

export function adbState() {
  load()
  return { ...state }
}

export async function adbStatus() {
  load()
  const available = await adbAvailable()
  const devices = available ? await adbDevices() : []
  const online = devices.filter((d) => d.status === 'device')
  return {
    ok: true,
    available,
    enabled: state.enabled === true,
    ip: state.ip,
    port: state.port,
    connectPort: state.connectPort,
    paired: state.paired === true,
    lastError: state.lastError,
    connectedAt: state.connectedAt,
    devices,
    connected: online.length > 0,
    online: online.map((d) => d.serial),
  }
}

export function setAdbEnabled(enabled, by) {
  load()
  state.enabled = enabled === true
  if (!state.enabled) state.lastError = ''
  save()
  return { ok: true, enabled: state.enabled, by: by || '', state: adbState() }
}

/** 从 `adb mdns services` 里找这台手机的连接端口（配对端口和连接端口通常不是同一个）。 */
async function findConnectEndpoint(ip) {
  const r = await run(['mdns', 'services'], 7000)
  if (!r.ok) return ''
  for (const line of r.stdout.split('\n')) {
    if (!line.includes('_adb-tls-connect._tcp')) continue
    const m = /\s([0-9a-fA-F:.\[\]]+):(\d+)\s*$/.exec(line.trim())
    if (!m) continue
    const addr = m[1].replace(/^\[|\]$/g, '')
    if (addr === ip) return `${addr}:${m[2]}`
  }
  return ''
}

/**
 * 配对 + 连接。三个参数就是用户在「无线调试」里能看到的东西：
 * 配对弹窗里的 IP 和端口、6 位配对码；连接端口优先用 mdns 结果，找不到就把配对端口再试一次。
 */
export async function adbPair(ip, port, code, connectPort) {
  load()
  const host = String(ip || '').trim().replace(/^\[|\]$/g, '')
  if (net.isIP(host) === 0) return bad('手机 IP 不对，写局域网地址，例如 192.168.1.23')
  const portNum = Number(port)
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return bad('端口要填 1–65535 的数字')
  const codeText = String(code || '').trim()
  if (!/^\d{6}$/.test(codeText)) return bad('配对码是 6 位数字')
  const connNum = connectPort === undefined || connectPort === null || String(connectPort).trim() === '' ? 0 : Number(connectPort)
  if (connNum !== 0 && (!Number.isInteger(connNum) || connNum < 1 || connNum > 65535)) return bad('连接端口要填 1–65535 的数字（不知道就留空）')
  if (!(await adbAvailable())) return bad('这台机器上没装 adb，装好再试')

  state.enabled = true
  state.ip = host
  state.port = portNum
  state.connectPort = connNum
  state.lastError = ''
  save()

  await run(['start-server'], 15000)

  // 1) 配对
  const pair = await run(['pair', `${host}:${portNum}`, codeText], 30000)
  const pairText = (pair.stdout + ' ' + pair.stderr).trim()
  // 已经配对过（手机记得这台电脑）时 adb 会报 already paired，这也算过了配对这一关
  const paired = /Successfully paired/i.test(pairText) || /already paired/i.test(pairText)
  if (!paired) {
    state.lastError = pairText.slice(0, 400) || '配对失败'
    save()
    return { ok: false, error: 'PairFailed', detail: state.lastError }
  }

  // 2) 连接端口：无线调试主页顶部的那个端口 —— 它和配对弹窗里的端口不是同一个，
  //    优先用用户填的，其次 mDNS 自动发现，最后才退回配对端口（部分老固件确实同端口）。
  const mdnsEndpoint = await findConnectEndpoint(host)
  const candidates = []
  if (connNum !== 0) candidates.push(`${host}:${connNum}`)
  if (mdnsEndpoint !== '') candidates.push(mdnsEndpoint)
  candidates.push(`${host}:${portNum}`)

  let lastText = ''
  for (const endpoint of candidates) {
    const conn = await run(['connect', endpoint], 20000)
    lastText = (conn.stdout + ' ' + conn.stderr).trim()
    let devices = await adbDevices()
    for (let i = 0; i < 2 && !devices.some((d) => d.status === 'device' && d.serial.startsWith(host)); i += 1) {
      await new Promise((r) => setTimeout(r, 1200))
      devices = await adbDevices()
    }
    const online = devices.find((d) => d.status === 'device' && d.serial.startsWith(host))
    if (online) {
      state.lastError = ''
      state.connectedAt = new Date().toISOString()
      if (connNum === 0) {
        // 自动连上的端口记下来，下次连接不用再填
        const portOfEndpoint = Number(endpoint.split(':').pop())
        if (Number.isInteger(portOfEndpoint)) state.connectPort = portOfEndpoint
      }
      save()
      return { ok: true, serial: online.serial, model: online.model, endpoint, devices }
    }
  }

  state.lastError = lastText.slice(0, 400) || '配对成功，但连不上'
  save()
  return {
    ok: false,
    error: 'ConnectFailed',
    detail: state.lastError,
    hint: '配对成功了，但连接端口不对：填「连接端口」那一格试试（无线调试主页顶部 «IP 地址和端口» 里的那个数字，跟配对弹窗里的端口不一样）',
  }
}


/**
 * 只做第一步：配对。配对成功后手机就记得这台机器了，之后任意端口都能直接 connect。
 * 单独拆出来是因为配对端口和连接端口是两个数、而且都会变，一次填完根本来不及。
 */
export async function adbPairOnly(ip, port, code) {
  load()
  const host = String(ip || '').trim().replace(/^\[|\]$/g, '')
  if (net.isIP(host) === 0) return bad('手机 IP 不对，写局域网地址，例如 192.168.1.23')
  const portNum = Number(port)
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return bad('配对端口要填 1–65535 的数字（在手机的配对弹窗里）')
  const codeText = String(code || '').trim()
  if (!/^\d{6}$/.test(codeText)) return bad('配对码是 6 位数字')
  if (!(await adbAvailable())) return bad('这台机器上没装 adb，装好再试')

  state.enabled = true
  state.ip = host
  state.port = portNum
  state.lastError = ''
  save()

  await run(['start-server'], 15000)
  const pair = await run(['pair', `${host}:${portNum}`, codeText], 30000)
  const pairText = (pair.stdout + ' ' + pair.stderr).trim()
  const paired = /Successfully paired/i.test(pairText) || /already paired/i.test(pairText)
  if (!paired) {
    state.paired = false
    state.lastError = pairText.slice(0, 400) || '配对失败'
    save()
    appendLog({ kind: 'pair-fail', ip: host, port: portNum, detail: state.lastError })
    return { ok: false, error: 'PairFailed', detail: state.lastError }
  }
  state.paired = true
  state.lastError = ''
  save()
  appendLog({ kind: 'pair-ok', ip: host, port: portNum })
  return { ok: true, paired: true, ip: host, port: portNum, detail: pairText.slice(0, 200) }
}

/** 断开这台手机（不影响别的设备）。 */
export async function adbDisconnect() {
  load()
  if (state.ip === '') return { ok: true, disconnected: false }
  const r = await run(['disconnect', state.ip], 10000)
  const after = await adbDevices()
  const still = after.find((d) => d.status === 'device' && d.serial.startsWith(state.ip))
  state.connectedAt = ''
  save()
  return {
    ok: true,
    disconnected: !still,
    output: (r.stdout + r.stderr).trim().slice(0, 200),
  }
}

/** 忘掉这台手机：断开会话 + 清掉配对记录（只保留开关状态）。一部机器只连一部手机，所以直接整体清。 */
export async function adbForget() {
  load()
  const oldIp = state.ip
  if (oldIp !== '') await run(['disconnect', oldIp], 10000)
  state.ip = ''
  state.port = 0
  state.connectPort = 0
  state.paired = false
  state.connectedAt = ''
  state.lastError = ''
  save()
  return { ok: true, forgot: oldIp !== '', ip: oldIp }
}

/** 已经配对过（或者只想重连）：直接连连接端口，不需要配对码。 */
export async function adbConnectOnly(ip, port) {
  load()
  const host = String(ip || '').trim().replace(/^\[|\]$/g, '')
  if (net.isIP(host) === 0) return bad('手机 IP 不对，写局域网地址，例如 192.168.1.23')
  const portNum = Number(port)
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return bad('连接端口要填 1–65535 的数字')
  if (!(await adbAvailable())) return bad('这台机器上没装 adb，装好再试')

  state.enabled = true
  state.ip = host
  state.connectPort = portNum
  save()

  await run(['start-server'], 15000)
  const reach = await probePort(host, portNum)
  appendLog({ kind: 'probe', ip: host, port: portNum, result: reach })
  if (reach !== 'open') {
    const hint = reachHint(host, portNum, reach)
    state.lastError = 'probe:' + reach
    appendLog({ kind: 'connect-fail', ip: host, port: portNum, reason: 'probe ' + reach })
    save()
    return { ok: false, error: 'ConnectFailed', detail: 'probe ' + reach, hint }
  }
  const conn = await run(['connect', `${host}:${portNum}`], 20000)
  const text = (conn.stdout + ' ' + conn.stderr).trim()
  let devices = await adbDevices()
  for (let i = 0; i < 2 && !devices.some((d) => d.status === 'device' && d.serial.startsWith(host)); i += 1) {
    await new Promise((r) => setTimeout(r, 1200))
    devices = await adbDevices()
  }
  const online = devices.find((d) => d.status === 'device' && d.serial.startsWith(host))
  if (!online) {
    state.lastError = text.slice(0, 400) || '连不上'
    save()
    appendLog({ kind: 'connect-fail', ip: host, port: portNum, reason: state.lastError })
    return { ok: false, error: 'ConnectFailed', detail: state.lastError, hint: '连不上这个端口：确认手机还开着「无线调试」，端口每次重开都会变，重新点「自动发现」或重填' }
  }
  state.lastError = ''
  state.connectedAt = new Date().toISOString()
  save()
  appendLog({ kind: 'connect-ok', ip: host, port: portNum, serial: online.serial, model: online.model })
  return { ok: true, serial: online.serial, model: online.model, devices }
}
