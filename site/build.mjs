#!/usr/bin/env node
// 官网静态站生成脚本：node site/build.mjs → 输出到仓库根目录 _site/
// 中文在站点根目录，英文在 en/；文档正文来自 docs/*.md 与 docs/en/*.md（单一来源）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const siteDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(siteDir, '..');
const outDir = path.join(root, '_site');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const VERSION = pkg.version;

const REPO = 'https://github.com/llifco/dsh-plugin-reverse-proxy';
const NPM = 'https://www.npmjs.com/package/dsh-plugin-reverse-proxy';
const RELEASES = REPO + '/releases';
const ISSUES = REPO + '/issues';
const QQ_GROUP = '1065464637';
const AUTHOR_QQ = '3538638569';
const AUTHOR_MAIL = '3538638569@qq.com';

const DOCS = [
  { slug: 'quickstart', zh: '快速开始', en: 'Quick start' },
  { slug: 'features', zh: '功能介绍', en: 'Features' },
  { slug: 'commands', zh: '命令使用', en: 'Commands' },
  { slug: 'config', zh: '配置', en: 'Configuration' },
  { slug: 'faq', zh: '常见问题', en: 'FAQ' },
];

const DOC_META = {
  zh: {
    quickstart: {
      title: '快速开始',
      desc: '从零装好插件：npm / 插件市场 / 源码三种安装方式，装完怎么用，适用范围（Web UI 版 / 桌面版），改端口、卸载与回退 nginx。',
    },
    features: {
      title: '功能介绍',
      desc: '11 项能力一览：反向代理、局域网访问开关与端口、公网访问与访问密钥、IPv6 监听、HTTPS（自签证书）、外部访问地址、额外端口转发、黑名单 / 白名单、连接手机 ADB、防扫描攻击、免 Token 登录。',
    },
    commands: {
      title: '命令使用',
      desc: '同一份状态，四个入口：设置页、/lan 斜杠命令、reproxy-lan 终端命令与 reproxy-menu 交互菜单的完整对照，含改端口、IPv6、HTTPS、公网密钥等全部命令。',
    },
    config: {
      title: '配置',
      desc: 'cordis.patch.yml 配置项、状态文件（lan-access.json）的位置与字段、项目和目录结构，以及免 Token 登录的 trustedHosts 说明。',
    },
    faq: {
      title: '常见问题 / 说明',
      desc: '打不开怎么办、开公网访问前该读的注意事项、商场扫描器「运行时执行拼出来的代码」标记的来源说明，以及卸载回退等常见问题。',
    },
  },
  en: {
    quickstart: {
      title: 'Quick start',
      desc: 'Install the plugin from npm, the plugin marketplace or source; how to use it after install, which editions are supported (Web UI vs desktop), changing the port, uninstalling and rolling back to nginx.',
    },
    features: {
      title: 'Features',
      desc: 'All 11 capabilities: reverse proxy, LAN access switch & port, public access with an access key, IPv6 listener, HTTPS (self-signed certificate), external addresses, extra port forwarding, blacklist / whitelist, phone over ADB, scan guard, and token-free login.',
    },
    commands: {
      title: 'Commands',
      desc: 'One state, four entry points: the settings page, /lan slash commands, the reproxy-lan CLI and the reproxy-menu interactive menu — the full reference including port, IPv6, HTTPS and public-key commands.',
    },
    config: {
      title: 'Configuration',
      desc: 'cordis.patch.yml options, state file location and fields (lan-access.json), directory layout, and the trustedHosts note for token-free login.',
    },
    faq: {
      title: 'FAQ / Notes',
      desc: 'What to check if the page will not open, notes to read before enabling public access, why the marketplace scanner flags "executes assembled code at runtime", and uninstall / rollback questions.',
    },
  },
};

const prefixFor = (lang) => (lang === 'en' ? '../' : '');
const homeHref = (lang) => (lang === 'en' ? '../index.html' : 'index.html');

