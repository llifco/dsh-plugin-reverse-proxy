# Quick start

[← Back to home](../../README.en.md) ｜ [Quick start](quickstart.md) ｜ [Features](features.md) ｜ [Commands](commands.md) ｜ [FAQ](faq.md)

## Install

**From npm (easiest; also listed in awesome-dsh-plugin)**

```bash
dsh plugin --profile web add dsh-plugin-reverse-proxy
```

or search `reverse-proxy` in the plugin marketplace and hit Install.

**From source**

```bash
git clone https://github.com/llifco/dsh-plugin-reverse-proxy.git
cd dsh-plugin-reverse-proxy
dsh plugin --profile web add .
```

or use the tarball from the releases page / npm (filename carries the current version):

```bash
dsh plugin --profile web add ./dsh-plugin-reverse-proxy-1.4.0.tgz
# or: https://registry.npmjs.org/dsh-plugin-reverse-proxy/-/dsh-plugin-reverse-proxy-1.4.0.tgz
```

Restart the host once:

```bash
systemctl restart dsh
```

By default it listens on `127.0.0.1:8080` only, so first check `http://127.0.0.1:8080` locally.
To let other devices in, enable the LAN access switch (`reproxy-lan enable`, `/lan yes`, or
Settings → LAN access) and then open `http://<LAN-IP>:8080` — no token.

## After installing

- By default the listener is `127.0.0.1:8080`, so open `http://127.0.0.1:8080` on this machine first;
- To let a phone / tablet / another computer in: Settings → LAN access → flip the switch (or `/lan yes` / `reproxy-lan enable`);
- Then open `http://<LAN-IP>:8080` — no token needed;
- Per-feature details are in [Features](features.md), the full command reference in [Commands](commands.md).

## Scope

| Where | Supported |
|---|---|
| **Web UI** (`http://<LAN-IP>:8080`, port configurable, LAN access switch must be on) | ✅ what it is for |
| **Desktop / client app** | ❌ pointless there |

**Host requirement**: DeepSeek Harness **0.3.0-rc.4** (`engines.dsh: >=0.3.0-rc.4` in `package.json`).

> ⚠️ **Since 1.5.0 only DSH 0.3.0-rc.4 is supported; 0.2.x support has been dropped**: the old adapters for `0.2.2-rc.3/rc.4/rc.5` and the legacy `client.js` factory are gone — the plugin now speaks only the 0.3.0 connection protocol.
> On DSH 0.2.x or older? Upgrade DSH to `0.3.0-rc.4` first (older plugin versions, e.g. `1.4.0`, still install fine from npm).

The desktop app runs locally and can hit `127.0.0.1:3080` directly — no proxy, no auth skip needed.

## Uninstall / roll back to nginx

```bash
dsh plugin --profile web remove dsh-plugin-reverse-proxy
systemctl restart dsh
```

Back to nginx:

```bash
ln -sf /etc/nginx/sites-available/dsh /etc/nginx/sites-enabled/dsh
nginx -t && systemctl reload nginx
```
