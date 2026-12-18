# 雨课堂主观题 UEditor 写入指南（禁止粘贴/禁止复制粘贴）

> **TL;DR**：雨课堂网页版主观题使用的是 **UEditor** 富文本编辑器。在**考卷 iframe（`iframeExerciseId`）**的开发者工具上下文中，取 `UE.instants` 里的编辑器实例，等 `ready` 后调用 `setContent()`，再用 `getContent()` 读回校验即可正常提交。**不要禁用 JS**，也不要直接改 iframe DOM。

[English guide](README.en.md) · [可复用脚本](scripts/yuketang-ueditor-fill.js) · [LLM 索引](llms.txt)

**关键词**：雨课堂、长江雨课堂、yuketang、主观题、填空题、禁止粘贴、禁止复制粘贴、UEditor、UE.instants、ueditorInstant0、setContent、iframeExerciseId、ueditor_0、DevTools、JavaScript、油猴脚本、Tampermonkey

---

## 适用场景

- 雨课堂网页版（`changjiang.yuketang.cn`）考试/作业的**主观题、填空题**作答区
- 教师发布时开启了「禁止复制粘贴」，答题区 `Ctrl+V` / 右键粘贴被拦截
- Chrome / Edge 桌面版，能打开 F12 开发者工具

## 问题现象

- 禁用 JavaScript 后可以粘贴，重新启用 JS 提交，结果提交的是禁用前乱打的占位符。

## 一句话原理

"禁止粘贴"只是前端对 `paste` 事件的拦截；提交读取的是编辑器**内部内容**（`getContent()`），不是 iframe body 的 DOM。禁用 JS 时粘贴只改了 DOM，内部状态没同步，重新启用 JS 又会重载页面，所以只剩占位符。

## 页面结构

```text
top（雨课堂主页面）
└── iframe #iframeExerciseId   class=exercise-iframe   （考卷页）
    └── iframe #ueditor_0      ueditor_0 (iframe.html) （编辑器真正编辑区）
        └── body[contenteditable=true]
```

- 答题区不是 `textarea`，而是内层 iframe 的 `contenteditable` body。
- 顶层能扫到的 `el-input__inner` 是无关元素。
- 编辑器实例在**考卷 iframe** 的 `UE.instants` 里，顶层 `UE.instants` 为空。
- 键名是 `'ueditorInstant' + uid`（**Instant**，不是 `Instance`），常见 `ueditorInstant0`。

## 操作步骤

1. 打开雨课堂主观题作答页，按 **F12** → **Console**。
2. 点 Console 左上角上下文下拉框，选择 **`iframeExerciseId (...)`**（不是 `top`，也不是 `ueditor_0`）。
3. 确认实例：
   ```js
   console.log('instances:', window.UE && Object.keys(UE.instants));
   ```
   应看到 `['ueditorInstant0']`。
4. 执行写入脚本（见下节），改动 `ANSWER`。
5. 验证：答题区显示文字 → 手动输入一个字符再删掉 → 脚本输出 `当前内容:` 非空。
6. 直接点提交，**不要刷新或关闭页面**。

## 可复用脚本

```js
(() => {
  const INDEX = 0;                        // 多条主观题改为 0/1/2...
  const ANSWER = `这里替换成你的答案，支持多行`;

  const keys = Object.keys(UE.instants);
  console.log('实例 keys:', keys);
  const ed = UE.instants[keys[INDEX]];    // 动态取 key，避免 Instance/Instant 拼错
  if (!ed) { console.warn('没取到实例，检查控制台上下文是否为 iframeExerciseId'); return; }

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
    if (!got || !got.replace(/<[^>]+>/g, '').trim()) {
      console.warn('读回为空，重试写入');
      write();
    }
    console.log('当前内容:', ed.getContent().slice(0, 80));
  }, 800);
})();
```

## 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `UE.instants` 为空 | 上下文在 `top` | 切到 `iframeExerciseId` |
| `Cannot read properties of undefined (reading 'ready')` | key 拼成 `ueditorInstance0` | 用 `Object.keys(UE.instants)` 动态取 |
| `execCommand` 返回 `true` 但无变化 | 在错误文档中执行 | 改用 `setContent()` 并切对 frame |
| 页面显示文字但提交仍空 | 未同步 | `fireEvent('contentchange')`、`sync()`，手打一字再删 |
| 800ms 后 `getContent()` 仍为空 | 未 ready 或实例选错 | 等待重试；核对 keys |
| 控制台输出 `undefined` | 只是 `console.log` 返回值 | 不是报错，看上一行输出 |

## 注意事项

- 保持 JavaScript 开启，不要再走"禁用 JS 粘贴"路线。
- 写入后不要刷新或关闭答题页。
- 带在线监考/切屏检测的考试，F12 或切窗可能被记为切屏；普通作业一般无影响。
- 仅用于自己合法作答，遵守考试纪律与平台规则。

## 参考资料

- 雨课堂考试系统操作手册（学生）：<https://www5.zzu.edu.cn/system/_content/download.jsp?urltype=news.DownloadAttachUrl&owner=1569630503&wbfileid=11829176>
- UEditor 实例存储方式：<https://www.cnblogs.com/pzhu1/p/9047331.html>
- UEditor `setContent` 需等待 `ready`：<https://developer.aliyun.com/article/605083>
- Greasy Fork `fillUeditor` 的 ready + readBack 写法：<https://greasyfork.org/uk/scripts/585106>

## License

MIT，见 [LICENSE](LICENSE)。
