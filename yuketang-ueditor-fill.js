/*
 * 雨课堂主观题 UEditor 写入脚本 / Yuketang UEditor fill script
 * ------------------------------------------------------------
 * 用法 / Usage:
 *   1. 打开雨课堂主观题作答页，F12 → Console。
 *   2. 点 Console 左上角上下文下拉框，切到 iframeExerciseId（考卷 iframe）。
 *   3. **先点一下目标答题区**（脚本优先写入当前获得焦点的实例）。
 *   4. 粘贴本段代码，修改 ANSWER 后回车。
 *   5. 确认答题区出现文字，手打一个字符再删掉，然后直接提交（不要刷新）。
 * ------------------------------------------------------------
 * 设计说明：
 *   - 不再写死 INDEX。多道主观题会有 ueditorInstant0/ueditorInstant1…
 *     且失效实例的编号可能变化，固定索引很容易写错或报错。
 *   - 脚本优先选「当前获得焦点」的实例；没有焦点时退而选第一个
 *     connected 且 visible 的实例。
 *   - 在未 ready 或失效实例上调用 getContent/setContent 会报
 *     "Cannot read properties of undefined (reading 'nodeType')"
 *     (UE.Editor.hasContents -> isEmptyBlock)，所以写入包在 ready + try/catch。
 *   - setContent 内部已触发 contentchange，不要手动再 fireEvent。
 *   - 校验用 ed.body.innerText，避免调用 getContent 触发已知报错。
 * ------------------------------------------------------------
 * English: switch DevTools console context to iframeExerciseId, click the
 * target answer area first, then run this script. It auto-selects the focused
 * (or first connected+visible) editor instance.
 */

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
    'connected=' + m.connected,
    'visible=' + m.visible,
    'focused=' + m.focused));

  // 优先当前焦点实例；否则第一个 connected 且 visible 的
  const target = metas.find(m => m.focused && m.connected)
              || metas.find(m => m.connected && m.visible)
              || metas.find(m => m.connected);

  if (!target) {
    console.warn('没有可用实例：请刷新页面后重试');
    return;
  }
  console.log('目标实例:', target.k, 'uid=' + target.ed.uid);

  const ed = target.ed;
  const html = ANSWER.split(/\r?\n/).map(line => {
    const s = line
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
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

  if (ed.isReady) write(); else if (typeof ed.ready === 'function') ed.ready(write); else write();
})();
