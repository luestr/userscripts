// ==UserScript==
// @name         123AV网广告过滤
// @name:zh-CN   123AV网广告过滤
// @name:en      YeGuoShort Ad Block
// @namespace    https://github.com/luestr/userscripts
// @version      1.0.0
// @description  过滤123AV广告，仅适配 WebKit 引擎环境。
// @description:zh-CN 过滤123AV广告，仅适配 WebKit 引擎环境。
// @description:en Block advertisements on 123av.com. WebKit only.
// @author       可莉
// @homepageURL  https://t.me/ibilibili
// @updateURL    https://raw.githubusercontent.com/luestr/userscripts/main/adblock/123av_adblock.user.js
// @downloadURL  https://raw.githubusercontent.com/luestr/userscripts/main/adblock/123av_adblock.user.js
// @match        https://123av.com/*
// @match        https://www.123av.com/*
// @match        https://sadie-shop.site/*
// @match        https://*.sadie-shop.site/*
// @run-at       document-start
// @webRequest   [{"selector":"*://magsrv.com/*","action":"cancel"},{"selector":"*://*.magsrv.com/*","action":"cancel"},{"selector":"*://pemsrv.com/*","action":"cancel"},{"selector":"*://*.pemsrv.com/*","action":"cancel"},{"selector":"*://exoclick.com/*","action":"cancel"},{"selector":"*://*.exoclick.com/*","action":"cancel"},{"selector":"*://exosrv.com/*","action":"cancel"},{"selector":"*://*.exosrv.com/*","action":"cancel"},{"selector":"*://exdynsrv.com/*","action":"cancel"},{"selector":"*://*.exdynsrv.com/*","action":"cancel"},{"selector":"*://opoxv.com/*","action":"cancel"},{"selector":"*://*.opoxv.com/*","action":"cancel"},{"selector":"*://exacdn.com/*","action":"cancel"},{"selector":"*://*.exacdn.com/*","action":"cancel"},{"selector":"*://attacheatableoverlabor.com/*","action":"cancel"},{"selector":"*://*.attacheatableoverlabor.com/*","action":"cancel"}]
// ==/UserScript==

