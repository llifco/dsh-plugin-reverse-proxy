# Features

[← Back to home](../../README.en.md) ｜ [Quick start](quickstart.md) ｜ [Features](features.md) ｜ [Commands](commands.md) ｜ [FAQ](faq.md)

## Capabilities at a glance

One settings page holds all **11 capabilities**. Screenshots first, then each feature below explains its default state and where to toggle it; command entry points are in [Commands](commands.md).

1. **Reverse proxy** (on by default) — rewrites Host / Origin headers, tunnels WebSocket 101, streams SSE and large downloads without buffering.
2. **LAN access switch and port** — listens on `127.0.0.1:8080` by default; Settings, `/lan` and `reproxy-lan` share one state, the port is editable and survives restarts.
3. **Public access and access key** — the URL becomes `http://<public-ip>:8080/<key>`; missing or wrong keys get a plain 404. One visit sets a 30-day cookie, rotating the key kills old links instantly.
4. **IPv6 listener** — optionally bind `[::]:<port>` as well; IPv6-first devices connect directly, under the same public-key rules.
5. **HTTPS (self-signed certificate)** — generate / regenerate / delete the certificate in settings; flipping the switch serves TLS and every address turns `https://` immediately.
6. **External addresses** — LAN / WAN IPv4+IPv6 URLs built live from the current port, one-click copy.
7. **Extra port forwarding** — publish up to 12 ports that only listen on `127.0.0.1`; blacklist, 403 page and public-key rules apply to them too.
8. **Blacklist / whitelist** — device list with model, browser, OS and MAC; blocked devices see a 403 page, whitelist mode only admits listed devices — the two switches are mutually exclusive.
9. **Phone over ADB** (🧪 experimental) — pair and connect from settings, then let the AI drive the phone.
10. **Scan guard** — automatically blacklists scanners; same-LAN devices are only logged so you never lock yourself out.
11. **Token-free login** — version-gated, enabled only when supported: no more copying the random token out of the startup log.

## What it looks like

**Settings → LAN access** (0.9.0, one page; off by default, flipping it asks for confirmation first).
Master switch with a **Contact the author** button, an **HTTPS (self-signed certificate)** card right below it (generate/regenerate + delete buttons + switch), IPv6 listener, port, public access + key (**Random** button), **extra port forwarding** (publish ports that only listen on 127.0.0.1), **external addresses** (one row each for LAN/WAN IPv4+IPv6, plus one row per forwarded port, live port, one-click copy), the access-IP blacklist, and **phone over ADB (🧪 experimental)** — pair, connect, then your AI can drive the phone.

<p align="center">
  <img src="../../assets/settings-panel.jpg" width="820" alt="Settings · LAN access (main switch / author + sponsor / HTTPS (self-signed certificate) / IPv6 / phone over ADB (experimental))">
</p>

No GUI around? The same switch works from a terminal (`yes` is required) — see [Usage](commands.md).



**Blacklist / whitelist cards** (0.5.0+) — each card carries its own device list, add buttons, list, switch and one-click clear; the two switches are mutually exclusive. Hit "Add" to blacklist a device; it then only sees a 403 page.

## Features at a glance

> Since 0.3.5: the settings switch is purple, and the **listening port** is editable
> (default 8080, applied on save, kept across restarts).

### 1. Reverse proxy (on by default)

```
LAN browser ──▶ 0.0.0.0:8080 (this plugin)
                   │  rewrite headers:
                   │    Host             → 127.0.0.1:3080
                   │    Origin           → http://127.0.0.1:3080
                   │    Sec-Fetch-Site   → same-origin
                   │    Referer          → cleared
                   │  plus: X-Real-IP / X-Forwarded-For / X-Forwarded-Proto
                   ▼
            127.0.0.1:3080 (dsh web itself)
```

`dsh web` binds to loopback only and validates `Host` / `Origin`, so exposing it directly
returns 403. nginx used to rewrite those headers; now the plugin does.