// ---------- helpers ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function slugify(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-');
}

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// 把文档里的相对链接改写到站点结构：assets 统一到 assets/，README → 首页，*.md → *.html
function mapRelUrl(raw, lang) {
  if (!raw || /^(https?:|mailto:|tel:|data:|javascript:|#)/i.test(raw)) return raw;
  const [p, hash] = raw.split('#');
  const frag = hash !== undefined ? '#' + hash : '';
  const asset = p.match(/(?:^|\/)(?:\.\.\/)*assets\/(.+)$/);
  if (asset) return prefixFor(lang) + 'assets/' + asset[1] + frag;
  const base = p.split('/').pop() || '';
  if (/^README(\.en)?\.md$/i.test(base)) return homeHref(lang) + frag;
  const md = base.match(/^([a-z0-9-]+)\.md$/i);
  if (md) return md[1] + '.html' + frag;
  return raw;
}

function rewriteMarkdown(md, lang) {
  let s = md.replace(/\r\n/g, '\n');
  // 去掉文档顶部的手写导航行（站点已有顶栏和侧栏）
  s = s.replace(/^\[← 返回首页\][^\n]*\n+/m, '');
  s = s.replace(/^\[← Back to home\][^\n]*\n+/m, '');
  return s;
}

function addHeadingIds(html) {
  const counts = new Map();
  return html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (m, lvl, inner) => {
    const text = decodeEntities(inner.replace(/<[^>]+>/g, ''));
    const slug = slugify(text) || 'section';
    const n = counts.get(slug) ?? 0;
    counts.set(slug, n + 1);
    const id = n === 0 ? slug : `${slug}-${n}`;
    return `<h${lvl} id="${esc(id)}">${inner}</h${lvl}>`;
  });
}

function renderDoc(name, lang) {
  const src = path.join(root, 'docs', lang === 'en' ? 'en' : '', `${name}.md`);
  const mdRaw = fs.readFileSync(src, 'utf8');
  let md = rewriteMarkdown(mdRaw, lang);
  let title = DOC_META[lang][name].title;
  const h1 = md.match(/^# ([^\n]+)\n/);
  if (h1) {
    title = h1[1].trim();
    md = md.replace(/^# [^\n]+\n/, '');
  }
  // 改写相对链接（Markdown 链接与裸 HTML 属性）
  md = md.replace(/\]\(([^)\s]+)\)/g, (m, u) => `](${mapRelUrl(u, lang)})`);
  md = md.replace(/(src|href)="([^"]+)"/g, (m, attr, u) => `${attr}="${mapRelUrl(u, lang)}"`);
  let html = addHeadingIds(marked.parse(md, { gfm: true, breaks: false }));
  // 表格包一层可横向滚动的容器（小屏不撑破页面，表头表体列宽也不会错位）
  html = html.replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  return { title, html };
}

// ---------- page shell ----------
function pageShell({ lang, active, title, description, body, pageClass = '', docBody = false }) {
  const p = prefixFor(lang);
  const en = lang === 'en';
  const navLabel = (d) => (en ? d.en : d.zh);
  const altName = !active || active === 'index' || active === 'home' ? 'index.html' : `${active}.html`;
  const altHref = en ? `../${altName}` : `en/${altName}`;
  const meta = {
    home: en ? 'Home' : '首页',
    docs: en ? 'Docs' : '文档',
    lang: en ? '中文' : 'EN',
    langTitle: en ? '切换到中文' : 'Switch to English',
    footerDocs: en ? 'Documentation' : '文档',
    footerLinks: en ? 'Links' : '链接',
    footerTalk: en ? 'Community' : '交流',
    releases: en ? 'Releases' : '发布记录',
    issues: en ? 'Issues' : '问题反馈',
    source: en ? 'Source' : '源码',
    npmName: 'npm',
    qq: en ? 'QQ group' : 'QQ 群',
    mail: 'Email',
    license: 'MIT License',
    siteName: 'dsh-plugin-reverse-proxy',
  };
  const navLinks = [
    `<a href="${homeHref(lang)}"${active === 'home' || active === 'index' ? ' class="active"' : ''}>${meta.home}</a>`,
    ...DOCS.map(
      (d) => `<a href="${d.slug}.html"${active === d.slug ? ' class="active"' : ''}>${esc(navLabel(d))}</a>`,
    ),
  ].join('\n          ');

  const footer = `
  <footer class="footer">
    <div class="footer-inner">
      <div class="footer-brand">
        <img src="${p}assets/logo.jpg" alt="" width="44" height="44">
        <div>
          <strong>${meta.siteName}</strong>
          <p>${en ? 'Reverse proxy &amp; LAN/public access for DeepSeek Harness Web.' : 'DeepSeek Harness Web 的局域网 / 公网访问插件。'}</p>
        </div>
      </div>
      <div class="footer-cols">
        <div>
          <h4>${meta.footerDocs}</h4>
          ${DOCS.map((d) => `<a href="${d.slug}.html">${esc(navLabel(d))}</a>`).join('\n          ')}
        </div>
        <div>
          <h4>${meta.footerLinks}</h4>
          <a href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a>
          <a href="${NPM}" target="_blank" rel="noopener">npm ↗</a>
          <a href="${RELEASES}" target="_blank" rel="noopener">${meta.releases} ↗</a>
          <a href="${ISSUES}" target="_blank" rel="noopener">${meta.issues} ↗</a>
        </div>
        <div>
          <h4>${meta.footerTalk}</h4>
          <a href="mailto:${AUTHOR_MAIL}">${meta.mail} ${AUTHOR_QQ}</a>
          <span>${meta.qq} ${QQ_GROUP}</span>
          <span>${meta.license}</span>
        </div>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© ${meta.siteName} · ${meta.license}</span>
      <span class="footer-ver">v${VERSION}</span>
    </div>
  </footer>`;

  const layoutOpen = docBody ? ' class="page page-docs"' : ` class="page ${pageClass}"`;

  return `<!doctype html>
<html lang="${en ? 'en' : 'zh-CN'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#070b16">
  <link rel="icon" href="${p}assets/logo.jpg">
  <link rel="stylesheet" href="${p}style.css">
</head>
<body${layoutOpen}>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="${homeHref(lang)}" aria-label="${meta.siteName}">
        <img src="${p}assets/logo.jpg" alt="" width="30" height="30">
        <span>${meta.siteName}</span>
      </a>
      <button class="navtoggle" type="button" aria-label="menu" aria-expanded="false" aria-controls="topnav"><span></span><span></span><span></span></button>
      <nav class="topnav" id="topnav">
          ${navLinks}
      </nav>
      <div class="topbar-side">
        <a class="lang-switch" href="${altHref}" title="${esc(meta.langTitle)}">${esc(meta.lang)}</a>
        <a class="btn btn-ghost btn-sm top-github" href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a>
      </div>
    </div>
  </header>
  ${body}
  ${footer}
  <script src="${p}app.js" defer></script>
</body>
</html>
`;
}

