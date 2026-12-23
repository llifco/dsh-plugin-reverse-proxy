# FAQ / notes

[← Back to home](../../README.en.md) ｜ [Quick start](quickstart.md) ｜ [Features](features.md) ｜ [Commands](commands.md) ｜ [FAQ](faq.md)

> This page collects the notes to read before turning on public access, the explanation for why the marketplace scanner flags "executes assembled code at runtime", and FAQ entries such as pages that will not open, untrusted certificates, and uninstalling.

## Notes (read before turning on public access)

- **Reaching you from the internet is not the plugin's job.** The plugin only decides "allowed here, key required" on this machine; the real door is your router / firewall port mapping (`8080` → this host). Without it, a public URL simply will not connect.
- **Traffic is plain HTTP.** The key guards *who can get in*, not *what travels*. For long-term public exposure, put it behind HTTPS (Cloudflare Tunnel, frp + TLS, Tailscale) or use it only temporarily.
- **Lost the key?** `127.0.0.1` is always allowed: open `http://127.0.0.1:8080`, change it in Settings, or run `reproxy-lan key <new-key>`; if things are messy, `reproxy-lan reset` restores defaults (LAN + public off, blacklist and key cleared).
- **The blacklist stops accidents, not attackers.** It refuses a specific IP; it does not stop port scans or traffic floods. On the public internet, restrict ports at the firewall too.
- **One tab per browser.** That is DSH's own identity model (one browser = one connection) and the plugin cannot bypass it; other devices or a private window are unaffected.
- **Pick a sane port.** `80`/`443` need root and are often taken; `3080` is dsh itself. The plugin accepts `1024–65535`.

## Why the marketplace marks "executes assembled code at runtime"

The marketplace detail page scans every package statically (the "What it does" block), and ours lights up `Execution → runs code assembled at runtime`. It is accurate, but the reason is mundane: the bundle contains four `eval` / `new Function` sites.

| Where | Code | Origin |
|---|---|---|
| `vendor/skip/gate.js:119` | `new Function('ctx', 'expr', 'with (ctx) { return eval(expr) }')(ctx, GATE_PROBE_EXPRESSION)` | This plugin's own compatibility probe: `disabled:` entries in `cordis.patch.yml` are expressions, and matching one at runtime requires evaluating it — same semantics as DSH's own loader |
| `vendor/skip/client.js:5654` | `new Function("return " + schema.callback)()` | DSH's official schemastery build, vendored as part of the official client bundle |
| `vendor/skip/client.js:12138` | same | same |
| `vendor/skip/client.js:13639` | same | same |

In other words: **the plugin never downloads or remote-loads code**. The flag is a pattern match on "string executed as function", which is why "Network access" and "Reads/writes local files" light up too (`net` / `fs` calls).

Removing the flag entirely would mean dropping the vendored official frontend — i.e. no settings panel — so we keep it and explain it here.

## FAQ

**Only this machine can open it; my phone cannot?**
That is the 0.3.2+ default (`127.0.0.1` only). Enable the switch — `reproxy-lan enable`,
`/lan yes`, or Settings → LAN access. `ss -ltnp | grep 8080` should then show `0.0.0.0:8080`.

**Port 8080 still dead after install?**
`ss -ltnp | grep 8080` — if nginx still owns it, the old `sites-enabled/dsh` symlink is still there.

**It asks for a token again?**
The skip-auth half went dormant, usually because DSH was upgraded past the allowlist.
Check the log for `BrowserAuth has been skipped`; absent means dormant (official behavior).

**Can it reach the internet?**
No, and it should not. It only makes LAN access work; add your own tunnel plus auth.

**Does the desktop app use it?**
No — connect to `127.0.0.1:3080` directly.

**Q: Opening a second window on the same device shows a blank page and no chat history?**

Fixed in 0.3.6. Without an identity layer every browser request shares one
`browserPeer`, and a Peer serves only the stream bound to it — the second
window's stream competed for the same endpoints and waited forever until every
window was closed. Each mux connection now mints its own Peer. Look for
`[reproxy-lan] per-socket peers enabled (multi-window)` in the log to confirm.

**Q: A second tab on the same device stays on a spinner?**

**Known limitation: multiple tabs of the same browser are not supported yet.** The second tab
spins forever and shows an empty session list; closing the other tabs (or a network reconnect)
recovers it. One tab per device, or one of them in a private window, works fine.

Cause is upstream: one browser cookie = one Peer = one answering event stream, and the gateway
routes events to the single live client rather than per tab. 0.4.x already gives each tab its own
identity (`x-dsh-tab` header plus `?tab=` on the mux — visible as `http tab ...` / `mux admit ...`
in the log), but the gateway still accepts only one answering stream, so the plugin cannot work
around it.
