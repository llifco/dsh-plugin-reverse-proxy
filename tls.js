/**
 * HTTPS 自签证书（1.2.0）：
 *   - 证书落在 `<DSH_HOME>/plugin-reverse-proxy/tls/{cert,key}.pem`
 *   - 生成动作交给随插件附带的 `bin/gen-cert.sh`（调用 openssl，825 天，带当前网卡 IP 的 SAN）
 *   - 这里只负责：查证书在不在、读证书信息、读出来给 https.createServer 用、拼 SAN 列表
 *
 * 证书生成失败/被删掉时宿主不能崩：`loadCredentials()` 返回 null，调用方退回 HTTP。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import net from 'node:net'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const DSH_HOME = (() => {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv
  return path.join(os.homedir(), '.dsh')
})()

export const TLS_DIR = path.join(DSH_HOME, 'plugin-reverse-proxy', 'tls')
export const CERT_FILE = path.join(TLS_DIR, 'cert.pem')
export const KEY_FILE = path.join(TLS_DIR, 'key.pem')

const PLUGIN_DIR = path.dirname(fileURLToPath(import.meta.url))
export const GEN_SCRIPT = path.join(PLUGIN_DIR, 'bin', 'gen-cert.sh')

/** 证书与私钥都还在吗？（不看内容是否有效，读内容交给 readCertInfo / loadCredentials） */
export const hasCert = () => {
  try {
    fs.accessSync(CERT_FILE, fs.constants.R_OK)
    fs.accessSync(KEY_FILE, fs.constants.R_OK)
    return true
  } catch {
    return false
  }
}

/**
 * 读证书摘要给设置页看；没有/坏了返回 null。
 * 字段：subject, validFrom, validTo, daysLeft, fingerprint256, subjectAltName
 */
export const readCertInfo = () => {
  if (!hasCert()) return null
  try {
    const pem = fs.readFileSync(CERT_FILE, 'utf8')
    const cert = new crypto.X509Certificate(pem)
    const notAfter = cert.validTo ? new Date(cert.validTo).getTime() : 0
    const daysLeft = Number.isFinite(notAfter) && notAfter > 0
      ? Math.floor((notAfter - Date.now()) / 86400000)
      : null
    return {
      certFile: CERT_FILE,
      keyFile: KEY_FILE,
      subject: String(cert.subject || '').replace(/\n/g, ' '),
      validFrom: cert.validFrom || '',
      validTo: cert.validTo || '',
      daysLeft,
      fingerprint256: cert.fingerprint256 || '',
      subjectAltName: cert.subjectAltName || '',
    }
  } catch {
    return null
  }
}

/** 给 https.createServer 用的凭据；任何问题都返回 null（调用方回退 HTTP，不拖垮宿主）。 */
export const loadCredentials = () => {
  if (!hasCert()) return null
  try {
    return {
      cert: fs.readFileSync(CERT_FILE),
      key: fs.readFileSync(KEY_FILE),
    }
  } catch {
    return null
  }
}

/**
 * 拼 SAN 列表：localhost + 主机名 + 回环 + 所有网卡地址（含 extraAddrs，如插件探测到的内网/公网地址）。
 * 格式是 openssl subjectAltName 的写法：DNS:xxx,IP:1.2.3.4,IP:::1
 */
export const buildSanList = (extraAddrs = []) => {
  const dns = new Set(['localhost'])
  const ips = new Set(['127.0.0.1', '::1'])
  try {
    const host = os.hostname()
    if (host && /^[A-Za-z0-9.-]+$/.test(host)) dns.add(host)
  } catch { /* 拿不到主机名就算了 */ }
  // 插件探测到的内网/公网地址排在前面：网卡里可能有一堆 docker/虚拟网桥，别把它们挤掉
  for (const addr of extraAddrs) {
    if (typeof addr !== 'string') continue
    const clean = addr.trim()
    if (clean === '' || net.isIP(clean) === 0) continue
    ips.add(clean)
  }
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const item of list || []) {
        if (!item || typeof item.address !== 'string') continue
        if (net.isIP(item.address) === 0) continue
        ips.add(item.address)
      }
    }
  } catch { /* 拿不到网卡就算了 */ }
  const parts = []
  for (const d of dns) parts.push('DNS:' + d)
  for (const ip of ips) parts.push('IP:' + ip)
  // 太长会超过 openssl 接受的命令长度，截前 24 个（回环+本机网卡通常都在前面）
  return parts.slice(0, 24).join(',')
}

/**
 * 生成一份新的自签证书（覆盖旧的），返回 readCertInfo() 的结果。
 * 成功返回对象；失败抛错（错误文案直接给用户看）。
 */
export const generateCert = (extraAddrs = []) => {
  fs.mkdirSync(TLS_DIR, { recursive: true })
  try {
    execFileSync('bash', [GEN_SCRIPT], {
      env: { ...process.env, TLS_SANS: buildSanList(extraAddrs) },
      timeout: 60000,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    })
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim() : ''
    const stdout = error && error.stdout ? String(error.stdout).trim() : ''
    throw new Error('生成自签证书失败：' + (stderr || stdout || (error && error.message) || '未知错误'))
  }
  const info = readCertInfo()
  if (!info) throw new Error('证书生成后读不出来（openssl 输出异常）')
  return info
}

/** 删除自签证书和私钥（有哪个删哪个）；返回删之前证书是否还在。 */
export const deleteCert = () => {
  const existed = hasCert()
  for (const file of [CERT_FILE, KEY_FILE]) {
    try { fs.rmSync(file, { force: true }) } catch { /* 删不掉就交给调用方后面检查 */ }
  }
  return existed
}