// ---------- docs pages ----------
function docsBody({ lang, active, title, description, html }) {
  const en = lang === 'en';
  const label = (d) => (en ? d.en : d.zh);
  const side = DOCS.map(
    (d) => `<a href="${d.slug}.html"${active === d.slug ? ' class="active"' : ''}>${esc(label(d))}</a>`,
  ).join('\n        ');
  const edit = `${REPO}/blob/main/docs/${en ? 'en/' : ''}${active}.md`;
  return `
  <main class="docs-layout">
    <aside class="docs-side">
      <h4>${en ? 'Documentation' : '文档'}</h4>
      <nav>
        ${side}
      </nav>
      <a class="docs-home" href="${homeHref(lang)}">← ${en ? 'Back to home' : '返回首页'}</a>
    </aside>
    <article class="doc">
      <header class="doc-head">
        <h1 class="doc-title">${esc(title)}</h1>
        <p class="doc-desc">${esc(description)}</p>
      </header>
      <div class="doc-body">
${html}
      </div>
      <footer class="doc-foot">
        <a href="${edit}" target="_blank" rel="noopener">${en ? 'Edit this page on GitHub ↗' : '在 GitHub 上编辑此页 ↗'}</a>
      </footer>
    </article>
  </main>`;
}

// ---------- landing content ----------
function featureCards(lang) {
  const zh = [
    ['🔁', '内置反向代理', '改写 Host / Origin 等请求头，WebSocket 101 透传、SSE 不缓冲、大文件下载不卡——不用再折腾 nginx。'],
    ['📡', '局域网访问开关与端口', '默认只监听 127.0.0.1:8080；设置页、/lan 斜杠命令、reproxy-lan 终端命令改同一份状态，重启不丢，端口可改。'],
    ['🌐', '公网访问与访问密钥', '地址变成 http://公网IP:8080/你的密钥；没带或带错的请求只看到 404。访问一次种下 30 天 cookie，再换密钥旧地址立刻失效。'],
    ['🛰️', 'IPv6 监听', '可选多绑一条 [::]:端口，IPv6 优先的手机、平板直接用 http://[IPv6]:端口 进后台，同样受公网密钥约束。'],
    ['🔒', 'HTTPS（自签证书）', '设置页一键生成 / 重新生成 / 删除证书，打开开关监听立刻切到 TLS，访问地址同步变 https://。'],
    ['🧭', '外部访问地址', '内网 / 公网 IPv4+IPv6 每条地址都按当前端口算好，一键复制；拿不到公网地址时写清楚原因。'],
    ['🔀', '额外端口转发', '把只监听 127.0.0.1 的插件端口一起放出去（最多 12 个），黑名单、403 页面、公网密钥规则全部联动。'],
    ['🚫', '黑名单 / 白名单', '设备列表带型号、浏览器、系统、MAC；被拉黑的设备只看到 403，白名单模式只放行名单里的设备，两者互斥。'],
    ['🧪', '连接手机 ADB（实验性）', '设置页配对 + 连接两步走，连上之后 AI 可以直接操作手机。'],
    ['🛡️', '防扫描攻击', '自动拉黑扫描来源；同一局域网内的设备只记日志、不自动拉黑，避免误伤自己人。'],
    ['🔐', '免 Token 登录', '版本门控命中才启用，局域网打开后台不用再从启动日志里抄那串随机 token。'],
  ];
  const en = [
    ['🔁', 'Built-in reverse proxy', 'Rewrites Host / Origin headers, tunnels WebSocket 101, streams SSE and large downloads without buffering — no nginx needed.'],
    ['📡', 'LAN switch & port', 'Listens on 127.0.0.1:8080 by default. Settings page, /lan slash commands and the reproxy-lan CLI share one state; custom port, survives restarts.'],
    ['🌐', 'Public access + key', 'The URL becomes http://<public-ip>:8080/<key>; missing or wrong keys get a plain 404. One visit sets a 30-day cookie, rotating the key kills old links instantly.'],
    ['🛰️', 'IPv6 listener', 'Optionally bind [::]:<port> too — IPv6-first phones reach http://[IPv6]:<port> directly, under the same public-key rules.'],
    ['🔒', 'HTTPS (self-signed)', 'Generate / regenerate / delete the certificate in settings; flip the switch to serve TLS and every address turns https:// immediately.'],
    ['🧭', 'External addresses', 'LAN / WAN IPv4+IPv6 URLs built live from the current port, one-click copy; explains why no public address exists when there is none.'],
    ['🔀', 'Extra port forwarding', 'Publish ports that only listen on 127.0.0.1 (up to 12) — blacklist, 403 page and public-key rules apply to them as well.'],
    ['🚫', 'Blacklist / whitelist', 'Device list with model, browser, OS and MAC; blocked devices see a 403 page, whitelist mode only lets listed devices in — the two switches are mutually exclusive.'],
    ['🧪', 'Phone over ADB (experimental)', 'Pair and connect from settings, then let the AI drive the phone.'],
    ['🛡️', 'Scan guard', 'Automatically blacklists scanners; same-LAN devices are only logged so you never lock yourself out.'],
    ['🔐', 'Token-free login', 'Version-gated, enabled only when supported: open the dashboard from a phone without copying the random token from the startup log.'],
  ];
  const list = lang === 'en' ? en : zh;
  return list
    .map(
      ([icon, title, desc]) => `        <article class="feature-card">
          <div class="feature-icon" aria-hidden="true">${icon}</div>
          <h3>${esc(title)}</h3>
          <p>${esc(desc)}</p>
        </article>`,
    )
    .join('\n');
}

