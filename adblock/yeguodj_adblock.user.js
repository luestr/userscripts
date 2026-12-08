// ==UserScript==
// @name         野果短剧网广告过滤
// @name:zh-CN   野果短剧网广告过滤
// @name:en      YeGuoShort Ad Block
// @namespace    https://github.com/luestr/userscripts
// @version      1.0.0
// @description  过滤野果短剧广告，仅适配 WebKit 引擎环境。
// @description:zh-CN 过滤野果短剧广告，仅适配 WebKit 引擎环境。
// @description:en Block ads on Wild Fruit short dramas, WebKit only.
// @author       可莉
// @homepageURL  https://t.me/ibilibili
// @updateURL    https://raw.githubusercontent.com/luestr/userscripts/main/adblock/yeguodj_adblock.user.js
// @downloadURL  https://raw.githubusercontent.com/luestr/userscripts/main/adblock/yeguodj_adblock.user.js
// @match        https://yeguodj.com/*
// @match        https://www.yeguodj.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @noframes
// @webRequest   [{"selector":{"include":["*://*/api/sdk/ad/*","*://*/api/eventTracking/*","*://*/api.php/api/ssp/config*","*://*/api/ssp/config*","*://*/js/ad-sdk-*.js*","*://pic.vojggi.cn/hc237/*"]},"action":"cancel"}]
// ==/UserScript==

