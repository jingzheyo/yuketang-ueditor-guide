// ==UserScript==
// @name         雨课堂主观题 UEditor 粘贴解锁
// @name:en      Yuketang UEditor Paste Unlock
// @namespace    https://github.com/yuketang-ueditor-guide
// @version      1.0.0
// @description  解除雨课堂/学堂在线的复制、右键限制，并让主观题 UEditor 答题框支持 Ctrl+V 直接粘贴
// @description:en  Unlock copy/right-click on Yuketang and make Ctrl+V work in the UEditor answer box.
// @author       yuketang-ueditor-guide
// @license      MIT
// @match        *://*.yuketang.cn/*
// @match        *://*.yuketang.com/*
// @match        *://*.xuetangx.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

/*
 * 机制说明
 * --------
 * 1) 雨课堂的“禁止粘贴”是前端拦截：页面/编辑器会拦截 paste / beforeinput
 *    (inputType === 'insertFromPaste') 等事件。
 * 2) 本脚本在 window 捕获阶段先拿到 paste 事件，stopImmediatePropagation +
 *    preventDefault 阻止页面监听器，然后：
 *      - 在 UEditor 的编辑 iframe 内：找到父页面的 UE.instants 中对应的实例，
 *        用 UEditor 官方命令 ed.execCommand('inserthtml', html) 插入，
 *        并 ed.sync()，确保内容进入 UEditor 内部状态（提交时不丢）；
 *      - 普通 contenteditable：document.execCommand('insertHTML')，失败则用 Range；
 *      - textarea / input：原生 setter + input/change 事件。
 * 3) 同时放开复制、剪切、右键、选择限制。
 * 4) 不改写 UEditor 的 beforepaste 监听（避免破坏它自己的图片粘贴/格式化逻辑）。
 *
 * 说明：本脚本借鉴了 shimian666/yuketang-unlock (MIT) 的 paste 接管思路：
 *       https://github.com/shimian666/yuketang-unlock
 */

