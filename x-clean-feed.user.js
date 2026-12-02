// ==UserScript==
// @name         X Clean Feed — 去除 X/Twitter 推广推文
// @name:en      X Clean Feed — Remove promoted posts on X
// @namespace    https://greasyfork.org/users/1113435
// @version      1.0.1
// @description  在 X 的 GraphQL 响应里直接删除 promoted 条目，而不是用 CSS 隐藏，因此不会留下空白占位；适配 Edge/Chrome 等只支持 MV3 扩展的浏览器。
// @description:en  Removes promoted entries from X's GraphQL timeline responses instead of hiding them with CSS, so no blank gaps are left behind. Works in MV3-only browsers such as Edge and Chrome.
// @author       越描越黑
// @homepageURL  https://github.com/NEO-CC-OSS/x-clean-feed
// @supportURL   https://github.com/NEO-CC-OSS/x-clean-feed/issues
// @license      MIT
// @match        https://x.com/*
// @match        https://twitter.com/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==

/*
 * 为什么不用 CSS 隐藏？
 * X 的时间线是虚拟列表（绝对定位的 cell），行高在渲染时算好就不再重测。
 * 用 display:none 藏掉一条广告，会留下约 500px 的空白，而且滚动会跳。
 * 所以这里在数据层把广告条目删掉，React 根本不会为它建节点。
 *
 * 原理参考 andrizan/ublock-filter（CC0-1.0）的 uBO JSONPath 规则，
 * 移植为不依赖 uBO 的用户脚本，以便在只有 MV3 扩展的浏览器上使用。
 *
 * 调试：控制台执行 localStorage.setItem('xcf-debug','1') 后刷新，
 * 命中广告时会打印 [x-clean-feed] removed N <endpoint>。
 */

(function () {
  'use strict';

  var DEBUG = false;
  try { DEBUG = localStorage.getItem('xcf-debug') === '1'; } catch (e) {}
  function log() {
    if (!DEBUG) return;
    try { console.log.apply(console, ['[x-clean-feed]'].concat([].slice.call(arguments))); } catch (e) {}
  }

  // ---- 判定 ---------------------------------------------------------------

  // 广告条目：entry_id 形如 promoted-tweet-<id>-<hash>；
  // 会话串里是 conversationthread-<id>-promoted-tweet-<id>-<hash>。
  function promoId(v) {
    return typeof v === 'string' && v.indexOf('promoted-') !== -1;
  }

  function hasPromoMeta(o) {
    return !!o && typeof o === 'object' &&
      !!(o.promotion || o.promoted_metadata || o.promotedMetadata);
  }

  // 只认"像时间线条目"的对象，避免误伤普通数据
  function isPromotedEntry(el) {
    if (!el || typeof el !== 'object' || Array.isArray(el)) return false;
    if (promoId(el.entry_id) || promoId(el.entryId)) return true;
    var c = el.content;
    if (!c || typeof c !== 'object') return false;
    if (hasPromoMeta(c)) return true;
    if (promoId(c.entry_id) || promoId(c.entryId)) return true;
    // 首页时间线：entry.content.content.promotion
    if (c.content && hasPromoMeta(c.content)) return true;
    var item = c.item;
    if (item && typeof item === 'object') {
      if (hasPromoMeta(item)) return true;
      if (promoId(item.entry_id) || promoId(item.entryId)) return true;
      if (item.content && hasPromoMeta(item.content)) return true;
    }
    return false;
  }

  // ---- 只动"条目数组"，其它结构一律不碰 -------------------------------

  function filterTree(node) {
    if (!node || typeof node !== 'object') return 0;
    var removed = 0, i;

    if (Array.isArray(node)) {
      // 这个数组是不是时间线条目数组？有 entry_id 才算
      var entryLike = false;
      for (i = 0; i < node.length; i++) {
        var x = node[i];
        if (x && typeof x === 'object' && !Array.isArray(x) &&
            (typeof x.entry_id === 'string' || typeof x.entryId === 'string')) {
          entryLike = true;
          break;
        }
      }
      if (entryLike) {
        for (i = node.length - 1; i >= 0; i--) {
          if (isPromotedEntry(node[i])) {
            node.splice(i, 1);
            removed++;
          }
        }
      }
      for (i = 0; i < node.length; i++) removed += filterTree(node[i]);
      return removed;
    }

    var keys = Object.keys(node);
    for (i = 0; i < keys.length; i++) removed += filterTree(node[keys[i]]);
    return removed;
  }

  // ---- fetch 钩子（X 的主路径）------------------------------------------

  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function () {
      var args = arguments;
      return nativeFetch.apply(this, args).then(function (res) {
        try {
          var input = args[0];
          var url = typeof input === 'string' ? input : (input && input.url) || '';

          // 广告曝光 / 互动上报，直接回空响应
          if (/\/1\.1\/promoted_content\//.test(url)) {
            return makeResponse(res, '{}');
          }

          if (url.indexOf('/graphql/') === -1) return res;
          if (res.status !== 200) return res;
          if (!/json/i.test(res.headers.get('content-type') || '')) return res;

          return res.text().then(function (text) {
            var data;
            try {
              data = JSON.parse(text);
            } catch (e) {
              return makeResponse(res, text);
            }
            var n;
            try {
              n = filterTree(data);
            } catch (e) {
              return makeResponse(res, text);
            }
            if (!n) return makeResponse(res, text);
            log('removed', n, url.split('/graphql/')[1] || '');
            return makeResponse(res, JSON.stringify(data));
          });
        } catch (e) {
          return res;
        }
      });
    };
  }

  function makeResponse(orig, body) {
    var r = new Response(body, {
      status: orig.status,
      statusText: orig.statusText,
      headers: orig.headers
    });
    try {
      Object.defineProperty(r, 'url', { value: orig.url });
    } catch (e) {}
    return r;
  }

  // ---- XHR 兜底（部分模块仍在用）----------------------------------------

  try {
    var XHR = XMLHttpRequest.prototype;
    var origOpen = XHR.open;
    var origSend = XHR.send;

    XHR.open = function (method, url) {
      try { this.__xcfUrl = url; } catch (e) {}
      return origOpen.apply(this, arguments);
    };

    XHR.send = function () {
      var self = this;
      self.addEventListener('load', function () {
        try {
          if (!/\/graphql\//.test(self.__xcfUrl || '')) return;
          if (self.status !== 200) return;
          if (!/json/i.test(self.getResponseHeader('content-type') || '')) return;
          if (self.responseType && self.responseType !== 'text') return;

          var data = JSON.parse(self.responseText);
          var n = filterTree(data);
          if (!n) return;

          var text = JSON.stringify(data);
          Object.defineProperty(self, 'responseText', { value: text, configurable: true });
          Object.defineProperty(self, 'response', { value: text, configurable: true });
          log('xhr removed', n);
        } catch (e) {}
      });
      return origSend.apply(this, arguments);
    };
  } catch (e) {}

  log('loaded v1.0.0');
})();