(() => {
  'use strict';

  // 页面上下文守卫：在站点脚本与播放器脚本之前执行，负责改写全局对象与事件。
  // 注入到 documentElement 的内联脚本与页面同世界，可直接接管 window.open。
  const PAGE_GUARD = `(function () {
  'use strict';
  var w = window;
  var d = document;
  if (w.__a114guard) return;
  w.__a114guard = true;

  var AD_HOSTS = ['magsrv.com', 'pemsrv.com', 'exoclick.com', 'exosrv.com',
    'exdynsrv.com', 'opoxv.com', 'exacdn.com', 'attacheatableoverlabor.com'];
  var AD_SELECTOR = [
    'script#popmagicldr',
    'script[src*="magsrv.com"]',
    'script[src*="pemsrv.com"]',
    'script[src*="exoclick.com"]',
    'script[src*="exosrv.com"]',
    'script[src*="attacheatableoverlabor.com"]',
    'iframe[src*="magsrv.com"]',
    'iframe[src*="pemsrv.com"]',
    'iframe[src*="exoclick.com"]',
    'iframe[src*="exosrv.com"]',
    'iframe[src*="attacheatableoverlabor.com"]',
    'ins[data-zoneid]',
    '[data-zoneid]',
    '[data-exo-idzone]'
  ].join(',');
  var OVERLAY_CANDIDATE = 'a[target="_blank"][style*="position"]';

  function isAdHost(hostname) {
    var host = String(hostname || '').toLowerCase();
    for (var i = 0; i < AD_HOSTS.length; i += 1) {
      var adHost = AD_HOSTS[i];
      if (host === adHost || host.slice(-(adHost.length + 1)) === '.' + adHost) return true;
    }
    return false;
  }

  function parseUrl(raw) {
    try {
      return new URL(String(raw), location.href);
    } catch (error) {
      return null;
    }
  }

  // 1) 播放器弹窗冷却：播放器脚本读取 localStorage.__pu2，提前写入当前时间即可阻止覆盖层。
  try {
    var now = Date.now();
    w.localStorage.setItem('__pu2', JSON.stringify([now, now, now]));
  } catch (error) {}

  // 2) ExoClick 初始化占位：它检测 exoJsPop101.add 判断是否已初始化，占位后直接退出。
  try {
    var exoSentinel = { add: function () {} };
    Object.defineProperty(w, 'exoJsPop101', {
      value: exoSentinel,
      writable: false,
      configurable: false
    });
  } catch (error) {
    try {
      w.exoJsPop101 = { add: function () {} };
    } catch (ignored) {}
  }

  // 3) AdProvider 惰性占位：内联脚本会 push 投放配置，push 变成空操作。
  try {
    if (typeof w.AdProvider === 'undefined') {
      var inertProvider = [];
      Object.defineProperty(inertProvider, 'push', {
        value: function () { return inertProvider.length; }
      });
      Object.defineProperty(w, 'AdProvider', {
        value: inertProvider,
        writable: true,
        configurable: true
      });
    }
  } catch (error) {}

  // 4) 跨源弹窗拦截：站点与播放器都不需要跨源 window.open 提供正常功能。
  var nativeOpen = w.open;
  function shouldBlockPopup(raw) {
    if (raw === undefined || raw === null) return false;
    var value = String(raw).trim();
    if (!value || value === '#' || value.indexOf('about:blank') === 0) return false;
    var url = parseUrl(value);
    if (!url) return false;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (isAdHost(url.hostname)) return true;
    return url.origin !== w.location.origin;
  }
  w.open = function (rawUrl) {
    if (shouldBlockPopup(rawUrl)) {
      console.debug('[123av-adblock] 已拦截弹窗', String(rawUrl));
      return null;
    }
    return nativeOpen.apply(w, arguments);
  };

  // 5) 点击拦截：全屏广告覆盖层与广告域链接在捕获阶段取消。
  function isAdLink(anchor) {
    if (!anchor || anchor.tagName !== 'A') return false;
    if (anchor.closest('[data-zoneid], [data-exo-idzone], #popmagicldr')) return true;
    var url = parseUrl(anchor.getAttribute('href') || anchor.href);
    return Boolean(url) && isAdHost(url.hostname);
  }

  function isFullscreenOverlay(anchor) {
    if (!anchor || anchor.tagName !== 'A') return false;
    var href = anchor.getAttribute('href');
    if (!href || href === '#') return false;
    var url = parseUrl(href);
    if (!url) return false;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.origin === w.location.origin) return false;

    var inlineStyle = anchor.getAttribute('style') || '';
    if (/position\\s*:\\s*fixed/i.test(inlineStyle)
      && /width\\s*:\\s*100%/i.test(inlineStyle)
      && /height\\s*:\\s*100%/i.test(inlineStyle)) {
      return true;
    }

    var computed;
    try {
      computed = w.getComputedStyle(anchor);
    } catch (error) {
      return false;
    }
    if (computed.position !== 'fixed' && computed.position !== 'absolute') return false;

    var rect = anchor.getBoundingClientRect();
    var viewportWidth = w.innerWidth || d.documentElement.clientWidth || 0;
    var viewportHeight = w.innerHeight || d.documentElement.clientHeight || 0;
    if (!viewportWidth || !viewportHeight) return false;
    if (rect.width < viewportWidth * 0.9 || rect.height < viewportHeight * 0.9) return false;

    var zIndex = parseInt(computed.zIndex, 10);
    return !isNaN(zIndex) && zIndex >= 1000;
  }

  function onPointer(event) {
    var path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (!path.length) {
      for (var node = event.target; node; node = node.parentNode) path.push(node);
    }
    for (var i = 0; i < path.length; i += 1) {
      var anchor = path[i];
      if (!anchor || anchor.tagName !== 'A') continue;
      if (!isAdLink(anchor) && !isFullscreenOverlay(anchor)) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      anchor.remove();
      console.debug('[123av-adblock] 已拦截广告跳转', anchor.href);
      return;
    }
  }

  w.addEventListener('click', onPointer, true);
  w.addEventListener('auxclick', onPointer, true);

  // 6) DOM 清理：移除广告脚本、广告位与覆盖层，兼容 Turbo 换页。
  function cleanupSubtree(root) {
    if (!root) return;
    if (root.nodeType === 1) cleanupElement(root);
    if (typeof root.querySelectorAll !== 'function') return;
    var adNodes = root.querySelectorAll(AD_SELECTOR);
    for (var i = 0; i < adNodes.length; i += 1) adNodes[i].remove();
    var overlays = root.querySelectorAll(OVERLAY_CANDIDATE);
    for (var j = 0; j < overlays.length; j += 1) {
      if (isFullscreenOverlay(overlays[j])) overlays[j].remove();
    }
  }

  function cleanupElement(element) {
    if (element.matches(AD_SELECTOR)) {
      element.remove();
      return;
    }
    if (element.matches(OVERLAY_CANDIDATE) && isFullscreenOverlay(element)) {
      element.remove();
      return;
    }
    if (element.tagName === 'SCRIPT'
      && !element.getAttribute('src')
      && element.textContent.indexOf('adConfig') >= 0
      && element.textContent.indexOf('popMagic') >= 0) {
      element.remove();
    }
  }

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i += 1) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j += 1) cleanupSubtree(added[j]);
    }
  });
  observer.observe(d.documentElement, { childList: true, subtree: true });
  cleanupSubtree(d);
})();`;

  function injectPageGuard() {
    const parent = document.documentElement || document;
    if (!parent) return;
    const script = document.createElement('script');
    script.textContent = PAGE_GUARD;
    parent.appendChild(script);
    script.remove();
  }

  // 隔离世界兜底：页面守卫注入被阻止时，仍能隐藏广告位并清理广告节点。
  const AD_NODE_SELECTOR = [
    'script#popmagicldr',
    'script[src*="magsrv.com"]',
    'script[src*="pemsrv.com"]',
    'script[src*="exoclick.com"]',
    'script[src*="exosrv.com"]',
    'script[src*="attacheatableoverlabor.com"]',
    'iframe[src*="magsrv.com"]',
    'iframe[src*="pemsrv.com"]',
    'iframe[src*="exoclick.com"]',
    'iframe[src*="exosrv.com"]',
    'iframe[src*="attacheatableoverlabor.com"]',
    'ins[data-zoneid]',
    '[data-zoneid]',
    '[data-exo-idzone]',
  ].join(',');

  let styleNode = null;
  let observer = null;

  function installStyle() {
    if (styleNode && styleNode.isConnected) return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    styleNode = document.createElement('style');
    styleNode.textContent = [
      'ins[data-zoneid], [data-zoneid], [data-exo-idzone], #popmagicldr,',
      'iframe[src*="magsrv.com"], iframe[src*="pemsrv.com"],',
      'iframe[src*="exoclick.com"], iframe[src*="exosrv.com"],',
      'iframe[src*="attacheatableoverlabor.com"] { display: none !important; }',
    ].join('\n');
    parent.appendChild(styleNode);
  }

  function cleanup(root) {
    if (!root) return;
    if (root.nodeType === 1 && root.matches(AD_NODE_SELECTOR)) root.remove();
    if (typeof root.querySelectorAll !== 'function') return;
    for (const node of root.querySelectorAll(AD_NODE_SELECTOR)) node.remove();
  }

  function observe() {
    if (observer) return;
    observer = new MutationObserver((mutations) => {
      installStyle();
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) cleanup(node);
      }
    });
    const target = document.documentElement || document;
    observer.observe(target, { childList: true, subtree: true });
    cleanup(document);
  }

  injectPageGuard();
  installStyle();
  observe();

  document.addEventListener('DOMContentLoaded', () => {
    installStyle();
    cleanup(document);
  }, { once: true });

  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  });
})();
