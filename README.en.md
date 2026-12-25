<p align="center">
  <img src="assets/logo.jpg" width="132" alt="Da Fei Yu">
</p>

<h1 align="center">dsh-plugin-reverse-proxy</h1>

<p align="center"><a href="README.md">简体中文</a> ｜ English ｜ <a href="https://llifco.github.io/dsh-plugin-reverse-proxy/en/">Website</a></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-reverse-proxy"><img src="https://img.shields.io/npm/v/dsh-plugin-reverse-proxy?label=npm" alt="npm"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-reverse-proxy"><img src="https://img.shields.io/npm/dm/dsh-plugin-reverse-proxy?label=downloads" alt="downloads"></a>
  <a href="https://github.com/llifco/dsh-plugin-reverse-proxy/releases/latest"><img src="https://img.shields.io/github/v/release/llifco/dsh-plugin-reverse-proxy?label=release" alt="release"></a>
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen.svg" alt="dependencies">
  <img src="https://img.shields.io/badge/build-none-brightgreen.svg" alt="build">
  <a href="docs/en/quickstart.md#scope"><img src="https://img.shields.io/badge/dsh-0.3.0--rc.4-blueviolet.svg" alt="dsh"></a>
  <a href="https://github.com/llifco/dsh-plugin-reverse-proxy/actions"><img src="https://img.shields.io/github/actions/workflow/status/llifco/dsh-plugin-reverse-proxy/publish.yml?label=publish" alt="publish"></a>
  <a href="https://github.com/llifco/dsh-plugin-reverse-proxy/stargazers"><img src="https://img.shields.io/github/stars/llifco/dsh-plugin-reverse-proxy" alt="stars"></a>
  <a href="#community"><img src="https://img.shields.io/badge/QQ%20group-1065464637-12B7F5.svg" alt="QQ group"></a>
</p>

> **⚠️ Project status: updates paused**
>
> The developer's server is down, so this project is temporarily not receiving updates.
> Version 1.5.1 remains available; if circumstances allow, the developer hopes to return
> and continue updating it.
>
> See you around.

> One command and any device on your LAN — phone, tablet, another laptop — can open your DSH web UI,
> **without copying the random token out of the startup log**.
```bash
dsh plugin --profile web add dsh-plugin-reverse-proxy   # recommended: npm package, no build
```

Then open **Settings → LAN access**: it listens on loopback only by default, flip the switch,
confirm — your phone can connect.
(You can also install from source: `github:llifco/dsh-plugin-reverse-proxy`, see [Quick start](docs/en/quickstart.md).)

- **Scope**: built for the **Web UI edition** — open `http://<LAN-IP>:8080` in a browser (turn on LAN access first); **desktop / client editions don't need it**, they run locally and connect to `127.0.0.1:3080` directly. Requires DSH **0.3.0-rc.4+** (0.2.x is no longer supported since 1.5.0). Details: [Quick start → Scope](docs/en/quickstart.md#scope).
- **Plugin marketplace**: search `reverse-proxy` in the DSH plugin marketplace to install. The store scanner marks "executes assembled code at runtime" — just four `eval` / `new Function` sites (compat probe + vendored schemastery bundle); the plugin never downloads or remote-loads code. See [FAQ](docs/en/faq.md#why-the-marketplace-marks-executes-assembled-code-at-runtime).

<p align="center">
  <img src="assets/settings-panel.jpg" width="820" alt="Settings · LAN access (main switch / author + sponsor / HTTPS (self-signed certificate) / IPv6 / phone over ADB (experimental))">
</p>

---

## 📖 Documentation

| What you need | Open |
|---|---|
| 🚀 **Quick start** | [Install, first run, scope, uninstall / rollback](docs/en/quickstart.md) |
| 🎛️ **Features** | [All 11 capabilities: reverse proxy, LAN/public access, HTTPS, IPv6, port forwarding, blacklist, ADB, scan guard…](docs/en/features.md) |
| ⌨️ **Commands** | [`/lan` slash commands, `reproxy-lan`, `reproxy-menu` reference](docs/en/commands.md) |
| ⚙️ **Configuration** | [`cordis.patch.yml` options, state file, layout](docs/en/config.md) |
| ❓ **FAQ / notes** | [Troubleshooting, public-access notes, marketplace scan flag](docs/en/faq.md) |

中文文档：[快速开始](docs/quickstart.md) · [功能介绍](docs/features.md) · [命令使用](docs/commands.md) · [配置](docs/config.md) · [常见问题](docs/faq.md)

---

## Feedback

- Bugs / feature requests: **QQ 3538638569** (3538638569@qq.com)
- Include `dsh --version`, `dsh plugin --profile web list` and the relevant log lines.

## License

MIT (`vendor/skip/` code comes from @iasiv5/dsh-skip-browser-auth, also MIT).

---

## Community

Questions, ideas and war stories: **QQ group 1065464637**.

For bugs, please open an [Issue](https://github.com/llifco/dsh-plugin-reverse-proxy/issues/new/choose) — the template asks for your DSH version, switch state and logs, which is far faster than guessing.
