# 快速开始

[← 返回首页](../README.md) ｜ [快速开始](quickstart.md) ｜ [功能介绍](features.md) ｜ [命令使用](commands.md) ｜ [常见问题](faq.md)

> 装好之后，默认只有本机能打开 `http://127.0.0.1:8080`；想让手机 / 局域网进来，再开「局域网访问」开关。

## 安装

**从 npm 装（最简单，已收录 awesome-dsh-plugin）**

```bash
dsh plugin --profile web add dsh-plugin-reverse-proxy
```

或在插件市场里搜 `reverse-proxy`，点「安装」。

**从源码装**

```bash
git clone https://github.com/llifco/dsh-plugin-reverse-proxy.git
cd dsh-plugin-reverse-proxy
dsh plugin --profile web add .
```

或者用 Release / npm 上的 tarball（文件名带当前版本号）：

```bash
dsh plugin --profile web add ./dsh-plugin-reverse-proxy-1.4.0.tgz
# 或 npm 包：https://registry.npmjs.org/dsh-plugin-reverse-proxy/-/dsh-plugin-reverse-proxy-1.4.0.tgz
```

装完重启一次宿主：

```bash
systemctl restart dsh
```

**默认只监听 `127.0.0.1:8080`**，所以装完先在本机打开 `http://127.0.0.1:8080` 确认能用。
要让手机 / 平板 / 别的电脑进来，先开「局域网访问」开关（见上一节三种入口），
再打开 `http://<这台机器的局域网IP>:8080`，无需 token。

第一次开启建议用终端，确认提示看得清清楚楚：

```bash
reproxy-lan enable    # 读完提示，输入 yes
```

## 装完之后

- 默认只监听 `127.0.0.1:8080`，先在本机打开 `http://127.0.0.1:8080` 确认能用；
- 让手机 / 平板 / 别的电脑进来：设置 → 局域网访问 → 点开关（或 `/lan yes` / `reproxy-lan enable`）；
- 打开 `http://<这台机器的局域网IP>:8080`，不需要 token；
- 每个开关和功能的详细说明见 [功能介绍](features.md)，命令表见 [命令使用](commands.md)。

## 适用范围

| 场景 | 能不能用 |
|---|---|
| **Web UI 版**（浏览器打开 `http://<局域网IP>:8080`，端口可改，需先开启局域网访问） | ✅ 就是给它用的 |
| **桌面版 / 客户端版** | ❌ 用不上，也不建议用 |

**宿主要求**：DeepSeek Harness **0.2.2-rc.3 及以上**（`package.json` 里写的是 `engines.dsh: >=0.2.2-rc.3`）。

> ⚠️ **1.0.0 起取消了对旧版 DSH 的适配**：`legacy-web` / `carrier-neutral` / `carrier-neutral-017` 三个旧 adapter 已删除，`client.js` 里约 1.3 万行旧客户端工厂也一起清掉了，插件现在只认当前这一代连接协议。
> 如果你还在用更早的 DSH，请先升级 DSH 再装这个插件（老版本插件仍可从 npm 装 `0.13.0` 或更早）。

桌面版本来就在本机跑，直连 `127.0.0.1:3080` 即可，不需要反代，也不需要跳过认证。

## 卸载 / 回退到 nginx

```bash
dsh plugin --profile web remove dsh-plugin-reverse-proxy
systemctl restart dsh
```

退回 nginx 反代：

```bash
ln -sf /etc/nginx/sites-available/dsh /etc/nginx/sites-enabled/dsh
nginx -t && systemctl reload nginx
```
