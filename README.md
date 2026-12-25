<p align="center">
  <img src="assets/logo.jpg" width="132" alt="大肥鱼">
</p>

<h1 align="center">dsh-plugin-reverse-proxy</h1>

<p align="center">简体中文 ｜ <a href="README.en.md">English</a> ｜ <a href="https://llifco.github.io/dsh-plugin-reverse-proxy/">官网</a></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="license"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-reverse-proxy"><img src="https://img.shields.io/npm/v/dsh-plugin-reverse-proxy?label=npm" alt="npm"></a>
  <a href="https://www.npmjs.com/package/dsh-plugin-reverse-proxy"><img src="https://img.shields.io/npm/dm/dsh-plugin-reverse-proxy?label=downloads" alt="downloads"></a>
  <a href="https://github.com/llifco/dsh-plugin-reverse-proxy/releases/latest"><img src="https://img.shields.io/github/v/release/llifco/dsh-plugin-reverse-proxy?label=release" alt="release"></a>
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen.svg" alt="dependencies">
  <img src="https://img.shields.io/badge/build-none-brightgreen.svg" alt="build">
  <a href="docs/quickstart.md#适用范围"><img src="https://img.shields.io/badge/dsh-0.3.0--rc.4-blueviolet.svg" alt="dsh"></a>
  <a href="https://github.com/llifco/dsh-plugin-reverse-proxy/actions"><img src="https://img.shields.io/github/actions/workflow/status/llifco/dsh-plugin-reverse-proxy/publish.yml?label=publish" alt="publish"></a>
  <a href="https://github.com/llifco/dsh-plugin-reverse-proxy/stargazers"><img src="https://img.shields.io/github/stars/llifco/dsh-plugin-reverse-proxy" alt="stars"></a>
  <a href="#%E4%BA%A4%E6%B5%81%E7%BE%A4"><img src="https://img.shields.io/badge/QQ%E7%BE%A4-1065464637-12B7F5.svg" alt="QQ 群"></a>
</p>

> **⚠️ 停更说明**
>
> 开发者的服务器出现故障，这个项目暂时停止更新。已经发布的 1.5.1 仍可继续使用；
> 如果将来有机会，开发者还会回来继续更新。
>
> 后会有期。

> 一条命令装上，局域网里的手机、平板、另一台电脑就能直接打开你的 DSH 网页界面，
> **而且不用再从启动日志里抄那串随机 token**。
> 出门在外想用？打开「公网访问」设个密钥，地址变成 `http://公网IP:8080/你的密钥`——不知道密钥的人只会看到 404。

```bash
dsh plugin --profile web add dsh-plugin-reverse-proxy   # 推荐：npm 包，免构建
```

装完打开 **设置 → 局域网访问**：默认只监听本机，点开关 → 确认 → 手机就能进。
（也可以 `github:llifco/dsh-plugin-reverse-proxy` 从源码装，见 [快速开始](docs/quickstart.md)。）

- **适用范围**：只给 **Web UI 版**用 —— 浏览器打开 `http://<局域网IP>:8080`（需先开「局域网访问」）；**桌面版 / 客户端版不用装**，本机直连 `127.0.0.1:3080` 即可。需要 DSH **0.3.0-rc.4+**（1.5.0 起不再支持 0.2.x）。详见 [快速开始 → 适用范围](docs/quickstart.md#适用范围)。
- **插件市场**：在 DSH 插件市场里搜 `reverse-proxy` 也能装。商场扫描器会标一条「会在运行时执行拼出来的代码」——就是 4 处 `eval` / `new Function`（兼容档位探测 + 官方 schemastery 打包产物），插件不下载代码、也不远程加载；详见 [常见问题](docs/faq.md#关于商场扫描器标的会在运行时执行拼出来的代码)。

<p align="center">
  <img src="assets/settings-panel.jpg" width="820" alt="设置 · 局域网访问（总开关 / 作者与赞助 / HTTPS（自签证书） / IPv6 监听 / 连接手机 ADB（实验性））">
</p>

---

## 📖 文档导航

| 想找什么 | 点这里 |
|---|---|
| 🚀 **快速开始** | [怎么安装、装完怎么用、适用范围、卸载回退](docs/quickstart.md) |
| 🎛️ **功能介绍** | [11 项能力一览：反向代理、局域网/公网访问、HTTPS、IPv6、端口转发、黑白名单、ADB、防扫描……](docs/features.md) |
| ⌨️ **命令使用** | [`/lan` 斜杠命令、`reproxy-lan`、`reproxy-menu` 全对照](docs/commands.md) |
| ⚙️ **配置** | [`cordis.patch.yml` 配置项、状态文件、目录结构](docs/config.md) |
| ❓ **常见问题 / 说明** | [打不开怎么办、公网注意事项、商场扫描标记](docs/faq.md) |

English docs: [Quick start](docs/en/quickstart.md) · [Features](docs/en/features.md) · [Commands](docs/en/commands.md) · [Configuration](docs/en/config.md) · [FAQ](docs/en/faq.md)

---

## 反馈

- 问题反馈 / 功能建议 / 装不上的报错：**QQ 3538638569**（3538638569@qq.com）
- 反馈时带上 `dsh --version`、`dsh plugin --profile web list` 和你看到的日志，能快很多。

## 许可

MIT（`vendor/skip/` 内代码来自 @iasiv5/dsh-skip-browser-auth，同样 MIT）

---

## 交流群

问题、想法、踩坑都欢迎来聊：**QQ 群 1065464637**。

提 bug 的话，直接开 [Issue](https://github.com/llifco/dsh-plugin-reverse-proxy/issues/new/choose) 更好查——模板里会问 DSH 版本、开关状态和日志，比来回猜快得多。
