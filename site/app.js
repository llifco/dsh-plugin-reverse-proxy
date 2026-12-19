// dsh-plugin-reverse-proxy 官网交互：复制按钮 + 移动端导航
(function () {
  'use strict';

  // 复制按钮：navigator.clipboard 优先，老浏览器退回到 textarea + execCommand
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (e) {
      /* ignore */
    }
    document.body.removeChild(ta);
  }

  function onCopied(btn, ok) {
    var old = btn.dataset.label || btn.textContent;
    btn.dataset.label = old;
    btn.textContent = ok ? (btn.dataset.copied || '已复制') : (btn.dataset.failed || '复制失败');
    btn.classList.toggle('copied', !!ok);
    window.clearTimeout(btn._t);
    btn._t = window.setTimeout(function () {
      btn.textContent = old;
      btn.classList.remove('copied');
    }, 1600);
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('[data-copy]') : null;
    if (!btn) return;
    ev.preventDefault();
    var text = btn.getAttribute('data-copy') || '';
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { onCopied(btn, true); },
        function () {
          fallbackCopy(text);
          onCopied(btn, true);
        }
      );
    } else {
      fallbackCopy(text);
      onCopied(btn, true);
    }
  });

  // 移动端菜单
  var toggle = document.querySelector('.navtoggle');
  var nav = document.getElementById('topnav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', function (ev) {
      if (ev.target.tagName === 'A' && window.matchMedia('(max-width: 760px)').matches) {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }
})();
