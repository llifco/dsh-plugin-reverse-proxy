# 命令使用

[← 返回首页](../README.md) ｜ [快速开始](quickstart.md) ｜ [功能介绍](features.md) ｜ [命令使用](commands.md) ｜ [常见问题](faq.md)

一份状态文件，四个入口：设置页、对话里的 `/lan` 斜杠命令、SSH 里的 `reproxy-lan`、交互菜单 `reproxy-menu`。改哪个都同步。

## 三个入口（改的是同一份状态）

**① 设置页**

设置 → 局域网访问 → 点开关 → 弹「对局域网开放访问？」→ 点「确定」才生效。
左侧会同时显示「已开启 / 已关闭」，下面带状态与上次修改时间。

## 改端口（默认 8080）

同一页第二张卡片就是「监听端口」：输入框填数字 → 点 **保存** → 立刻重建监听，
**不用重启 dsh**，重启后也会保留。规则：1024–65535，不能占 3080（那是 DSH 自己的端口），
不在这个区间或已被占用会直接报错、不改动现状（被占用会返回 409）。

三个入口都能改端口：

```
/lan port          看当前端口
/lan port 9000     改端口
reproxy-lan port 9000    (SSH 里)
```

## ② 对话输入框里的斜杠命令

```
/lan            看当前状态
/lan status     同上
/lan yes        开启（打 yes 即确认）
/lan no         关闭
```

## ③ 终端命令（SSH 上机器）

```bash
reproxy-lan status            # 看状态（局域网 / IPv6 / 公网 / 黑名单）
reproxy-lan enable            # 先打安全提示，输入 yes 才真正开启
reproxy-lan disable           # 直接关闭
reproxy-lan port 9000         # 改监听端口（1024–65535，不能占 3080）
reproxy-lan ipv6 on           # 额外绑一条 [::]:<端口>，同样要输入 yes
reproxy-lan https on          # 打开 HTTPS 访问（需要先生成证书）
reproxy-lan cert              # 生成自签证书（openssl，825 天，带本机网卡 IP 的 SAN）
reproxy-lan public on         # 一键开公网：提示 → yes → 自动生成 12 位随机密钥 → 打印访问地址
reproxy-lan public off        # 只关公网开关（密钥保留、局域网不动）
reproxy-lan key abc12345      # 换访问密钥（不会自动开公网）
reproxy-lan addresses         # 列出当前所有可访问地址（内网/公网 IPv4+IPv6，公网带密钥）
reproxy-lan reset             # 恢复默认（局域网关、端口 8080、公网关、密钥与黑名单清空）
reproxy-lan --help
```

## 不想记命令？敲 `reproxy-menu`（交互菜单）

```bash
reproxy-menu          # 进菜单：输编号回车切换，0 退出
reproxy-menu status   # 只打印当前状态，不进菜单
```

进去后第一行永远是安全提示，底下每项都写清「会改什么、影响谁」；菜单文字跟着状态走
（现在开着就显示「关闭黑名单」，关着就显示「开启黑名单」）。关局域网、开白名单、开公网、
开 IPv6、改端口、恢复默认这些会动到别人连接的操作，都要打 `yes` 才执行；
其余项改完立刻生效——和设置页、`/lan` 斜杠命令、`reproxy-lan` 写的是同一份状态文件。
别名 `reproxy`（少敲几个字）。

![reproxy-menu 交互菜单](../assets/lan-access-menu.jpg)

## 命令一览（斜杠命令与终端一一对应）

| 想干什么 | 对话里发 | SSH 里敲 |
|---|---|---|
| 看状态 | `/lan status` | `reproxy-lan status` |
| 开 / 关局域网访问 | `/lan yes` / `/lan no` | `reproxy-lan enable` / `disable` |
| 改端口 | `/lan port 9000` | `reproxy-lan port 9000` |
| 开 / 关 IPv6 监听 | `/lan ipv6 on` / `/lan ipv6 off` | `reproxy-lan ipv6 on` / `off` |
| 生成自签证书 | `/lan cert` | `reproxy-lan cert` |
| 开 / 关 HTTPS 访问 | `/lan https on` / `/lan https off` | `reproxy-lan https on` / `off` |
| 一键开公网（自动随机密钥） | `/lan public on` | `reproxy-lan public on` |
| 用指定密钥开公网 | `/lan public on <密钥>` | `reproxy-lan public on <密钥>` |
| 只关公网 | `/lan public off` | `reproxy-lan public off` |
| 换密钥 | `/lan key <密钥>` | `reproxy-lan key <密钥>` |
| **列所有可访问地址** | — | `reproxy-lan addresses`（别名 `urls` / `addr` / `a`） |
| 额外端口转发 | `/lan forward add 18787` | `reproxy-lan forward add 18787` |
| 防扫描攻击 | `/lan scan on` / `/lan scan off` | `reproxy-lan scan on` / `reproxy-lan scan off` |
| **看拦截记录**（最近 20 条） | — | `reproxy-lan scan log` |
| 加入永久白名单 | `/lan white <IP>` | `reproxy-lan white <ip>` |
| 清空访问记录 | `/lan clear` | `reproxy-lan clear` |
| 看 / 删转发端口 | `/lan forward` / `/lan forward del 18787` | `reproxy-lan forward` / `forward del 18787` |
| 开 / 关转发 | `/lan forward on` / `off` | `reproxy-lan forward on` / `off` |
| 恢复默认 | `/lan reset yes` | `reproxy-lan reset` |

终端示例（`status` → `enable` → 输入 `yes` 确认 → 立刻监听 `0.0.0.0:8080`）：

![reproxy-lan 终端示例](../assets/lan-access-cli.jpg)

## 状态文件

切换后**立刻重建监听**（旧连接会断开，重新打开即可），**`systemctl restart dsh` 也不会丢**，
因为状态存在 `<DSH_HOME>/plugin-reverse-proxy/lan-access.json`，一条 JSON 而已：

```json
{ "lanAccess": true, "port": 8080, "updatedAt": "2026-11-15T06:06:33.690Z", "updatedBy": "cli" }
```

想彻底关闭又不点开关？`reproxy-lan disable` 或 `/lan no` 都行；想手动改文件也可以，
插件用 `fs.watch` 盯着它，改完一两秒内自动生效（`updatedBy` 可以写 `manual`）。

## 重置配置（防误操作的安全阀）

万一配置被改坏了——整段网段进了黑名单、端口填成了别人占着的、局域网开着但谁都连不上——
用重置命令一键回到默认值（局域网访问关、端口 8080、黑名单关并清空）：

```bash
reproxy-lan reset      # 先给你看会重置什么，输入 yes 才执行
```

对话里也可以：`/lan reset` 会先列清楚要恢复什么，确认请输入 `/lan reset yes`。

> 重置会把局域网访问**关掉**，所以正从 `8080` 访问的设备会立刻断开——这本来就是它的用途：
> 把自己从「进不去」里救出来，再从本机重新配置。

## 防扫描相关

- `reproxy-lan scan on|off`（`/lan scan on|off`）：开关防扫描攻击
- `reproxy-lan scan log`：看最近 20 条拦截记录
- `reproxy-lan scan test`：本机自己试一遍几种攻击请求，跑完自动清理并恢复开关

判定规则与效果见 [功能介绍](features.md)。