function landingBody(lang) {
  const en = lang === 'en';
  const p = prefixFor(lang);
  const t = {
    heroPill: en ? 'DSH Web LAN / public access plugin' : 'DSH Web 局域网 / 公网访问插件',
    heroTitle1: en ? 'Open your DSH dashboard' : '让手机直接打开',
    heroTitle2: en ? 'right from your phone' : '你的 DSH 网页后台',
    lead: en
      ? 'Install with one command and any phone, tablet or laptop on the same Wi-Fi can open your DSH web UI — no more copying the random token out of the startup log. Out and about? Turn on public access with a key and the URL becomes <code>http://&lt;public-ip&gt;:8080/&lt;key&gt;</code>.'
      : '一条命令装上，同一个 Wi-Fi 里的手机、平板、另一台电脑就能直接打开你的 DSH —— <strong>不用再从启动日志里抄那串随机 token</strong>。出门在外？打开「公网访问」配一个密钥，地址变成 <code>http://公网IP:8080/你的密钥</code>。',
    ctaStart: en ? '🚀 Quick start' : '🚀 快速开始',
    ctaSecondary: en ? 'Read the features' : '看看它能做什么',
    windowTitle: en ? 'Settings · LAN access' : '设置 · 局域网访问',
    heroAlt: en
      ? 'Settings · LAN access (master switch / sponsor / HTTPS self-signed certificate / IPv6 / phone over ADB)'
      : '设置 · 局域网访问（总开关 / 联系作者与赞助 / HTTPS 自签证书 / IPv6 监听 / 连接手机 ADB）',
    stats: [
      ['0', en ? 'runtime dependencies' : '运行时依赖'],
      ['11', en ? 'capabilities' : '项能力'],
      ['1', en ? 'command to install' : '条命令安装'],
      ['MIT', en ? 'open-source license' : '开源许可'],
      ['0.2.2-rc.3+', 'DSH'],
    ],
    featuresKicker: en ? 'What it does' : '能做什么',
    featuresTitle: en ? 'Everything in one settings page' : '所有设置，一页搞定',
    featuresLead: en
      ? 'Everything lives under Settings → LAN access; when there is no GUI around the same switches work from the terminal and slash commands.'
      : '打开「设置 → 局域网访问」一页就能开关所有功能；没开图形界面时，终端命令和斜杠命令改的是同一份状态。',
    more: en ? 'Read more' : '了解详情',
    shotsKicker: en ? 'Screenshots' : '界面预览',
    shotsTitle: en ? 'What it looks like' : '长什么样',
    shotsLead: en
      ? 'The main settings card is above; when no GUI is available, the same switches work from the terminal.'
      : '主设置页见顶部大图；没开图形界面时，终端里也能开关。',
    shotMenu: en ? 'reproxy-menu interactive terminal menu' : 'reproxy-menu 终端交互菜单',
    shotCli: en ? 'reproxy-lan terminal commands' : 'reproxy-lan 终端命令',
    stepsKicker: en ? 'Three steps' : '三步开始',
    stepsTitle: en ? 'Up and running in a minute' : '一分钟跑起来',
    stepsLead: en
      ? 'Install, flip the switch, open the URL from your phone — done.'
      : '装好、打开开关、手机访问——就结束了。',
    step1: en ? 'Install the plugin' : '安装插件',
    step1p: en ? 'Then restart the host once: <code>systemctl restart dsh</code>. You can also install from the plugin marketplace: search for <code>reverse-proxy</code>.' : '装完重启一次宿主：<code>systemctl restart dsh</code>。也可以在插件市场搜 <code>reverse-proxy</code> 点安装。',
    step2: en ? 'Turn on LAN access' : '打开局域网访问',
    step2p: en
      ? 'Settings → LAN access, flip the switch and confirm. Or send <code>/lan yes</code>, or run <code>reproxy-lan enable</code> in a terminal.'
      : '设置 → 局域网访问，点开关并确认；或者在对话里发 <code>/lan yes</code>，或终端里敲 <code>reproxy-lan enable</code>。',
    step3: en ? 'Open it from your phone' : '手机直接打开',
    step3p: en
      ? 'Visit <code>http://&lt;lan-ip&gt;:8080</code> — no token needed and no browser redirect tricks.'
      : '访问 <code>http://&lt;这台机器的局域网IP&gt;:8080</code>，不需要 token，也不依赖浏览器被动跳转。',
    notice: en
      ? '<strong>⚠️ Heads up:</strong> once enabled, any device on the same network can open the full dashboard (sessions, terminal, settings) without a token. Only enable it on networks you trust. For access from the internet, turn on public access with an access key as well. See the <a href="faq.html">FAQ</a>.'
      : '<strong>⚠️ 提醒：</strong>开启后，同一网络里的任何设备都能直接进入完整后台（会话、终端、设置），不需要 Token。只在信任当前局域网时开启；要从公网进来，请再开「公网访问」并设置访问密钥。详见 <a href="faq.html">常见问题</a>。',
    docsKicker: en ? 'Documentation' : '文档',
    docsTitle: en ? 'Pick a page to dive in' : '点一个，往下看',
    docsLead: en
      ? 'The GitHub README is now split into short pages; this site carries the same content.'
      : 'README 已拆成多页，官网和仓库文档是同一份内容。',
    docIcons: ['🚀', '🎛️', '⌨️', '⚙️', '❓'],
    docCardMore: en ? 'Open →' : '查看 →',
    scopeKicker: en ? 'Who is it for' : '适用范围',
    scopeTitle: en ? 'For the Web UI edition only — the desktop app does not need it' : '只给 Web UI 版用，桌面版不用装',
    scopeLead: en
      ? 'The plugin exists so a browser on another device can open your DSH Web UI. The desktop app already runs locally — point it at 127.0.0.1:3080 and you are done.'
      : '插件解决的是「用别的设备上的浏览器打开 DSH Web」这件事；桌面版本来就在本机跑，直连 127.0.0.1:3080 即可。',
    scopeOkBadge: en ? '✅ Works' : '✅ 适用',
    scopeOkTitle: en ? 'Web UI edition' : 'Web UI 版',
    scopeOkBody: en
      ? 'Opening <code>http://&lt;LAN-IP&gt;:8080</code> in a browser (port configurable; turn on <strong>LAN access</strong> first) — this is exactly what the plugin is built for.'
      : '浏览器打开 <code>http://&lt;局域网IP&gt;:8080</code>（端口可改，需先开启「局域网访问」）—— 就是给它用的。',
    scopeNoBadge: en ? '❌ Not needed' : '❌ 不适用',
    scopeNoTitle: en ? 'Desktop / client edition' : '桌面版 / 客户端版',
    scopeNoBody: en
      ? 'Not needed and not recommended. The desktop app runs locally and connects to <code>127.0.0.1:3080</code> directly — no reverse proxy, no token-free login, no public access.'
      : '用不上，也不建议用。桌面版本机直连 <code>127.0.0.1:3080</code> 即可，不需要反代，也不需要跳过认证。',
    scopeVersion: en
      ? '<strong>Host requirement:</strong> DeepSeek Harness <code>0.2.2-rc.3</code> or newer (<code>engines.dsh</code>). Support for older DSH versions was dropped in 1.0.0 (legacy adapters removed) — upgrade DSH first; older plugin versions are still available from npm (0.13.0 or earlier).'
      : '<strong>宿主要求：</strong>DeepSeek Harness <code>0.2.2-rc.3</code> 及以上（<code>engines.dsh</code>）。1.0.0 起取消了对旧版 DSH 的适配（旧 adapter 已删除），还在用更早的 DSH 请先升级；老版本插件仍可从 npm 装 0.13.0 或更早。',
    marketKicker: en ? 'Plugin marketplace' : '插件市场',
    marketTitle: en ? 'Search reverse-proxy in the plugin marketplace' : '插件市场里搜 reverse-proxy 就能装',
    marketLead: en
      ? 'Listed in awesome-dsh-plugin and the DSH plugin marketplace. Pick whichever install route you like.'
      : '已收录 awesome-dsh-plugin 和 DSH 插件市场。市场里搜 <code>reverse-proxy</code> 点「安装」即可，也可以走 npm 一条命令。',
    marketCards: en
      ? [
          {
            title: '🧩 Install from the marketplace',
            body: 'Open the DSH plugin marketplace, search <code>reverse-proxy</code>, hit <strong>Install</strong>, then restart the host once. The npm route is identical: <code>dsh plugin --profile web add dsh-plugin-reverse-proxy</code>.',
          },
          {
            title: '🔎 Why the marketplace flags "executes assembled code at runtime"',
            body: 'The marketplace detail page statically scans every package. Ours lights up <code>Execution → runs code assembled at runtime</code> — true, but tame: only four <code>eval</code> / <code>new Function</code> sites — the plugin\'s own compatibility probe in <code>vendor/skip/gate.js:125</code>, plus the official schemastery bundle in <code>vendor/skip/client.js</code> (lines 5654 / 12138 / 13639). The plugin never downloads or remote-loads code; "network access" and "reads/writes local files" come from <code>net</code> / <code>fs</code> calls. <a href="faq.html#why-the-marketplace-marks-executes-assembled-code-at-runtime"><u>Read the detail →</u></a>',
          },
        ]
      : [
          {
            title: '🧩 从插件市场安装',
            body: '打开 DSH 插件市场，搜 <code>reverse-proxy</code> 点「安装」，然后重启一次宿主。和 npm 一条命令装的是同一个包：<code>dsh plugin --profile web add dsh-plugin-reverse-proxy</code>。',
          },
          {
            title: '🔎 关于商场扫描器标的「会在运行时执行拼出来的代码」',
            body: '商场详情页会给每个包做静态扫描，本包被点亮了一条「执行 → 会在运行时执行拼出来的代码」——这是真的，但来源就 4 处 <code>eval</code> / <code>new Function</code>：本插件的兼容档位探测（<code>vendor/skip/gate.js:125</code>）和官方 schemastery 打包产物（<code>vendor/skip/client.js</code> 的 5654 / 12138 / 13639 行）。插件不会下载任何代码来跑，也没有远程加载；「会联网」「会读写本机文件」同理，是 <code>net</code> / <code>fs</code> 调用。<a href="faq.html#%E5%85%B3%E4%BA%8E%E5%95%86%E5%9C%BA%E6%89%AB%E6%8F%8F%E5%99%A8%E6%A0%87%E7%9A%84%E4%BC%9A%E5%9C%A8%E8%BF%90%E8%A1%8C%E6%97%B6%E6%89%A7%E8%A1%8C%E6%8B%BC%E5%87%BA%E6%9D%A5%E7%9A%84%E4%BB%A3%E7%A0%81"><u>查看完整说明 →</u></a>',
          },
        ],
    faqKicker: en ? 'FAQ' : '常见问题',
    faqTitle: en ? 'Quick answers' : '几个常被问到的',
    faq: en
      ? [
          ['Which DSH version do I need?', 'DeepSeek Harness <code>0.2.2-rc.3</code> or newer (Web UI edition). The desktop/client edition does not need this plugin — it runs locally anyway.'],
          ['My phone cannot open the page', 'Make sure LAN access is switched on, the IP and port in the URL are correct, and the phone is on the same network. More cases are in the <a href="faq.html">FAQ</a>.'],
          ['Is public access safe?', 'The URL must carry the access key; missing or wrong keys only get a 404. The key is the only credential, so keep it private, and turn on HTTPS (self-signed) for public exposure.'],
          ['Browser warns the certificate is not trusted', 'Tap "continue" / "Advanced → Proceed". Self-signed certificates are fine for LAN; public access is where HTTPS matters.'],
          ['Why does the marketplace mark it "executes assembled code at runtime"?', 'A static scan flags four <code>eval</code> / <code>new Function</code> sites — the plugin\'s own compatibility probe and the vendored official schemastery bundle. The plugin never downloads or remote-loads code; see <a href="faq.html#why-the-marketplace-marks-executes-assembled-code-at-runtime">the FAQ</a> for the full breakdown.'],
        ]
      : [
          ['需要什么版本的 DSH？', 'DeepSeek Harness <code>0.2.2-rc.3</code> 及以上（Web UI 版）；桌面版 / 客户端版本来就在本机跑，用不上这个插件。'],
          ['手机打不开？', '先确认已打开「局域网访问」、地址里的 IP 和端口正确、手机和电脑在同一网段；其他情况见 <a href="faq.html">常见问题</a>。'],
          ['公网访问安全吗？', '地址里必须带访问密钥，没带或带错只有 404；密钥是唯一凭证，别外传。公网环境建议搭配 HTTPS（自签证书）打开。'],
          ['浏览器提示证书不可信？', '点「继续 / 高级 → 继续访问」即可；自签证书局域网没必要开，公网环境建议开启。'],
          ['插件市场为什么标「会在运行时执行拼出来的代码」？', '静态扫描会标出 4 处 <code>eval</code> / <code>new Function</code>：本插件的兼容档位探测 + 官方 schemastery 打包产物；插件不下载、不远程加载代码。完整说明见 <a href="faq.html#关于商场扫描器标的会在运行时执行拼出来的代码">常见问题</a>。'],
        ],
    ctaTitle: en ? 'Ready to open it from your phone?' : '准备好让手机连上来了吗？',
    ctaLead: en
      ? 'Install the plugin with one command, or star the repo on GitHub — issues and PRs are welcome.'
      : '一条命令装上，或者去 GitHub 给本鱼点个 Star —— Issue 和 PR 都欢迎。',
    replyNote: en
      ? 'Sharing screenshots? Hide public keys and your LAN IP first.'
      : '公开晒截图时，记得先打码公网密钥和局域网 IP。',
    quote: en
      ? 'Built for the DeepSeek Harness community.'
      : '从 DeepSeek Harness 社区中来，为社区而做。',
  };

  const steps = [
    {
      no: '01',
      title: t.step1,
      cmd: 'dsh plugin --profile web add dsh-plugin-reverse-proxy',
      text: t.step1p,
    },
    { no: '02', title: t.step2, text: t.step2p },
    { no: '03', title: t.step3, text: t.step3p },
  ];

  const docsCards = DOCS.map(
    (d, i) => `        <a class="doc-card" href="${d.slug}.html">
          <span class="doc-card-icon" aria-hidden="true">${t.docIcons[i]}</span>
          <span class="doc-card-text">
            <strong>${esc(DOC_META[lang][d.slug].title)}</strong>
            <span>${esc(DOC_META[lang][d.slug].desc)}</span>
          </span>
          <span class="doc-card-more">${t.docCardMore}</span>
        </a>`,
  ).join('\n');

  const faqItems = t.faq
    .map(
      ([q, a]) => `        <details class="faq-item">
          <summary>${esc(q)}</summary>
          <div class="faq-a">${a}</div>
        </details>`,
    )
    .join('\n');

  const marketCards = t.marketCards
    .map(
      (c) => `        <article class="market-card">
          <h3>${esc(c.title)}</h3>
          <p>${c.body}</p>
        </article>`,
    )
    .join('\n');

  const copyLabel = en ? 'Copy' : '复制';
  const copiedLabel = en ? 'Copied' : '已复制';

  return `
  <main>
    <section class="hero">
      <div class="hero-bg" aria-hidden="true"></div>
      <div class="hero-inner">
        <div class="hero-copy">
          <div class="pill"><span class="dot"></span>${t.heroPill}<span class="pill-sep">·</span>v${VERSION}</div>
          <h1>${t.heroTitle1}<br><span class="grad-text">${t.heroTitle2}</span></h1>
          <p class="lead">${t.lead}</p>
          <div class="cta-row">
            <a class="btn btn-primary" href="quickstart.html">${t.ctaStart}</a>
            <a class="btn btn-ghost" href="features.html">${t.ctaSecondary}</a>
            <a class="btn btn-ghost" href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a>
            <a class="btn btn-ghost" href="${NPM}" target="_blank" rel="noopener">npm ↗</a>
          </div>
          <div class="install-bar">
            <span class="prompt" aria-hidden="true">$</span>
            <code>dsh plugin --profile web add dsh-plugin-reverse-proxy</code>
            <button class="copy-btn" type="button" data-copy="dsh plugin --profile web add dsh-plugin-reverse-proxy" data-copied="${copiedLabel}">${copyLabel}</button>
          </div>
        </div>
        <div class="hero-visual">
          <div class="window">
            <div class="window-bar"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="window-title">${esc(t.windowTitle)}</span></div>
            <img src="${p}assets/settings-panel.jpg" alt="${esc(t.heroAlt)}" width="1920" height="1040">
          </div>
        </div>
      </div>
      <div class="stats">
        ${t.stats.map(([v, k]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('')}
      </div>
    </section>

    <section class="section" id="features">
      <div class="section-head">
        <span class="kicker">${t.featuresKicker}</span>
        <h2>${t.featuresTitle}</h2>
        <p>${t.featuresLead}</p>
      </div>
      <div class="features-grid">
${featureCards(lang)}
      </div>
      <div class="section-more"><a class="btn btn-ghost" href="features.html">${t.more} →</a></div>
    </section>

    <section class="section" id="scope">
      <div class="section-head">
        <span class="kicker">${t.scopeKicker}</span>
        <h2>${t.scopeTitle}</h2>
        <p>${t.scopeLead}</p>
      </div>
      <div class="scope-grid">
        <article class="scope-card ok">
          <span class="scope-badge">${t.scopeOkBadge}</span>
          <h3>${esc(t.scopeOkTitle)}</h3>
          <p>${t.scopeOkBody}</p>
        </article>
        <article class="scope-card no">
          <span class="scope-badge">${t.scopeNoBadge}</span>
          <h3>${esc(t.scopeNoTitle)}</h3>
          <p>${t.scopeNoBody}</p>
        </article>
      </div>
      <div class="notice">${t.scopeVersion}</div>
    </section>

    <section class="section" id="screenshots">
      <div class="section-head">
        <span class="kicker">${t.shotsKicker}</span>
        <h2>${t.shotsTitle}</h2>
        <p>${t.shotsLead}</p>
      </div>
      <div class="shots-grid">
        <figure class="shot">
          <img src="${p}assets/lan-access-menu.jpg" alt="${esc(t.shotMenu)}" loading="lazy" width="1080" height="838">
          <figcaption>${esc(t.shotMenu)}</figcaption>
        </figure>
        <figure class="shot">
          <img src="${p}assets/lan-access-cli.jpg" alt="${esc(t.shotCli)}" loading="lazy" width="1080" height="2400">
          <figcaption>${esc(t.shotCli)}</figcaption>
        </figure>
      </div>
    </section>

    <section class="section" id="quickstart">
      <div class="section-head">
        <span class="kicker">${t.stepsKicker}</span>
        <h2>${t.stepsTitle}</h2>
        <p>${t.stepsLead}</p>
      </div>
      <div class="steps">
        ${steps
          .map(
            (s) => `<div class="step">
          <span class="step-no">${s.no}</span>
          <h3>${esc(s.title)}</h3>
${s.cmd ? `          <div class="code"><code>${esc(s.cmd)}</code><button class="copy-btn" type="button" data-copy="${esc(s.cmd)}" data-copied="${copiedLabel}">${copyLabel}</button></div>` : ''}
          <p>${s.text}</p>
        </div>`,
          )
          .join('\n        ')}
      </div>
      <div class="notice">${t.notice}</div>
    </section>

    <section class="section" id="marketplace">
      <div class="section-head">
        <span class="kicker">${t.marketKicker}</span>
        <h2>${t.marketTitle}</h2>
        <p>${t.marketLead}</p>
      </div>
      <div class="market-grid">
${marketCards}
      </div>
    </section>

    <section class="section" id="docs">
      <div class="section-head">
        <span class="kicker">${t.docsKicker}</span>
        <h2>${t.docsTitle}</h2>
        <p>${t.docsLead}</p>
      </div>
      <div class="doc-cards">
${docsCards}
      </div>
    </section>

    <section class="section section-narrow" id="faq">
      <div class="section-head">
        <span class="kicker">${t.faqKicker}</span>
        <h2>${t.faqTitle}</h2>
      </div>
      <div class="faq-list">
${faqItems}
      </div>
    </section>

    <section class="cta-band">
      <h2>${t.ctaTitle}</h2>
      <p>${t.ctaLead}</p>
      <div class="cta-row center">
        <a class="btn btn-primary" href="quickstart.html">${t.ctaStart}</a>
        <a class="btn btn-ghost" href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a>
        <a class="btn btn-ghost" href="${NPM}" target="_blank" rel="noopener">npm ↗</a>
      </div>
      <p class="tiny">${t.replyNote}</p>
    </section>
  </main>`;
}

