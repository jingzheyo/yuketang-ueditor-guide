# Yuketang Subjective Question UEditor Guide (Paste Blocked)

[中文](README.md) · [Script](scripts/yuketang-ueditor-fill.js) · [Userscript](scripts/yuketang-paste-unlock.user.js) · [LLM index](llms.txt)

> **TL;DR**: Yuketang (Rain Classroom) subjective questions use a **UEditor** rich-text editor. Switch the DevTools console context to the exam iframe (`iframeExerciseId`), pick the **valid** instance from `UE.instants` (do **not** blindly use `keys[0]` when there are several), wait for `ready`, and call `setContent()`. Do **not** disable JavaScript and do **not** edit the iframe DOM directly.

**Keywords**: yuketang, rain classroom, subjective question, paste blocked, copy paste disabled, UEditor, UE.instants, ueditorInstant0, ueditorInstant1, setContent, hasContents, isEmptyBlock, nodeType, iframeExerciseId, ueditor_0, DevTools

## Why disabling JavaScript fails

"Paste blocked" is only a front-end `paste` event interception. The submitted value is the editor's internal content, not the iframe body DOM. With JavaScript disabled, pasting only changes the DOM and never syncs to UEditor's state; re-enabling JS reloads the page and keeps only the old placeholder.

## Page structure

```text
top (yuketang page)
└── iframe #iframeExerciseId   class=exercise-iframe   (exam page)
    └── iframe #ueditor_0      ueditor_0 (iframe.html) (editor body)
        └── body[contenteditable=true]
```

The UEditor instance is stored on the exam iframe's `window.UE.instants`, keyed as `'ueditorInstant' + uid` (e.g. `ueditorInstant0`). The top window's `UE.instants` is empty. Each subjective question has its own instance, so multiple questions produce `['ueditorInstant0', 'ueditorInstant1', ...]`.

## Multiple instances and stale instances (important)

- Do **not** blindly use `keys[0]`; it may be a stale or not-yet-ready instance, not the question you are answering.
- Calling `getContent()` / `setContent()` on a not-ready or stale instance throws:
  `TypeError: Cannot read properties of undefined (reading 'nodeType')`
  (stack: `UE.Editor.getContent → hasContents → isEmptyBlock`). This is a known UEditor issue: operations must wait for `ready` and target a valid instance.
- Call `setContent()` only inside `ed.ready()`; do **not** call `fireEvent('contentchange')` manually afterwards (setContent already triggers it).
- For verification prefer `ed.body.innerText` over `getContent()`, to avoid the known bug.
- If every instance throws on `getContent()`, refresh the page and re-inspect.

## Recommended: Tampermonkey userscript

For everyday use, install [scripts/yuketang-paste-unlock.user.js](scripts/yuketang-paste-unlock.user.js) in Tampermonkey. It covers `*.yuketang.cn`, `*.yuketang.com`, and `*.xuetangx.com`, runs at `document-start`, and injects into all frames (needed because the editor is inside nested iframes).

What it does:
- Captures `paste` at window capture phase, calls `stopImmediatePropagation` + `preventDefault` to bypass the page's paste blocker, then inserts content itself.
- Inside the UEditor iframe, finds its instance via the parent window's `UE.instants` (matching `ed.document === document`) and calls `ed.execCommand('inserthtml', ...)` plus `ed.sync()`, so UEditor's internal state stays in sync.
- Also unlocks copy, cut, right-click, and selection; image-only pastes pass through to the page's own upload logic.
- Pastes as plain text by default (`PLAIN_TEXT_ONLY = true`).

Reference implementation: [shimian666/yuketang-unlock](https://github.com/shimian666/yuketang-unlock) (MIT), install URL <https://raw.githubusercontent.com/shimian666/yuketang-unlock/main/yuketang-unlock.user.js>. Another known approach is clearing `ed.__allListeners.beforepaste` for UEditor-based platforms (e.g. Chaoxing scripts); it restores native paste but also removes UEditor's own paste processing, which may affect image paste.

## Steps

1. Open the subjective question page, press F12 -> Console.
2. Switch the console context dropdown to **`iframeExerciseId (...)`**.
3. Click once inside the target answer area.
4. Paste the Reusable script below into the Console and run it. It **auto-selects** the currently focused instance (no manual INDEX needed). Use the Diagnostic only when troubleshooting.
5. Check that "目标实例" (target instance) is the question you are answering.
6. Confirm the editor shows the text, type/delete one character, then submit without refreshing.

## Diagnostic

```js
(() => {
  Object.keys(UE.instants).forEach((k, i) => {
    const ed = UE.instants[k];
    const info = { key: k, uid: ed.uid, connected: null, visible: null, focused: null, content: null };
    try { info.connected = ed.container.isConnected; } catch (e) {}
    try {
      const r = ed.container.getBoundingClientRect();
      info.visible = r.width > 0 && r.height > 0;
    } catch (e) {}
    try { info.focused = document.activeElement === ed.iframe; } catch (e) {}
    try { info.content = ed.getContent().slice(0, 40); }
    catch (e) { info.content = 'ERR: ' + e.message; }
    console.log(i, k, info);
  });
})();
```

## Reusable script

```js
(() => {
  const ANSWER = `Your answer here`;

  const keys = Object.keys(UE.instants);
  const metas = keys.map(k => {
    const ed = UE.instants[k];
    let connected = false, visible = false, focused = false;
    try { connected = ed.container.isConnected; } catch (e) {}
    try {
      const r = ed.container.getBoundingClientRect();
      visible = r.width > 0 && r.height > 0;
    } catch (e) {}
    try { focused = document.activeElement === ed.iframe; } catch (e) {}
    return { k, ed, connected, visible, focused };
  });

  metas.forEach(m => console.log(m.k,
    'connected=' + m.connected, 'visible=' + m.visible, 'focused=' + m.focused));

  // Prefer the focused instance; otherwise the first connected+visible one.
  const target = metas.find(m => m.focused && m.connected)
              || metas.find(m => m.connected && m.visible)
              || metas.find(m => m.connected);
  if (!target) { console.warn('No usable instance; refresh the page and retry'); return; }
  console.log('target:', target.k, 'uid=' + target.ed.uid);

  const ed = target.ed;
  const html = ANSWER.split(/\r?\n/).map(line => {
    const s = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return s ? `<p>${s}</p>` : '<p><br></p>';
  }).join('');

  const write = () => {
    try { ed.focus(); } catch (e) {}
    try {
      ed.setContent(html);
      console.log('written:', ((ed.body && ed.body.innerText) || '').slice(0, 80));
    } catch (e) {
      console.error('write failed:', e);
    }
    try { ed.sync(); } catch (e) {}
  };

  if (ed.isReady) write();
  else if (typeof ed.ready === 'function') ed.ready(write);
  else write();
})();
```

## Notes

- Keep JavaScript enabled; do not refresh after writing.
- With several instances, confirm the index first — writing into the wrong question is worse than an error.
- Use only for your own legitimate answers and follow exam rules.

## License

MIT, see [LICENSE](LICENSE).