- streaming, no buffering (SSE and large downloads stay smooth)
- WebSocket: hand-rolled 101 tunneling over `net.connect`
- 3600s long-connection timeout to match nginx; 200 MiB request body cap
- retries every 5s when the port is taken; never throws during load

### 2. LAN access switch and port (off by default / 8080)

The proxy only listens on `127.0.0.1:8080` — reachable from **this machine only**.
To share the UI with a phone, tablet or another computer on the same Wi-Fi / LAN you must
explicitly turn it on through one of three entries, all backed by the same state file:

> All entry points (Settings / `/lan` slash commands / `reproxy-lan` / interactive menu) and every command are listed in [Commands](commands.md).

> ⚠️ Once enabled, any device on the same network can open `http://<machine-ip>:8080` and get
> the full back end (sessions, terminal, settings) with no token and no login.
> Only enable it on a network you trust.

### 3. Public access and access key (off by default)

The main switch only covers the LAN: requests arriving from a public IP get a **403 "LAN only"** page.
To open it to the internet, add a second gate — **public switch + access key**:

- Settings: **Settings → LAN access → Public access**, type an access key (5–64 characters, letters and digits only;
  pinyin is fine, symbols are not), then hit **Save and enable**. The switch will not turn on without a key.
- Slash command: `/lan public` (status), `/lan public on <key>`, `/lan public off`, `/lan key <key>`.
- Terminal: `reproxy-lan public on` (shows the warning, asks for `yes`, then **generates a random 12-character key**, opens the main + public switches and prints the reachable URLs), `reproxy-lan public on <key>`, `reproxy-lan public off` (closes the public switch only, key kept), `reproxy-lan key <key>`, `reproxy-lan addresses` (list every reachable URL at any time); `status` shows the masked key.

The URL becomes:

```
http://<public-ip>:<port>/<access-key>
```

Opening that URL once plants a **30-day cookie**; refreshes, assets and the WebSocket channel then work without the key
in the URL. A request with no key, or the wrong key, gets a **404** — it does not advertise that a backend lives there.

- The key is the only credential: change it and every old URL stops working immediately.
- Public mode only constrains **non-private** sources: LAN devices (192.168 / 10 / 172.16-31 …) still connect without a key, and loopback is always allowed (so a forgotten key can always be fixed locally).
- `reset` turns public access off and clears the key.

> ⚠️ Two things to keep in mind: (1) this plugin only *allows* traffic — reaching it from the internet still depends on
> your router / firewall port forwarding; (2) treat the key like a key — don't paste it into group chats, screenshots or issues.

### 4. IPv6 listener (off by default)

Right below the main switch there is an **IPv6 listener** toggle. When enabled, the proxy binds an extra `[::]:<port>`:

- Devices on the same network that use **IPv6** (most phones and many ISP links prefer IPv6) can open `http://[ipv6-address]:<port>` directly.
- It follows the main switch: it is disabled while "LAN access" is off (the API answers 400), and turning the main switch off disables IPv6 too.
- It follows public access as well: when public access is on, IPv6 sources must present the access key, same as IPv4.
- A warning dialog appears first: **many ISP IPv6 links have no NAT**, so if your router lets traffic through and the address gets scanned, outside devices may reach you. Leave it off if unsure.

Terminal: `reproxy-lan ipv6 on` / `reproxy-lan ipv6 off`; slash command: `/lan ipv6 on|off`.

### 5. HTTPS access (self-signed certificate, off by default)

Right below the main switch is an **HTTPS (self-signed certificate)** card: the description spans the full card width, and a row below it holds the "Generate self-signed certificate" (becomes "Regenerate" once a certificate exists) and "Delete certificate" buttons plus the toggle (every settings card now uses this layout: description on top, buttons/switches/inputs below):

