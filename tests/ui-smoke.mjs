/**
 * 浏览器端交互测试（Chrome DevTools Protocol 驱动真实页面）
 * 前置：服务已启动；Edge/Chrome 以 --remote-debugging-port=9222 启动。
 * 说明：测试会自建一个临时项目并在结束时删除，不会改动已有数据。
 * 用法：node tests/ui-smoke.mjs
 */
const CDP_PORT = process.env.CDP_PORT || 9222;
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:3100/';
const API_BASE = process.env.API_BASE || 'http://127.0.0.1:3100';

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeout = 8000, interval = 120 } = {}) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(interval);
  }
  if (lastError) throw lastError;
  throw new Error('等待超时');
}

async function pageTarget() {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const targets = await res.json();
  return targets.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
}

async function main() {
  console.log(`\n浏览器交互测试 → ${APP_URL}\n`);

  const target = await waitFor(pageTarget);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const consoleErrors = [];
  let seq = 0;

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails.exception?.description || 'JS 异常');
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const entry = msg.params.entry;
      consoleErrors.push(`${entry.text}${entry.url ? ` <${entry.url}>` : ''}`);
    }
  });

  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });

  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    const { exceptionDetails, result } = res.result || {};
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description || exceptionDetails.text || '页面求值失败');
    }
    return result?.value;
  }

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });

  // 允许下载，避免无头环境下 blob 下载报「下载被拦截」
  const downloadDir = path.join(os.tmpdir(), 'mytodo-downloads');
  fs.mkdirSync(downloadDir, { recursive: true });
  const dl = await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  if (dl && dl.error) console.warn(`  下载目录未启用：${dl.error.message}`);

  await send('Page.navigate', { url: APP_URL });

  /* 1. 首屏（只读检查，不触碰已有数据） */
  await waitFor(() => evaluate('document.readyState === "complete"'));
  const dateLine = await waitFor(async () => {
    const text = await evaluate('document.getElementById("date-line").textContent');
    return text && text.includes('个项目') ? text : null;
  });
  check('页面加载并完成数据拉取', true, dateLine);

  const saveText = await waitFor(async () => {
    const text = await evaluate('document.getElementById("save-text").textContent');
    return text.includes('已自动保存') ? text : null;
  });
  check('侧栏显示自动保存状态', saveText.includes('已自动保存'), saveText);

  /* 2. 自建临时项目 */
  const projectName = `UI 回归 ${Date.now()}`;
  await evaluate(`document.getElementById('new-project-btn').click()`);
  check('点击「新建项目」打开弹窗', (await waitFor(() => evaluate('document.getElementById("project-dialog").open'))) === true);

  await evaluate(`(() => {
    const name = document.getElementById('p-name');
    name.value = ${JSON.stringify(projectName)};
    name.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#p-colors .swatch[data-hex="#0891B2"]').click();
    document.getElementById('project-form').requestSubmit();
    return true;
  })()`);

  const projectCreated = await waitFor(() =>
    evaluate(
      `[...document.querySelectorAll('.project-name')].some((n) => n.textContent === ${JSON.stringify(projectName)})`
    )
  );
  check('新项目出现在侧栏并自动选中', projectCreated);
  check('提交后弹窗自动关闭', (await evaluate('document.getElementById("project-dialog").open === false')) === true);

  const emptyHint = await waitFor(() => evaluate('document.querySelector("#content > .state h2")?.textContent || ""'));
  check('新项目显示空状态引导', emptyHint.includes('还没有事项'), emptyHint);

  const themeColor = await evaluate(`(() => {
    const li = [...document.querySelectorAll('.project-item')].find((el) => el.querySelector('.project-name').textContent === ${JSON.stringify(projectName)});
    return li ? li.style.getPropertyValue('--project-color').trim() : '';
  })()`);
  check('项目主题色应用到侧栏', themeColor === '#0891B2', themeColor);

  /* 3. 新增事项 */
  const taskTitle = `进度联调 ${Date.now()}`;
  await evaluate(`(() => {
    const select = document.querySelector('.composer-meta select[aria-label="标签"]');
    select.value = 'flag';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const input = document.querySelector('.composer-input');
    input.focus();
    input.value = ${JSON.stringify(taskTitle)};
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return true;
  })()`);

  check(
    '回车后新事项出现在列表',
    await waitFor(() =>
      evaluate(`[...document.querySelectorAll('.task-title')].some((n) => n.textContent === ${JSON.stringify(taskTitle)})`)
    )
  );
  check(
    '新增后输入框已清空',
    (await waitFor(() => evaluate('document.querySelector(".composer-input").value === ""'))) === true
  );

  const tagColorStyle = await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    const chip = li ? li.querySelector('.task-tag') : null;
    return chip ? chip.style.color : '';
  })()`);
  check('新建事项显示标签色块', /rgb\(220,\s*38,\s*38\)|#DC2626/i.test(tagColorStyle), tagColorStyle);

  const barColor = await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    return li ? li.style.getPropertyValue('--task-color').trim() : '';
  })()`);
  check('事项行左侧显示主题色条', barColor === '#DC2626', barColor);

  const dbTag = await evaluate(`fetch('/api/state').then((r) => r.json()).then((s) => {
    const t = s.tasks.find((x) => x.title === ${JSON.stringify(taskTitle)});
    return t ? { icon: t.icon, color: t.color } : null;
  })`);
  check('标签与颜色已落库', !!dbTag && dbTag.icon === 'flag' && dbTag.color === '#DC2626', JSON.stringify(dbTag));

  /* 4. 勾选完成 → 自动进度 100% */
  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.task-check').click();
    return true;
  })()`);
  check(
    '勾选后事项标记完成',
    await waitFor(() =>
      evaluate(`(() => {
        const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
        return li ? li.classList.contains('is-done') : false;
      })()`)
    )
  );
  check(
    '自动进度算到 100%',
    await waitFor(async () => {
      const text = await evaluate('document.querySelector(".ph-progress .progress-meta strong").textContent');
      return text === '100%' ? text : null;
    })
  );

  /* 5. 进展记录：追加两条，列表只显示最新一条 */
  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.task-actions .icon-btn[title="编辑"]').click();
    return true;
  })()`);
  check('打开事项详情弹窗', (await waitFor(() => evaluate('document.getElementById("task-dialog").open'))) === true);

  check(
    '初始没有进展记录',
    (await waitFor(() => evaluate('document.getElementById("t-comment-count").textContent'))) === '0'
  );

  const hintText = await waitFor(() => evaluate('document.getElementById("t-comment-hint").textContent'));
  check(
    '进展输入区提示自动时间戳',
    /保存时自动记录时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(hintText),
    hintText
  );

  const addComment = (text) =>
    evaluate(`(() => {
      const box = document.getElementById('t-comment-input');
      box.value = ${JSON.stringify(text)};
      document.getElementById('t-comment-add').click();
      return true;
    })()`);

  await addComment('第一条进展：跑通主流程');
  check(
    '追加第一条进展后计数为 1',
    await waitFor(async () => (await evaluate('document.getElementById("t-comment-count").textContent')) === '1')
  );

  await addComment('第二条进展：补充边界用例');
  check(
    '追加第二条进展后计数为 2',
    await waitFor(async () => (await evaluate('document.getElementById("t-comment-count").textContent')) === '2')
  );

  const commentOrder = await evaluate(
    `[...document.querySelectorAll('#t-comment-list .comment-body')].map((n) => n.textContent)`
  );
  check(
    '详情按最新在前展示全部进展',
    commentOrder.length === 2 && commentOrder[0].includes('第二条') && commentOrder[1].includes('第一条'),
    commentOrder.join(' | ')
  );

  const commentTime = await evaluate(
    'document.querySelector("#t-comment-list .comment-meta span")?.textContent || ""'
  );
  check('进展条目显示完整时间戳', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(commentTime), commentTime);

  await evaluate('document.getElementById("task-dialog").close()');
  check(
    '列表只展示最新一条进展并标注条数',
    await waitFor(async () => {
      const text = await evaluate('document.querySelector(".task-comment .comment-text")?.textContent || ""');
      const more = await evaluate('document.querySelector(".task-comment .comment-more")?.textContent || ""');
      return text.includes('第二条') && more === '+1' ? `${text} ${more}` : null;
    })
  );

  /* 5.5 标签切换 */
  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.task-actions .icon-btn[title="编辑"]').click();
    return true;
  })()`);
  await waitFor(() => evaluate('document.getElementById("task-dialog").open'));

  const iconCells = await evaluate('document.querySelectorAll("#t-icons .tag-cell").length');
  check('标签栅格为 16 个图形 + 无标签', iconCells === 17, String(iconCells));

  await evaluate(`(() => {
    document.querySelector('#t-icons .tag-cell[data-icon="star"]').click();
    document.getElementById('task-form').requestSubmit();
    return true;
  })()`);

  const iconSaved = await waitFor(async () => {
    const state = await fetch('http://127.0.0.1:3100/api/state').then((r) => r.json());
    const task = state.tasks.find((t) => t.title === taskTitle);
    return task && task.icon === 'star' ? task : null;
  });
  check('对话框切换标签后落库', !!iconSaved);

  check(
    '列表标签色块同步更新',
    (await waitFor(() =>
      evaluate(`(() => {
        const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
        return li && li.querySelector('.task-tag') ? 'yes' : '';
      })()`)
    )) === 'yes'
  );

  /* 5.6 只设颜色、不设标签：仍应以左侧色条体现 */
  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.task-actions .icon-btn[title="编辑"]').click();
    return true;
  })()`);
  await waitFor(() => evaluate('document.getElementById("task-dialog").open'));

  await evaluate(`(() => {
    document.querySelector('#t-icons .tag-cell:not([data-icon])').click();
    document.querySelector('#t-colors .swatch[data-hex="#7C3AED"]').click();
    document.getElementById('task-form').requestSubmit();
    return true;
  })()`);

  const colorOnly = await waitFor(async () => {
    const state = await fetch('http://127.0.0.1:3100/api/state').then((r) => r.json());
    const task = state.tasks.find((t) => t.title === taskTitle);
    return task && !task.icon && task.color === '#7C3AED' ? task : null;
  });
  check('可以只设颜色不设标签', !!colorOnly);

  check(
    '无标签时仍显示颜色条',
    (await waitFor(() =>
      evaluate(`(() => {
        const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
        if (!li) return '';
        const chip = li.querySelector('.task-tag');
        return !chip && li.style.getPropertyValue('--task-color').trim() === '#7C3AED' ? 'ok' : '';
      })()`)
    )) === 'ok'
  );

  /* 5.7 子事项 */
  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.task-actions .icon-btn[title="编辑"]').click();
    return true;
  })()`);
  await waitFor(() => evaluate('document.getElementById("task-dialog").open'));

  await evaluate(`(() => {
    document.getElementById('t-sub-input').value = '子事项一';
    document.getElementById('t-sub-add').click();
    return true;
  })()`);
  check(
    '详情内可新增子事项',
    (await waitFor(async () => (await evaluate('document.getElementById("t-sub-count").textContent')) === '1')) === true
  );
  check(
    '子事项显示在详情列表',
    (await waitFor(() => evaluate('document.querySelectorAll("#t-sub-list .subtask-row").length === 1'))) === true
  );

  await evaluate('document.getElementById("task-dialog").close()');

  check(
    '列表显示子事项计数',
    /子事项 0\/1/.test(
      await waitFor(async () => {
        const text = await evaluate(`(() => {
          const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
          const chip = li ? li.querySelector('.chip-sub') : null;
          return chip ? chip.textContent : '';
        })()`);
        return text.includes('0/1') ? text : '';
      })
    )
  );

  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.chip-sub').click();
    return true;
  })()`);
  check(
    '展开后显示缩进的子事项行',
    (await waitFor(() => evaluate('document.querySelectorAll(".task-item.is-sub").length === 1'))) === true
  );

  /* 5.8 TOP3：行内高亮 + 排前 + 完成自动移除 */
  const topTitle = `TOP3 测试 ${Date.now()}`;
  await evaluate(`(() => {
    const input = document.querySelector('.composer-input');
    input.focus();
    input.value = ${JSON.stringify(topTitle)};
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return true;
  })()`);
  await waitFor(() =>
    evaluate(
      `[...document.querySelectorAll('.task-title')].some((n) => n.textContent === ${JSON.stringify(topTitle)})`
    )
  );

  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(topTitle)});
    li.querySelector('.icon-btn[aria-label="标记为 TOP3"]').click();
    return true;
  })()`);

  check(
    '标记后行内出现 TOP 徽标',
    await waitFor(async () => {
      const text = await evaluate(`(() => {
        const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(topTitle)});
        const chip = li ? li.querySelector('.chip-top') : null;
        return chip ? chip.textContent : '';
      })()`);
      return /TOP[1-3]/.test(text) ? text : '';
    })
  );

  check(
    'TOP3 排在列表最前',
    (await waitFor(() =>
      evaluate(`(() => {
        const first = document.querySelector('.task-item .task-title');
        return first && first.textContent === ${JSON.stringify(topTitle)} ? 'ok' : '';
      })()`)
    )) === 'ok'
  );

  const topInDb = await evaluate(`fetch('/api/state').then((r) => r.json()).then((s) => {
    const t = s.tasks.find((x) => x.title === ${JSON.stringify(topTitle)});
    return t ? t.top_rank : null;
  })`);
  check('TOP3 名次已落库', topInDb === 1, String(topInDb));

  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(topTitle)});
    li.querySelector('.task-check').click();
    return true;
  })()`);

  check(
    '完成后自动移出 TOP3',
    (await waitFor(() =>
      evaluate(`(() => {
        const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(topTitle)});
        if (!li) return '';
        return !li.classList.contains('is-top') && !li.querySelector('.chip-top') ? 'ok' : '';
      })()`)
    )) === 'ok'
  );

  const topAfterDone = await evaluate(`fetch('/api/state').then((r) => r.json()).then((s) => {
    const t = s.tasks.find((x) => x.title === ${JSON.stringify(topTitle)});
    return t ? t.top_rank : 'missing';
  })`);
  check('TOP3 名次已清空', topAfterDone === null, String(topAfterDone));

  /* 5.9 粘贴图片 */
  await evaluate(`(() => {
    const li = [...document.querySelectorAll('.task-item')].find((el) => el.querySelector('.task-title').textContent === ${JSON.stringify(taskTitle)});
    li.querySelector('.task-actions .icon-btn[title="编辑"]').click();
    return true;
  })()`);
  await waitFor(() => evaluate('document.getElementById("task-dialog").open'));

  await evaluate(`(() => {
    const b64 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAKklEQVR42mNkYPhfz0AEYBxVSF+FjIyMDAwMDP8ZGRn+MzAwMDAwMDAwAAB2cQn7GcHZ3wAAAABJRU5ErkJggg==';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'shot.png', { type: 'image/png' }));
    const box = document.getElementById('t-comment-input');
    box.focus();
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return true;
  })()`);

  check(
    '粘贴后出现缩略图',
    (await waitFor(() => evaluate('document.querySelectorAll("#t-comment-attach .attach-thumb").length === 1'))) === true
  );

  await evaluate('document.getElementById("t-comment-add").click()');
  check(
    '纯图片进展可提交并显示',
    (await waitFor(() => evaluate('document.querySelectorAll("#t-comment-list .comment-images img").length >= 1'))) === true
  );

  const attachInDb = await evaluate(`fetch('/api/state').then((r) => r.json()).then((s) => {
    const t = s.tasks.find((x) => x.title === ${JSON.stringify(taskTitle)});
    return t ? s.attachments.filter((a) => a.task_id === t.id && a.comment_id).length : 0;
  })`);
  check('图片附件已落库并绑定评论', attachInDb >= 1, String(attachInDb));

  await evaluate('document.getElementById("task-dialog").close()');

  /* 6. 手动进度：设为 60% 再恢复自动 */
  await evaluate('document.querySelector(".ph-progress .link-tiny").click()');
  check('打开进度弹窗', (await waitFor(() => evaluate('document.getElementById("progress-dialog").open'))) === true);

  await evaluate(`(() => {
    const num = document.getElementById('progress-number');
    num.value = '60';
    num.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('progress-form').requestSubmit();
    return true;
  })()`);

  const manualShown = await waitFor(async () => {
    const percent = await evaluate('document.querySelector(".ph-progress .progress-meta strong").textContent');
    const chip = await evaluate('document.querySelector(".chip-manual").hidden === false');
    return percent === '60%' && chip ? percent : null;
  });
  check('手动进度 60% 生效并显示「手动」标记', manualShown === '60%');

  const dbManual = await evaluate(`fetch('/api/state').then((r) => r.json()).then((s) => {
    const p = s.projects.find((x) => x.name === ${JSON.stringify(projectName)});
    return p ? { progress: p.progress, manual: p.progress_manual, auto: p.auto_progress, source: p.progress_source } : null;
  })`);
  check(
    '手动进度已落库且自动值仍保留',
    !!dbManual && dbManual.progress === 60 && dbManual.manual === 60 && dbManual.source === 'manual' && dbManual.auto === 100,
    JSON.stringify(dbManual)
  );

  const hint = await evaluate('document.getElementById("progress-hint").textContent');
  check('弹窗提示区分手动与自动值', hint.includes('自动'), hint);

  await evaluate('document.querySelector(".ph-progress .link-tiny").click()');
  await waitFor(() => evaluate('document.getElementById("progress-dialog").open'));
  await evaluate('document.getElementById("progress-auto").click()');
  check(
    '恢复自动后回到 100%',
    await waitFor(async () => {
      const percent = await evaluate('document.querySelector(".ph-progress .progress-meta strong").textContent');
      const chipHidden = await evaluate('document.querySelector(".chip-manual").hidden === true');
      return percent === '100%' && chipHidden ? percent : null;
    })
  );

  /* 7. 导出接口在页面上下文可用 */
  const exportStatus = await evaluate(`fetch('/api/export.xlsx').then((r) => r.status)`);
  check('页面内可直接请求导出接口', exportStatus === 200, String(exportStatus));

  /* 7.5 报告中心 */
  await evaluate(`document.getElementById('report-btn').click()`);
  check('点击「报告」打开报告中心', (await waitFor(() => evaluate('document.getElementById("report-dialog").open'))) === true);

  const styleCards = await evaluate('document.querySelectorAll("#report-styles .report-card").length');
  check('提供 4 种报告风格', styleCards === 4, String(styleCards));

  const hasSlides = await evaluate('!!document.querySelector(\'#report-styles .report-card[data-style="slides"]\')');
  check('包含 PPT 风格入口', hasSlides === true);

  const scopeOptions = await evaluate('document.getElementById("report-scope").options.length');
  check('报告范围可选项目', scopeOptions >= 2, String(scopeOptions));

  await evaluate(`(() => {
    document.getElementById('report-period').value = 'month';
    document.querySelector('#report-styles .report-card[data-style="brief"]').click();
    return true;
  })()`);

  const reportToast = await waitFor(async () => {
    const text = await evaluate('document.getElementById("toast").textContent');
    return text.includes('已生成') ? text : null;
  });
  check('生成月报后提示已生成', /已生成.+月报.+\.md/.test(reportToast), reportToast);

  await evaluate('document.getElementById("report-dialog").close()');

  /* 8. 无 JS 运行时错误 */
  check('页面无未捕获 JS 异常', consoleErrors.length === 0, consoleErrors.join(' | '));

  /* 9. 清理临时项目（连同事项与进展一起级联删除） */
  const before = await evaluate(`fetch('/api/state').then((r) => r.json())`);
  const testProject = before.projects.find((p) => p.name === projectName);
  await evaluate(`fetch('/api/projects/${testProject.id}', { method: 'DELETE' }).then((r) => r.status)`);
  const after = await evaluate(`fetch('/api/state').then((r) => r.json())`);
  check('临时项目已删除', !after.projects.some((p) => p.name === projectName));
  check(
    '临时事项与进展无残留',
    !after.tasks.some((t) => t.project_id === testProject.id)
  );

  ws.close();
  await sleep(250);
  console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((err) => {
  console.error('\nUI 测试执行出错：', err.message);
  process.exit(1);
});
