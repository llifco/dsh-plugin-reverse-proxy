window.__ModuleLoader__.load({
	id: "dsh-plugin-reverse-proxy",
	factory: (require) => {
		console.log('[reproxy-lan] factory start, profile =', globalThis['__DSH_SKIP_BROWSER_AUTH_PROFILE__']);
		const __withPanel = (mod) => ({
			...mod,
			inject: Array.from(new Set([...(Array.isArray(mod.inject) ? mod.inject : []), 'slots'])),
			apply: (ctx) => {
				try { if (typeof mod.apply === 'function') mod.apply(ctx); } catch (e) { console.warn('[reproxy-lan] base apply failed', e); }
				try { LanSettings(require).apply(ctx); } catch (e) { console.warn('[reproxy-lan] panel apply failed', e); }
			},
		});
		const profile = globalThis["__DSH_SKIP_BROWSER_AUTH_PROFILE__"];
		// ── 标签身份（0.3.8）────────────────────────────────────────────────────
		// 同一浏览器的多个标签页共用一个 cookie，官方身份层因此把它们当成同一个
		// Peer；而一份 Peer 只绑一条能回答 waterfall 的事件流，第二个标签的首屏
		// 请求就等不到回答、一直转圈。这里给每个标签页发一个只属于它的 id
		// （sessionStorage 不跨标签共享），请求带 x-dsh-tab、WebSocket 带 ?tab=，
		// 宿主侧据此各给一份 Peer。挂不上或出错就静默放行，绝不阻断页面启动。
		const installTabIdentity = () => {
			const KEY = 'dsh-reproxy-tab'
			const HEADER = 'x-dsh-tab'
			const VALID = /^[A-Za-z0-9._-]{8,64}$/
			// 只放在内存里，每个文档一份：sessionStorage 在「复制标签/从链接打开」时
			// 会被浏览器整份复制给新标签，两个标签就会拿到同一个 id（实测同 id 前缀
			// tab-mwm0…），等于没修。内存变量天然是「一次页面加载 = 一个身份」。
			let id
			try {
				const raw = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
					? crypto.randomUUID()
					: 'tab-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
				id = raw.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64)
			}
			catch {
				return
			}
			if (!id || !VALID.test(id)) return
			const origin = typeof location === 'undefined' ? undefined : location.origin
			const originalFetch = globalThis.fetch
			if (typeof originalFetch === 'function' && originalFetch.__reproxyTab !== true) {
				const fetchWithTab = function (input, init) {
					try {
						const raw = typeof input === 'string' ? input : (input instanceof Request ? input.url : String(input))
						const abs = new URL(raw, origin ?? 'http://dsh.invalid')
						if (origin === undefined || abs.origin === origin) {
							const headers = new Headers(init && init.headers !== undefined ? init.headers : (input instanceof Request ? input.headers : undefined))
							headers.set(HEADER, id)
							const target = input instanceof Request ? new Request(input, { headers }) : input
							return originalFetch.call(this, target, Object.assign({}, init, { headers }))
						}
					}
					catch {
						// 任何形态异常都退回原样调用
					}
					return originalFetch.apply(this, arguments)
				}
				fetchWithTab.__reproxyTab = true
				globalThis.fetch = fetchWithTab
			}
			const OriginalSocket = globalThis.WebSocket
			if (typeof OriginalSocket === 'function' && OriginalSocket.__reproxyTab !== true) {
				const socketWithTab = function (url, protocols) {
					let target = url
					try {
						const abs = new URL(String(url), origin ?? 'http://dsh.invalid')
						abs.searchParams.set('tab', id)
						target = abs.href
					}
					catch {
						// 解析失败就用原 URL
					}
					return protocols === undefined ? new OriginalSocket(target) : new OriginalSocket(target, protocols)
				}
				socketWithTab.__reproxyTab = true
				socketWithTab.prototype = OriginalSocket.prototype
				try {
					Object.setPrototypeOf(socketWithTab, OriginalSocket)
				}
				catch {
					// 静态常量挂在原构造器上，拷不过来也不影响实例
				}
				globalThis.WebSocket = socketWithTab
			}
			console.log('[reproxy-lan] tab identity =', id.slice(0, 8))
		};
		try {
			installTabIdentity();
		}
		catch (error) {
			console.warn('[reproxy-lan] tab identity failed', error);
		}
		const LAN_WARNING_TITLE = '对局域网开放访问？';
		const LAN_WARNING_LINES = [
			'开启后，同一网络里的任何设备打开这台机器的 8080 端口，都能直接进入 DSH 后台，',
			'不需要 Token、不需要登录，等于把整台机器的控制权交给同一网段的所有人。',
			'只在你信任当前 Wi-Fi / 局域网（比如家里、自己手机的热点）时才开启。'
		];
		const IPV6_WARNING_TITLE = '开启 IPv6 监听？';
		const IPV6_WARNING_LINES = [
			'开启后除了 IPv4，还会多绑一条 [::]:端口，同网络里走 IPv6 的设备也能直接进入 DSH 后台。',
			'很多宽带的 IPv6 本来就没有 NAT：只要路由器放行、地址被扫到，外面的设备也可能连进来。',
			'公网访问开着时，IPv6 同样要过访问密钥；不确定就先别开。'
		];
		// 按钮点一下就能得到一串随机密钥：小写字母 + 数字，12 位，远高于最少 5 位
		const randomKey = () => {
			const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
			let out = '';
			try {
				const buf = new Uint8Array(12);
				(globalThis.crypto || {}).getRandomValues ? globalThis.crypto.getRandomValues(buf) : null;
				for (let i = 0; i < buf.length; i += 1) {
					out += buf[i] ? alphabet[buf[i] % alphabet.length] : alphabet[(Date.now() + i) % alphabet.length];
				}
			} catch (e) { out = ''; }
			if (out.length !== 12) {
				out = '';
				for (let i = 0; i < 12; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
			}
			return out;
		};
		const STYLE = [
			'.reproxy-lan{display:flex;flex-direction:column;gap:14px;padding:4px 0}',
			'.reproxy-lan-row{display:flex;align-items:center;justify-content:space-between;gap:16px;border:1px solid var(--dsw-alias-border-l1,#333947);border-radius:10px;padding:14px 16px}',
			'.reproxy-lan-card{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:8px}',
			'.reproxy-lan-head{display:flex;flex-direction:column;gap:8px}',
			'.reproxy-lan-ctl{flex:none;display:flex;align-items:center;gap:10px}',
			'.reproxy-lan-state{font-size:12px;color:var(--dsw-alias-label-secondary,#9aa0ad);white-space:nowrap}',
			'.reproxy-lan-title{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary,#e6e8ee)}',
			'.reproxy-lan-desc{margin-top:6px;font-size:12px;line-height:1.7;color:var(--dsw-alias-label-secondary,#9aa0ad);max-width:560px}',
			'.reproxy-lan-switch{flex:none;width:38px;height:22px;border-radius:999px;background:rgba(255,255,255,.18);position:relative;cursor:pointer;border:none;padding:0;transition:background .15s ease;display:inline-block}',
			'.reproxy-lan-switch.on{background:#8b5cf6}',
			'.reproxy-lan-switch.on:hover{background:#9b71f8}',
			'.reproxy-lan-switch i{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.45);transition:left .15s ease}',
			'.reproxy-lan-switch.on i{left:19px}',
			'.reproxy-lan-port{flex:none;display:flex;align-items:center;gap:10px}',
			'.reproxy-lan-input{width:96px;padding:7px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,#3a3f4b);background:rgba(0,0,0,.22);color:var(--dsw-alias-label-primary,#e6e8ee);font-size:13px;font-variant-numeric:tabular-nums;text-align:center}',
			'.reproxy-lan-input:focus{outline:none;border-color:#8b5cf6}',
			'.reproxy-lan-input::placeholder{color:rgba(230,232,238,.32)}',
			'.reproxy-lan-tag-exp{display:inline-block;margin-left:8px;padding:1px 6px;border-radius:6px;font-size:11px;font-weight:500;letter-spacing:.3px;color:#ffd479;background:rgba(255,212,121,.14);border:1px solid rgba(255,212,121,.42);vertical-align:2px}',
'.reproxy-lan-adb{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}',
			'.reproxy-lan-adb .reproxy-lan-input{width:132px;text-align:left}',
			'.reproxy-lan-adb .reproxy-lan-input.narrow{width:78px;text-align:center}',
			'.reproxy-lan-random{border-radius:8px;padding:7px 12px;font-size:13px;cursor:pointer;border:1px solid rgba(139,92,246,.55);background:rgba(139,92,246,.16);color:#c4b5fd;margin-right:8px;flex:none}',
			'.reproxy-lan-random:hover{background:rgba(139,92,246,.26)}',
			'.reproxy-lan-random[disabled]{opacity:.55;cursor:default}',
			'.reproxy-lan-save{border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer;border:1px solid transparent;background:#8b5cf6;color:#fff}',
			'.reproxy-lan-save:hover{background:#9b71f8}',
			'.reproxy-lan-save[disabled]{opacity:.5;cursor:default}',
			'.reproxy-lan-ok{font-size:12px;color:#5ee08a}',
			'.reproxy-lan-switch[disabled]{opacity:.55;cursor:default}',
			'.reproxy-lan-meta{font-size:12px;color:var(--dsw-alias-label-secondary,#9aa0ad);line-height:1.7}',
			'.reproxy-lan-note{margin-top:10px;padding:8px 10px;border-radius:8px;font-size:12px;line-height:1.75;color:var(--dsw-alias-label-secondary,#9aa0ad);background:rgba(255,255,255,.04);border:1px solid var(--dsw-alias-border-l1,#333947)}',
			'.reproxy-lan-note b{color:var(--dsw-alias-label-primary,#e8ebf2);font-weight:600}',
			'.reproxy-lan-err{font-size:12px;color:#ff6b6b}',
			'.reproxy-lan-scroll{margin-top:10px;max-height:212px;overflow-y:auto;overflow-x:hidden;display:block;padding:8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1,#333947);background:rgba(0,0,0,.16);overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;scrollbar-width:thin}',
			'.reproxy-lan-scroll>*{flex:0 0 auto}',
			'.reproxy-lan-scroll .reproxy-lan-row+.reproxy-lan-row{margin-top:6px}',
			'.reproxy-lan-scroll.reproxy-lan-chips{display:flex;flex-direction:row;flex-wrap:wrap;gap:6px;max-height:104px}',
			'.reproxy-lan-scroll::-webkit-scrollbar{width:8px}',
			'.reproxy-lan-scroll::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:999px}',
			'.reproxy-lan-group{display:flex;flex-direction:column;gap:6px}',
			'.reproxy-lan-grouphead{display:flex;align-items:center;gap:8px;margin:2px 0 2px}',
			'.reproxy-lan-badge{flex:none;font-size:11px;line-height:1;padding:4px 8px;border-radius:999px;border:1px solid rgba(139,92,246,.5);color:#c4b5fd;background:rgba(139,92,246,.12)}',
			'.reproxy-lan-badge.lan{border-color:rgba(94,224,138,.45);color:#8fe6b0;background:rgba(94,224,138,.1)}',
			'.reproxy-lan-who{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}',
			'.reproxy-lan-mac{font-size:10.5px;line-height:1.2;color:#8b93a7;letter-spacing:.02em}',
			'.reproxy-lan-dev{font-size:12.5px;line-height:1.3;color:#e6e8ee;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.reproxy-lan-sub{font-size:11px;line-height:1.3;color:#ff7b72}',
			'.reproxy-lan-addr{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px;padding:4px 0}',
			'.reproxy-lan-url{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;color:var(--dsw-alias-label-primary,#e6e8ee);word-break:break-all}',
			'.reproxy-lan-url.lan{color:#8fe6b0}',
			'.reproxy-lan-empty{font-size:12px;color:var(--dsw-alias-label-secondary,#8b90a0);padding:2px 0 6px}',
			'.reproxy-lan-ip{display:flex;align-items:center;gap:10px;font-size:13px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#e6e8ee);padding:2px 0}',
			'.reproxy-lan-list{margin-top:10px;display:flex;flex-direction:column;gap:6px}',
			'.reproxy-lan-ip{display:flex;align-items:center;gap:10px;font-size:13px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary,#e6e8ee)}',
			'.reproxy-lan-add{border-radius:6px;padding:3px 10px;font-size:12px;cursor:pointer;border:1px solid rgba(139,92,246,.7);background:transparent;color:#c4b5fd}',
			'.reproxy-lan-add:hover{background:rgba(139,92,246,.16)}',
			'.reproxy-lan-add[disabled]{opacity:.5;cursor:default}',
			'.reproxy-lan-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}',
			'.reproxy-lan-chip{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-variant-numeric:tabular-nums;padding:3px 10px;border-radius:999px;background:rgba(255,107,107,.12);border:1px solid rgba(255,107,107,.35);color:#ffb3b3}',
			'.reproxy-lan-chip button{border:none;background:transparent;color:#ff8f8f;cursor:pointer;font-size:12px;padding:0}',
			'.reproxy-lan-chip button[disabled]{opacity:.5;cursor:default}',
			'.reproxy-lan-chip-white{background:rgba(110,231,183,.12);border-color:rgba(110,231,183,.35);color:#a7f3d0}',
			'.reproxy-lan-tag-white{font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(110,231,183,.16);border:1px solid rgba(110,231,183,.4);color:#a7f3d0}',
			'.reproxy-lan-add-white{border-color:rgba(110,231,183,.45);color:#a7f3d0}',
			'.reproxy-lan-tag-scan{font-size:11px;line-height:1.4;padding:1px 6px;border-radius:6px;background:rgba(255,77,79,.16);border:1px solid rgba(255,77,79,.55);color:#ff6b6b;white-space:nowrap}',
			'.reproxy-lan-dual{margin-top:3px;font-size:11.5px;color:#8fd3ff}',
			'.reproxy-lan-clear{border:1px solid var(--dsw-alias-border-l1,#3a3f4b);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ee);border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer}',
			'.reproxy-lan-clear:hover{border-color:#ff8f8f;color:#ffb3b3}',
			'.reproxy-lan-clear[disabled]{opacity:.5;cursor:default}',
			'.reproxy-lan-clear{white-space:nowrap;padding:3px 9px;font-size:11.5px}',
			'.reproxy-lan-ctl-wrap{flex-wrap:wrap;gap:8px;row-gap:6px}',
			'.reproxy-lan-ctl-wrap .reproxy-lan-state{font-size:11.5px;white-space:nowrap}',
			'.reproxy-lan-fwchips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}',
			'.reproxy-lan-fwchip{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-variant-numeric:tabular-nums;padding:3px 10px;border-radius:999px;background:rgba(139,92,246,.14);border:1px solid rgba(139,92,246,.4);color:#c4b5fd}',
			'.reproxy-lan-fwchip button{border:none;background:transparent;color:#a5b4fc;cursor:pointer;font-size:12px;padding:0}',
			'.reproxy-lan-fwchip button:hover{color:#e0e7ff}',
			'.reproxy-lan-fwchip button[disabled]{opacity:.5;cursor:default}',
			'.reproxy-lan-link{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;padding:6px 14px;border-radius:8px;border:1px solid rgba(139,92,246,.45);background:rgba(139,92,246,.12);color:#c4b5fd;text-decoration:none;transition:background .15s,color .15s}',
			'.reproxy-lan-link:hover{background:rgba(139,92,246,.24);color:#e9d5ff}',
			'.reproxy-lan-mask{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:9999}',
			'.reproxy-lan-card{width:min(460px,92vw);background:var(--dsw-alias-bg-layer-1,#1c1f26);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:20px;box-shadow:0 18px 48px rgba(0,0,0,.45)}',
			'.reproxy-lan-card h3{margin:0 0 10px;font-size:15px;color:var(--dsw-alias-label-primary,#e6e8ee)}',
			'.reproxy-lan-card p{margin:0 0 8px;font-size:13px;line-height:1.75;color:var(--dsw-alias-label-secondary,#9aa0ad)}',
			'.reproxy-lan-card strong{color:#ffb454;font-weight:600}',
			'.reproxy-lan-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:16px}',
			'.reproxy-lan-btn{border-radius:8px;padding:7px 16px;font-size:13px;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:transparent;color:var(--dsw-alias-label-primary,#e6e8ee)}',
			'.reproxy-lan-btn.primary{background:#8b5cf6;border-color:transparent;color:#fff}',
			'.reproxy-lan-btn[disabled]{opacity:.55;cursor:default}'
		].join('');
		const LanSettings = (require) => {
			const React = require('react');
			const h = React.createElement;
			const readState = () => fetch('/reproxy-lan/status', { headers: { accept: 'application/json' }, cache: 'no-store' }).then((r) => r.json());
			const writeState = (enabled) => fetch('/reproxy-lan/set', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled, confirm: true })
			}).then((r) => r.json());
			const writePort = (port) => fetch('/reproxy-lan/port', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ port })
			}).then((r) => r.json());
			const readClients = () => fetch('/reproxy-lan/clients', { headers: { accept: 'application/json' }, cache: 'no-store' }).then((r) => r.json());
			const postIp = (path, ip) => fetch(path, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ip })
			}).then((r) => r.json());
			const writeBlacklist = (enabled) => fetch('/reproxy-lan/blacklist', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled })
			}).then((r) => r.json());
			const writePublic = (enabled, key) => fetch('/reproxy-lan/public', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled, key, confirm: true })
			}).then((r) => r.json());
			const writeIpv6 = (enabled) => fetch('/reproxy-lan/ipv6', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled, confirm: true })
			}).then((r) => r.json());
			const writeHttps = (enabled) => fetch('/reproxy-lan/https', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled })
			}).then((r) => r.json());
			const writeCert = () => fetch('/reproxy-lan/https/cert', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({})
			}).then((r) => r.json());
			const writeCertDelete = () => fetch('/reproxy-lan/https/cert/delete', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({})
			}).then((r) => r.json());
			const readAddresses = () => fetch('/reproxy-lan/addresses', { headers: { accept: 'application/json' }, cache: 'no-store' }).then((r) => r.json());
			const writeForward = (port, remove) => fetch('/reproxy-lan/forwards', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(remove === true ? { port, remove: true } : { port })
			}).then((r) => r.json());
			const writeForwardsEnabled = (enabled) => fetch('/reproxy-lan/forwards/enabled', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled, confirm: true })
			}).then((r) => r.json());
			// 手机 ADB：状态 / 开关 / 配对连接 / 断开
			const readAdb = () => fetch('/reproxy-lan/adb', { headers: { accept: 'application/json' }, cache: 'no-store' }).then((r) => r.json());
			const writeAdbEnabled = (enabled) => fetch('/reproxy-lan/adb/enabled', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ enabled })
			}).then((r) => r.json());
			const writeAdbPair = (ip, port, code, connectPort) => fetch('/reproxy-lan/adb/pair', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ip, port, code, connectPort })
			}).then((r) => r.json());
			const readAdbDiscover = () => fetch('/reproxy-lan/adb/discover', { headers: { accept: 'application/json' }, cache: 'no-store' }).then((r) => r.json());
			const writeAdbConnect = (ip, port) => fetch('/reproxy-lan/adb/connect', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ ip, port })
			}).then((r) => r.json());
			const writeAdbDisconnect = () => fetch('/reproxy-lan/adb/disconnect', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({})
			}).then((r) => r.json());
			const writeAdbForget = () => fetch('/reproxy-lan/adb/forget', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({})
			}).then((r) => r.json());
			const writeKey = (key) => fetch('/reproxy-lan/key', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ key })
			}).then((r) => r.json());
			function Panel() {
				const [state, setState] = React.useState(null);
				const [asking, setAsking] = React.useState(false);
				const [sponsor, setSponsor] = React.useState(false);
				const [busy, setBusy] = React.useState(false);
				const [error, setError] = React.useState('');
				const [portDraft, setPortDraft] = React.useState('');
				const [portBusy, setPortBusy] = React.useState(false);
				const [portMsg, setPortMsg] = React.useState('');
				const [portBad, setPortBad] = React.useState(false);
				const [clients, setClients] = React.useState([]);
				const [blacklistOn, setBlacklistOn] = React.useState(false);
				const [whiteBusy, setWhiteBusy] = React.useState(false);
				const [scanOn, setScanOn] = React.useState(false);
				const [scanBusy, setScanBusy] = React.useState(false);
				const [clearBusy, setClearBusy] = React.useState(false);
				const [ipBusy, setIpBusy] = React.useState('');
				const [ipMsg, setIpMsg] = React.useState('');
				const [ipBad, setIpBad] = React.useState(false);
				const [keyDraft, setKeyDraft] = React.useState('');
				const [pubBusy, setPubBusy] = React.useState(false);
				const [pubMsg, setPubMsg] = React.useState('');
				const [pubBad, setPubBad] = React.useState(false);
				const [askV6, setAskV6] = React.useState(false);
				const [v6Busy, setV6Busy] = React.useState(false);
				const [v6Msg, setV6Msg] = React.useState('');
				const [v6Bad, setV6Bad] = React.useState(false);
				const [httpsBusy, setHttpsBusy] = React.useState(false);
				const [httpsMsg, setHttpsMsg] = React.useState('');
				const [httpsBad, setHttpsBad] = React.useState(false);
				const [certBusy, setCertBusy] = React.useState(false);
				const [certDelBusy, setCertDelBusy] = React.useState(false);
				const [addresses, setAddresses] = React.useState([]);
				const [fwdDraft, setFwdDraft] = React.useState('');
				const [fwdBusy, setFwdBusy] = React.useState('');
				const [fwdMsg, setFwdMsg] = React.useState('');
				const [fwdBad, setFwdBad] = React.useState(false);
				const [copied, setCopied] = React.useState('');
				const [adb, setAdb] = React.useState(null);
				const [adbIp, setAdbIp] = React.useState('');
				const [adbPort, setAdbPort] = React.useState('');
				const [adbCode, setAdbCode] = React.useState('');
				const [adbConnPort, setAdbConnPort] = React.useState('');
				const [adbPaired, setAdbPaired] = React.useState(false);
				const [adbBusy, setAdbBusy] = React.useState(false);
				const [adbMsg, setAdbMsg] = React.useState('');
				const [adbBad, setAdbBad] = React.useState(false);
				const [adbAsk, setAdbAsk] = React.useState(false);
				const [adbDiscovering, setAdbDiscovering] = React.useState(false);
				const [adbFound, setAdbFound] = React.useState([]);
				React.useEffect(() => {
					let alive = true;
					readState().then((body) => {
						if (!alive) return;
						setState(body);
						setPortDraft(body && body.port ? String(body.port) : '');
					}).catch((e) => { if (alive) setError(String((e && e.message) || e)); });
					return () => { alive = false; };
				}, []);
				// 手机 ADB：进面板拉一次状态（有没有装 adb、连没连上）
				React.useEffect(() => {
					let alive = true;
					readAdb().then((body) => {
						if (!alive || !body) return;
						setAdb(body);
						setAdbIp((prev) => (prev === '' && body.ip ? body.ip : prev));
						setAdbPort((prev) => (prev === '' && body.port ? String(body.port) : prev));
						setAdbConnPort((prev) => (prev === '' && body.connectPort ? String(body.connectPort) : prev));
						setAdbPaired(body.paired === true);
					}).catch(() => { /* 拉不到就当作没连 */ });
					return () => { alive = false; };
				}, []);
				// 外部访问地址：进面板先拉一次，之后每 8 秒刷（端口/开关一变就会跟着变）
				React.useEffect(() => {
					let alive = true;
					const load = () => readAddresses().then((body) => {
						if (!alive || !body || body.ok !== true) return;
						setAddresses(Array.isArray(body.rows) ? body.rows : []);
					}).catch(() => { /* 拉不到就保持上一份 */ });
					load();
					const timer = setInterval(load, 8000);
					return () => { alive = false; clearInterval(timer); };
				}, [state && state.port, state && state.ipv6, state && state.publicAccess, state && state.https, state && (Array.isArray(state.forwards) ? state.forwards.join(',') : ''), state && state.forwardsEnabled]);
				const copyRow = (row) => {
					const text = String(row.url || '');
					const ok = () => { setCopied(row.id); setTimeout(() => setCopied(''), 1600); };
					const bad = () => { setCopied('fail'); setTimeout(() => setCopied(''), 2600); };
					const manual = () => {
						try {
							const ta = document.createElement('textarea');
							ta.value = text;
							ta.setAttribute('readonly', 'readonly');
							ta.style.position = 'fixed';
							ta.style.top = '-1000px';
							ta.style.opacity = '0';
							document.body.appendChild(ta);
							ta.select();
							ta.setSelectionRange(0, text.length);
							const done = document.execCommand('copy');
							document.body.removeChild(ta);
							if (done) ok(); else bad();
						} catch (e) { bad(); }
					};
					if (navigator.clipboard && navigator.clipboard.writeText) {
						navigator.clipboard.writeText(text).then(ok).catch(manual);
					} else {
						manual();
					}
				};
								// 访问 IP 列表：进面板先拉一次，之后每 5 秒轻量刷新（只读，不写盘）
				React.useEffect(() => {
					let alive = true;
					const load = () => readClients().then((body) => {
						if (!alive || !body || body.ok !== true) return;
						setClients(Array.isArray(body.clients) ? body.clients : []);
						setBlacklistOn(body.blacklistEnabled === true);
						setScanOn(body.scanGuard === true);
					}).catch(() => { /* 拉不到就保持上一份 */ });
					load();
					const timer = setInterval(load, 5000);
					return () => { alive = false; clearInterval(timer); };
				}, []);
				const apply = (enabled) => {
					setBusy(true);
					setError('');
					writeState(enabled).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
						setState(body);
						if (body.port) setPortDraft(String(body.port));
						setAsking(false);
					}).catch((e) => setError(String((e && e.message) || e))).then(() => setBusy(false));
				};
				const savePort = () => {
					const n = Number(String(portDraft).trim());
					const fail = (msg) => { setPortBad(true); setPortMsg(msg); };
					if (!Number.isInteger(n)) return fail('端口必须是整数');
					if (n < 1024 || n > 65535) return fail('端口要在 1024–65535 之间');
					if (n === 3080) return fail('3080 是 DSH 自己的端口，反代不能占它');
					if (state && n === state.port) { setPortBad(false); setPortMsg('端口没变，还是 ' + n); return; }
					setPortBusy(true);
					setPortMsg('');
					writePort(n).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
						setState(body);
						setPortDraft(String(body.port));
						setPortBad(false);
						setPortMsg('已保存，正在切到 ' + body.port + ' 端口');
					}).catch((e) => fail(String((e && e.message) || e))).then(() => setPortBusy(false));
				};
				const applyPublic = (enabled) => {
					const fail = (msg) => { setPubBad(true); setPubMsg(msg); };
					const key = String(keyDraft).trim();
					if (enabled && key === '' && !(state && state.publicAccess === true)) {
						return fail('开启公网访问前必须输入访问密钥（至少 5 位字母或数字）');
					}
					if (key !== '' && !/^[A-Za-z0-9]{5,64}$/.test(key)) {
						return fail('访问密钥至少 5 位，只能包含英文字母和数字（拼音可以，符号不行）');
					}
					setPubBusy(true);
					setPubMsg('');
					setPubBad(false);
					writePublic(enabled, key === '' ? undefined : key).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
						setState(body);
						if (key !== '') setKeyDraft('');
						setPubMsg(enabled ? '公网访问已开启，用下面那条地址访问' : '公网访问已关闭');
					}).catch((e) => fail(String((e && e.message) || e))).then(() => setPubBusy(false));
				};
				const applyV6 = (enabled) => {
					setV6Busy(true);
					setV6Msg('');
					setV6Bad(false);
					writeIpv6(enabled).then((body) => {
						const stateShaped = body && typeof body.ipv6 === 'boolean';
						if (!body || (body.ok !== true && !stateShaped)) throw new Error((body && body.error) || '保存失败');
						setState(body);
						setAskV6(false);
						setV6Msg(enabled ? 'IPv6 监听已开启，正在重建监听' : 'IPv6 监听已关闭');
					}).catch((e) => { setV6Bad(true); setV6Msg(String((e && e.message) || e)); }).then(() => setV6Busy(false));
				};
				const applyHttps = (enabled) => {
					setHttpsBusy(true);
					setHttpsMsg('');
					setHttpsBad(false);
					writeHttps(enabled).then((body) => {
						const stateShaped = body && typeof body.https === 'boolean';
						if (!body || (body.ok !== true && !stateShaped)) throw new Error((body && body.error) || '保存失败');
						setState(body);
						setHttpsMsg(enabled ? 'HTTPS 已开启：访问地址变成了 https://，监听正在重建' : 'HTTPS 已关闭：访问地址退回 http://');
					}).catch((e) => { setHttpsBad(true); setHttpsMsg(String((e && e.message) || e)); }).then(() => setHttpsBusy(false));
				};
				const genCert = () => {
					const was = hasCert;
					setCertBusy(true);
					setHttpsMsg('');
					setHttpsBad(false);
					writeCert().then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '生成失败');
						setState(body);
						const cert = body.tls && body.tls.cert ? body.tls.cert : null;
						const verb = was ? '已重新生成' : '已生成';
						setHttpsMsg(cert
							? '自签证书' + verb + '，有效期至 ' + (cert.validTo || '未知') + '（还剩 ' + (cert.daysLeft != null ? cert.daysLeft : '?') + ' 天）'
							: '自签证书' + verb);
					}).catch((e) => { setHttpsBad(true); setHttpsMsg(String((e && e.message) || e)); }).then(() => setCertBusy(false));
				};
				const delCert = () => {
					const wasHttps = httpsOn;
					setCertDelBusy(true);
					setHttpsMsg('');
					setHttpsBad(false);
					writeCertDelete().then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '删除失败');
						setState(body);
						setHttpsMsg(wasHttps ? '自签证书已删除：HTTPS 已自动关闭，访问地址退回 http://' : '自签证书已删除');
					}).catch((e) => { setHttpsBad(true); setHttpsMsg(String((e && e.message) || e)); }).then(() => setCertDelBusy(false));
				};
				const applyAdbEnabled = (enabled) => {
					setAdbBusy(true);
					setAdbMsg('');
					setAdbBad(false);
					writeAdbEnabled(enabled).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
						setAdb(body);
						setAdbMsg(enabled ? '手机 ADB 已开启' : '手机 ADB 已关闭');
					}).catch((e) => { setAdbBad(true); setAdbMsg(String((e && e.message) || e)); }).then(() => setAdbBusy(false));
				};
				const pickAdbDevice = (row) => {
					if (row.ip) setAdbIp(row.ip);
					if (row.pairingPort) setAdbPort(String(row.pairingPort));
					if (row.connectPort) setAdbConnPort(String(row.connectPort));
					setAdbMsg('已填入 ' + row.ip + (row.pairingPort ? '（配对端口 ' + row.pairingPort + '）' : '') + (row.connectPort ? '（连接端口 ' + row.connectPort + '）' : '') + '，配对码还要你手输');
					setAdbBad(false);
				};
				const discoverAdbDevice = () => {
					setAdbDiscovering(true);
					setAdbBusy(true);
					setAdbMsg('');
					setAdbBad(false);
					setAdbFound([]);
					readAdbDiscover().then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '自动发现失败');
						const list = Array.isArray(body.devices) ? body.devices : [];
						if (list.length === 0) {
							setAdbBad(true);
							setAdbMsg('未发现设备，请确保手机停留在「使用配对码配对设备」页面（且开着「无线调试」、和这台机器在同一个 Wi-Fi）');
							return;
						}
						if (list.length === 1) { pickAdbDevice(list[0]); return; }
						setAdbFound(list);
						setAdbMsg('发现 ' + list.length + ' 台，点下面那行对应的手机填进去');
					}).catch((e) => { setAdbBad(true); setAdbMsg(String((e && e.message) || e)); }).then(() => { setAdbDiscovering(false); setAdbBusy(false); });
				};
				// 第 1 步：只配对。配对端口会随弹窗关闭失效，所以先把这一步单独做掉、给出成功反馈
				const pairAdb = () => {
					const ipText = adbIp.trim();
					const portText = adbPort.trim();
					const codeText = adbCode.trim();
					setAdbAsk(false);
					if (ipText === '' || portText === '' || !/^\d{6}$/.test(codeText)) {
						setAdbBad(true);
						setAdbMsg('第 1 步没填全：手机 IP、配对端口、6 位配对码都要填');
						return;
					}
					setAdbBusy(true);
					setAdbMsg('');
					setAdbBad(false);
					writeAdbPair(ipText, Number(portText), codeText).then((body) => {
						if (!body || body.ok !== true) {
							const hint = body && typeof body.hint === 'string' && body.hint !== '' ? body.hint : '';
							const detail = body && typeof body.detail === 'string' ? body.detail : '';
							setAdbBad(true);
							setAdbMsg(hint !== '' ? hint : ('配对失败，请检查输入信息是否正确' + (detail === '' ? '' : '：' + detail.slice(0, 120))));
							return;
						}
						setAdb(body);
						setAdbCode('');
						setAdbPaired(true);
						setAdbMsg('✅ 第 1 步完成：配对成功。接着把手机「无线调试」主页顶部「IP 地址和端口」里的那个端口填到下面的「连接端口」，再点「连接」（端口会变，越快越好）');
						// 配对完顺手探一下连接端口，探到就自动填好，省得主人再手输
						setAdbDiscovering(true);
						readAdbDiscover().then((found) => {
							const list = found && Array.isArray(found.devices) ? found.devices : [];
							const row = list.find((r) => r && r.ip === ipText);
							if (row && row.connectPort) {
								setAdbConnPort(String(row.connectPort));
								setAdbMsg('✅ 第 1 步完成：配对成功，还自动探到了连接端口 ' + row.connectPort + '（已经填好），直接点「连接」');
							}
						}).catch(() => { /* 探不到就手动填 */ }).then(() => setAdbDiscovering(false));
					}).catch(() => { setAdbBad(true); setAdbMsg('配对失败，请检查输入信息是否正确'); }).then(() => setAdbBusy(false));
				};
				// 第 2 步：只连接。配对完成后这里就是「填端口 → 点连接」，两秒的事
				const connectAdb = () => {
					const ipText = adbIp.trim();
					const connPortText = adbConnPort.trim();
					setAdbMsg('');
					setAdbBad(false);
					if (ipText === '') {
						setAdbBad(true);
						setAdbMsg('先在上面填手机 IP（或者点「自动发现设备与端口」）');
						return;
					}
					if (connPortText === '') {
						setAdbBad(true);
						setAdbMsg('第 2 步要先填「连接端口」——手机「无线调试」主页顶部「IP 地址和端口」里的那个数字');
						return;
					}
					setAdbBusy(true);
					writeAdbConnect(ipText, Number(connPortText)).then((body) => {
						if (!body || body.ok !== true) {
							const hint = body && typeof body.hint === 'string' && body.hint !== '' ? body.hint : '';
							setAdbBad(true);
							setAdbMsg(hint === '' ? '连接失败，请检查输入信息是否正确' : hint);
							return;
						}
						setAdb(body);
						setAdbMsg('已连上 ' + String(body.serial || ipText) + (body.model ? '（' + body.model + '）' : '') + '，可以让 AI 操作手机了');
					}).catch(() => { setAdbBad(true); setAdbMsg('连接失败，请检查输入信息是否正确'); }).then(() => setAdbBusy(false));
				};
				const disconnectAdb = () => {
					setAdbBusy(true);
					setAdbMsg('');
					setAdbBad(false);
					writeAdbDisconnect().then((body) => {
						if (!body || body.ok !== true) throw new Error('断开失败');
						setAdb(body);
						setAdbMsg('已断开手机连接');
					}).catch((e) => { setAdbBad(true); setAdbMsg(String((e && e.message) || e)); }).then(() => setAdbBusy(false));
				};
				// 移除：断开并清掉这台手机的配对记录（一部机器只连一部手机）
				const forgetAdb = () => {
					setAdbBusy(true);
					setAdbMsg('');
					setAdbBad(false);
					writeAdbForget().then((body) => {
						if (!body || body.ok !== true) throw new Error('移除失败');
						setAdb(body);
						setAdbIp('');
						setAdbPort('');
						setAdbCode('');
						setAdbConnPort('');
						setAdbPaired(false);
						setAdbFound([]);
						setAdbMsg('已移除这台手机的连接记录');
					}).catch((e) => { setAdbBad(true); setAdbMsg(String((e && e.message) || e)); }).then(() => setAdbBusy(false));
				};
				const applyBlock = (ip) => {
					setIpBusy(ip);
					setIpMsg('');
					setIpBad(false);
					postIp('/reproxy-lan/block', ip).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '添加失败');
						setState(body);
						setClients(Array.isArray(body.clients) ? body.clients : []);
						setBlacklistOn(body.blacklistEnabled === true);
						setIpMsg(body.added === false ? (ip + ' 已经在黑名单里，没有重复添加') : (ip + ' 已加入黑名单'));
					}).catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); }).then(() => setIpBusy(''));
				};
				const removeBlock = (ip) => {
					setIpBusy(ip);
					setIpMsg('');
					setIpBad(false);
					postIp('/reproxy-lan/unblock', ip).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '移除失败');
						setState(body);
						setClients(Array.isArray(body.clients) ? body.clients : []);
						setBlacklistOn(body.blacklistEnabled === true);
						setIpMsg(ip + ' 已移出黑名单');
					}).catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); }).then(() => setIpBusy(''));
				};
				const toggleBlacklist = () => {
					setIpBusy('switch');
					setIpMsg('');
					setIpBad(false);
					writeBlacklist(!blacklistOn).then((body) => {
						if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
						setState(body);
						setClients(Array.isArray(body.clients) ? body.clients : []);
						setBlacklistOn(body.blacklistEnabled === true);
						setIpMsg(body.blacklistEnabled ? '黑名单已打开' : '黑名单已关闭（名单保留）');
					}).catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); }).then(() => setIpBusy(''));
				};
				const toggleWhitelist = () => {
					setWhiteBusy(true);
					setIpMsg('');
					setIpBad(false);
					fetch('/reproxy-lan/whitelist/enabled', {
						method: 'POST',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify({ enabled: !(state && state.whitelistEnabled === true) })
					})
						.then((r) => r.json())
						.then((body) => {
							if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
							setState(body);
							setClients(Array.isArray(body.clients) ? body.clients : []);
							setIpMsg(body.whitelistEnabled === true ? '白名单模式已打开：只放行名单里的设备（黑名单自动关）' : '白名单模式已关闭（名单保留）');
						})
						.catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); })
						.then(() => setWhiteBusy(false));
				};
				const removeWhite = (ip) => {
					setIpBusy('u:' + ip);
					setIpMsg('');
					setIpBad(false);
					fetch('/reproxy-lan/unwhite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ip }) })
						.then((r) => r.json())
						.then((body) => {
							if (!body || body.ok !== true) throw new Error((body && body.error) || '移除失败');
							setState(body);
							setClients(Array.isArray(body.clients) ? body.clients : []);
							setIpMsg(ip + ' 已移出白名单');
						})
						.catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); })
						.then(() => setIpBusy(''));
				};
				const clearSeen = () => {
					setClearBusy(true);
					setIpMsg('');
					setIpBad(false);
					fetch('/reproxy-lan/clear', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
						.then((r) => r.json())
						.then((body) => {
							if (!body || body.ok !== true) throw new Error((body && body.error) || '清除失败');
							setState(body);
							setClients(Array.isArray(body.clients) ? body.clients : []);
							setIpMsg('已清除 ' + (body.cleared || 0) + ' 条访问记录（黑名单和白名单都保留）');
						})
						.catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); })
						.then(() => setClearBusy(false));
				};
				const toggleScan = () => {
					setScanBusy(true);
					setIpMsg('');
					setIpBad(false);
					fetch('/reproxy-lan/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: !scanOn }) })
						.then((r) => r.json())
						.then((body) => {
							if (!body || body.ok !== true) throw new Error((body && body.error) || '保存失败');
							setState(body);
							setClients(Array.isArray(body.clients) ? body.clients : []);
							setBlacklistOn(body.blacklistEnabled === true);
							setScanOn(body.scanGuard === true);
							setIpMsg(body.scanGuard === true ? '防扫描攻击已开启（黑名单总开关一并打开）' : '防扫描攻击已关闭');
						})
						.catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); })
						.then(() => setScanBusy(false));
				};
				const applyWhitelist = (ip) => {
					setIpBusy('w:' + ip); setIpMsg(''); setIpBad(false);
					writeWhitelist(ip)
						.then((b) => { setState(b); setIpMsg(ip + ' 已加入永久白名单（不再被拦，也不能在这里移除）'); })
						.catch((e) => { setIpBad(true); setIpMsg(String((e && e.message) || e)); })
						.then(() => setIpBusy(''));
				};
				const writeWhitelist = (ip) => fetch('/reproxy-lan/whitelist', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ ip })
				}).then((r) => r.json().then((b) => {
					if (!r.ok || !b || b.ok === false) throw new Error((b && b.error) || ('HTTP ' + r.status));
					return b;
				}));
				// 每行自己带「公网 / 内网」标签（用户要的排法：标签在 IP 前，末尾「添加」）
				const renderIpRow = (item, mode) => h('div', { key: (mode || 'b') + item.ip, className: 'reproxy-lan-ip' },
					h('span', { className: 'reproxy-lan-badge' + (item.private === true ? ' lan' : '') }, item.private === true ? '内网' : '公网'),
					h('div', { className: 'reproxy-lan-who' },
						h('div', { className: 'reproxy-lan-mac' }, 'MAC ' + (item.mac || '未知')),
						h('div', { className: 'reproxy-lan-dev' }, item.device || '未知设备'),
						h('div', { className: 'reproxy-lan-sub' }, item.ip + ' · 最近 ' + new Date(item.lastSeen).toLocaleTimeString() + ' · 共 ' + item.hits + ' 次'),
						Array.isArray(item.multiIps) && item.multiIps.length > 1
							? h('div', { className: 'reproxy-lan-dual' }, '双网络已开启 · IP ' + item.multiIps.join('、'))
							: null
					),
					item.scan === true ? h('span', { className: 'reproxy-lan-tag-scan' }, '攻击行为') : null,
					mode === 'w'
						? (item.whitelisted === true
							? h('span', { className: 'reproxy-lan-tag-white' }, '白名单')
							: h('button', {
								className: 'reproxy-lan-add reproxy-lan-add-white',
								type: 'button',
								disabled: ipBusy === ('w:' + item.ip),
								title: '加入永久白名单：不再被黑名单和防扫描拦',
								onClick: () => applyWhitelist(item.ip)
							}, ipBusy === ('w:' + item.ip) ? '加入中…' : '白名单'))
						: (item.whitelisted === true
							? null
							: h('button', {
								className: 'reproxy-lan-add',
								type: 'button',
								disabled: item.blocked || ipBusy === item.ip,
								title: '把这个 IP 拉进黑名单',
								onClick: () => applyBlock(item.ip)
							}, item.blocked ? '已在黑名单' : (ipBusy === item.ip ? '添加中…' : '添加')))
				);
				// 公网排前面、内网排后面，行内各自带标签，不再分两段标题
				const groupOf = (list, mode) => {
					const pub = list.filter((item) => item.private !== true);
					const lan = list.filter((item) => item.private === true);
					if (list.length === 0) {
						return [h('div', { key: 'empty' + (mode || ''), className: 'reproxy-lan-empty' }, '暂时没有记录')];
					}
					return pub.concat(lan).map((item) => renderIpRow(item, mode));
				};
				const setPubMsg2 = (text) => { setPubMsg(text || ''); setPubBad(true); };
				const on = !!(state && state.lanAccess);
				const port = state && state.port ? state.port : 8080;
				const adbOn = adb !== null && adb.enabled === true;
				const adbReady = adb === null || adb.available !== false;
				const adbConnected = adb !== null && adb.connected === true;
				const blockedIps = state && Array.isArray(state.blockedIps) ? state.blockedIps : [];
				const whitelistIps = state && Array.isArray(state.whitelist) ? state.whitelist : [];
				const scanBlockedIps = state && Array.isArray(state.scanBlocked) ? state.scanBlocked : [];
				const status = state === null ? '读取中…' : (on ? '已开启：同一网络里的设备都能直接进入 0.0.0.0:' + port : '已关闭：只有本机能打开 127.0.0.1:' + port);
				const httpsOn = state !== null && state.https === true;
				const tlsInfo = state && state.tls ? state.tls : null;
				const certInfo = tlsInfo && tlsInfo.cert ? tlsInfo.cert : null;
				const hasCert = !!(tlsInfo && tlsInfo.hasCert);
				const protoNow = httpsOn && hasCert ? 'https' : 'http';
				const certText = hasCert && certInfo
					? '证书已生成：' + (certInfo.subject || 'CN=dsh-reverse-proxy') + '，有效期至 ' + (certInfo.validTo || '未知') + '（还剩 ' + (certInfo.daysLeft != null ? certInfo.daysLeft : '?') + ' 天）'
					: '还没有证书——点「生成自签证书」生成一份，会自动带上这台机器的 IP。';
				return h('div', { className: 'reproxy-lan' },
					h('style', { 'data-plugin': 'dsh-plugin-reverse-proxy-lan' }, STYLE),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', null,
							h('div', { className: 'reproxy-lan-title' }, '局域网访问'),
							h('div', { className: 'reproxy-lan-desc' }, '默认只允许这台机器自己打开 ' + port + ' 端口。开启后同一 Wi-Fi / 局域网里的任何设备都能直接进入 DSH 后台，不需要登录——请在开启前确认周围没有不可信设备。'),
							h('a', {
								className: 'reproxy-lan-link',
								style: { marginTop: '10px' },
								href: 'https://qm.qq.com/q/X5L0ZDvCYc',
								target: '_blank',
								rel: 'noopener noreferrer'
							}, '联系插件官方作者'),
							h('button', {
								className: 'reproxy-lan-link',
								style: { marginTop: '10px', marginLeft: '8px' },
								type: 'button',
								onClick: () => setSponsor(true)
							}, '赞助作者'),
							h('div', { className: 'reproxy-lan-meta', style: { marginTop: '8px', fontSize: '11.5px', lineHeight: '1.6' } },
								'自愿赞助，插件依然免费使用。作者为了做出现在这个效果花了很多时间，可以的话支持一下吧，非常感谢。')
						),
						h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '10px' } },
							h('span', { className: 'reproxy-lan-state' }, state === null ? '' : (on ? '已开启' : '已关闭')),
							h('button', {
								className: 'reproxy-lan-switch' + (on ? ' on' : ''),
								type: 'button',
								'aria-pressed': on ? 'true' : 'false',
								disabled: busy || state === null,
								title: on ? '点击关闭局域网访问' : '点击开启局域网访问',
								onClick: () => setAsking(true)
							}, h('i'))
						)
					),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', null,
							h('div', { className: 'reproxy-lan-title' }, 'HTTPS（自签证书）'),
							h('div', { className: 'reproxy-lan-desc' }, '开启后更安全，但浏览器可能会提示证书不可信，点「继续」即可。公网环境建议开启，局域网没必要。'),
							h('div', { className: 'reproxy-lan-meta', style: { marginTop: '6px' } }, '开启后自动把访问地址变成HTTPS'),
							h('div', { className: 'reproxy-lan-meta', style: { marginTop: '2px' } }, certText)
						),
						h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '10px' } },
								h('button', {
									className: 'reproxy-lan-link',
									type: 'button',
									disabled: certBusy || certDelBusy,
									title: hasCert ? '重新生成一份自签证书（覆盖旧的，证书里会带上这台机器的内网/公网 IP）' : '生成一份自签证书（证书里会带上这台机器的内网/公网 IP）',
									onClick: () => genCert()
								}, certBusy ? (hasCert ? '重新生成中…' : '生成中…') : (hasCert ? '重新生成' : '生成自签证书')),
								hasCert ? h('button', {
									className: 'reproxy-lan-link',
									type: 'button',
									style: { borderColor: 'rgba(255,107,107,.45)', background: 'rgba(255,107,107,.12)', color: '#ff9b9b' },
									disabled: certDelBusy || certBusy,
									title: '删除自签证书（HTTPS 会一起关掉，访问地址退回 http://）',
									onClick: () => delCert()
								}, certDelBusy ? '删除中…' : '删除证书') : null,
								h('span', { className: 'reproxy-lan-state' }, state !== null ? (httpsOn ? '已开启' : '已关闭') : ''),
								h('button', {
									className: 'reproxy-lan-switch' + (httpsOn ? ' on' : ''),
									type: 'button',
									'aria-pressed': httpsOn ? 'true' : 'false',
									disabled: httpsBusy || state === null || !on,
									title: !on ? '先打开上面的「局域网访问」总开关' : (httpsOn ? '点击关闭 HTTPS' : '点击开启 HTTPS（访问地址会变成 https://）'),
									onClick: () => applyHttps(!httpsOn)
								}, h('i'))
							),
						httpsMsg === '' ? null : h('div', { className: httpsBad ? 'reproxy-lan-err' : 'reproxy-lan-ok' }, httpsMsg)
					),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', null,
							h('div', { className: 'reproxy-lan-title' }, 'IPv6 监听（默认关闭）'),
							h('div', { className: 'reproxy-lan-desc' }, '开启后除了 IPv4，还会多绑一条 [::]:' + port + '，走 IPv6 的设备也能进。很多宽带的 IPv6 没有 NAT，外面的设备可能直接连进来 —— 不确定就先别开。')
						),
						h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '10px' } },
							h('span', { className: 'reproxy-lan-state' }, state !== null && state.ipv6 === true ? '已开启' : '已关闭'),
							h('button', {
								className: 'reproxy-lan-switch' + (state && state.ipv6 === true ? ' on' : ''),
								type: 'button',
								'aria-pressed': state && state.ipv6 === true ? 'true' : 'false',
								disabled: v6Busy || state === null || !on,
								title: !on ? '先打开上面的「局域网访问」总开关' : (state && state.ipv6 === true ? '点击关闭 IPv6 监听' : '点击开启 IPv6 监听（会先弹出安全提示）'),
								onClick: () => setAskV6(true)
							}, h('i'))
						)
					),
					v6Msg === '' ? null : h('div', { className: v6Bad ? 'reproxy-lan-err' : 'reproxy-lan-ok' }, v6Msg),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', { className: 'reproxy-lan-head' },
							h('div', null,
								h('div', { className: 'reproxy-lan-title' }, '连接手机 ADB', h('span', { className: 'reproxy-lan-tag-exp' }, '实验性功能')),
								h('div', { className: 'reproxy-lan-desc' }, '连接手机 ADB，让你的 AI 操作手机。手机要安卓 11 以上、和这台机器在同一个局域网、打开「开发者选项」和「无线调试」；配对码和「配对端口」在手机的「无线调试 → 使用配对码配对设备」弹窗里看；「连接端口」是无线调试主页顶部「IP 地址和端口」那个数字（和配对端口不一样），不确定就留空。不会开的自己搜一下教程，或者到交流群问。')
							),
							h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '10px' } },
								h('span', { className: 'reproxy-lan-state' }, adbOn ? '已开启' : '已关闭'),
								h('button', {
									className: 'reproxy-lan-switch' + (adbOn ? ' on' : ''),
									type: 'button',
									'aria-pressed': adbOn ? 'true' : 'false',
									disabled: adbBusy || adb === null,
									title: adbOn ? '点击关闭手机 ADB' : '点击开启手机 ADB',
									onClick: () => applyAdbEnabled(!adbOn)
								}, h('i'))
							)
						),
						h('div', { className: 'reproxy-lan-adb' },
							h('span', { className: 'reproxy-lan-meta' }, '① 配对'),
							h('button', {
								className: 'reproxy-lan-random',
								type: 'button',
								disabled: adbBusy || !adbOn,
								onClick: discoverAdbDevice
							}, adbDiscovering ? '🔍 正在发现…' : '🔍 自动发现'),
							h('input', {
								className: 'reproxy-lan-input',
								type: 'text',
								placeholder: '手机 IP',
								value: adbIp,
								disabled: adbBusy || !adbOn,
								onChange: (e) => setAdbIp(e.target.value)
							}),
							h('input', {
								className: 'reproxy-lan-input narrow',
								type: 'text',
								inputMode: 'numeric',
								placeholder: '配对端口',
								value: adbPort,
								disabled: adbBusy || !adbOn,
								onChange: (e) => setAdbPort(e.target.value)
							}),
							h('input', {
								className: 'reproxy-lan-input narrow',
								type: 'text',
								inputMode: 'numeric',
								placeholder: '配对码',
								value: adbCode,
								disabled: adbBusy || !adbOn,
								onChange: (e) => setAdbCode(e.target.value)
							}),
							h('button', {
								className: 'reproxy-lan-save',
								type: 'button',
								disabled: adbBusy || !adbOn || !adbReady,
								onClick: () => setAdbAsk(true)
							}, adbBusy ? '处理中…' : (adbPaired ? '重新配对' : '配对'))
						),
						h('div', { className: 'reproxy-lan-adb' },
							h('span', { className: 'reproxy-lan-meta' }, '② 连接'),
							h('input', {
								className: 'reproxy-lan-input narrow',
								type: 'text',
								inputMode: 'numeric',
								placeholder: '连接端口',
								value: adbConnPort,
								disabled: adbBusy || !adbOn,
								onChange: (e) => setAdbConnPort(e.target.value),
								onKeyDown: (e) => {
									if (e.key === 'Enter' || e.keyCode === 13) {
										e.preventDefault();
										connectAdb();
									}
								}
							}),
							h('button', {
								className: 'reproxy-lan-save',
								type: 'button',
								disabled: adbBusy || !adbOn || !adbReady,
								onClick: connectAdb
							}, adbBusy ? '连接中…' : (adbConnected ? '重新连接' : '连接')),
							adbConnected ? h('button', {
								className: 'reproxy-lan-random',
								type: 'button',
								disabled: adbBusy,
								onClick: disconnectAdb
							}, '断开') : null,
							h('span', {
								style: {
									display: 'inline-flex',
									alignItems: 'center',
									gap: '8px',
									padding: '4px 10px',
									borderRadius: '999px',
									background: 'rgba(255,255,255,.06)',
									border: '1px solid rgba(255,255,255,.14)',
									fontSize: '12px',
									lineHeight: '18px'
								},
								title: adbConnected ? 'AI 现在能操作这台手机' : (adbPaired ? '已配对，填好连接端口点「连接」' : '还没有配对过手机')
							},
								h('i', {
									style: {
										width: '7px',
										height: '7px',
										borderRadius: '50%',
										display: 'inline-block',
										background: adbConnected ? '#3ddc84' : (adbPaired ? '#f0b429' : 'rgba(255,255,255,.35)')
									}
								}),
								h('span', { style: { color: adbConnected ? '#8ff0b8' : (adbPaired ? '#ffd479' : 'rgba(230,232,238,.6)') } },
									adbConnected ? '已连接' : (adbPaired ? '已配对' : '未配对')),
								h('span', { style: { color: 'rgba(230,232,238,.85)' } }, adbIp.trim() === '' ? '未选择手机' : adbIp.trim()),
								adbPaired || adbConnected ? h('button', {
									type: 'button',
									disabled: adbBusy,
									title: '断开并清掉这台手机的记录',
									onClick: forgetAdb,
									style: {
										border: '1px solid rgba(255,255,255,.2)',
										background: 'transparent',
										color: 'rgba(230,232,238,.85)',
										borderRadius: '999px',
										padding: '0 8px',
										fontSize: '12px',
										lineHeight: '18px',
										cursor: 'pointer'
									}
								}, '移除') : null
							)
						),
						adbFound.length === 0 ? null : h('div', { className: 'reproxy-lan-scroll' },
							adbFound.map((row) => h('div', { key: row.ip, className: 'reproxy-lan-row', style: { alignItems: 'center', padding: '8px 10px' } },
								h('div', null,
									h('div', { className: 'reproxy-lan-meta' }, (row.name || row.host || '安卓设备') + ' · ' + row.ip),
									h('div', { className: 'reproxy-lan-meta' }, (row.pairingPort ? '配对端口 ' + row.pairingPort : '没看到配对服务') + ' / ' + (row.connectPort ? '连接端口 ' + row.connectPort : '没看到连接服务'))
								),
								h('div', { className: 'reproxy-lan-ctl' },
									h('button', { className: 'reproxy-lan-save', type: 'button', onClick: () => pickAdbDevice(row) }, '用这台')
								)
							))
						),
						adbReady ? null : h('div', { className: 'reproxy-lan-err' }, '这台机器上没装 adb，装好 adb 之后才能连手机'),
						adbMsg === '' ? null : h('div', { className: adbBad ? 'reproxy-lan-err' : 'reproxy-lan-ok' }, adbMsg),
					),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', null,
							h('div', { className: 'reproxy-lan-title' }, '监听端口'),
							h('div', { className: 'reproxy-lan-desc' }, '默认 8080。改完点「保存」立即生效，不用重启 dsh，重启后也会保留。允许 1024–65535，不能占用 3080。')
						),
						h('div', { className: 'reproxy-lan-port', style: { marginTop: '10px' } },
							h('input', {
								className: 'reproxy-lan-input',
								type: 'number',
								min: 1024,
								max: 65535,
								value: portDraft,
								disabled: portBusy || state === null,
								placeholder: '8080',
								onChange: (e) => { setPortDraft(e.target.value); setPortMsg(''); setPortBad(false); }
							}),
							h('button', {
								className: 'reproxy-lan-save',
								type: 'button',
								disabled: portBusy || state === null,
								onClick: savePort
							}, portBusy ? '保存中…' : '保存')
						)
					),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', { style: { width: '100%', minWidth: 0 } },
							h('div', { className: 'reproxy-lan-title' }, '额外端口转发'),
							h('div', { className: 'reproxy-lan-desc' }, '有些插件/服务只监听 127.0.0.1（比如自己的小面板、别的 Web 工具），外面进不去。把它的端口填进来点「添加」，就能从外面访问了——注意走的是路径，不是另开一个端口：' + protoNow + '://<机器IP>:<上面那个端口>/@18787/ 。公网那边按「公网访问」的规则走（开了要密钥，没开只有内网能进）。最多 12 个，8080 和本端口不能填。'),
							h('div', { className: 'reproxy-lan-port', style: { marginTop: '10px' } },
								h('input', {
									className: 'reproxy-lan-input',
									type: 'number',
									min: 1024,
									max: 65535,
									placeholder: '例如 18787',
									value: fwdDraft,
									onChange: (e) => { setFwdDraft(e.target.value); setFwdMsg(''); setFwdBad(false); }
								}),
								h('button', {
									className: 'reproxy-lan-save',
									type: 'button',
									disabled: fwdBusy !== '' || state === null,
									onClick: () => {
										const target = Number(String(fwdDraft).trim());
										if (!Number.isInteger(target) || target < 1024 || target > 65535) { setFwdBad(true); setFwdMsg('端口要填 1024–65535 之间的整数'); return; }
										setFwdBusy('add');
										writeForward(target, false).then((body) => {
											setFwdBusy('');
											if (!body || body.ok !== true) { setFwdBad(true); setFwdMsg((body && body.error) || '添加失败'); return; }
											setState(body);
											setFwdDraft('');
											setFwdBad(false);
											setFwdMsg(body.added === false ? ('端口 ' + target + ' 已经在列表里了') : ('已添加 ' + target));
										}).catch((e) => { setFwdBusy(''); setFwdBad(true); setFwdMsg(String((e && e.message) || e)); });
									}
								}, fwdBusy === 'add' ? '添加中…' : '添加')
							),
							h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '10px', justifyContent: 'flex-start' } },
								h('span', { className: 'reproxy-lan-state' }, '转发开关（无需求请勿开启）'),
								h('button', {
									className: 'reproxy-lan-switch' + (state && state.forwardsEnabled ? ' on' : ''),
									type: 'button',
									'aria-pressed': state && state.forwardsEnabled ? 'true' : 'false',
									disabled: fwdBusy !== '' || state === null || !on,
									title: !on ? '先打开上面的「局域网访问」总开关' : (state && state.forwardsEnabled ? '点击关闭端口转发' : '点击开启端口转发'),
									onClick: () => {
										const next = !(state && state.forwardsEnabled === true);
										setFwdBusy('toggle');
										writeForwardsEnabled(next).then((body) => {
											setFwdBusy('');
											if (!body || body.ok !== true) { setFwdBad(true); setFwdMsg((body && body.error) || '保存失败'); return; }
											setState(body);
											setFwdBad(false);
											setFwdMsg(next ? '端口转发已开启' : '端口转发已关闭');
										}).catch((e) => { setFwdBusy(''); setFwdBad(true); setFwdMsg(String((e && e.message) || e)); });
									}
								}, h('i'))
							),
							on ? null : h('div', { className: 'reproxy-lan-meta', style: { marginTop: '6px' } }, '总开关关着时端口只监听 127.0.0.1，转发开关点不动 —— 先打开上面的「局域网访问」。'),
							(state && Array.isArray(state.forwards) && state.forwards.length > 0)
								? h('div', { className: 'reproxy-lan-fwchips' },
									state.forwards.map((p) => h('span', { className: 'reproxy-lan-fwchip', key: p },
										'@' + p,
										h('button', {
											type: 'button',
											disabled: fwdBusy !== '',
											onClick: () => {
												setFwdBusy('del' + p);
												writeForward(p, true).then((body) => {
													setFwdBusy('');
													if (!body || body.ok !== true) { setFwdBad(true); setFwdMsg((body && body.error) || '移除失败'); return; }
													setState(body);
													setFwdBad(false);
													setFwdMsg('已移除 ' + p);
												}).catch((e) => { setFwdBusy(''); setFwdBad(true); setFwdMsg(String((e && e.message) || e)); });
											}
										}, '移除')
									))
								)
								: h('div', { className: 'reproxy-lan-meta', style: { marginTop: '8px' } }, '还没添加端口。'),
							fwdMsg === '' ? null : h('div', { className: fwdBad ? 'reproxy-lan-err' : 'reproxy-lan-ok', style: { marginTop: '8px' } }, fwdMsg)
						)
					),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', { className: 'reproxy-lan-title' }, '黑名单'),
						h('div', { className: 'reproxy-lan-desc' }, '黑名单模式：这些 IP 会被拦（403），其它设备照常进。与白名单互斥——开白名单这里自动关；一键清除不会动这份名单。'),
						blockedIps.length === 0
							? h('div', { className: 'reproxy-lan-meta' }, '名单是空的')
							: h('div', { className: 'reproxy-lan-chips reproxy-lan-scroll', style: { flexDirection: 'row', flexWrap: 'wrap' } },
								blockedIps.map((ip) => h('span', { key: ip, className: 'reproxy-lan-chip' },
									ip,
									scanBlockedIps.indexOf(ip) !== -1 ? h('span', { className: 'reproxy-lan-tag-scan' }, '攻击行为') : null,
									h('button', { type: 'button', disabled: ipBusy === ip, onClick: () => removeBlock(ip) }, ipBusy === ip ? '…' : '移除')
								))
							),
							clients.length === 0
								? null
								: h('div', { className: 'reproxy-lan-meta' }, '最近连过这个端口的设备：点「添加」把它的 IP 拉进黑名单（被拉黑的设备只看到 403，直到在这里移除）。'),
							clients.length === 0
								? h('div', { className: 'reproxy-lan-empty' }, '还没有记录（有人访问后台后才会出现）')
								: h('div', { className: 'reproxy-lan-scroll' }, groupOf(clients)),
							h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '14px' } },
								h('span', { className: 'reproxy-lan-state' }, '黑名单开关'),
								h('button', {
									className: 'reproxy-lan-switch' + (blacklistOn ? ' on' : ''),
									type: 'button',
									'aria-pressed': blacklistOn ? 'true' : 'false',
									disabled: ipBusy === 'switch',
									title: blacklistOn ? '点击关闭黑名单（名单保留）' : '点击打开黑名单',
									onClick: toggleBlacklist
								}, h('i')),
								h('button', {
									className: 'reproxy-lan-clear',
									type: 'button',
									disabled: clearBusy,
									title: '清空「最近访问」列表；已加入黑名单的 IP 不会被清除',
									onClick: clearSeen
								}, clearBusy ? '清除中…' : '一键清除')
							),
							h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '8px' } },
								h('span', { className: 'reproxy-lan-state' }, '防扫描攻击（无需求请勿开启）'),
								h('button', {
									className: 'reproxy-lan-switch' + (scanOn ? ' on' : ''),
									type: 'button',
									'aria-pressed': scanOn ? 'true' : 'false',
									disabled: scanBusy,
									title: '开启后识别到扫描/攻击行为会自动把来源 IP 拉黑（Kali 系统直接拉黑）',
									onClick: toggleScan
								}, h('i'))
							),
							h('div', { className: 'reproxy-lan-meta', style: { marginTop: '4px', fontSize: '11.5px', lineHeight: '1.5' } }, '开启后自动拉黑扫描来源（Kali 直接拉黑）；同一局域网设备只记日志、不自动拉黑。'),
							ipMsg ? h('div', { className: ipBad ? 'reproxy-lan-err' : 'reproxy-lan-ok', style: { marginTop: '8px' } }, ipMsg) : null
					),
					h('div', { className: 'reproxy-lan-row reproxy-lan-card' },
						h('div', { className: 'reproxy-lan-title' }, '白名单'),
						h('div', { className: 'reproxy-lan-desc' }, '白名单模式：名单里的设备才能进后台，不在名单里的一律 403。本机 127.0.0.1 永久在白名单、不能移除。与上面的黑名单互斥——开一个另一个自动关；一键清除只清「最近访问」，不动这份名单。'),
						h('div', { className: 'reproxy-lan-chips reproxy-lan-scroll', style: { flexDirection: 'row', flexWrap: 'wrap' } },
								[h('span', { key: '__local', className: 'reproxy-lan-chip reproxy-lan-chip-white' },
									'127.0.0.1',
									h('span', { className: 'reproxy-lan-tag-white' }, '本机 · 永久')
								)].concat(whitelistIps.filter((ip) => ip !== '127.0.0.1').map((ip) => h('span', { key: ip, className: 'reproxy-lan-chip reproxy-lan-chip-white' },
									ip,
									h('span', { className: 'reproxy-lan-tag-white' }, '白名单'),
									h('button', { type: 'button', disabled: ipBusy === ('u:' + ip), onClick: () => removeWhite(ip) }, ipBusy === ('u:' + ip) ? '…' : '移除')
								)))
							),
						clients.length === 0
							? null
							: h('div', { className: 'reproxy-lan-meta' }, '从访问记录里挑：点「白名单」加到上面那份名单里'),
						clients.length === 0
							? null
							: h('div', { className: 'reproxy-lan-scroll' }, groupOf(clients, 'w')),
						h('div', { className: 'reproxy-lan-ctl reproxy-lan-ctl-wrap', style: { marginTop: '10px' } },
							h('span', { className: 'reproxy-lan-state' }, '白名单开关（只放行名单里的设备）'),
							h('button', {
								className: 'reproxy-lan-switch' + (state && state.whitelistEnabled === true ? ' on' : ''),
								type: 'button',
								'aria-pressed': state && state.whitelistEnabled === true ? 'true' : 'false',
								disabled: whiteBusy,
								title: '打开＝只放行名单里的设备（本机永远放行），并把黑名单关掉',
								onClick: toggleWhitelist
							}, h('i'))
						),
						h('div', { className: 'reproxy-lan-meta', style: { marginTop: '4px', fontSize: '11.5px', lineHeight: '1.5' } },
							state && state.whitelistEnabled === true ? '当前开着：只有名单里的设备能进后台，其它设备一律 403。' : '当前关着：名单保留但不生效，所有设备照常访问。')
					),
					portMsg ? h('div', { className: portBad ? 'reproxy-lan-err' : 'reproxy-lan-ok' }, portMsg) : null,
					h('div', { className: 'reproxy-lan-meta' }, status),
					state && state.updatedAt ? h('div', { className: 'reproxy-lan-meta' }, '上次修改：' + state.updatedAt + '（' + (state.updatedBy || 'unknown') + '）') : null,
					h('div', { className: 'reproxy-lan-note' },
						h('b', null, '多窗口限制：'),
						'同一浏览器暂时只能开一个窗口访问——第二块窗口会卡在加载、聊天记录出不来，',
						'关掉其他窗口或断网重连才会恢复。这是 DSH 官方的身份模型（一个浏览器 = 一份连接，',
						'只接一条能回答的事件流），插件层绕不过去，要等官方放开；',
						'手机和电脑各开一个、或其中一个用无痕窗口，都不受影响。'
					),
					error ? h('div', { className: 'reproxy-lan-err' }, error) : null,
					sponsor ? h('div', {
						className: 'reproxy-lan-mask',
						onClick: () => setSponsor(false),
						style: { cursor: 'zoom-out', padding: '24px' }
					}, h('img', {
						src: '/reproxy-lan/sponsor',
						alt: '赞助作者的赞赏码',
						style: {
							maxWidth: 'min(520px, 92vw)',
							maxHeight: '86vh',
							borderRadius: '14px',
							boxShadow: '0 24px 64px rgba(0,0,0,.55)',
							display: 'block'
						},
						onClick: (e) => { if (e && e.stopPropagation) e.stopPropagation() }
					})) : null,
					askV6 ? h('div', { className: 'reproxy-lan-mask' },
						h('div', { className: 'reproxy-lan-card' },
							h('h3', null, IPV6_WARNING_TITLE),
							h('p', null, IPV6_WARNING_LINES[0]),
							h('p', null, IPV6_WARNING_LINES[1]),
							h('p', null, IPV6_WARNING_LINES[2]),
							h('p', null, h('strong', null, state && state.ipv6 === true ? '这次点击会关闭 IPv6 监听。' : '这次点击会额外绑定 [::]，确定要继续吗？')),
							h('div', { className: 'reproxy-lan-actions' },
								h('button', { className: 'reproxy-lan-btn', type: 'button', disabled: v6Busy, onClick: () => setAskV6(false) }, '取消'),
								h('button', { className: 'reproxy-lan-btn primary', type: 'button', disabled: v6Busy, onClick: () => applyV6(!(state && state.ipv6 === true)) }, v6Busy ? '处理中…' : '确定')
							)
						)
					) : null,
					adbAsk ? h('div', { className: 'reproxy-lan-mask' },
						h('div', { className: 'reproxy-lan-card' },
							h('h3', null, '配对这台手机？'),
							h('p', null, '连上之后，跑在这台机器上的 AI 就能读写你手机上的东西：看屏幕、点按、输入文字、装应用、传文件。'),
							h('p', null, '只在你自己的局域网里用，别在公共 Wi-Fi 下连；手机那边弹「允许这台电脑调试吗」时，确认是这台机器再点允许。'),
							h('p', null, '用完了点「断开」，或者把手机的「无线调试」关掉，AI 就碰不到手机了。'),
							h('p', null, h('strong', null, '现在要对 ' + (adbIp.trim() === '' ? '这台手机' : adbIp.trim()) + ' 发起配对吗？配对完再填「连接端口」点连接。')),
							h('div', { className: 'reproxy-lan-actions' },
								h('button', { className: 'reproxy-lan-btn', type: 'button', disabled: adbBusy, onClick: () => setAdbAsk(false) }, '取消'),
								h('button', { className: 'reproxy-lan-btn primary', type: 'button', disabled: adbBusy, onClick: pairAdb }, '确定配对')
							)
						)
					) : null,
					asking ? h('div', { className: 'reproxy-lan-mask' },
						h('div', { className: 'reproxy-lan-card' },
							h('h3', null, LAN_WARNING_TITLE),
							h('p', null, LAN_WARNING_LINES[0]),
							h('p', null, LAN_WARNING_LINES[1]),
							h('p', null, LAN_WARNING_LINES[2]),
							h('p', null, h('strong', null, on ? '这次点击会关闭局域网访问：其他设备会立刻断开。' : '这次点击会开放访问：确定要继续吗？')),
							h('div', { className: 'reproxy-lan-actions' },
								h('button', { className: 'reproxy-lan-btn', type: 'button', disabled: busy, onClick: () => setAsking(false) }, '取消'),
								h('button', { className: 'reproxy-lan-btn primary', type: 'button', disabled: busy, onClick: () => apply(!on) }, busy ? '处理中…' : '确定')
							)
						)
					) : null
				);
			}
			return { inject: ['slots'], apply: (ctx) => {
				const register = () => {
					const slots = ctx && typeof ctx.get === 'function' ? ctx.get('slots') : undefined;
					if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') return false;
					slots.inject('settings.section', () => slots.register({ name: 'settings.section', id: 'reproxy-lan', order: 30, label: '局域网访问' }, () => h(Panel)));
					// 插件详情页也挂一份（插件 → 反向代理）：设置页被别的插件挤掉时还能从这里进
					try {
						slots.inject('plugins.bundle.config', () => slots.register({ name: 'plugins.bundle.config', key: 'dsh-plugin-reverse-proxy' }, () => h(Panel)));
					} catch (e) { /* 宿主没这个槽就算了 */ }
					console.log('[reproxy-lan] 设置面板已注册');
					return true;
				};
				try {
					if (register()) return;
				} catch (e) {
					console.warn('[reproxy-lan] register failed', e);
				}
				console.log('[reproxy-lan] slots 还没就绪，开始重试');
				let tries = 0;
				const timer = setInterval(() => {
					tries += 1;
					try { if (register() || tries > 50) clearInterval(timer); } catch (e) { clearInterval(timer); console.warn('[reproxy-lan] register retry failed', e); }
				}, 200);
			} };
		};
		// 面板定义提前到这里：分支里的 return 会跳过函数体后半段，晚定义会 TDZ
    // rc21: official dsh-client-connection-rc21/package.json factory; selected only by an explicit host profile.
    if (profile === "carrier-neutral-v4") {
      return __withPanel(((require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		//#region ../../../vendor/cosmokit/lib/index.js
		/** Return true when a value is `null` or `undefined`. */
		function isNullable(value) {
			return value === null || value === void 0;
		}
		/** Return true for non-array object values. */
		function isPlainObject(data) {
			return data && typeof data === "object" && !Array.isArray(data);
		}
		/** Filter object entries and return a new object. */
		function filterKeys(object, filter) {
			return Object.fromEntries(Object.entries(object).filter(([key, value]) => filter(key, value)));
		}
		/** Map object values while preserving the original key set. */
		function mapValues(object, transform) {
			return Object.fromEntries(Object.entries(object).map(([key, value]) => [key, transform(value, key)]));
		}
		/** Pick selected keys from an object, optionally including `undefined` values. */
		function pick(source, keys, forced) {
			if (!keys) return { ...source };
			const result = {};
			for (const key of keys) if (forced || source[key] !== void 0) result[key] = source[key];
			return result;
		}
		/** Shared config references used by schema validators and plugin runtimes. */
		const write = Symbol.for("cosmokit.volatile.write");
		function snapshot(value, ancestors = /* @__PURE__ */ new Set()) {
			if (typeof value === "function") throw new TypeError("volatile config cannot contain functions");
			if (value === null || typeof value !== "object") return value;
			if (ancestors.has(value)) throw new TypeError("volatile config cannot contain cycles");
			ancestors.add(value);
			try {
				if (Array.isArray(value)) return Object.freeze(value.map((item) => snapshot(item, ancestors)));
				if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new TypeError("volatile config objects must be plain objects or arrays");
				return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, snapshot(item, ancestors)])));
			} finally {
				ancestors.delete(value);
			}
		}
		/**
		* Create a detached reference containing an immutable copy of the supplied data.
		* @param value - validated config data; class instances and functions are unsupported.
		* @returns a reference whose value is updated only by its owning runtime.
		*/
		function createVolatile(value) {
			let current = snapshot(value);
			return Object.freeze({
				get: () => current,
				[write]: (value) => {
					current = value;
				}
			});
		}
		/**
		* Identify references across ESM/CJS copies of the shared library.
		* @param value - a parsed config value.
		* @returns whether the value implements the shared reference protocol.
		*/
		function isVolatile(value) {
			return typeof value === "object" && value !== null && write in value;
		}
		/** Test values using `instanceof` with a `toStringTag` fallback. */
		function is(type, value) {
			if (arguments.length === 1) return (value) => is(type, value);
			return type in globalThis && value instanceof globalThis[type] || Object.prototype.toString.call(value).slice(8, -1) === type;
		}
		function isArrayBufferLike(value) {
			return is("ArrayBuffer", value) || is("SharedArrayBuffer", value);
		}
		function isArrayBufferSource(value) {
			return isArrayBufferLike(value) || ArrayBuffer.isView(value);
		}
		/** Binary source detection and base64/hex conversion helpers. */
		var Binary;
		(function(Binary) {
			Binary.is = isArrayBufferLike;
			Binary.isSource = isArrayBufferSource;
			function fromSource(source) {
				if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
				else return source;
			}
			Binary.fromSource = fromSource;
			function toBase64(source) {
				source = fromSource(source);
				if (typeof Buffer !== "undefined") return Buffer.from(source).toString("base64");
				let binary = "";
				const bytes = new Uint8Array(source);
				for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
				return btoa(binary);
			}
			Binary.toBase64 = toBase64;
			function fromBase64(source) {
				if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "base64"));
				return Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
			}
			Binary.fromBase64 = fromBase64;
			function toHex(source) {
				source = fromSource(source);
				if (typeof Buffer !== "undefined") return Buffer.from(source).toString("hex");
				return Array.from(new Uint8Array(source), (byte) => byte.toString(16).padStart(2, "0")).join("");
			}
			Binary.toHex = toHex;
			function fromHex(source) {
				if (typeof Buffer !== "undefined") return fromSource(Buffer.from(source, "hex"));
				const hex = source.length % 2 === 0 ? source : source.slice(0, source.length - 1);
				const buffer = [];
				for (let i = 0; i < hex.length; i += 2) buffer.push(parseInt(`${hex[i]}${hex[i + 1]}`, 16));
				return Uint8Array.from(buffer).buffer;
			}
			Binary.fromHex = fromHex;
		})(Binary || (Binary = {}));
		Binary.fromBase64;
		Binary.toBase64;
		Binary.fromHex;
		Binary.toHex;
		/** Deep-clone common JavaScript values while preserving prototypes and cycles. */
		function clone(source, refs = /* @__PURE__ */ new Map()) {
			if (!source || typeof source !== "object") return source;
			if (is("Date", source)) return new Date(source.valueOf());
			if (is("RegExp", source)) return new RegExp(source.source, source.flags);
			if (isArrayBufferLike(source)) return source.slice(0);
			if (ArrayBuffer.isView(source)) return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
			const cached = refs.get(source);
			if (cached) return cached;
			if (Array.isArray(source)) {
				const result = [];
				refs.set(source, result);
				source.forEach((value, index) => {
					result[index] = Reflect.apply(clone, null, [value, refs]);
				});
				return result;
			}
			const result = Object.create(Object.getPrototypeOf(source));
			refs.set(source, result);
			for (const key of Reflect.ownKeys(source)) {
				const descriptor = { ...Reflect.getOwnPropertyDescriptor(source, key) };
				if ("value" in descriptor) descriptor.value = Reflect.apply(clone, null, [descriptor.value, refs]);
				Reflect.defineProperty(result, key, descriptor);
			}
			return result;
		}
		/**
		* Compare values recursively, treating two volatile references as equal regardless of value.
		* Strict comparison distinguishes null/undefined, treats opaque objects by identity,
		* compares URLs by normalized href, treats array holes as undefined, and considers distinct cyclic structures unequal.
		* @param a - first value.
		* @param b - second value.
		* @param strict - whether to require strict data equality outside volatile references.
		* @returns whether the values compare equal.
		*/
		function deepEqual(a, b, strict) {
			const ancestors = /* @__PURE__ */ new Set();
			function compare(a, b) {
				if (a === b) return true;
				if (isVolatile(a) || isVolatile(b)) return isVolatile(a) && isVolatile(b);
				if (!strict && isNullable(a) && isNullable(b)) return true;
				if (typeof a !== typeof b || typeof a !== "object" || !a || !b) return false;
				if (ancestors.has(a)) return false;
				function check(test, then) {
					return test(a) ? test(b) ? then(a, b) : false : test(b) ? false : void 0;
				}
				ancestors.add(a);
				try {
					return check(Array.isArray, (a, b) => {
						if (a.length !== b.length) return false;
						for (let index = 0; index < a.length; index++) if (!compare(a[index], b[index])) return false;
						return true;
					}) ?? check(is("Date"), (a, b) => a.valueOf() === b.valueOf()) ?? check(is("URL"), (a, b) => a.href === b.href) ?? check(is("RegExp"), (a, b) => a.source === b.source && a.flags === b.flags) ?? check(isArrayBufferLike, (a, b) => {
						if (a.byteLength !== b.byteLength) return false;
						const viewA = new Uint8Array(a);
						const viewB = new Uint8Array(b);
						for (let i = 0; i < viewA.length; i++) if (viewA[i] !== viewB[i]) return false;
						return true;
					}) ?? ((!strict || [a, b].every((value) => Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) && Object.keys({
						...a,
						...b
					}).every((key) => compare(a[key], b[key])));
				} finally {
					ancestors.delete(a);
				}
			}
			return compare(a, b);
		}
		/** Time constants plus parsing and formatting helpers. */
		var Time;
		(function(Time) {
			Time.millisecond = 1;
			Time.second = 1e3;
			Time.minute = Time.second * 60;
			Time.hour = Time.minute * 60;
			Time.day = Time.hour * 24;
			Time.week = Time.day * 7;
			let timezoneOffset = (/* @__PURE__ */ new Date()).getTimezoneOffset();
			function setTimezoneOffset(offset) {
				timezoneOffset = offset;
			}
			Time.setTimezoneOffset = setTimezoneOffset;
			function getTimezoneOffset() {
				return timezoneOffset;
			}
			Time.getTimezoneOffset = getTimezoneOffset;
			function getDateNumber(date = /* @__PURE__ */ new Date(), offset) {
				if (typeof date === "number") date = new Date(date);
				if (offset === void 0) offset = timezoneOffset;
				return Math.floor((date.valueOf() / Time.minute - offset) / 1440);
			}
			Time.getDateNumber = getDateNumber;
			function fromDateNumber(value, offset) {
				const date = new Date(value * Time.day);
				if (offset === void 0) offset = timezoneOffset;
				return new Date(+date + offset * Time.minute);
			}
			Time.fromDateNumber = fromDateNumber;
			const numeric = /\d+(?:\.\d+)?/.source;
			const timeRegExp = new RegExp(`^${[
				"w(?:eek(?:s)?)?",
				"d(?:ay(?:s)?)?",
				"h(?:our(?:s)?)?",
				"m(?:in(?:ute)?(?:s)?)?",
				"s(?:ec(?:ond)?(?:s)?)?"
			].map((unit) => `(${numeric}${unit})?`).join("")}$`);
			function parseTime(source) {
				const capture = timeRegExp.exec(source);
				if (!capture) return 0;
				return (parseFloat(capture[1]) * Time.week || 0) + (parseFloat(capture[2]) * Time.day || 0) + (parseFloat(capture[3]) * Time.hour || 0) + (parseFloat(capture[4]) * Time.minute || 0) + (parseFloat(capture[5]) * Time.second || 0);
			}
			Time.parseTime = parseTime;
			function parseDate(date) {
				const parsed = parseTime(date);
				if (parsed) date = Date.now() + parsed;
				else if (/^\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).toLocaleDateString()}-${date}`;
				else if (/^\d{1,2}-\d{1,2}-\d{1,2}(:\d{1,2}){1,2}$/.test(date)) date = `${(/* @__PURE__ */ new Date()).getFullYear()}-${date}`;
				return date ? new Date(date) : /* @__PURE__ */ new Date();
			}
			Time.parseDate = parseDate;
			function format(ms) {
				const abs = Math.abs(ms);
				if (abs >= Time.day - Time.hour / 2) return Math.round(ms / Time.day) + "d";
				else if (abs >= Time.hour - Time.minute / 2) return Math.round(ms / Time.hour) + "h";
				else if (abs >= Time.minute - Time.second / 2) return Math.round(ms / Time.minute) + "m";
				else if (abs >= Time.second) return Math.round(ms / Time.second) + "s";
				return ms + "ms";
			}
			Time.format = format;
			function toDigits(source, length = 2) {
				return source.toString().padStart(length, "0");
			}
			Time.toDigits = toDigits;
			function template(template, time = /* @__PURE__ */ new Date()) {
				return template.replace("yyyy", time.getFullYear().toString()).replace("yy", time.getFullYear().toString().slice(2)).replace("MM", toDigits(time.getMonth() + 1)).replace("dd", toDigits(time.getDate())).replace("hh", toDigits(time.getHours())).replace("mm", toDigits(time.getMinutes())).replace("ss", toDigits(time.getSeconds())).replace("SSS", toDigits(time.getMilliseconds(), 3));
			}
			Time.template = template;
		})(Time || (Time = {}));
		//#endregion
		//#region ../../../vendor/schemastery/lib/index.mjs
		const kSchema = Symbol.for("schemastery");
		const kValidationError = Symbol.for("ValidationError");
		globalThis.__schemastery_index__ ??= 0;
		globalThis.__schemastery_refs__ = void 0;
		var ValidationError = class extends TypeError {
			options;
			name = "ValidationError";
			constructor(message, options) {
				let prefix = "$";
				for (const segment of options.path || []) if (typeof segment === "string") prefix += "." + segment;
				else if (typeof segment === "number") prefix += "[" + segment + "]";
				else if (typeof segment === "symbol") prefix += `[Symbol(${segment.toString()})]`;
				if (prefix.startsWith(".")) prefix = prefix.slice(1);
				super((prefix === "$" ? "" : `${prefix} `) + message);
				this.options = options;
			}
			static is(error) {
				return !!error?.[kValidationError];
			}
		};
		Object.defineProperty(ValidationError.prototype, kValidationError, { value: true });
		const Schema = function(options) {
			const schema = function(data, options = {}) {
				return Schema.resolve(data, schema, options)[0];
			};
			if (options.refs) {
				const refs = mapValues(options.refs, (options) => new Schema(options));
				const getRef = (uid) => refs[uid];
				for (const key in refs) {
					const options = refs[key];
					options.sKey = getRef(options.sKey);
					options.inner = getRef(options.inner);
					options.list = options.list && options.list.map(getRef);
					options.dict = options.dict && mapValues(options.dict, getRef);
				}
				return refs[options.uid];
			}
			Object.assign(schema, options);
			if (typeof schema.callback === "string") try {
				schema.callback = new Function("return " + schema.callback)();
			} catch {}
			Object.defineProperty(schema, "uid", { value: globalThis.__schemastery_index__++ });
			Object.setPrototypeOf(schema, Schema.prototype);
			schema.meta ||= {};
			schema.toString = schema.toString.bind(schema);
			return schema;
		};
		Schema.prototype = Object.create(Function.prototype);
		Schema.prototype[kSchema] = true;
		Object.defineProperty(Schema.prototype, "~standard", { get() {
			return {
				version: 1,
				vendor: "schemastery",
				validate: (value) => {
					try {
						return { value: Schema.resolve(value, this, {})[0] };
					} catch (error) {
						if (ValidationError.is(error)) return { issues: [{
							message: error.message,
							path: error.options.path
						}] };
						throw error;
					}
				}
			};
		} });
		Schema.ValidationError = ValidationError;
		Schema.prototype.toJSON = function toJSON() {
			if (globalThis.__schemastery_refs__) {
				globalThis.__schemastery_refs__[this.uid] ??= JSON.parse(JSON.stringify({ ...this }));
				return this.uid;
			}
			globalThis.__schemastery_refs__ = { [this.uid]: { ...this } };
			globalThis.__schemastery_refs__[this.uid] = JSON.parse(JSON.stringify({ ...this }));
			const result = {
				uid: this.uid,
				refs: globalThis.__schemastery_refs__
			};
			globalThis.__schemastery_refs__ = void 0;
			return result;
		};
		Schema.prototype.set = function set(key, value) {
			this.dict[key] = value;
			return this;
		};
		Schema.prototype.push = function push(value) {
			this.list.push(value);
			return this;
		};
		function mergeDesc(original, messages) {
			const result = typeof original === "string" ? { "": original } : { ...original };
			for (const locale in messages) {
				const value = messages[locale];
				if (value?.$description || value?.$desc) result[locale] = value.$description || value.$desc;
				else if (typeof value === "string") result[locale] = value;
			}
			return result;
		}
		function getInner(value) {
			return value?.$value ?? value?.$inner;
		}
		function extractKeys(data) {
			return filterKeys(data ?? {}, (key) => !key.startsWith("$"));
		}
		Schema.prototype.i18n = function i18n(messages) {
			const schema = Schema(this);
			const desc = mergeDesc(schema.meta.description, messages);
			if (Object.keys(desc).length) schema.meta.description = desc;
			if (schema.dict) schema.dict = mapValues(schema.dict, (inner, key) => {
				return inner.i18n(mapValues(messages, (data) => getInner(data)?.[key] ?? data?.[key]));
			});
			if (schema.list) schema.list = schema.list.map((inner, index) => {
				return inner.i18n(mapValues(messages, (data = {}) => {
					if (Array.isArray(getInner(data))) return getInner(data)[index];
					if (Array.isArray(data)) return data[index];
					return extractKeys(data);
				}));
			});
			if (schema.inner) schema.inner = schema.inner.i18n(mapValues(messages, (data) => {
				if (getInner(data)) return getInner(data);
				return extractKeys(data);
			}));
			if (schema.sKey) schema.sKey = schema.sKey.i18n(mapValues(messages, (data) => data?.$key));
			return schema;
		};
		Schema.prototype.extra = function extra(key, value) {
			const schema = Schema(this);
			schema.meta = {
				...schema.meta,
				[key]: value
			};
			return schema;
		};
		for (const key of [
			"required",
			"disabled",
			"collapse",
			"hidden",
			"loose"
		]) Object.assign(Schema.prototype, { [key](value = true) {
			const schema = Schema(this);
			schema.meta = {
				...schema.meta,
				[key]: value
			};
			return schema;
		} });
		Schema.prototype.deprecated = function deprecated() {
			const schema = Schema(this);
			schema.meta.badges ||= [];
			schema.meta.badges.push({
				text: "deprecated",
				type: "danger"
			});
			return schema;
		};
		Schema.prototype.experimental = function experimental() {
			const schema = Schema(this);
			schema.meta.badges ||= [];
			schema.meta.badges.push({
				text: "experimental",
				type: "warning"
			});
			return schema;
		};
		Schema.prototype.pattern = function pattern(regexp) {
			const schema = Schema(this);
			const pattern = pick(regexp, ["source", "flags"]);
			schema.meta = {
				...schema.meta,
				pattern
			};
			return schema;
		};
		Schema.prototype.simplify = function simplify(value) {
			if (isVolatile(value)) value = value.get();
			if (deepEqual(value, this.meta.default, this.type === "dict")) return null;
			if (isNullable(value)) return value;
			if (this.type === "object" || this.type === "dict") {
				const result = {};
				for (const key in value) {
					const item = (this.type === "object" ? this.dict[key] : this.inner)?.simplify(value[key]);
					if (this.type === "dict" || !isNullable(item)) result[key] = item;
				}
				if (deepEqual(result, this.meta.default, this.type === "dict")) return null;
				return result;
			} else if (this.type === "array" || this.type === "tuple") {
				const result = [];
				value.forEach((value, index) => {
					const schema = this.type === "array" ? this.inner : this.list[index];
					const item = schema ? schema.simplify(value) : value;
					result.push(item);
				});
				return result;
			} else if (this.type === "intersect") {
				const result = {};
				for (const item of this.list) Object.assign(result, item.simplify(value));
				return result;
			} else if (this.type === "union") for (const schema of this.list) try {
				Schema.resolve(value, schema, {});
				return schema.simplify(value);
			} catch {}
			return value;
		};
		Schema.prototype.toString = function toString(inline) {
			return formatters[this.type]?.(this, inline) ?? `Schema<${this.type}>`;
		};
		Schema.prototype.role = function role(role, extra) {
			const schema = Schema(this);
			schema.meta = {
				...schema.meta,
				role,
				extra
			};
			return schema;
		};
		for (const key of [
			"default",
			"link",
			"comment",
			"description",
			"max",
			"min",
			"step"
		]) Object.assign(Schema.prototype, { [key](value) {
			const schema = Schema(this);
			schema.meta = {
				...schema.meta,
				[key]: value
			};
			return schema;
		} });
		Schema.prototype.volatile = function volatile() {
			if (this.meta.volatile) throw new TypeError("volatile schema is already wrapped");
			return this.extra("volatile", true);
		};
		const resolvers = {};
		const checkedVolatile = Symbol("checked-volatile-schema");
		function validateVolatileSchema(schema, path = [], blocked = false, seen = /* @__PURE__ */ new Map()) {
			const states = seen.get(schema) ?? /* @__PURE__ */ new Set();
			if (states.has(blocked)) return;
			states.add(blocked);
			seen.set(schema, states);
			if (schema.meta?.volatile && blocked) throw new ValidationError("volatile fields require a fixed object path without an enclosing volatile field", { path });
			const nested = blocked || !!schema.meta?.volatile;
			if (schema.dict) for (const [key, child] of Object.entries(schema.dict)) validateVolatileSchema(child, [...path, key], nested, seen);
			if (schema.sKey) validateVolatileSchema(schema.sKey, [...path, "<key>"], true, seen);
			if (schema.inner && (schema.type !== "lazy" || schema.inner[kSchema])) validateVolatileSchema(schema.inner, [...path, "*"], true, seen);
			if (schema.list) for (let index = 0; index < schema.list.length; index++) validateVolatileSchema(schema.list[index], [...path, String(index)], true, seen);
		}
		Schema.extend = function extend(type, resolve) {
			resolvers[type] = resolve;
		};
		Schema.resolve = function resolve(data, schema, options = {}, strict = false) {
			if (!schema) return [data];
			if (!options[checkedVolatile]) {
				validateVolatileSchema(schema, options.path);
				options = {
					...options,
					[checkedVolatile]: true
				};
			}
			if (schema.meta?.volatile) {
				const inner = Schema(schema);
				inner.meta = {
					...schema.meta,
					volatile: false
				};
				const [value, adapted] = Schema.resolve(data, inner, options, strict);
				try {
					return [createVolatile(value), adapted];
				} catch (error) {
					throw new ValidationError(error instanceof Error ? error.message : String(error), options);
				}
			}
			if (options.ignore?.(data, schema)) return [data];
			if (isNullable(data) && schema.type !== "lazy") {
				if (schema.meta.required) throw new ValidationError(`missing required value`, options);
				let current = schema;
				let fallback = schema.meta.default;
				while (current?.type === "intersect" && isNullable(fallback)) {
					current = current.list[0];
					fallback = current?.meta.default;
				}
				if (isNullable(fallback)) return [data];
				data = clone(fallback);
			}
			const callback = resolvers[schema.type];
			if (!callback) throw new ValidationError(`unsupported type "${schema.type}"`, options);
			try {
				return callback(data, schema, options, strict);
			} catch (error) {
				if (!schema.meta.loose) throw error;
				return [schema.meta.default];
			}
		};
		Schema.from = function from(source) {
			if (isNullable(source)) return Schema.any();
			else if ([
				"string",
				"number",
				"boolean"
			].includes(typeof source)) return Schema.const(source).required();
			else if (source[kSchema]) return source;
			else if (typeof source === "function") switch (source) {
				case String: return Schema.string().required();
				case Number: return Schema.number().required();
				case Boolean: return Schema.boolean().required();
				case Function: return Schema.function().required();
				default: return Schema.is(source).required();
			}
			else throw new TypeError(`cannot infer schema from ${source}`);
		};
		Schema.lazy = function lazy(builder) {
			const toJSON = () => {
				if (!schema.inner[kSchema]) {
					schema.inner = schema.builder();
					schema.inner.meta = {
						...schema.meta,
						...schema.inner.meta
					};
				}
				return schema.inner.toJSON();
			};
			const schema = new Schema({
				type: "lazy",
				builder,
				inner: { toJSON }
			});
			return schema;
		};
		Schema.natural = function natural() {
			return Schema.number().step(1).min(0);
		};
		Schema.percent = function percent() {
			return Schema.number().step(.01).min(0).max(1).role("slider");
		};
		Schema.date = function date() {
			return Schema.union([Schema.is(Date), Schema.transform(Schema.string().role("datetime"), (value, options) => {
				const date = new Date(value);
				if (isNaN(+date)) throw new ValidationError(`invalid date "${value}"`, options);
				return date;
			}, true)]);
		};
		Schema.regExp = function regExp(flag = "") {
			return Schema.union([Schema.is(RegExp), Schema.transform(Schema.string().role("regexp", { flag }), (value, options) => {
				try {
					return new RegExp(value, flag);
				} catch (e) {
					throw new ValidationError(e.message, options);
				}
			}, true)]);
		};
		Schema.arrayBuffer = function arrayBuffer(encoding) {
			return Schema.union([
				Schema.is(ArrayBuffer),
				Schema.is(SharedArrayBuffer),
				Schema.transform(Schema.any(), (value, options) => {
					if (Binary.isSource(value)) return Binary.fromSource(value);
					throw new ValidationError(`expected ArrayBufferSource but got ${value}`, options);
				}, true),
				...encoding ? [Schema.transform(Schema.string(), (value, options) => {
					try {
						return encoding === "base64" ? Binary.fromBase64(value) : Binary.fromHex(value);
					} catch (e) {
						throw new ValidationError(e.message, options);
					}
				}, true)] : []
			]);
		};
		Schema.extend("lazy", (data, schema, options, strict) => {
			if (!schema.inner[kSchema]) {
				schema.inner = schema.builder();
				schema.inner.meta = {
					...schema.meta,
					...schema.inner.meta
				};
				validateVolatileSchema(schema.inner, options.path, true);
			}
			return Schema.resolve(data, schema.inner, options, strict);
		});
		Schema.extend("any", (data) => {
			return [data];
		});
		Schema.extend("never", (data, _, options) => {
			throw new ValidationError(`expected nullable but got ${data}`, options);
		});
		Schema.extend("const", (data, { value }, options) => {
			if (deepEqual(data, value)) return [value];
			throw new ValidationError(`expected ${value} but got ${data}`, options);
		});
		function checkWithinRange(data, meta, description, options, skipMin = false) {
			const { max = Infinity, min = -Infinity } = meta;
			if (data > max) throw new ValidationError(`expected ${description} <= ${max} but got ${data}`, options);
			if (data < min && !skipMin) throw new ValidationError(`expected ${description} >= ${min} but got ${data}`, options);
		}
		Schema.extend("string", (data, { meta }, options) => {
			if (typeof data !== "string") throw new ValidationError(`expected string but got ${data}`, options);
			if (meta.pattern) {
				const regexp = new RegExp(meta.pattern.source, meta.pattern.flags);
				if (!regexp.test(data)) throw new ValidationError(`expect string to match regexp ${regexp}`, options);
			}
			checkWithinRange(data.length, meta, "string length", options);
			return [data];
		});
		function decimalShift(data, digits) {
			const str = data.toString();
			if (str.includes("e")) return data * Math.pow(10, digits);
			const index = str.indexOf(".");
			if (index === -1) return data * Math.pow(10, digits);
			const frac = str.slice(index + 1);
			const integer = str.slice(0, index);
			if (frac.length <= digits) return +(integer + frac.padEnd(digits, "0"));
			return +(integer + frac.slice(0, digits) + "." + frac.slice(digits));
		}
		function isMultipleOf(data, min, step) {
			step = Math.abs(step);
			if (!/^\d+\.\d+$/.test(step.toString())) return (data - min) % step === 0;
			const index = step.toString().indexOf(".");
			const digits = step.toString().slice(index + 1).length;
			return Math.abs(decimalShift(data, digits) - decimalShift(min, digits)) % decimalShift(step, digits) === 0;
		}
		Schema.extend("number", (data, { meta }, options) => {
			if (typeof data !== "number") throw new ValidationError(`expected number but got ${data}`, options);
			checkWithinRange(data, meta, "number", options);
			const { step } = meta;
			if (step && !isMultipleOf(data, meta.min ?? 0, step)) throw new ValidationError(`expected number multiple of ${step} but got ${data}`, options);
			return [data];
		});
		Schema.extend("boolean", (data, _, options) => {
			if (typeof data === "boolean") return [data];
			throw new ValidationError(`expected boolean but got ${data}`, options);
		});
		Schema.extend("bitset", (data, { bits, meta }, options) => {
			let value = 0, keys = [];
			if (typeof data === "number") {
				value = data;
				for (const key in bits) if (data & bits[key]) keys.push(key);
			} else if (Array.isArray(data)) {
				keys = data;
				for (const key of keys) {
					if (typeof key !== "string") throw new ValidationError(`expected string but got ${key}`, options);
					if (key in bits) value |= bits[key];
				}
			} else throw new ValidationError(`expected number or array but got ${data}`, options);
			if (value === meta.default) return [value];
			return [value, keys];
		});
		Schema.extend("function", (data, _, options) => {
			if (typeof data === "function") return [data];
			throw new ValidationError(`expected function but got ${data}`, options);
		});
		Schema.extend("is", (data, { constructor }, options) => {
			if (typeof constructor === "function") {
				if (data instanceof constructor) return [data];
				throw new ValidationError(`expected ${constructor.name} but got ${data}`, options);
			} else {
				if (isNullable(data)) throw new ValidationError(`expected ${constructor} but got ${data}`, options);
				let prototype = Object.getPrototypeOf(data);
				while (prototype) {
					if (prototype.constructor?.name === constructor) return [data];
					prototype = Object.getPrototypeOf(prototype);
				}
				throw new ValidationError(`expected ${constructor} but got ${data}`, options);
			}
		});
		function property(data, key, schema, options) {
			try {
				const [value, adapted] = Schema.resolve(data[key], schema, {
					...options,
					path: [...options.path || [], key]
				});
				if (adapted !== void 0) data[key] = adapted;
				return value;
			} catch (e) {
				if (!options?.autofix) throw e;
				delete data[key];
				return schema.meta.volatile ? createVolatile(schema.meta.default) : schema.meta.default;
			}
		}
		Schema.extend("array", (data, { inner, meta }, options) => {
			if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
			checkWithinRange(data.length, meta, "array length", options, !isNullable(inner.meta.default));
			return [data.map((_, index) => property(data, index, inner, options))];
		});
		Schema.extend("dict", (data, { inner, sKey }, options, strict) => {
			if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
			const result = {};
			for (const key in data) {
				let rKey;
				try {
					rKey = Schema.resolve(key, sKey, options)[0];
				} catch (error) {
					if (strict) continue;
					throw error;
				}
				result[rKey] = property(data, key, inner, options);
				data[rKey] = data[key];
				if (key !== rKey) delete data[key];
			}
			return [result];
		});
		Schema.extend("tuple", (data, { list }, options, strict) => {
			if (!Array.isArray(data)) throw new ValidationError(`expected array but got ${data}`, options);
			const result = list.map((inner, index) => property(data, index, inner, options));
			if (strict) return [result];
			result.push(...data.slice(list.length));
			return [result];
		});
		function merge(result, data) {
			for (const key in data) {
				if (key in result) continue;
				result[key] = data[key];
			}
		}
		Schema.extend("object", (data, { dict }, options, strict) => {
			if (!isPlainObject(data)) throw new ValidationError(`expected object but got ${data}`, options);
			const result = {};
			for (const key in dict) {
				const value = property(data, key, dict[key], options);
				if (!isNullable(value) || key in data) result[key] = value;
			}
			if (!strict) merge(result, data);
			return [result];
		});
		Schema.extend("union", (data, { list, toString }, options, strict) => {
			const messages = [];
			for (const inner of list) try {
				return Schema.resolve(data, inner, options, strict);
			} catch (error) {
				messages.push(error);
			}
			throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
		});
		Schema.extend("intersect", (data, { list, toString }, options, strict) => {
			if (!list.length) return [data];
			let result;
			for (const inner of list) {
				const value = Schema.resolve(data, inner, options, true)[0];
				if (isNullable(value)) continue;
				if (isNullable(result)) result = value;
				else if (typeof result !== typeof value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
				else if (typeof value === "object") merge(result ??= {}, value);
				else if (result !== value) throw new ValidationError(`expected ${toString()} but got ${JSON.stringify(data)}`, options);
			}
			if (!strict && isPlainObject(data)) merge(result, data);
			return [result];
		});
		Schema.extend("transform", (data, { inner, callback, preserve }, options) => {
			const [result, adapted = data] = Schema.resolve(data, inner, options, true);
			if (preserve) return [callback(result)];
			else return [callback(result), callback(adapted)];
		});
		const formatters = {};
		function defineMethod(name, keys, format) {
			formatters[name] = format;
			Object.assign(Schema, { [name](...args) {
				const schema = new Schema({ type: name });
				keys.forEach((key, index) => {
					switch (key) {
						case "sKey":
							schema.sKey = args[index] ?? Schema.string();
							break;
						case "inner":
							schema.inner = Schema.from(args[index]);
							break;
						case "list":
							schema.list = args[index].map(Schema.from);
							break;
						case "dict":
							schema.dict = mapValues(args[index], Schema.from);
							break;
						case "bits":
							schema.bits = {};
							for (const key in args[index]) {
								if (typeof args[index][key] !== "number") continue;
								schema.bits[key] = args[index][key];
							}
							break;
						case "callback": {
							const callback = schema.callback = args[index];
							callback["toJSON"] ||= () => callback.toString();
							break;
						}
						case "constructor": {
							const constructor = schema.constructor = args[index];
							if (typeof constructor === "function") constructor["toJSON"] ||= () => constructor["name"];
							break;
						}
						default: schema[key] = args[index];
					}
				});
				if (name === "object" || name === "dict") schema.meta.default = {};
				else if (name === "array" || name === "tuple") schema.meta.default = [];
				else if (name === "bitset") schema.meta.default = 0;
				return schema;
			} });
		}
		defineMethod("is", ["constructor"], ({ constructor }) => {
			if (typeof constructor === "function") return constructor.name;
			else return constructor;
		});
		defineMethod("any", [], () => "any");
		defineMethod("never", [], () => "never");
		defineMethod("const", ["value"], ({ value }) => typeof value === "string" ? JSON.stringify(value) : value);
		defineMethod("string", [], () => "string");
		defineMethod("number", [], () => "number");
		defineMethod("boolean", [], () => "boolean");
		defineMethod("bitset", ["bits"], () => "bitset");
		defineMethod("function", [], () => "function");
		defineMethod("array", ["inner"], ({ inner }) => `${inner.toString(true)}[]`);
		defineMethod("dict", ["inner", "sKey"], ({ inner, sKey }) => `{ [key: ${sKey.toString()}]: ${inner.toString()} }`);
		defineMethod("tuple", ["list"], ({ list }) => `[${list.map((inner) => inner.toString()).join(", ")}]`);
		defineMethod("object", ["dict"], ({ dict }) => {
			if (Object.keys(dict).length === 0) return "{}";
			return `{ ${Object.entries(dict).map(([key, inner]) => {
				return `${key}${inner.meta.required ? "" : "?"}: ${inner.toString()}`;
			}).join(", ")} }`;
		});
		defineMethod("union", ["list"], ({ list }, inline) => {
			const result = list.map(({ toString: format }) => format()).join(" | ");
			return inline ? `(${result})` : result;
		});
		defineMethod("intersect", ["list"], ({ list }) => {
			return `${list.map((inner) => inner.toString(true)).join(" & ")}`;
		});
		defineMethod("transform", [
			"inner",
			"callback",
			"preserve"
		], ({ inner }, isInner) => inner.toString(isInner));
		//#endregion
		//#region lib/types/recovery-config.js
		/** Shared validation for Host-configured and browser-local connection recovery. */
		const MAX_TIMER_MS = 2147483647;
		/** Schema shared by the Host plugin and the Client's recovery input parser. */
		const ConnectionRecoveryConfigSchema = Schema.object({
			backoffBaseMs: Schema.natural().min(1).max(MAX_TIMER_MS).default(500),
			backoffFactor: Schema.number().min(1).max(Number.MAX_VALUE).default(2),
			backoffMaxMs: Schema.natural().min(1).max(MAX_TIMER_MS).default(1e4),
			generationReadyWarnMs: Schema.natural().min(1).max(MAX_TIMER_MS).default(3e3),
			generationReadyTimeoutMs: Schema.natural().min(1).max(MAX_TIMER_MS).default(15e3)
		});
		/**
		* Validate recovery input and supply every timing default before starting work.
		* @param config - Host configuration, page bootstrap data, or direct loop options.
		* @returns validated, complete recovery timing.
		*/
		function resolveConnectionConfig(config = {}) {
			const resolved = ConnectionRecoveryConfigSchema(config);
			if (!Number.isFinite(resolved.backoffFactor)) throw new RangeError("connection recovery backoffFactor must be finite");
			return resolved;
		}
		//#endregion
		//#region lib/types/client/connection.js
		/** Connection generation readiness, cancellation, and continuous recovery. */
		const MANUAL_RECONNECT = /* @__PURE__ */ new Error("connection: manual reconnect requested");
		const NETWORK_STATE_CHANGED = /* @__PURE__ */ new Error("connection: browser network state changed");
		function sleep(ms, signal) {
			return new Promise((resolve) => {
				const t = setTimeout(done, ms);
				signal.addEventListener("abort", done, { once: true });
				function done() {
					clearTimeout(t);
					signal.removeEventListener("abort", done);
					resolve();
				}
			});
		}
		function waitForAbort(signal) {
			if (signal.aborted) return Promise.resolve();
			return new Promise((resolve) => {
				signal.addEventListener("abort", () => {
					resolve();
				}, { once: true });
			});
		}
		/**
		* Opens the registered generation source, reconnecting with exponential backoff on loss.
		* State (generation/attempt) is instance-private, never in the store.
		* Sink exceptions do not kill the generation loop.
		*/
		var ConnectionController = class {
			source;
			sinks;
			generation = 0;
			attempt = 0;
			current = null;
			retryDelay = null;
			running = false;
			immediateRetry = false;
			networkAvailable = true;
			lastState;
			config;
			constructor(source, sinks = {}, config = {}) {
				this.source = source;
				this.sinks = sinks;
				this.config = resolveConnectionConfig(config);
			}
			/** Idempotent: begin the connect/pump/reconnect loop. */
			start() {
				if (this.running) return;
				this.running = true;
				this.loop();
			}
			/** Stop the loop and abort the current generation source. */
			stop() {
				this.running = false;
				this.current?.abort();
				this.current = null;
				this.retryDelay?.abort();
				this.retryDelay = null;
			}
			/** Reset the retry sequence and replace the current generation or retry delay immediately. */
			reconnect() {
				if (!this.running) return;
				this.attempt = 0;
				this.immediateRetry = true;
				this.emitState("connecting");
				if (!this.isRunning()) return;
				this.current?.abort(MANUAL_RECONNECT);
				this.retryDelay?.abort(MANUAL_RECONNECT);
			}
			/**
			* Suspend automatic retries while offline and restart backoff when the network returns.
			* @param available - whether the browser reports network access.
			*/
			setNetworkAvailable(available) {
				if (this.networkAvailable === available) return;
				this.networkAvailable = available;
				this.attempt = 0;
				this.immediateRetry = false;
				if (!this.running) return;
				this.emitState(available ? "connecting" : "disconnected");
				if (!this.isRunning()) return;
				this.current?.abort(NETWORK_STATE_CHANGED);
				this.retryDelay?.abort(NETWORK_STATE_CHANGED);
			}
			backoffCap(attempt) {
				const { backoffBaseMs, backoffFactor, backoffMaxMs } = this.config;
				return Math.min(backoffMaxMs, backoffBaseMs * backoffFactor ** Math.max(0, attempt - 1));
			}
			backoffDelay(attempt) {
				const cap = this.backoffCap(attempt);
				return cap / 2 + Math.random() * (cap / 2);
			}
			/** Re-read retry inputs after a potentially reentrant state sink. */
			isRetryInterrupted(immediate) {
				return this.immediateRetry || !this.networkAvailable && !immediate;
			}
			/** Read through a method: stop() flips the flag across awaits, so narrowing from the loop condition must not stick. */
			isRunning() {
				return this.running;
			}
			/** Re-read both mutable liveness guards after a potentially reentrant sink. */
			isGenerationActive(controller) {
				return this.isRunning() && !controller.signal.aborted;
			}
			async loop() {
				let retry = false;
				while (this.running) {
					if (!this.networkAvailable && !this.immediateRetry) {
						const retryDelay = new AbortController();
						this.retryDelay = retryDelay;
						this.emitState("disconnected");
						await waitForAbort(retryDelay.signal);
						if (this.retryDelay === retryDelay) this.retryDelay = null;
						if (!this.isRunning()) return;
						retry = true;
						continue;
					}
					let manualAttempt = false;
					if (retry) {
						const immediate = this.immediateRetry;
						this.immediateRetry = false;
						if (immediate) this.attempt = 0;
						manualAttempt = immediate;
						const attempt = ++this.attempt;
						this.emitState("connecting");
						if (!this.isRunning()) return;
						if (this.isRetryInterrupted(immediate)) continue;
						if (!immediate) {
							const retryDelay = new AbortController();
							this.retryDelay = retryDelay;
							await sleep(this.backoffDelay(attempt), retryDelay.signal);
							if (this.retryDelay === retryDelay) this.retryDelay = null;
							if (!this.isRunning()) return;
							if (retryDelay.signal.aborted) continue;
						}
						console.warn(`[connection] connection lost, retry #${String(attempt)}`);
						this.callSink(() => {
							this.sinks.onReconnectRequested?.();
						});
						if (!this.isRunning()) return;
					}
					const gen = ++this.generation;
					const ac = new AbortController();
					this.current = ac;
					let sourceReady = false;
					let resolveReady;
					let rejectReady;
					let rejectSourceLost;
					const ready = new Promise((resolve, reject) => {
						resolveReady = resolve;
						rejectReady = reject;
					});
					const sourceLost = new Promise((_resolve, reject) => {
						rejectSourceLost = reject;
					});
					const reportReady = (host) => {
						if (sourceReady || gen !== this.generation || !this.isGenerationActive(ac)) return;
						sourceReady = true;
						resolveReady(host);
					};
					const failed = new Promise((resolve) => {
						const settle = () => {
							if (gen === this.generation && !ac.signal.aborted) ac.abort();
							resolve();
						};
						Promise.resolve().then(() => this.source(ac.signal, reportReady)).then(() => {
							const error = /* @__PURE__ */ new Error("connection generation ended");
							if (!sourceReady) rejectReady(error);
							rejectSourceLost(error);
							settle();
						}, (error) => {
							const failure = error instanceof Error ? error : new Error("connection generation failed", { cause: error });
							if (!sourceReady) rejectReady(failure);
							rejectSourceLost(failure);
							settle();
						});
					});
					try {
						const host = await Promise.race([waitForReady(ready, this.config, ac.signal), sourceLost]);
						if (ac.signal.aborted) throw new Error("generation aborted during readiness handshake");
						this.attempt = 0;
						this.emitState("connected");
						if (this.isGenerationActive(ac)) this.callSink(() => {
							this.sinks.onConnected?.(host);
						});
					} catch (error) {
						if (!ac.signal.aborted) ac.abort(error);
					}
					await failed;
					if (!this.isRunning()) return;
					if (manualAttempt) this.attempt = 0;
					retry = true;
				}
			}
			/** Deduplicated state emission (sink isolation applies). */
			emitState(state) {
				if (this.lastState === state) return;
				this.lastState = state;
				this.callSink(() => this.sinks.onStateChange?.(state));
			}
			/** Sink exception isolation: a business-layer throw is logged only, never affecting pump or reconnect semantics. */
			callSink(fn) {
				try {
					fn();
				} catch (error) {
					console.error("[connection] connection sink threw:", error);
				}
			}
		};
		/** Report a slow handshake before the hard deadline ends its generation. */
		function waitForReady(ready, config, signal) {
			return new Promise((resolve, reject) => {
				let settled = false;
				const warning = setTimeout(() => {
					console.warn(`[connection] generation is still not ready after ${String(config.generationReadyWarnMs)}ms`);
				}, config.generationReadyWarnMs);
				const timeout = setTimeout(() => {
					const error = /* @__PURE__ */ new Error(`connection generation was not ready within ${String(config.generationReadyTimeoutMs)}ms`);
					console.warn(`[connection] ${error.message}; cancelling generation`);
					finish({ error });
				}, config.generationReadyTimeoutMs);
				const aborted = () => {
					finish({ error: new Error("connection generation aborted", { cause: signal.reason }) });
				};
				const finish = (outcome) => {
					if (settled) return;
					settled = true;
					clearTimeout(warning);
					clearTimeout(timeout);
					signal.removeEventListener("abort", aborted);
					if ("error" in outcome) reject(outcome.error);
					else resolve(outcome.value);
				};
				signal.addEventListener("abort", aborted, { once: true });
				ready.then((value) => {
					finish({ value });
				}, (error) => {
					finish({ error });
				});
			});
		}
		//#endregion
		//#region lib/types/rpc.js
		/** Generic unary RPC contracts shared by the Host and Client Connection halves. */
		/**
		* Brand one validated string as a Connection correlation id.
		* @param id - validated wire identity.
		* @returns the same string with the correlation-id brand.
		*/
		function RpcId(id) {
			return id;
		}
		/**
		* Convert a rejected transport operation into a generic failure result.
		* @param error - rejected transport value.
		* @returns an `internal` failure preserving the available message.
		*/
		function transportError(error) {
			return {
				ok: false,
				error: {
					code: "gateway/internal",
					message: error instanceof Error ? error.message : String(error),
					details: {}
				}
			};
		}
		//#endregion
		//#region lib/types/client/random-uuid.js
		/** Browser-safe UUID generation for client-side wire correlation. */
		/**
		* Generate an RFC 4122 version 4 UUID without requiring a secure context.
		* @returns a UUID backed by `crypto.getRandomValues()`, which browsers expose on insecure origins.
		*/
		function randomUuid() {
			const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
			const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			view.setUint8(6, view.getUint8(6) & 15 | 64);
			view.setUint8(8, view.getUint8(8) & 63 | 128);
			const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
			return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
		}
		//#endregion
		//#region lib/types/client/rpc.js
		/** Browser caller for generic Connection unary RPC channels. */
		const CHANNEL_PATTERN = /^\/[A-Za-z0-9._~-]+$/;
		const ENDPOINT_SEGMENT_PATTERN = /^[A-Za-z0-9_$.-]+$/;
		/**
		* Create the browser-backed generic RPC caller.
		* @param doFetch - transport override; defaults to the page's global fetch.
		* @param openStream - optional worker-local Gateway stream carrier.
		* @returns caller that owns request correlation and response-envelope validation.
		*/
		function createWebConnectionRpc(doFetch, openStream) {
			const send = doFetch ?? ((input, init) => globalThis.fetch(input, init));
			return {
				async call(channel, endpoint, payload, signal) {
					assertTarget(channel, endpoint);
					const rpcId = RpcId(randomUuid());
					const message = {
						type: "client-request",
						rpcId,
						method: endpoint,
						payload
					};
					const response = await send(`${channel}/${endpoint}`.slice(1), {
						method: "POST",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(message),
						...signal === void 0 ? {} : { signal }
					});
					if (!response.ok) throw new Error(`transport failure for ${channel}/${endpoint}: HTTP ${response.status}`);
					const full = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() === "multipart/form-data" ? await parseBinaryResponse(response) : parseConnectionResponse(await response.json());
					signal?.throwIfAborted();
					if (full.rpcId !== rpcId) throw new Error(`rpcId mismatch for ${endpoint}: sent ${rpcId}, got ${full.rpcId}`);
					return full.result;
				},
				...openStream === void 0 ? {} : { open(channel, endpoint, payload, signal, uplink) {
					assertTarget(channel, endpoint);
					if (channel !== "/api") throw new Error(`connection: worker-local streams require the /api channel, got ${JSON.stringify(channel)}`);
					return openStream(endpoint, payload, signal, uplink);
				} }
			};
		}
		async function parseBinaryResponse(response) {
			const body = await response.formData();
			const fields = /* @__PURE__ */ new Map();
			for (const [name, value] of body) {
				if (fields.has(name)) throw new TypeError("connection: invalid binary response fields");
				fields.set(name, value);
			}
			const metadata = fields.get("metadata");
			fields.delete("metadata");
			if (typeof metadata !== "string") throw new TypeError("connection: invalid binary response fields");
			const envelope = JSON.parse(metadata);
			const full = parseConnectionResponse(envelope);
			if (!full.result.ok || !isRecord(envelope) || !Array.isArray(envelope.attachments) || envelope.attachments.length === 0) throw new TypeError("connection: invalid binary response result");
			const root = { value: full.result.value };
			for (const attachment of envelope.attachments) {
				if (!isRecord(attachment) || attachment.codec !== "bytes" || typeof attachment.part !== "string" || !Array.isArray(attachment.path)) throw new TypeError("connection: invalid binary response attachment");
				const data = fields.get(attachment.part);
				fields.delete(attachment.part);
				if (!(data instanceof Blob)) throw new TypeError("connection: invalid binary response fields");
				let parent = root;
				let key = "value";
				for (const segment of attachment.path) {
					const value = Reflect.get(parent, key);
					if (typeof value !== "object" || value === null) throw new TypeError("connection: invalid binary response path");
					if (Array.isArray(value)) {
						if (typeof segment !== "number" || !Number.isSafeInteger(segment) || segment < 0 || segment >= value.length) throw new TypeError("connection: invalid binary response path");
					} else if (typeof segment !== "string") throw new TypeError("connection: invalid binary response path");
					if (!Object.hasOwn(value, segment)) throw new TypeError("connection: invalid binary response path");
					parent = value;
					key = segment;
				}
				if (Reflect.get(parent, key) !== null) throw new TypeError("connection: invalid binary response placeholder");
				Object.defineProperty(parent, key, {
					value: new Uint8Array(await data.arrayBuffer()),
					enumerable: true,
					writable: true,
					configurable: true
				});
			}
			if (fields.size !== 0) throw new TypeError("connection: invalid binary response fields");
			return {
				rpcId: full.rpcId,
				result: {
					ok: true,
					value: root.value
				}
			};
		}
		function parseConnectionResponse(value) {
			if (!isRecord(value) || value.type !== "server-response" || typeof value.rpcId !== "string") throw new TypeError("connection: invalid server-response envelope");
			const result = value.result;
			if (!isRecord(result)) throw new TypeError("connection: invalid server-response result");
			if (result.ok === true) return {
				rpcId: RpcId(value.rpcId),
				result: {
					ok: true,
					value: result.value
				}
			};
			if (result.ok !== false || !isRecord(result.error)) throw new TypeError("connection: invalid server-response result");
			const error = result.error;
			if (typeof error.code !== "string" || typeof error.message !== "string" || !isRecord(error.details)) throw new TypeError("connection: invalid server-response failure");
			return {
				rpcId: RpcId(value.rpcId),
				result: {
					ok: false,
					error: {
						code: error.code,
						message: error.message,
						details: error.details
					}
				}
			};
		}
		function isRecord(value) {
			return typeof value === "object" && value !== null && !Array.isArray(value);
		}
		function assertTarget(channel, endpoint) {
			const segments = endpoint.split("/");
			if (!CHANNEL_PATTERN.test(channel) || segments.some((segment) => segment === "" || segment === "." || segment === ".." || !ENDPOINT_SEGMENT_PATTERN.test(segment))) throw new Error(`connection: invalid RPC target ${JSON.stringify(`${channel}/${endpoint}`)}`);
		}
		//#endregion
		//#region lib/types/loopback-hostname.js
		/**
		* Browser-safe, zero-dependency loopback classification shared by the `/api`
		* Host fence and the package's `ctx.connection` state. The predicate stays
		* package-internal; client plugins consume the derived state through Cordis.
		*/
		/**
		* Whether a normalized URL hostname names the local loopback authority.
		* @param hostname - WHATWG URL hostname (IPv6 literals retain brackets).
		* @returns true for localhost, IPv6 loopback, or any IPv4 address in 127/8.
		*/
		function isLoopbackHostname(hostname) {
			if (hostname === "localhost" || hostname === "[::1]") return true;
			const parts = hostname.split(".");
			return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
		}
		//#endregion
		//#region lib/types/client/socket.js
		/** Physical socket selection for browser, desktop, and authenticated Node connections. */
		/**
		* Resolve a logical channel against the explicit Host or the page's document base.
		* @param path - absolute logical channel path.
		* @param factory - authenticated socket factory; omission uses the browser API.
		* @param baseUrl - Host base URL, required outside a document.
		* @returns a socket owned by the calling channel.
		*/
		function openConnectionWebSocket(path, factory = (url) => new WebSocket(url), baseUrl) {
			const base = baseUrl ?? (typeof document === "undefined" ? void 0 : document.baseURI);
			if (base === void 0) throw new Error("connection: WebSocket carrier requires streamBaseUrl outside a document");
			const url = new URL(path.slice(1), base);
			url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
			return factory(url.href);
		}
		//#endregion
		//#region lib/types/client/index.js
		/** Required services (none — this is the wire root). */
		const inject = [];
		function watchBrowserNetwork(controller) {
			const browser = globalThis.window;
			const initiallyAvailable = browser?.navigator?.onLine;
			if (browser === void 0 || initiallyAvailable === void 0) return () => {};
			const online = () => {
				controller.setNetworkAvailable(true);
			};
			const offline = () => {
				controller.setNetworkAvailable(false);
			};
			controller.setNetworkAvailable(initiallyAvailable);
			browser.addEventListener("online", online);
			browser.addEventListener("offline", offline);
			return () => {
				browser.removeEventListener("online", online);
				browser.removeEventListener("offline", offline);
			};
		}
		/**
		* Install one Context-owned Connection service from explicit composition inputs.
		* @param ctx - client Cordis context.
		* @param options - interaction participation, physical carrier, reconnect timing, and page location.
		*/
		function installConnection(ctx, options = {}) {
			const pageLocation = options.location;
			const transport = options.transport;
			const recovery = options.recovery ?? {};
			const interactions = options.interactions ?? (pageLocation === void 0 ? "none" : "answer");
			const rpc = transport?.rpc ?? createWebConnectionRpc(transport?.fetch, transport?.openStream);
			let generationSource;
			let owner;
			let generationId = 0;
			let generation;
			let state;
			const generationListeners = /* @__PURE__ */ new Set();
			const stateListeners = /* @__PURE__ */ new Set();
			const publishGeneration = (next) => {
				if (Object.is(generation, next)) return;
				generation = next;
				for (const listener of [...generationListeners]) try {
					listener();
				} catch (error) {
					console.error("[connection] generation listener threw:", error);
				}
			};
			const publishState = (next) => {
				if (state === next) return;
				state = next;
				for (const listener of [...stateListeners]) try {
					listener();
				} catch (error) {
					console.error("[connection] state listener threw:", error);
				}
			};
			const releaseOwner = (current) => {
				if (owner !== current) return;
				owner = void 0;
				current.stopNetworkWatch();
				current.controller.stop();
				publishGeneration(void 0);
				publishState(void 0);
			};
			const handle = {
				interactions,
				openWebSocket: (path) => openConnectionWebSocket(path, transport?.createWebSocket, transport?.streamBaseUrl),
				isLoopback: transport?.ownsHost === true || pageLocation === void 0 || isLoopbackHostname(pageLocation.hostname),
				generation: {
					getSnapshot: () => generation,
					subscribe: (listener) => {
						generationListeners.add(listener);
						return () => {
							generationListeners.delete(listener);
						};
					}
				},
				state: {
					getSnapshot: () => state,
					subscribe: (listener) => {
						stateListeners.add(listener);
						return () => {
							stateListeners.delete(listener);
						};
					}
				},
				rpc,
				reconnect() {
					owner?.controller.reconnect();
				},
				registerGenerationSource(source) {
					if (generationSource !== void 0) throw new Error("connection: a generation source is already registered");
					generationSource = source;
					return () => {
						if (generationSource !== source) return;
						generationSource = void 0;
						const current = owner;
						if (current?.source === source) releaseOwner(current);
					};
				},
				start(sinks, config) {
					if (owner !== void 0) throw new Error("connection: the stream loop is already owned by another consumer");
					const source = generationSource;
					if (source === void 0) throw new Error("connection: no generation source is registered");
					const token = {};
					const ownsGeneration = () => owner?.token === token;
					const controller = new ConnectionController(source, {
						...sinks,
						onConnected: (host) => {
							const nextGeneration = {
								id: ++generationId,
								host
							};
							publishGeneration(nextGeneration);
							if (!ownsGeneration() || !Object.is(generation, nextGeneration)) return;
							sinks.onConnected?.(host);
						},
						onStateChange: (state) => {
							if (state !== "connected") publishGeneration(void 0);
							if (!ownsGeneration()) return;
							publishState(state);
							sinks.onStateChange?.(state);
						}
					}, {
						...recovery,
						...config
					});
					const current = {
						token,
						source,
						controller,
						stopNetworkWatch: watchBrowserNetwork(controller)
					};
					owner = current;
					controller.start();
					return { stop: () => {
						releaseOwner(current);
					} };
				}
			};
			ctx.provide("connection", handle);
		}
		/**
		* Client plugin body: read the page composition and install its Connection service.
		* @param ctx - client Cordis context.
		*/
		function apply(ctx) {
			const globals = globalThis;
			const pageLocation = typeof location === "undefined" ? void 0 : location;
			const transport = globals.__DSH_TRANSPORT__;
			installConnection(ctx, {
				...transport === void 0 ? {} : { transport },
				recovery: resolveConnectionConfig(globals.__DSH_CONNECTION_RECOVERY__),
				...pageLocation === void 0 ? {} : { location: pageLocation }
			});
		}
		//#endregion
		exports.RpcId = RpcId;
		exports.apply = apply;
		exports.inject = inject;
		exports.installConnection = installConnection;
		exports.transportError = transportError;
		return module.exports;
      })(require))
    }
		// dormant（desktop/未知 pair）：客户端静默 no-op，绝不 throw——休眠时宿主仍注入
		// client bundle，global 缺失，throw 会打断客户端启动链并炸宿主（0.3.9 desktop 事故）。
		// 0.3.2：休眠态下只挂「局域网访问」设置页开关（连接半区仍然 no-op）。
		return LanSettings(require);
	}
});
