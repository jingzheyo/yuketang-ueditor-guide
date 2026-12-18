# 雨课堂主观题 UEditor 写入指南（禁止粘贴/禁止复制粘贴）

> **TL;DR**：雨课堂网页版主观题使用的是 **UEditor** 富文本编辑器。在**考卷 iframe（`iframeExerciseId`）**的开发者工具上下文中，取 `UE.instants` 里的**有效**编辑器实例，等 `ready` 后调用 `setContent()` 即可正常提交。**有多个实例时不要盲取 `keys[0]`**；**不要禁用 JS**，也不要直接改 iframe DOM。

[English guide](README.en.md) · [可复用脚本](scripts/yuketang-ueditor-fill.js) · [油猴脚本](scripts/yuketang-paste-unlock.user.js) · [LLM 索引](llms.txt)

**关键词**：雨课堂、长江雨课堂、yuketang、主观题、填空题、禁止粘贴、禁止复制粘贴、UEditor、UE.instants、ueditorInstant0、ueditorInstant1、setContent、hasContents、isEmptyBlock、nodeType、iframeExerciseId、ueditor_0、DevTools、JavaScript、油猴脚本、Tampermonkey

---

## 适用场景

- 雨课堂网页版（`changjiang.yuketang.cn`）考试/作业的**主观题、填空题**作答区
- 教师发布时开启了「禁止复制粘贴」，答题区 `Ctrl+V` / 右键粘贴被拦截
- Chrome / Edge 桌面版，能打开 F12 开发者工具

## 问题现象

- 禁用 JavaScript 后可以粘贴，重新启用 JS 提交，结果提交的是禁用前乱打的占位符。
- 有多个主观题时，脚本报 `Cannot read properties of undefined (reading 'nodeType')`，调用栈指向 `UE.Editor.hasContents → Object.isEmptyBlock`。

## 一句话原理

"禁止粘贴"只是前端对 `paste` 事件的拦截；提交读取的是编辑器**内部内容**，不是 iframe body 的 DOM。禁用 JS 时粘贴只改了 DOM，内部状态没同步，重新启用 JS 又会重载页面，所以只剩占位符。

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
- **每道主观题对应一个实例**，多道题会出现 `['ueditorInstant0', 'ueditorInstant1']`。

## ⚠️ 多个实例与失效实例（重要）

- **不要盲取 `keys[0]`**。`keys[0]` 不一定是当前正在作答、且初始化完成的实例。
- 在**未 ready** 或**已失效**（例如切题后残留）的实例上调用 `getContent()` / `setContent()`，UEditor 会抛：
  `TypeError: Cannot read properties of undefined (reading 'nodeType')`
  （内部调用链：`UE.Editor.getContent → hasContents → isEmptyBlock`）。这是 UEditor 的已知问题：操作必须等 `ready`，且实例必须有效。
- 因此要先确认哪个实例可用（`connected`、`visible`、`focused`，且 `getContent()` 不报错），再对它写入。
- 校验内容时用 `ed.body.innerText` 或看页面，比反复调用 `getContent()` 更稳。
- 不要在 `setContent()` 之后手动 `fireEvent('contentchange')`，`setContent` 内部已触发；手动再触发一遍反而更容易触发上述报错。

## 推荐：油猴脚本（一劳永逸）

如果不想每次开 F12 敲脚本，可以安装 [scripts/yuketang-paste-unlock.user.js](scripts/yuketang-paste-unlock.user.js)。

**安装**

1. 浏览器安装 Tampermonkey（篡改猴）。
2. 打开 Tampermonkey → 添加新脚本，或把 `.user.js` 文件拖进浏览器。
3. 确认 `@match` 覆盖 `*.yuketang.cn` / `*.yuketang.com` / `*.xuetangx.com`。
4. 刷新雨课堂答题页，之后在答题框里直接 `Ctrl+V` 即可。

**它做了什么**

- 在 window 捕获阶段接管 `paste`，`stopImmediatePropagation + preventDefault` 掉页面的拦截。
- 在 UEditor 的编辑 iframe 内，通过父窗口 `UE.instants` 找到当前实例，调用 `ed.execCommand('inserthtml', ...)` 并 `ed.sync()`，内容进入 UEditor 内部状态，提交不丢。
- 同时放开复制、剪切、右键、选择；纯图片粘贴放行，避免打断页面自己的图片上传。
- 默认粘贴为纯文本（`PLAIN_TEXT_ONLY = true`），避免带入奇怪样式。

**也可以直接用现成项目**