- **Generate / Regenerate**: runs the bundled `bin/gen-cert.sh` (openssl, RSA 2048, 825 days); the SAN carries the hostname, loopback and every current NIC IP. Files live in `<DSH_HOME>/plugin-reverse-proxy/tls/{cert,key}.pem`.
- **Delete certificate**: removes `cert.pem` and `key.pem`; if HTTPS was on it is switched off first and access URLs fall back to `http://`.
- **Toggle on**: the listener switches to TLS and both the status line and the external-address card flip from `http://` to `https://` immediately; regenerating while HTTPS is on rebuilds the listener with the new certificate.

- Click **Generate self-signed certificate**: runs the bundled `bin/gen-cert.sh` (openssl, RSA 2048, 825 days). The SAN includes the hostname, loopback, and every network interface IP; files land in `<DSH_HOME>/plugin-reverse-proxy/tls/{cert,key}.pem`.
- Turn the **toggle** on: listeners switch to TLS and **the status line and external addresses change from `http://` to `https://` automatically**. Generating a new certificate while HTTPS is on rebuilds the listeners immediately.
- The toggle requires a certificate first (400 otherwise) and depends on the LAN access master switch; turning the master switch off also turns HTTPS off.
- Browsers will warn that the self-signed certificate is untrusted — click "Advanced → Continue". Recommended for public access; not needed on LAN.
- If the certificate is missing or broken, the proxy falls back to HTTP and logs a line instead of taking the host down.

Terminal: `reproxy-lan cert`, `reproxy-lan https on|off`. Slash commands: `/lan cert`, `/lan https on|off`.

### 6. External addresses (one glance, ready to copy)

Below "Public access" there is an **External addresses** card that works out how this machine can be reached right now:

- One row each for **LAN IPv4 / LAN IPv6 / public IPv4 / public IPv6**, built with the port you actually configured (change the port and the rows follow immediately).
- When public access is on, the public rows include the access key, so they are complete URLs you can paste straight into a browser; when it is off you get a hint instead of a dead link.
- Missing public addresses are explained per row: IPv4 is usually carrier NAT / CGNAT ("forward the port on your router first"), IPv6 means "this machine only has a LAN IPv6".
- Only real interfaces are listed: `lo`, docker, veth, bridges, tun/tap, WireGuard, Tailscale and container subnets are skipped, and the IPv6 row picks the address with the **longest lifetime**.
- A **Copy** button sits on each row; if copying does nothing on a phone, long-press the address — the card says so too.

### 7. Extra port forwarding (off by default)

Plenty of add-ons only listen on `127.0.0.1` — their own little panel, a debug page, some
other web tool — so neither the LAN nor the internet can reach them. Drop the port into
this field, hit **Add**, and it is **published alongside LAN access**:

- LAN: `http://<machine-ip>:<that-port>/`, straight in, same as 8080
- Public: follows the public-access rule — with public access on you need the key first
  (log in once through 8080 with the key; the cookie then covers every forwarded port)
- Blacklist, the 403 page and address copying all apply

Limits: up to **12** ports; `8080` (the proxy itself) and `3080` (DSH itself) are refused;
ports must be 1024–65535. Turning the LAN switch off drops them all; turning it back on
restores them.

After adding, the **External addresses** card grows one row per port (up to 12; a single
hint line when none). Each row is health-checked — if nothing listens on that port it says
so instead of handing you a 502 later.

The master switch card also carries a **Contact the author** button (QQ group 1065464637).

```
/lan forward            show the switch and the ports
/lan forward add 18787  add one
/lan forward del 18787  remove one
/lan forward on         enable forwarding (LAN switch must be on)
```

### 8. Blacklist and whitelist (off by default)

- Lists every device that recently hit the port; each row is three lines:
  - tiny grey `MAC 00:0e:c6:8e:bd:84` (only for IPv4 devices on the same L2 segment; otherwise
    `MAC 未知`, and across a router or from the internet it is never visible);
  - **one** device line: `设备 PJZ110 · 浏览器 Chrome 131 · 系统 Android 14` (on a PC:
    `设备 电脑 · 浏览器 Edge 154 · 系统 Windows 10/11`; anything undetected says `未知`);
  - the `IP · last seen · request count` line in small red text.
