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

**Host requirement**: DeepSeek Harness **0.2.2-rc.3 or newer** (`engines.dsh: >=0.2.2-rc.3` in `package.json`).

> ⚠️ **Support for older DSH releases was dropped in 1.0.0**: the `legacy-web` / `carrier-neutral` / `carrier-neutral-017` adapters are gone, along with ~13k lines of legacy client factories — the plugin now speaks only the current connection protocol.
> On an older DSH? Upgrade DSH first (older plugin versions, e.g. `0.13.0`, still install fine from npm).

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
