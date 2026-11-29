/**
 * 自己发 mDNS 查询找安卓的无线调试服务（adb 自带的 mdns 在这台机器上是空的，
 * `adb mdns check` 连版本都打不出来，所以不指望它）。
 *
 * 安卓会广播两条服务：
 *   _adb-tls-pairing._tcp   → 配对用（配对弹窗打开时才有），带配对端口
 *   _adb-tls-connect._tcp   → 连接用，带真正的连接端口
 * 服务实例名形如 adb-XXXXXX，SRV 记录里给端口和目标主机名，A/AAAA 记录里给 IP。
 */
import dgram from 'node:dgram'
import os from 'node:os'

const MDNS_ADDR = '224.0.0.251'
const MDNS_PORT = 5353
const SERVICES = {
  pairing: '_adb-tls-pairing._tcp.local',
  connect: '_adb-tls-connect._tcp.local',
}

function encodeName(name) {
  const out = []
  for (const label of name.split('.')) {
    if (label === '') continue
    const bytes = Buffer.from(label, 'utf8')
    out.push(Buffer.from([bytes.length]), bytes)
  }
  out.push(Buffer.from([0]))
  return Buffer.concat(out)
}

/** 组一个 mDNS 查询包：ID 0 + 若干 PTR 问题。 */
function buildQuery(names) {
  const header = Buffer.alloc(12)
  header.writeUInt16BE(0, 0) // 事务 ID 0
  header.writeUInt16BE(0, 2) // flags
  header.writeUInt16BE(names.length, 4) // QDCOUNT
  const parts = [header]
  for (const name of names) {
    parts.push(encodeName(name))
    const tail = Buffer.alloc(4)
    tail.writeUInt16BE(12, 0) // PTR
    tail.writeUInt16BE(0x8001, 2) // IN + QU（请求单播应答）
    parts.push(tail)
  }
  return Buffer.concat(parts)
}

/** 读一个（可能带压缩指针的）域名。返回 [名字, 新偏移]。 */
function readName(buf, offset) {
  const labels = []
  let pos = offset
  let jumped = false
  let next = offset
  for (let guard = 0; guard < 64; guard += 1) {
    if (pos >= buf.length) break
    const len = buf[pos]
    if (len === 0) {
      if (!jumped) next = pos + 1
      break
    }
    if ((len & 0xc0) === 0xc0) {
      const pointer = ((len & 0x3f) << 8) | buf[pos + 1]
      if (!jumped) next = pos + 2
      jumped = true
      pos = pointer
      continue
    }
    labels.push(buf.slice(pos + 1, pos + 1 + len).toString('utf8'))
    pos += 1 + len
  }
  if (!jumped) next = Math.min(Math.max(next, pos + 1), buf.length)
  return [labels.join('.'), next]
}

function parsePacket(buf) {
  const out = { ptr: [], srv: [], a: [], aaaa: [] }
  if (buf.length < 12) return out
  const qd = buf.readUInt16BE(4)
  const an = buf.readUInt16BE(6)
  const ns = buf.readUInt16BE(8)
  const ar = buf.readUInt16BE(10)
  let offset = 12
  for (let i = 0; i < qd; i += 1) {
    const [, after] = readName(buf, offset)
    offset = after + 4
  }
  const total = an + ns + ar
  for (let i = 0; i < total; i += 1) {
    if (offset + 10 > buf.length) break
    const [name, afterName] = readName(buf, offset)
    offset = afterName
    if (offset + 10 > buf.length) break
    const type = buf.readUInt16BE(offset)
    const rdlen = buf.readUInt16BE(offset + 8)
    const rdataStart = offset + 10
    const rdataEnd = rdataStart + rdlen
    if (rdataEnd > buf.length) break
    if (type === 12) {
      const [target] = readName(buf, rdataStart)
      out.ptr.push({ name, target })
    } else if (type === 33) {
      const port = buf.readUInt16BE(rdataStart + 4)
      const [target] = readName(buf, rdataStart + 6)
      out.srv.push({ name, port, target })
    } else if (type === 1 && rdlen === 4) {
      const ip = [buf[rdataStart], buf[rdataStart + 1], buf[rdataStart + 2], buf[rdataStart + 3]].join('.')
      out.a.push({ name, ip })
    } else if (type === 28 && rdlen === 16) {
      const groups = []
      for (let k = 0; k < 16; k += 2) groups.push(buf.readUInt16BE(rdataStart + k).toString(16))
      out.aaaa.push({ name, ip: groups.join(':') })
    }
    offset = rdataEnd
  }
  return out
}

function localIndexes() {
  const out = new Set()
  const ifaces = os.networkInterfaces()
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      out.add(info.address)
    }
  }
  return out
}