(() => {
  'use strict';

  // 仅通过 unsafeWindow 改写页面的 fetch/XHR，并读取/清理广告 DOM。
  const page =
    typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  if (page.__yeguodjAdblockV1) return;
  page.__yeguodjAdblockV1 = true;

  const STYLE_ID = 'yeguodj-adblock-style';
  const AD_CSS = `
    [data-ssp-sdk-fullscreen],
    [data-ssp-sdk-popup-overlay],
    [data-ssp-placeholder-host],
    [data-ssp-render-root],
    [data-ad_id],
    [data-ad_slot_key],
    [data-event="ad_click"],
    .popup-ad,
    img[alt="暂停广告"],
    img[alt="广告"] {
      display: none !important;
    }

    div.fixed.inset-0:has(> .popup-ad),
    div.fixed.inset-0:has(img[alt="暂停广告"]),
    .drama-play div.absolute.inset-0:has(img[alt="暂停广告"]),
    .video-player div.absolute.inset-0:has(img[alt="暂停广告"]),
    .drama-play div.absolute.inset-0:has(img[alt="广告"]),
    .video-player div.absolute.inset-0:has(img[alt="广告"]) {
      display: none !important;
    }
  `;

  const AD_ANCHOR_SELECTOR =
    '[data-ad_id], [data-ad_slot_key], [data-event="ad_click"]';
  const SDK_SELECTOR = [
    '[data-ssp-sdk-fullscreen]',
    '[data-ssp-sdk-popup-overlay]',
    '[data-ssp-placeholder-host]',
    '[data-ssp-render-root]',
  ].join(',');

  // 请求路径尽量只匹配广告相关资源，避免误伤视频 m3u8、封面图和站点接口。
  const AD_REQUEST_RE =
    /(?:\/api\/sdk\/ad\/(?:request|available)|\/api\/eventTracking\/|\/api(?:\.php)?\/api\/ssp\/config|\/js\/ad-sdk-[^/?#]+\.js|pic\.vojggi\.cn\/hc237\/)/i;

  function isAdRequest(rawUrl) {
    if (!rawUrl) return false;
    try {
      return AD_REQUEST_RE.test(new URL(String(rawUrl), location.href).href);
    } catch {
      return false;
    }
  }

  function getRequestUrl(input) {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    try {
      return String(input);
    } catch {
      return '';
    }
  }

  function disabledSspResponse() {
    try {
      return new Response(
        JSON.stringify({
          code: 200,
          message: 'ok',
          data: { enabled: false, reason: 'adblock' },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    } catch {
      return Promise.reject(new Error('adblock'));
    }
  }

  function installFetchBlocker() {
    try {
      const nativeFetch = page.fetch;
      if (typeof nativeFetch !== 'function' || nativeFetch.__yeguodjBlocked) {
        return;
      }
      const blockedFetch = function (input) {
        const url = getRequestUrl(input);
        if (isAdRequest(url)) {
          if (/ssp\/config/i.test(url)) return Promise.resolve(disabledSspResponse());
          return Promise.resolve(new Response(null, { status: 204, statusText: 'No Content' }));
        }
        return nativeFetch.apply(this, arguments);
      };
      blockedFetch.__yeguodjBlocked = true;
      page.fetch = blockedFetch;
    } catch (error) {
      console.error('[yeguodj-adblock] fetch blocker failed', error);
    }
  }

  function installXhrBlocker() {
    try {
      const XHR = page.XMLHttpRequest;
      if (!XHR || !XHR.prototype || XHR.__yeguodjBlocked) return;
      const nativeOpen = XHR.prototype.open;
      const nativeSend = XHR.prototype.send;

      XHR.prototype.open = function (method, url) {
        this.__yeguodjAdRequest = isAdRequest(url);
        return nativeOpen.apply(this, arguments);
      };

      XHR.prototype.send = function () {
        if (this.__yeguodjAdRequest) {
          const xhr = this;
          setTimeout(() => {
            try {
              xhr.dispatchEvent(new Event('readystatechange'));
              xhr.dispatchEvent(new Event('error'));
              xhr.dispatchEvent(new Event('loadend'));
            } catch {
              /* 忽略事件派发失败 */
            }
          }, 0);
          return;
        }
        return nativeSend.apply(this, arguments);
      };

      XHR.__yeguodjBlocked = true;
    } catch (error) {
      console.error('[yeguodj-adblock] XHR blocker failed', error);
    }
  }

  function installBeaconBlocker() {
    try {
      const nav = page.navigator;
      if (!nav || typeof nav.sendBeacon !== 'function') return;
      const nativeBeacon = nav.sendBeacon;
      if (nativeBeacon.__yeguodjBlocked) return;
      const blockedBeacon = function (url) {
        if (isAdRequest(url)) return true;
        return nativeBeacon.apply(this, arguments);
      };
      blockedBeacon.__yeguodjBlocked = true;
      nav.sendBeacon = blockedBeacon;
    } catch (error) {
      console.error('[yeguodj-adblock] beacon blocker failed', error);
    }
  }

  // 即使广告脚本绕过网络拦截加载成功，也不让页面拿到 AdSDK 实例。
  function neutralizeAdSdk() {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(page, 'AdSDK');
      if (descriptor && descriptor.configurable === false) return;
      Object.defineProperty(page, 'AdSDK', {
        configurable: true,
        enumerable: false,
        get() {
          return undefined;
        },
        set() {
          /* 丢弃广告 SDK 的挂载 */
        },
      });
    } catch (error) {
      console.error('[yeguodj-adblock] AdSDK neutralization failed', error);
    }
  }

  function installStyle() {
    if (document.getElementById(STYLE_ID)) return true;

    const host = document.head || document.documentElement;
    if (!host) return false;

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = AD_CSS;
    host.appendChild(style);
    return true;
  }

  function topLevelWithin(node, root) {
    let current = node;
    while (current.parentElement && current.parentElement !== root) {
      current = current.parentElement;
    }
    return current.parentElement === root ? current : null;
  }

  function playerRoot(node) {
    return node.closest('.drama-play, .video-player, .dplayer');
  }

  function removePlayerAd(node) {
    const root = playerRoot(node);
    if (!root) return false;

    const top = topLevelWithin(node, root);
    if (top && top !== root && !top.querySelector('video')) {
      top.remove();
      return true;
    }

    const overlay = node.closest('div.absolute.inset-0');
    if (overlay && overlay !== root && !overlay.querySelector('video')) {
      overlay.remove();
      return true;
    }

    return false;
  }

  function removePopup(node) {
    const parent = node.parentElement;
    if (parent && !parent.querySelector('video')) {
      const isFixedOverlay =
        parent.classList &&
        parent.classList.contains('fixed') &&
        parent.classList.contains('inset-0');
      if (isFixedOverlay) {
        parent.remove();
        removedBlockingAd = true;
        return;
      }
    }
    node.remove();
  }

  function removeIfOnlyAds(container) {
    if (!container) return false;
    if (container.querySelector('video, article, main, form, button, input, select, textarea')) {
      return false;
    }
    const links = Array.from(container.querySelectorAll('a[href]'));
    if (!links.length) return false;
    if (!links.every((link) => link.matches(AD_ANCHOR_SELECTOR))) return false;
    container.remove();
    return true;
  }

  function removeAnchor(anchor) {
    if (!anchor.isConnected) return;

    const type = (anchor.getAttribute('data-ad_type') || '').toLowerCase();

    if (type === 'popup') {
      removePopup(anchor);
      return;
    }

    if (type === 'banner' || type === 'icon') {
      const section = anchor.closest('section');
      if (section && removeIfOnlyAds(section)) return;
      if (removeIfOnlyAds(anchor.parentElement)) return;
      anchor.remove();
      return;
    }

    if (playerRoot(anchor)) {
      if (!removePlayerAd(anchor)) anchor.remove();
      return;
    }

    anchor.remove();
  }

  function hasBlockingOverlay() {
    if (!document.body) return false;
    for (const element of document.body.children) {
      if (!(element instanceof Element)) continue;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (style.position !== 'fixed') continue;
      const zIndex = parseInt(style.zIndex || '0', 10);
      if (!Number.isFinite(zIndex) || zIndex < 500) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width >= innerWidth * 0.9 && rect.height >= innerHeight * 0.5) {
        return true;
      }
    }
    return false;
  }

  function restoreScrollAfterAd() {
    if (!removedBlockingAd) return;
    const html = document.documentElement;
    if (!html || !html.classList.contains('age-ok')) return;
    if (
      document.querySelector(
        '.popup-ad, [data-ssp-sdk-fullscreen], [data-ssp-sdk-popup-overlay], [data-ad_id]'
      )
    ) {
      return;
    }
    if (hasBlockingOverlay()) return;
    if (html.style.overflow === 'hidden') html.style.overflow = '';
  }

  function cleanup() {
    removedBlockingAd = false;

    document.querySelectorAll(SDK_SELECTOR).forEach((element) => {
      if (element.querySelector('[data-ssp-render-root]')) return;
      element.remove();
    });

    document.querySelectorAll('[data-ssp-render-root]').forEach((element) => {
      const host = element.closest('[data-ssp-placeholder-host]');
      (host || element).remove();
    });

    document.querySelectorAll('.popup-ad').forEach(removePopup);

    document.querySelectorAll('img[alt="暂停广告"]').forEach((image) => {
      if (removePlayerAd(image)) return;
      const link = image.closest('a');
      (link || image).remove();
    });

    document.querySelectorAll(AD_ANCHOR_SELECTOR).forEach(removeAnchor);

    // 清掉移除广告后留下的空容器。
    document.querySelectorAll('section').forEach((section) => {
      if (section.querySelector('img, video, a, button, input, select, textarea')) return;
      if (section.textContent.trim()) return;
      section.remove();
    });

    restoreScrollAfterAd();
  }

  let removedBlockingAd = false;
  let observer = null;
  let cleanupTimer = null;

  function scheduleCleanup() {
    if (cleanupTimer !== null) return;
    cleanupTimer = setTimeout(() => {
      cleanupTimer = null;
      try {
        cleanup();
      } catch (error) {
        console.error('[yeguodj-adblock] cleanup failed', error);
      }
    }, 60);
  }

  function hasAdMarkers(node) {
    if (!(node instanceof Element)) return false;
    try {
      if (node.matches(AD_ANCHOR_SELECTOR) || node.querySelector(AD_ANCHOR_SELECTOR)) {
        return true;
      }
      if (node.matches(SDK_SELECTOR) || node.querySelector(SDK_SELECTOR)) {
        return true;
      }
      if (
        node.matches('.popup-ad, img[alt="暂停广告"], img[alt="广告"]') ||
        node.querySelector('.popup-ad, img[alt="暂停广告"], img[alt="广告"]')
      ) {
        return true;
      }
    } catch {
      /* 非元素节点或选择器异常时忽略 */
    }
    return false;
  }

  function startObserver() {
    if (observer) return;
    const root = document.documentElement;
    if (!root) {
      document.addEventListener('DOMContentLoaded', startObserver, { once: true });
      return;
    }
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          scheduleCleanup();
          return;
        }
        for (const node of mutation.addedNodes) {
          if (hasAdMarkers(node)) {
            scheduleCleanup();
            return;
          }
        }
      }
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'data-ad_id',
        'data-ad_slot_key',
        'data-event',
        'data-ssp-sdk-fullscreen',
        'data-ssp-sdk-popup-overlay',
        'data-ssp-placeholder-host',
        'data-ssp-render-root',
      ],
    });
    installStyle();
    scheduleCleanup();
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    if (cleanupTimer !== null) clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }

  installFetchBlocker();
  installXhrBlocker();
  installBeaconBlocker();
  neutralizeAdSdk();

  if (!installStyle()) {
    document.addEventListener('DOMContentLoaded', installStyle, { once: true });
  }

  startObserver();

  window.addEventListener('popstate', scheduleCleanup, { passive: true });
  window.addEventListener(
    'pageshow',
    () => {
      startObserver();
      scheduleCleanup();
    },
    { passive: true }
  );
  window.addEventListener('pagehide', stop, { passive: true });
})();