- **Add** drops that IP into the blacklist; the device then gets a 403 page until you remove it.
- A **blacklist switch** sits right below the list ("no need, do not enable") — turning it off stops blocking but keeps the list.
- Adding the same IP twice is a no-op (`added:false`); loopback and the device you are currently using cannot be blocked (HTTP 400), so you cannot lock yourself out.
- The list is stored in the same state file (`blacklistEnabled`, `blockedIps`) and survives restarts.
- **Clear** (right of the blacklist switch) wipes only the "recently seen" table: IPs already on the blacklist stay blocked and survive restarts.
- **Scan guard** (next switch, off by default) auto-blocks sources that look like scanners/attackers and tags them with a red **攻击行为** badge left of the *Remove* button. Turning it on also enables the blacklist switch. Rules are in section 9.
- On a phone with **two networks** (Wi-Fi + mobile data), a light-blue line appears under the red IP line: `双网络已开启 · IP 10.0.0.165、10.0.0.241` — every IP this device used in the last 5 minutes.

#### Whitelist (whitelist mode: only listed devices may enter)

The settings page ends with two cards, **黑名单** and **白名单**, both fed by the same access records and listed per device:

- **The two switches are mutually exclusive**: turning the whitelist on turns the blacklist off and vice versa — whichever switch you flipped is the one that stays on;
- **Whitelist mode**: only devices on the list may open the UI, **everything else gets 403** (the page says "403 · this device is not on the whitelist"). Handy when only your own devices should get in;
- The local address `127.0.0.1` is **always on the whitelist and cannot be removed** — so you can still log in from the server itself if the config gets broken;
- Every other whitelisted IP has a **移除** button; in whitelist mode the scan guard no longer blocks the listed devices;
- Adding an IP to the whitelist removes it from the blacklist automatically;
- **一键清除 only clears the "recent visits" table** (both cards together); the stored black/white lists stay, and entries reappear on the next visit;
- Scan hits block **every IP of that device** (phone with Wi-Fi + mobile data), so switching networks does not get around it.

#### Sponsor (optional)

Next to the author link in the "LAN access" card there is a **赞助作者** button; it opens the author's tip QR code and any click closes it.

Sponsoring is optional and the plugin stays free. The author spent a lot of time getting it to this point — support it if you can.

**Reset (safety valve for misconfiguration):**

```bash
reproxy-lan reset      # shows what will be restored, then asks you to type yes
```

Or `/lan reset` in chat, confirmed with `/lan reset yes`. Reset turns LAN access off, port back to 8080,
blacklist off and clears the list — devices currently connected over 8080 drop immediately, by design.

### 9. Phone over ADB (🧪 experimental)

> 🧪 **Experimental**: it works, but it is still being polished. Android rotates the wireless-debugging port every time you toggle it; the plugin finds it over mDNS, and lets you type it in when discovery fails.

Turn on **Settings → LAN access → Connect phone ADB** and the AI can drive that phone: screenshots, taps, swipes, typing, key events, launching apps, pushing files, reading battery and the foreground app.

**On the phone (Android 11+)**

1. Settings → About phone → tap *Build number* 7 times to unlock **Developer options**;
2. Enable **USB debugging** and **Wireless debugging**;
3. Tap *Wireless debugging → Pair device with pairing code*: the dialog shows a **6-digit code** and a **pairing IP:port**;
4. Keep that dialog open — closing it rotates the pairing port and pairing will fail.

**In the plugin**

1. **① Pair**: click **Auto-discover** (or type the IP and pairing port yourself), enter the 6-digit code, hit **Pair**;
2. **② Connect**: on the phone's *Wireless debugging* screen copy the port from `IP address & Port` (e.g. `10.0.0.235:45665` → `45665`) into **Connect port** — it is **not** the pairing port — then click **Connect** or press Enter;
3. Once connected a green **已连接 · `<IP>`** chip appears next to the button; **移除** disconnects and clears the record. **One phone at a time** — entering another IP reports a conflict.