/**
 * 查一次 mDNS（收 2.5 秒），返回 { pairing: [{ip, port, name}], connect: [...] }。
 * 同名同端口去重；IPv6 目标优先用 IPv4 地址（这台机器走 IPv4 更稳）。
 */
function discoverOnce(timeout, targets = []) {
  return new Promise((resolve) => {
    const records = []
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    let done = false
    const finish = () => {
      if (done) return
      done = true
      try { socket.close() } catch { /* ignore */ }
      resolve(summarize(records))
    }
    socket.on('error', () => finish())
    socket.on('message', (msg) => {
      records.push(parsePacket(msg))
    })
    // mDNS 的应答是组播回 5353 的，所以必须自己也占着 5353 才能收到；
    // 占不上（别的 mdns 服务在用）就退回临时端口，至少还能收到单播应答。
    const listen = (port) => {
      socket.bind({ port, address: '0.0.0.0', exclusive: false }, () => {
        try {
          socket.setBroadcast(true)
          socket.setMulticastLoopback(true)
          try { socket.addMembership(MDNS_ADDR) } catch { /* 组播加不上也继续 */ }
          const query = buildQuery(Object.values(SERVICES))
          for (let i = 0; i < 3; i += 1) {
            socket.send(query, MDNS_PORT, MDNS_ADDR, () => { /* 发不出去就算了 */ })
          }
          // 组播要是被路由器挡了，就单独问一遍已知的几台手机（单播查询，mDNS 也认）
          for (const target of targets) {
            if (!target) continue
            socket.send(query, MDNS_PORT, target, () => { /* 对端没开就收不到 */ })
          }
        } catch {
          finish()
        }
        setTimeout(finish, timeout)
      })
    }
    socket.once('error', () => { if (!done) { try { socket.close() } catch {} ; listen(0) } })
    listen(MDNS_PORT)
  })
}

function summarize(records) {
  const ptrs = []
  const srvs = []
  const addrs = new Map()
  for (const r of records) {
    ptrs.push(...r.ptr)
    srvs.push(...r.srv)
    for (const a of r.a) addrs.set(a.name.toLowerCase(), a.ip)
    for (const a of r.aaaa) if (!addrs.has(a.name.toLowerCase())) addrs.set(a.name.toLowerCase(), a.ip)
  }
  const mine = localIndexes()
  const pick = (serviceName, kind) => {
    const hits = []
    for (const p of ptrs) {
      if (p.name.toLowerCase() !== serviceName) continue
      const target = p.target.toLowerCase()
      const srv = srvs.find((s) => s.name.toLowerCase() === target)
      if (!srv) continue
      const ip = addrs.get(srv.target.toLowerCase()) || ''
      if (ip === '' || mine.has(ip)) continue
      hits.push({ name: p.target, host: srv.target, ip, port: srv.port, kind })
    }
    const seen = new Set()
    return hits.filter((h) => {
      const key = `${h.ip}:${h.port}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const pairing = pick(SERVICES.pairing, 'pairing')
  const connect = pick(SERVICES.connect, 'connect')
  return { pairing, connect }
}

/**
 * 发几次 mDNS 查询再合并（安卓要一两秒才回应，问一次经常是空的）。
 * 按 IP 聚合成一台设备：{ ip, name, host, pairingPort, connectPort }，多台手机时前端让用户挑。
 */
export async function discoverAdb({ attempts = 3, interval = 900, timeout = 1200, targets = [] } = {}) {
  const pairing = []
  const connect = []
  const seen = new Set()
  for (let i = 0; i < attempts; i += 1) {
    const one = await discoverOnce(timeout, targets)
    for (const item of one.pairing) {
      const key = `p:${item.ip}:${item.port}`
      if (seen.has(key)) continue
      seen.add(key)
      pairing.push(item)
    }
    for (const item of one.connect) {
      const key = `c:${item.ip}:${item.port}`
      if (seen.has(key)) continue
      seen.add(key)
      connect.push(item)
    }
    if (pairing.length > 0 && connect.length > 0) break
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, interval))
  }

  const map = new Map()
  const touch = (ip) => {
    if (!map.has(ip)) map.set(ip, { ip, name: '', host: '', pairingPort: 0, connectPort: 0 })
    return map.get(ip)
  }
  for (const p of pairing) {
    const row = touch(p.ip)
    row.pairingPort = p.port
    row.name = row.name || p.name || ''
    row.host = row.host || p.host || ''
  }
  for (const c of connect) {
    const row = touch(c.ip)
    row.connectPort = c.port
    row.name = row.name || c.name || ''
    row.host = row.host || c.host || ''
  }
  const devices = [...map.values()].sort((a, b) => (b.pairingPort ? 1 : 0) - (a.pairingPort ? 1 : 0))
  return { ok: true, devices, pairing, connect, count: devices.length }
}