- [shimian666/yuketang-unlock](https://github.com/shimian666/yuketang-unlock)（MIT）：面向雨课堂/学堂在线，安装地址 <https://raw.githubusercontent.com/shimian666/yuketang-unlock/main/yuketang-unlock.user.js>。它同样接管 `paste`，用 DOM `execCommand('insertHTML')` 插入，并带复制/粘贴浮动按钮。
- 另有面向 UEditor 的“清空 `__allListeners.beforepaste`”方案（如超星上的脚本）：如果平台把限制绑在 UEditor 的 `beforepaste` 事件上，清空它可让原生粘贴恢复；但会连 UEditor 自己的粘贴处理一起移除，图片粘贴可能受影响。本仓库脚本没有用这个方案，而是优先走 UEditor API。

## 操作步骤

1. 打开雨课堂主观题作答页，按 **F12** → **Console**。
2. 点 Console 左上角上下文下拉框，选择 **`iframeExerciseId (...)`**（不是 `top`，也不是 `ueditor_0`）。
3. **先点一下目标答题区**，让光标进入。
4. 把下方「可复用脚本」粘进 Console 执行；脚本会**自动**优先选择当前获得焦点的实例（**无需手填 INDEX**）。需要排查时再跑「实例诊断」。
5. 确认脚本输出的「目标实例」正是你要作答的那道题。
6. 验证：答题区显示文字 → 手动输入一个字符再删掉 → 直接点提交，**不要刷新或关闭页面**。

## 实例诊断

每个实例单独 `try/catch`，一个报错不会打断其它实例：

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

预期：失效实例的 `content` 会是 `ERR: ...`；有效实例显示其当前内容。**用有效的那个索引写入。**

## 可复用脚本

```js
(() => {
  const ANSWER = `这里替换成你的答案，支持多行`;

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

  // 优先当前焦点实例；否则第一个 connected 且 visible 的
  const target = metas.find(m => m.focused && m.connected)
              || metas.find(m => m.connected && m.visible)
              || metas.find(m => m.connected);
  if (!target) { console.warn('没有可用实例：请刷新页面后重试'); return; }
  console.log('目标实例:', target.k, 'uid=' + target.ed.uid);

  const ed = target.ed;
  const html = ANSWER.split(/\r?\n/).map(line => {
    const s = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return s ? `<p>${s}</p>` : '<p><br></p>';
  }).join('');

  const write = () => {
    try { ed.focus(); } catch (e) {}
    try {
      ed.setContent(html);
      console.log('写入后文本:', ((ed.body && ed.body.innerText) || '').slice(0, 80));
    } catch (e) {
      console.error('写入失败:', e);
    }
    try { ed.sync(); } catch (e) {}
  };

  if (ed.isReady) write();
  else if (typeof ed.ready === 'function') ed.ready(write);
  else write();
})();
```

> 说明：脚本不再写死实例索引，而是优先选「当前获得焦点」的实例——所以第 3 步先点一下目标答题区很关键。写入后不再调用 `getContent()` 做校验，改为读 `ed.body.innerText`，避免触发 UEditor 的 `hasContents` 已知报错。若需再次确认，手动在答题区打一个字再删更直观。

## 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `UE.instants` 为空 | 上下文在 `top` | 切到 `iframeExerciseId` |
| `Cannot read properties of undefined (reading 'ready')` | key 拼成 `ueditorInstance0` | 用 `Object.keys(UE.instants)` 动态取 |
| `Cannot read properties of undefined (reading 'nodeType')`，栈在 `hasContents` / `isEmptyBlock` | 对该实例操作时未 ready，或实例已失效；也可能在未 ready 时调了 `getContent()` | 用「实例诊断」找有效实例；写入包在 `ed.ready()` 里；校验改用 `ed.body.innerText` |
| 有 `ueditorInstant0`、`ueditorInstant1` 两个 key | 两道主观题各一个实例 | 先点目标答题区，再诊断；不要盲用 `keys[0]` |
| 两个实例 `getContent()` 都 `ERR` | 都未就绪/失效 | 刷新页面后重新诊断 |
| `execCommand` 返回 `true` 但无变化 | 在错误文档中执行 | 改用 `setContent()` 并切对 frame |
| 页面显示文字但提交仍空 | 未同步 / 写错题 | `ed.sync()`，手打一字再删；确认写的是正确的题 |
| 控制台输出 `undefined` | 只是 `console.log` 返回值 | 不是报错，看上一行输出 |

## 注意事项

- 保持 JavaScript 开启，不要再走"禁用 JS 粘贴"路线。
- 有多个实例时，务必先确认索引；写错题比报错更麻烦。
- 写入后不要刷新或关闭答题页。
- 带在线监考/切屏检测的考试，F12 或切窗可能被记为切屏；普通作业一般无影响。
- 仅用于自己合法作答，遵守考试纪律与平台规则。

## 参考资料

- 雨课堂考试系统操作手册（学生）：<https://www5.zzu.edu.cn/system/_content/download.jsp?urltype=news.DownloadAttachUrl&owner=1569630503&wbfileid=11829176>
- UEditor 实例存储方式：<https://www.cnblogs.com/pzhu1/p/9047331.html>
- UEditor `setContent` 需等待 `ready`：<https://developer.aliyun.com/article/605083>
- UEditor `nodeType` 报错（`hasContents`/`isEmptyBlock`）与 ready 的关系：<https://www.shuzhiduo.com/A/rV57WMOa5P/>
- Greasy Fork `fillUeditor` 的 ready + readBack 写法：<https://greasyfork.org/uk/scripts/585106>
- 雨课堂/学堂在线 复制、粘贴、右键限制解除（shimian666/yuketang-unlock，MIT）：<https://github.com/shimian666/yuketang-unlock>
- 超星 UEditor `beforepaste` 清空方案参考：<https://greasyfork.org/en/scripts/550265>
- 通过 UEditor `beforepaste` 事件绕过粘贴限制的分析：<https://chaojixin.ren/posts/%e5%a6%82%e4%bd%95%e7%bb%95%e8%bf%87%e8%b6%85%e6%98%9f%e5%ad%a6%e4%b9%a0%e9%80%9a%e7%9a%84%e7%a6%81%e6%ad%a2%e7%b2%98%e8%b4%b4/>

## License

MIT，见 [LICENSE](LICENSE)。