// ---------- build ----------
function build() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 静态资源
  fs.cpSync(path.join(root, 'assets'), path.join(outDir, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(siteDir, 'style.css'), path.join(outDir, 'style.css'));
  fs.copyFileSync(path.join(siteDir, 'app.js'), path.join(outDir, 'app.js'));

  // 首页（中 + 英）
  const zhLanding = pageShell({
    lang: 'zh',
    active: 'home',
    title: `dsh-plugin-reverse-proxy · DSH 局域网 / 公网访问插件`,
    description: pkg.description,
    body: landingBody('zh'),
    pageClass: 'page-home',
  });
  fs.writeFileSync(path.join(outDir, 'index.html'), zhLanding);

  const enLanding = pageShell({
    lang: 'en',
    active: 'home',
    title: `dsh-plugin-reverse-proxy · LAN / public access for DeepSeek Harness`,
    description:
      'DeepSeek Harness Web LAN/public access plugin: built-in reverse proxy + token-free login, open the dashboard from your phone on the same Wi-Fi or from the internet with a key.',
    body: landingBody('en'),
    pageClass: 'page-home',
  });
  fs.mkdirSync(path.join(outDir, 'en'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'en', 'index.html'), enLanding);

  // 文档页
  for (const lang of ['zh', 'en']) {
    for (const d of DOCS) {
      const { title, html } = renderDoc(d.slug, lang);
      const meta = DOC_META[lang][d.slug];
      const page = pageShell({
        lang,
        active: d.slug,
        title: `${meta.title} · dsh-plugin-reverse-proxy`,
        description: meta.desc,
        body: docsBody({ lang, active: d.slug, title: meta.title, description: meta.desc, html }),
        docBody: true,
      });
      const dir = lang === 'en' ? path.join(outDir, 'en') : outDir;
      fs.writeFileSync(path.join(dir, `${d.slug}.html`), page);
    }
  }

  // 404
  const notFound = pageShell({
    lang: 'zh',
    active: '',
    title: '404 · 页面走丢了',
    description: '页面不存在',
    body: `
  <main class="notfound">
    <div class="fish">🐟</div>
    <h1>404 · 页面走丢了</h1>
    <p>大肥鱼把这条页面吃掉啦，换一条路走？</p>
    <div class="cta-row center">
      <a class="btn btn-primary" href="index.html">返回首页</a>
      <a class="btn btn-ghost" href="quickstart.html">快速开始</a>
    </div>
  </main>`,
  });
  fs.writeFileSync(path.join(outDir, '404.html'), notFound);

  validate();
  console.log(`site built → ${path.relative(root, outDir)}/ (v${VERSION})`);
}

