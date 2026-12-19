# 配置

[← 返回首页](../README.md) ｜ [快速开始](quickstart.md) ｜ [功能介绍](features.md) ｜ [命令使用](commands.md) ｜ [常见问题](faq.md)

> 这一页列出 `cordis.patch.yml` 里能改的配置项、状态文件的位置和字段，以及仓库目录结构。大部分开关（局域网、端口、公网、密钥、黑名单、HTTPS、IPv6）不写在这里，而是存在 `lan-access.json` 状态文件里，推荐用设置页或命令改。

## 配置

反向代理（`cordis.patch.yml` 里 `dsh-plugin-reverse-proxy` 行）：

| 配置项 | 默认值 | 对应原 nginx |
|---|---|---|
| `listenHost` | 由「局域网访问」开关决定（默认 `127.0.0.1`） | `listen 127.0.0.1:8080` |
| `listenPort` | 由设置页「监听端口」决定（默认 `8080`，存状态文件） | 不需要写配置 |
| `listenIpv6` | `false` | `listen [::]:8080` |
| `upstreamHost` / `upstreamPort` | `127.0.0.1` / `3080` | `proxy_pass` |
| `upstreamHostHeader` | `127.0.0.1:3080` | `proxy_set_header Host` |
| `upstreamOrigin` | `http://127.0.0.1:3080` | `proxy_set_header Origin` |
| `maxBodyBytes` | `209715200` | `client_max_body_size 200m` |
| `retryMs` | `5000` | —（端口冲突重试间隔） |

开关类设置（`lanAccess` / `port` / `publicAccess` / `accessKey` / `blacklistEnabled` / `blockedIps`）
不写进 `cordis.patch.yml`，而是存在状态文件 `$DSH_HOME/plugin-reverse-proxy/lan-access.json`
（默认 `~/.dsh/plugin-reverse-proxy/lan-access.json`，权限 600）。改这个文件也会被插件立刻读到，
但更推荐用设置页、`/lan` 命令或 `reproxy-lan` 脚本改 —— 它们会顺手校验并广播。

免 Token 登录（`dsh-plugin-reverse-proxy-trusted-connection*` 行）的 `trustedHosts`
由 DSH 的 Web 运行时配置自动注入，一般不用手改。

## 目录结构

```
dsh-plugin-reverse-proxy/
├── index.js                  # 入口：按 cordis 行 id 分发（反代 / 免登录）
├── lan-access.js             # 局域网访问开关：状态读写 + 监听重建
├── cordis.patch.yml          # 官方插件 patch：版本门控 + 插入两条能力行
├── assets/logo.jpg           # 仓库头像
├── vendor/skip/              # 免 Token 登录实现（MIT，来自 dsh-skip-browser-auth）
│   ├── host.js  gate.js  compatibility.js
│   ├── trust-fence.js  trusted-auth.js  bridge.js
│   ├── connection-runtime.js
│   ├── adapters/             # carrier-neutral / -017 / -021
│   └── client.js             # 浏览器端 bundle（已注入）
├── dist/*.tgz                # 打包产物（离线安装用）
├── CHANGELOG.md
├── README.md / README.en.md
└── LICENSE
```
