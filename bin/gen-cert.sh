#!/usr/bin/env bash
# 生成自签 TLS 证书（HTTPS 用）。
#
# 由插件设置页的「生成自签证书」按钮调用（index.js → tls.js → 本脚本），
# 也可以在 SSH 里手动执行：bash bin/gen-cert.sh
#
# 产物：<DSH_HOME>/plugin-reverse-proxy/tls/cert.pem 和 key.pem（有效期 825 天）。
# SAN 列表由调用方通过环境变量 TLS_SANS 传入（插件会把当前网卡 IP 一并带上）。
set -euo pipefail

DSH_HOME_DIR="${DSH_HOME:-$HOME/.dsh}"
TLS_DIR="$DSH_HOME_DIR/plugin-reverse-proxy/tls"
CERT="$TLS_DIR/cert.pem"
KEY="$TLS_DIR/key.pem"
DAYS=825
CN="dsh-reverse-proxy"

# 没传 SAN 时自己拼一份最小的：本机 + 回环
SAN="${TLS_SANS:-DNS:localhost,IP:127.0.0.1,IP:::1}"

command -v openssl >/dev/null 2>&1 || {
  echo "没找到 openssl：先装上 openssl（或 OpenSSL 3）再生成证书" >&2
  exit 1
}

mkdir -p "$TLS_DIR"
tmpkey="$TLS_DIR/key.pem.tmp"
tmpcert="$TLS_DIR/cert.pem.tmp"
rm -f "$tmpkey" "$tmpcert"

# 失败时清掉临时文件，别留下半截产物骗人
cleanup() { rm -f "$tmpkey" "$tmpcert"; }
trap cleanup EXIT

if ! openssl req -x509 -newkey rsa:2048 -sha256 -days "$DAYS" -nodes \
  -keyout "$tmpkey" -out "$tmpcert" \
  -subj "/CN=$CN" \
  -addext "subjectAltName=$SAN" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign" \
  -addext "extendedKeyUsage=serverAuth" >/dev/null 2>&1; then
  echo "openssl 生成自签证书失败（SAN=$SAN）" >&2
  exit 1
fi

chmod 600 "$tmpkey" 2>/dev/null || true
chmod 644 "$tmpcert" 2>/dev/null || true
mv -f "$tmpkey" "$KEY"
mv -f "$tmpcert" "$CERT"
trap - EXIT

echo "自签证书已生成：$CERT（$DAYS 天）"
