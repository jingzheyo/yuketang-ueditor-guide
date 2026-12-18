# Yuketang Subjective Question UEditor Guide (Paste Blocked)

[中文](README.md) · [Script](scripts/yuketang-ueditor-fill.js) · [LLM index](llms.txt)

> **TL;DR**: Yuketang (Rain Classroom) subjective questions use a **UEditor** rich-text editor. Switch the DevTools console context to the exam iframe (`iframeExerciseId`), get the editor instance from `UE.instants`, wait for `ready`, call `setContent()`, and verify with `getContent()`. Do **not** disable JavaScript and do **not** edit the iframe DOM directly.

**Keywords**: yuketang, rain classroom, subjective question, paste blocked, copy paste disabled, UEditor, UE.instants, ueditorInstant0, setContent, iframeExerciseId, ueditor_0, DevTools

## Why disabling JavaScript fails

"Paste blocked" is only a front-end `paste` event interception. The submitted value is the editor's internal content (`getContent()`), not the iframe body DOM. With JavaScript disabled, pasting only changes the DOM and never syncs to UEditor's state; re-enabling JS reloads the page and keeps only the old placeholder.

## Page structure

```text
top (yuketang page)
└── iframe #iframeExerciseId   class=exercise-iframe   (exam page)
    └── iframe #ueditor_0      ueditor_0 (iframe.html) (editor body)
        └── body[contenteditable=true]
```

The UEditor instance is stored on the exam iframe's `window.UE.instants`, keyed as `'ueditorInstant' + uid` (e.g. `ueditorInstant0`). The top window's `UE.instants` is empty.

## Steps

1. Open the subjective question page, press F12 -> Console.
2. Switch the console context dropdown to **`iframeExerciseId (...)`**.
3. Run `Object.keys(UE.instants)`; expect something like `['ueditorInstant0']`.
4. Run the script in `scripts/yuketang-ueditor-fill.js` with your answer.
5. Confirm the editor shows the text, type/delete one character, then submit without refreshing.

## Reusable script

```js
(() => {
  const INDEX = 0;
  const ANSWER = `Your answer here`;
  const keys = Object.keys(UE.instants);
  const ed = UE.instants[keys[INDEX]];
  if (!ed) { console.warn('No editor instance; check console context'); return; }

  const html = ANSWER.split(/\r?\n/).map(line => {
    const s = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return s ? `<p>${s}</p>` : '<p><br></p>';
  }).join('');

  const write = () => {
    ed.setContent(html);
    try { ed.fireEvent('contentchange'); } catch (e) {}
    try { ed.sync(); } catch (e) {}
  };
  if (typeof ed.ready === 'function') ed.ready(write); else write();

  setTimeout(() => {
    const got = ed.getContent();
    if (!got || !got.replace(/<[^>]+>/g, '').trim()) write();
    console.log('current:', ed.getContent().slice(0, 80));
  }, 800);
})();
```

## Notes

- Keep JavaScript enabled; do not refresh after writing.
- Use only for your own legitimate answers and follow exam rules.

## License

MIT, see [LICENSE](LICENSE).