**How it fits with everything else**

- The phone is just another device: blacklist / whitelist / scan guard still apply to its web requests;
- Every step is logged to `~/.dsh/plugin-reverse-proxy/adb.log`;
- Toggling wireless debugging off requires pairing again (the code changes every time).

**When it fails, the panel tells you which part failed**

| Message | Meaning |
|---|---|
| Host unreachable | The phone changed IP, or it is not on the same Wi-Fi |
| Port not listening | The debugging port rotated — reopen wireless debugging or auto-discover |
| Connect timeout | Router isolation, or the phone went to sleep and dropped debugging |

Typical case: a rooted daily-driver refuses to pair while a stock phone connects instantly — root managers / security suites often intercept ADB pairing. Allow it there, or use the other phone.

### 10. Scan guard (off by default, auto-blocking)

With the *Scan guard* switch on, any of the following puts the source IP on the blacklist (403) and tags it 攻击行为:

| Signal | Trigger |
|---|---|
| Scanner fingerprint | User-Agent matching nmap / nikto / sqlmap / masscan / zgrab / nuclei / dirbuster / gobuster / wpscan / acunetix / nessus / openvas / netsparker / burpsuite / hydra / w3af / whatweb … |
| Kali | `kali` anywhere in the UA — **blocked immediately** |
| Sensitive paths | `/.env` `/.git` `/wp-login.php` `/phpmyadmin` `/actuator` `/server-status` `/config.json` … twice is enough |
| Path sweep | **≥ 40 unknown 404 paths** within 60s (404s only — a normal page load is all 200s) |

Every block leaves a **scan hit** record: time, source IP, matched rule, path and the first 120 chars of the UA (last 20 kept in memory, cleared on restart):

```bash
reproxy-lan scan log
```

The same line is written to the log: `journalctl -u dsh --no-pager | grep 防扫描`.

> Want to try it yourself? `reproxy-lan scan test` walks through normal UA / sqlmap / 404 sweep / sensitive paths / loopback from the machine's LAN IP, then cleans up and restores the switch.
| 404 flood | **≥ 400 404s** within 60s |

- `127.0.0.1` / `::1` are never blocked; **devices on the same LAN (10.x / 172.16–31 / 192.168.x) are never auto-blocked by the path heuristics** — only logged, so your own phone or TV cannot be locked out. Block them manually if you really want to.
- Ordinary CLI tools such as `curl` are not caught (only the old `curl/7.x` fingerprint).
- Off by default: after install or upgrade the switch stays off until you turn it on.
- The reason is logged: `[reproxy-lan] 疑似扫描：<ip> — <reason>`.
- It stops cheap scanning/probing, **not DDoS**. For real public exposure put HTTPS or Cloudflare in front.

### 11. Token-free login (version-gated)

Replaces the official `@deepseek-ai/dsh-client-connection` provider and skips BrowserAuth.

- **web-only**: desktop hosts go dormant (process-tree detection), official behavior untouched
- **strict allowlist**: the runtime and connection packages must both match a known version,
  otherwise it sleeps and the official connection row stays as-is
- **no patching of DSH itself**: only the official plugin patch mechanism is used; remove or
  disable the plugin and everything is back
- covered: `0.1.2-rc.1` `0.1.5-rc.1/rc.2` `0.1.7-rc.1/rc.2` `0.2.0-rc.1/rc.2` `0.2.1-rc.1~rc.5` `0.2.2-rc.1/rc.2/rc.3/rc.4/rc.5`

> Based on and partly inlined from [`@iasiv5/dsh-skip-browser-auth`](https://github.com/iasiv5/dsh-skip-browser-auth) (MIT),
> kept under `vendor/skip/` with its LICENSE and NOTICE.
