/*
 * 雨课堂主观题 UEditor 写入脚本 / Yuketang UEditor fill script
 * ------------------------------------------------------------
 * 用法 / Usage:
 *   1. 打开雨课堂主观题作答页，F12 → Console。
 *   2. 点 Console 左上角上下文下拉框，切到 iframeExerciseId（考卷 iframe）。
 *   3. 粘贴本段代码，修改 ANSWER / INDEX 后回车。
 *   4. 确认答题区出现文字，手打一个字符再删掉，然后直接提交（不要刷新）。
 * ------------------------------------------------------------
 * English: switch DevTools console context to the exam iframe
 * (iframeExerciseId), then paste this script with your answer.
 */

(() => {
  const INDEX = 0; // 多条主观题改为 0/1/2...
  const ANSWER = `这里替换成你的答案，支持多行`;

  // 动态取 key，避免写成 ueditorInstance0 导致取到 undefined
  const keys = Object.keys(UE.instants);
  console.log('实例 keys:', keys);
  const ed = UE.instants[keys[INDEX]];
  if (!ed) {
    console.warn('没有取到 UEditor 实例，请确认控制台上下文是 iframeExerciseId');
    return;
  }

  const html = ANSWER.split(/\r?\n/).map(line => {
    const s = line
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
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