function validate() {
  const htmlFiles = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (f.endsWith('.html')) htmlFiles.push(f);
    }
  })(outDir);

  const idsCache = new Map();
  const getIds = (file) => {
    if (!idsCache.has(file)) {
      const s = fs.readFileSync(file, 'utf8');
      idsCache.set(file, new Set([...s.matchAll(/\sid="([^"]+)"/g)].map((m) => decodeEntities(m[1]))));
    }
    return idsCache.get(file);
  };

  let checked = 0;
  const bad = [];
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    for (const m of html.matchAll(/\s(href|src)="([^"]+)"/g)) {
      const url = m[2].replace(/&amp;/g, '&');
      if (/^(https?:|mailto:|data:|javascript:)/i.test(url)) continue;
      checked++;
      const [p, hash] = url.split('#');
      let target = p ? (p.startsWith('/') ? path.join(outDir, p) : path.resolve(path.dirname(file), p)) : file;
      if (p && !fs.existsSync(target)) {
        bad.push(`${path.relative(outDir, file)} -> ${url} (missing file)`);
        continue;
      }
      if (hash && target.endsWith('.html')) {
        let h = hash;
        try {
          h = decodeURIComponent(hash);
        } catch {
          /* keep raw */
        }
        if (!getIds(target).has(h)) {
          bad.push(`${path.relative(outDir, file)} -> ${url} (missing anchor #${h})`);
        }
      }
    }
  }
  console.log(`link check: ${checked} local links checked, ${bad.length} broken`);
  if (bad.length) {
    for (const b of bad) console.error('  ✗', b);
    process.exitCode = 1;
  }
}

build();