(function () {
  'use strict';

  /* ================= 0. 配置 ================= */
  var PLAIN_TEXT_ONLY = true; // true：粘贴一律转纯文本（适合文字答案）；false：保留清洗后的 HTML 结构

  /* ================= 1. 放开选择 / 复制 / 右键 ================= */
  var CSS =
    'html,body,*{' +
    '-webkit-user-select:text!important;-moz-user-select:text!important;-ms-user-select:text!important;user-select:text!important;' +
    '}';

  function injectStyle() {
    if (document.getElementById('yt-paste-style')) return;
    var s = document.createElement('style');
    s.id = 'yt-paste-style';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  if (document.documentElement) {
    injectStyle();
  } else {
    document.addEventListener('DOMContentLoaded', injectStyle, { once: true });
  }

  ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart', 'drop'].forEach(function (type) {
    window.addEventListener(
      type,
      function (e) {
        e.stopImmediatePropagation();
      },
      true
    );
  });

  // 只拦 Ctrl/Cmd + C/X/V/A，避免页面在 keydown 里 preventDefault 掉粘贴
  window.addEventListener(
    'keydown',
    function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      var k = (e.key || '').toLowerCase();
      if (k === 'c' || k === 'x' || k === 'v' || k === 'a') {
        e.stopImmediatePropagation();
      }
    },
    true
  );

  // 清理 DOM0 属性（oncopy / onpaste = function(){return false}）
  var DOM0 = ['oncopy', 'oncut', 'onpaste', 'oncontextmenu', 'onselectstart', 'ondragstart'];
  function clearDom0() {
    [window, document, document.documentElement, document.body].forEach(function (t) {
      if (!t) return;
      DOM0.forEach(function (p) {
        try {
          if (t[p]) t[p] = null;
        } catch (e) {}
      });
    });
  }
  clearDom0();

  var clearTimer = null;
  function scheduleClear() {
    if (clearTimer) return;
    clearTimer = setTimeout(function () {
      clearTimer = null;
      clearDom0();
    }, 300);
  }
  document.addEventListener(
    'DOMContentLoaded',
    function () {
      clearDom0();
      try {
        new MutationObserver(scheduleClear).observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      } catch (e) {}
    },
    { once: true }
  );

  /* ================= 2. 可编辑目标定位 ================= */
  function findEditable(node) {
    var n = node;
    while (n && n.nodeType !== 9) {
      if (n.nodeType === 1) {
        if (n.tagName === 'TEXTAREA') return n;
        if (
          n.tagName === 'INPUT' &&
          /^(text|search|url|email|tel|number|password)$/i.test(n.type || 'text')
        ) {
          return n;
        }
        if (n.isContentEditable) return n;
      }
      n = n.parentNode;
    }
    return null;
  }

  function isTextField(el) {
    return !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT');
  }

  function editableRoot(node) {
    var n = node && node.nodeType === 1 ? node : node ? node.parentNode : null;
    var root = null;
    while (n) {
      if (n.isContentEditable) root = n;
      n = n.parentNode;
    }
    return root;
  }

  /* ================= 3. 插入实现 ================= */
  function textToHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\r\n|\r|\n/g, '<br>');
  }

  function htmlToText(html) {
    try {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      return (doc.body && doc.body.textContent) || '';
    } catch (e) {
      return '';
    }
  }

  function sanitizeHtml(html) {
    try {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      [].forEach.call(
        doc.querySelectorAll('script,style,link,meta,iframe,object,embed,base,noscript,template'),
        function (n) {
          if (n.parentNode) n.parentNode.removeChild(n);
        }
      );
      [].forEach.call(doc.body.querySelectorAll('*'), function (n) {
        [].slice.call(n.attributes).forEach(function (a) {
          var name = a.name.toLowerCase();
          if (name.indexOf('on') === 0 || name === 'style' || name === 'class' || name === 'id') {
            n.removeAttribute(a.name);
          } else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(a.value)) {
            n.removeAttribute(a.name);
          }
        });
      });
      return doc.body.innerHTML;
    } catch (e) {
      return textToHtml(htmlToText(html));
    }
  }

  function payloadFrom(plain, html) {
    if (PLAIN_TEXT_ONLY) {
      return textToHtml(plain || htmlToText(html));
    }
    if (html) return sanitizeHtml(html);
    return textToHtml(plain);
  }

  function insertIntoField(el, text) {
    if (!text) return;
    var start = el.selectionStart;
    var end = el.selectionEnd;
    if (typeof start !== 'number') {
      start = end = (el.value || '').length;
    }
    var val = el.value || '';
    var next = val.slice(0, start) + text + val.slice(end);

    var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, next);
    else el.value = next;

    try {
      el.selectionStart = el.selectionEnd = start + text.length;
    } catch (e) {}
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // 在 UEditor 的编辑 iframe 内，从父窗口的 UE.instants 里找当前文档对应的实例
  function findUEditor() {
    var w = window;
    for (var i = 0; i < 5 && w.parent && w.parent !== w; i++) {
      w = w.parent;
      try {
        var UE = w.UE;
        if (UE && UE.instants) {
          var keys = Object.keys(UE.instants);
          for (var j = 0; j < keys.length; j++) {
            var ed = UE.instants[keys[j]];
            if (ed && ed.document === document) return ed;
          }
        }
      } catch (e) {}
    }
    return null;
  }

  function insertHtmlDom(html) {
    try {
      if (document.execCommand('insertHTML', false, html)) return true;
    } catch (e) {}

    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;

    var range = sel.getRangeAt(0);
    var root = editableRoot(range.commonAncestorContainer);
    if (!root) return false;

    range.deleteContents();
    var frag = range.createContextualFragment(html);
    var last = frag.lastChild;
    range.insertNode(frag);

    if (last) {
      var r2 = document.createRange();
      r2.setStartAfter(last);
      r2.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r2);
    }

    try {
      root.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: null })
      );
    } catch (e) {}
    return true;
  }

  function hasFiles(cd) {
    if (!cd) return false;
    var files = cd.files;
    if (files && files.length) return true;
    var types = cd.types;
    if (types) {
      for (var i = 0; i < types.length; i++) if (types[i] === 'Files') return true;
    }
    return false;
  }

  /* ================= 4. 粘贴接管 ================= */
  window.addEventListener(
    'paste',
    function (e) {
      var field = findEditable(e.target);
      if (!field) return; // 不在可编辑区域，不接管

      var cd = e.clipboardData || window.clipboardData;
      if (!cd) return;

      var plain = '';
      var html = '';
      try {
        plain = cd.getData('text/plain') || '';
      } catch (err) {}
      try {
        html = cd.getData('text/html') || '';
      } catch (err) {}

      // 只有图片：放行给页面自己的上传/预览逻辑
      if (!plain && !html && hasFiles(cd)) return;

      e.stopImmediatePropagation();
      e.preventDefault();

      if (isTextField(field)) {
        insertIntoField(field, plain || htmlToText(html));
        return;
      }

      var payload = payloadFrom(plain, html);
      if (!payload) return;

      // 优先用 UEditor 官方命令，保证其内部状态/提交数据同步
      var ed = findUEditor();
      if (ed) {
        try {
          ed.execCommand('inserthtml', payload);
          try {
            ed.sync();
          } catch (e2) {}
          return;
        } catch (err) {
          // 失败则退回 DOM 插入
        }
      }

      insertHtmlDom(payload);
    },
    true
  );
})();
