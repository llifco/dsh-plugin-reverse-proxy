# Commands

[← Back to home](../../README.en.md) ｜ [Quick start](quickstart.md) ｜ [Features](features.md) ｜ [Commands](commands.md) ｜ [FAQ](faq.md)

One state file, four entry points: Settings, `/lan` in chat, `reproxy-lan` over SSH, and the interactive `reproxy-menu` — everything stays in sync.

## LAN access switch and port (off by default / 8080)

The proxy only listens on `127.0.0.1:8080` — reachable from **this machine only**.
To share the UI with a phone, tablet or another computer on the same Wi-Fi / LAN you must
explicitly turn it on through one of three entries, all backed by the same state file:

```bash
# terminal
reproxy-lan status     # show state
reproxy-lan enable     # prints the warning, needs the word yes
reproxy-lan disable    # turn off immediately
reproxy-lan port 9000  # change the listening port (1024-65535; 3080 is DSH's own)
```

```
/lan status    /lan yes    /lan no      # or the slash command in the DSH input box
```

or **Settings → 局域网访问 (LAN access)** → flip the switch → confirm the warning dialog.

## Don't feel like typing commands? Run `reproxy-menu`

```bash
reproxy-menu          # interactive menu: type a number and press Enter; 0 exits
reproxy-menu status   # print the current state and exit
```

The first line is always the safety warning; every item spells out what it changes and who it
affects, and the wording follows the current state ("turn off blacklist" while it is on,
"turn on" while it is off). Anything that can cut other people off — LAN off, whitelist mode,
public access, IPv6, port change, reset — asks for `yes` first; the rest applies immediately.
It reads and writes the same state file as Settings, `/lan` and `reproxy-lan`. Alias: `reproxy`.

![reproxy-menu interactive menu](../../assets/lan-access-menu.jpg)

## Command reference (slash commands and terminal line up one-to-one)

| What you want | In chat | Over SSH |
|---|---|---|
| Show status | `/lan status` | `reproxy-lan status` |
| Enable / disable LAN access | `/lan yes` / `/lan no` | `reproxy-lan enable` / `disable` |
| Change the port | `/lan port 9000` | `reproxy-lan port 9000` |
| Enable / disable the IPv6 listener | `/lan ipv6 on` / `off` | `reproxy-lan ipv6 on` / `off` |
| Generate a self-signed certificate | `/lan cert` | `reproxy-lan cert` |
| Enable / disable HTTPS | `/lan https on` / `off` | `reproxy-lan https on` / `off` |
| One-shot public access (random key) | `/lan public on` | `reproxy-lan public on` |
| Public access with your own key | `/lan public on <key>` | `reproxy-lan public on <key>` |
| Close public access only | `/lan public off` | `reproxy-lan public off` |
| Change the key | `/lan key <key>` | `reproxy-lan key <key>` |
| **List every reachable address** | — | `reproxy-lan addresses` (aliases `urls` / `addr` / `a`) |
| Extra port forwarding | `/lan forward add 18787` | `reproxy-lan forward add 18787` |
| Scan guard | `/lan scan on` / `/lan scan off` | `reproxy-lan scan on` / `reproxy-lan scan off` |
| **Scan hits** (last 20) | — | `reproxy-lan scan log` |
| Add to permanent whitelist | `/lan white <IP>` | `reproxy-lan white <ip>` |
| Clear access log | `/lan clear` | `reproxy-lan clear` |
| Show / remove forwarded ports | `/lan forward` / `/lan forward del 18787` | `reproxy-lan forward` / `forward del 18787` |
| Enable / disable forwarding | `/lan forward on` / `off` | `reproxy-lan forward on` / `off` |
| Restore defaults | `/lan reset yes` | `reproxy-lan reset` |

Terminal example (`status` → `enable` → typing `yes` → listening on `0.0.0.0:8080`):

![reproxy-lan in a terminal](../../assets/lan-access-cli.jpg)

## Changing the port (default 8080)

The same settings page has a **port** field: type a number → **Save** → the listener is
rebuilt immediately (**no restart needed**) and the value survives restarts.
Rules: 1024–65535, never 3080 (that is DSH itself); an unavailable port returns 409 and
nothing changes.

```
/lan port           show the current port
/lan port 9000      change it (or `reproxy-lan port 9000` over SSH)
```

State lives in `<DSH_HOME>/plugin-reverse-proxy/lan-access.json`
(`{"lanAccess": true, "port": 8080, ...}`), so it survives `systemctl restart dsh`;
edits to that file are picked up within a second (`fs.watch`).

> ⚠️ Once enabled, any device on the same network can open `http://<machine-ip>:8080` and get
> the full back end (sessions, terminal, settings) with no token and no login.
> Only enable it on a network you trust.

## Reset

```bash
reproxy-lan reset      # shows what will be reset, asks for yes
```

In chat: `/lan reset` lists what will be restored; confirm with `/lan reset yes`.

> ⚠️ Resetting turns LAN access **off**, so the device you are browsing from will drop immediately — that is the point: rescue yourself from "locked out", then reconfigure from this machine.
