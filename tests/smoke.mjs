/**
 * 端到端冒烟测试：覆盖项目/事项 CRUD、状态流转、进度汇总、Excel 导出回读、参数校验。
 * 运行前需先启动服务：npm start；然后 npm test
 */
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3100';
const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function call(method, pathname, body) {
  const res = await fetch(`${BASE}${pathname}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log(`\n冒烟测试 → ${BASE}\n`);

  /* 1. 基础接口 */
  const health = await call('GET', '/api/health');
  check('GET /api/health 返回 200', health.status === 200 && health.data.ok === true);

  const index = await fetch(`${BASE}/`);
  check('GET / 返回 HTML 页面', index.status === 200 && (await index.text()).includes('待办清单'));

  const initial = await call('GET', '/api/state');
  check('GET /api/state 返回项目与事项', Array.isArray(initial.data.projects) && Array.isArray(initial.data.tasks));

  /* 2. 新建项目 */
  const created = await call('POST', '/api/projects', {
    name: '冒烟测试项目',
    description: '自动化测试创建，结束时会删除',
    status: 'active',
    due_date: '2030-01-01',
  });
  check('POST /api/projects 创建成功', created.status === 201 && created.data.id > 0);
  const projectId = created.data.id;

  /* 2.5 项目主题色 */
  const colored = await call('PATCH', `/api/projects/${projectId}`, { color: '#0891B2' });
  check('设置项目主题色', colored.status === 200 && colored.data.color === '#0891B2');

  const badColor = await call('PATCH', `/api/projects/${projectId}`, { color: 'cyan' });
  check('非法颜色返回 400', badColor.status === 400);

  /* 3. 新建事项 + 进度汇总 */
  const task1 = await call('POST', `/api/projects/${projectId}/tasks`, {
    title: '第一条测试事项',
    priority: 'high',
    due_date: '2030-01-01',
    note: '带备注',
    icon: 'flag',
    color: '#DC2626',
  });
  const task2 = await call('POST', `/api/projects/${projectId}/tasks`, { title: '第二条测试事项' });
  check('POST 事项创建成功', task1.status === 201 && task2.status === 201);
  check('事项标签与颜色保存成功', task1.data.icon === 'flag' && task1.data.color === '#DC2626');

  const badIcon = await call('POST', `/api/projects/${projectId}/tasks`, { title: 'x', icon: 'nope' });
  check('非法标签返回 400', badIcon.status === 400);

  /* 3.5 子事项 */
  const sub = await call('POST', `/api/projects/${projectId}/tasks`, {
    title: '子事项 A',
    parent_id: task1.data.id,
  });
  check('创建子事项', sub.status === 201 && sub.data.parent_id === task1.data.id);

  const subComment = await call('POST', `/api/tasks/${sub.data.id}/comments`, { body: '子事项进展一' });
  check('子事项可单独记录进展', subComment.status === 201);

  const stateAfterSub = await call('GET', '/api/state');
  const projAfterSub = stateAfterSub.data.projects.find((p) => p.id === projectId);
  check('子事项不计入项目事项数', projAfterSub.total === 2, String(projAfterSub.total));

  const badThird = await call('POST', `/api/projects/${projectId}/tasks`, {
    title: '三级事项',
    parent_id: sub.data.id,
  });
  check('子事项下不能再建子事项', badThird.status === 400);

  /* 3.6 TOP3 重点 */
  const topA = await call('PATCH', `/api/tasks/${task2.data.id}`, { top_rank: 1 });
  const topB = await call('PATCH', `/api/tasks/${task1.data.id}`, { top_rank: 2 });
  check('标记 TOP1 / TOP2', topA.data.top_rank === 1 && topB.data.top_rank === 2);

  const badTop = await call('PATCH', `/api/tasks/${task2.data.id}`, { top_rank: 4 });
  check('TOP 名次越界返回 400', badTop.status === 400);

  const subTop = await call('PATCH', `/api/tasks/${sub.data.id}`, { top_rank: 3 });
  check('子事项不能标记 TOP3', subTop.status === 400);

  const takeover = await call('PATCH', `/api/tasks/${task1.data.id}`, { top_rank: 1 });
  const stateTop = await call('GET', '/api/state');
  const rank1 = stateTop.data.tasks.filter((t) => t.top_rank === 1);
  check(
    '同名次自动顶替且唯一',
    takeover.status === 200 && rank1.length === 1 && rank1[0].id === task1.data.id
  );

  const topCleared = await call('PATCH', `/api/tasks/${task1.data.id}`, { top_rank: null });
  check('取消 TOP3', topCleared.status === 200 && topCleared.data.top_rank === null);

  // 完成即自动移出 TOP3（用一次性事项验证，避免影响后续断言）
  const tempTop = await call('POST', `/api/projects/${projectId}/tasks`, { title: 'TOP 完成测试' });
  await call('PATCH', `/api/tasks/${tempTop.data.id}`, { top_rank: 2 });
  const doneTop = await call('PATCH', `/api/tasks/${tempTop.data.id}`, { done: true });
  check('完成后自动移出 TOP3', doneTop.status === 200 && doneTop.data.top_rank === null && doneTop.data.done === 1);
  const topOnDone = await call('PATCH', `/api/tasks/${tempTop.data.id}`, { top_rank: 1 });
  check('已完成事项不能再标记 TOP3', topOnDone.status === 400);
  await call('DELETE', `/api/tasks/${tempTop.data.id}`);

  let state = await call('GET', '/api/state');
  let project = state.data.projects.find((p) => p.id === projectId);
  check('新项目事项统计正确', project.total === 2 && project.done === 0 && project.progress === 0);

  /* 4. 勾选完成 → 进度 50% */
  const done = await call('PATCH', `/api/tasks/${task1.data.id}`, { done: true });
  check('PATCH 事项标记完成', done.status === 200 && done.data.done === 1 && !!done.data.completed_at);

  state = await call('GET', '/api/state');
  project = state.data.projects.find((p) => p.id === projectId);
  check('完成 1/2 后进度为 50%', project.progress === 50 && project.done === 1 && project.remaining === 1);

  /* 5. 修改事项字段 */
  const edited = await call('PATCH', `/api/tasks/${task2.data.id}`, {
    title: '改过标题的事项',
    priority: 'low',
    note: '改过备注',
  });
  check(
    'PATCH 事项字段更新',
    edited.data.title === '改过标题的事项' && edited.data.priority === 'low' && edited.data.note === '改过备注'
  );

  /* 6. 项目状态流转 */
  const paused = await call('PATCH', `/api/projects/${projectId}`, { status: 'paused' });
  check('PATCH 项目状态为已搁置', paused.data.status === 'paused');

  await call('PATCH', `/api/tasks/${task2.data.id}`, { top_rank: 1 });
  const completed = await call('POST', `/api/projects/${projectId}/complete`);
  check('POST 项目全部完成 → 状态 done', completed.status === 200 && completed.data.status === 'done');

  const afterCompleteTop = await call('GET', '/api/state');
  check(
    '项目全部完成后清空 TOP3',
    afterCompleteTop.data.tasks.filter((t) => t.project_id === projectId && t.top_rank).length === 0
  );

  state = await call('GET', '/api/state');
  project = state.data.projects.find((p) => p.id === projectId);
  check('全部完成后进度 100%', project.progress === 100 && project.done === 2);

  const reopened = await call('POST', `/api/projects/${projectId}/reopen`);
  check('POST 重新开始 → 状态 active', reopened.data.status === 'active');

  /* 6.5 手动进度：优先于自动计算，可恢复 */
  const manual = await call('PATCH', `/api/projects/${projectId}`, { progress_manual: 70 });
  check('设置手动进度 70%', manual.status === 200 && manual.data.progress_manual === 70);

  state = await call('GET', '/api/state');
  project = state.data.projects.find((p) => p.id === projectId);
  check(
    '手动进度生效并标注来源',
    project.progress === 70 && project.progress_source === 'manual' && project.auto_progress === 100,
    `progress=${project.progress} source=${project.progress_source} auto=${project.auto_progress}`
  );

  const backAuto = await call('PATCH', `/api/projects/${projectId}`, { progress_manual: null });
  check('恢复自动进度（null）', backAuto.status === 200 && backAuto.data.progress_manual === null);

  state = await call('GET', '/api/state');
  project = state.data.projects.find((p) => p.id === projectId);
  check('恢复后按事项计算为 100%', project.progress === 100 && project.progress_source === 'auto');

  const badProgress = await call('PATCH', `/api/projects/${projectId}`, { progress_manual: 120 });
  check('超出 0–100 的进度返回 400', badProgress.status === 400);

  /* 6.6 进展记录：多次追加、最新在前、可单条删除 */
  const c1 = await call('POST', `/api/tasks/${task2.data.id}/comments`, { body: '第一条进展：跑通主流程' });
  const c2 = await call('POST', `/api/tasks/${task2.data.id}/comments`, { body: '第二条进展：补充边界用例' });
  check('追加两条进展', c1.status === 201 && c2.status === 201 && c2.data.id > c1.data.id);

  state = await call('GET', '/api/state');
  let mine = state.data.comments.filter((c) => c.task_id === task2.data.id);
  check(
    '进展累计保存且最新在前',
    mine.length === 2 && mine[0].body.includes('第二条') && mine[1].body.includes('第一条')
  );

  const emptyComment = await call('POST', `/api/tasks/${task2.data.id}/comments`, { body: '   ' });
  check('空进展内容返回 400', emptyComment.status === 400);

  const ghostComment = await call('POST', '/api/tasks/999999/comments', { body: 'x' });
  check('给不存在的事项加进展返回 404', ghostComment.status === 404);

  const delComment = await call('DELETE', `/api/comments/${c1.data.id}`);
  check('删除单条进展', delComment.status === 200);

  state = await call('GET', '/api/state');
  mine = state.data.comments.filter((c) => c.task_id === task2.data.id);
  check('删除后只剩一条', mine.length === 1 && mine[0].body.includes('第二条'));

  /* 7. 参数校验 */
  const badName = await call('POST', '/api/projects', { name: '   ' });
  check('空项目名返回 400', badName.status === 400);
  const badDate = await call('POST', `/api/projects/${projectId}/tasks`, { title: 'x', due_date: '2030/1/1' });
  check('非法日期返回 400', badDate.status === 400);
  const badStatus = await call('PATCH', `/api/projects/${projectId}`, { status: 'unknown' });
  check('非法状态返回 400', badStatus.status === 400);
  const missing = await call('PATCH', '/api/tasks/999999', { done: true });
  check('不存在的事项返回 404', missing.status === 404);

  /* 8. Excel 导出并回读校验（此时事项仍在，用于校验中文内容） */
  const exportRes = await fetch(`${BASE}/api/export.xlsx`);
  const buffer = Buffer.from(await exportRes.arrayBuffer());
  check(
    '导出响应为 xlsx 类型',
    exportRes.status === 200 &&
      exportRes.headers.get('content-type').includes('spreadsheetml') &&
      (exportRes.headers.get('content-disposition') || '').includes("filename*=UTF-8''")
  );
  check('导出文件是合法 zip（PK 开头）', buffer[0] === 0x50 && buffer[1] === 0x4b);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outFile = path.join(OUT_DIR, 'smoke-export.xlsx');
  fs.writeFileSync(outFile, buffer);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(outFile);
  const overview = wb.getWorksheet('项目总览');
  const detail = wb.getWorksheet('事项明细');
  check('工作簿包含「项目总览」与「事项明细」', !!overview && !!detail);

  const headers = overview.getRow(1).values.slice(1);
  check(
    '项目总览表头正确',
    headers.join('|') === '项目|状态|进度|进度来源|事项总数|已完成|未完成|截止日期|创建时间|描述|主题色',
    headers.join('|')
  );

  let overviewTestRow = null;
  overview.eachRow((row, index) => {
    if (index > 1 && row.getCell(1).value === '冒烟测试项目') overviewTestRow = row;
  });
  check(
    '项目总览导出主题色',
    !!overviewTestRow && overviewTestRow.getCell(11).value === '#0891B2',
    overviewTestRow ? String(overviewTestRow.getCell(11).value) : '未找到行'
  );

  const names = [];
  overview.eachRow((row, index) => {
    if (index > 1) names.push(row.getCell(1).value);
  });
  check('项目总览包含测试项目', names.includes('冒烟测试项目'), names.join(','));

  const detailHeaders = detail.getRow(1).values.slice(1);
  check(
    '事项明细表头包含父事项、标签、颜色与进展列',
    detailHeaders.join('|') ===
      '项目|父事项|事项|状态|优先级|标签|颜色|截止日期|备注|最新进展|进展条数|创建时间|完成时间',
    detailHeaders.join('|')
  );

  const detailTitles = [];
  let editedRow = null;
  let taggedRow = null;
  let subRow = null;
  detail.eachRow((row, index) => {
    if (index === 1) return;
    detailTitles.push(row.getCell(3).value);
    if (row.getCell(3).value === '改过标题的事项') editedRow = row;
    if (row.getCell(3).value === '第一条测试事项') taggedRow = row;
    if (row.getCell(3).value === '子事项 A') subRow = row;
  });
  check('事项明细包含中文事项标题', detailTitles.includes('改过标题的事项'));
  check(
    '事项明细导出标签与颜色',
    !!taggedRow && taggedRow.getCell(6).value === '旗子' && taggedRow.getCell(7).value === '#DC2626',
    taggedRow ? `${taggedRow.getCell(6).value} / ${taggedRow.getCell(7).value}` : '未找到该行'
  );
  check(
    '事项明细标注父事项',
    !!subRow && subRow.getCell(2).value === '第一条测试事项',
    subRow ? String(subRow.getCell(2).value) : '未找到子事项行'
  );
  check(
    '事项明细导出最新进展与条数',
    !!editedRow &&
      String(editedRow.getCell(10).value).includes('第二条进展') &&
      editedRow.getCell(11).value === 1,
    editedRow ? `latest=${editedRow.getCell(10).value} count=${editedRow.getCell(11).value}` : '未找到该行'
  );

  const statusValues = new Set();
  detail.eachRow((row, index) => {
    if (index > 1) statusValues.add(row.getCell(4).value);
  });
  check('事项明细状态列取值为 已完成/未完成', [...statusValues].every((v) => ['已完成', '未完成'].includes(v)));

  const commentSheet = wb.getWorksheet('进展明细');
  check('工作簿包含「进展明细」工作表', !!commentSheet);
  const commentHeaders = commentSheet ? commentSheet.getRow(1).values.slice(1) : [];
  check(
    '进展明细表头正确',
    commentHeaders.join('|') === '项目|事项|序号|记录时间|进展内容',
    commentHeaders.join('|')
  );

  let commentRow = null;
  if (commentSheet) {
    commentSheet.eachRow((row, index) => {
      if (index === 1) return;
      if (row.getCell(2).value === '改过标题的事项') commentRow = row;
    });
  }
  check(
    '进展明细导出全部进展并带时间戳',
    !!commentRow &&
      commentRow.getCell(5).value === '第二条进展：补充边界用例' &&
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(commentRow.getCell(4).value)),
    commentRow ? `time=${commentRow.getCell(4).value} body=${commentRow.getCell(5).value}` : '未找到行'
  );
  console.log(`  导出文件：${outFile}（${(buffer.length / 1024).toFixed(1)} KB）`);

  /* 8.5 图片附件 */
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAKklEQVR42mNkYPhfz0AEYBxVSF+FjIyMDAwMDP8ZGRn+MzAwMDAwMDAwAAB2cQn7GcHZ3wAAAABJRU5ErkJggg==',
    'base64'
  );
  const uploadRes = await fetch(`${BASE}/api/attachments?task_id=${task1.data.id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/png' },
    body: PNG,
  });
  const asset = await uploadRes.json();
  check(
    '上传图片返回 201 与 URL',
    uploadRes.status === 201 && /^\/uploads\/\d{4}\/\d{2}\/\d{2}\/.+\.png$/.test(asset.url) && asset.width === 16,
    JSON.stringify(asset)
  );

  const imgRes = await fetch(`${BASE}${asset.url}`);
  check(
    '图片可直接访问',
    imgRes.status === 200 && (imgRes.headers.get('content-type') || '').includes('image/png'),
    String(imgRes.status)
  );

  const badUpload = await fetch(`${BASE}/api/attachments?task_id=${task1.data.id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: Buffer.from('not an image'),
  });
  check('非图片内容上传返回 400', badUpload.status === 400);

  const imgComment = await call('POST', `/api/tasks/${task1.data.id}/comments`, {
    body: '附图进展',
    attachment_ids: [asset.id],
  });
  check('评论可绑定图片', imgComment.status === 201);

  const stateImg = await call('GET', '/api/state');
  const boundAsset = stateImg.data.attachments.find((a) => a.id === asset.id);
  check(
    '附件出现在状态接口并绑定到评论',
    !!boundAsset && boundAsset.comment_id === imgComment.data.id && boundAsset.task_id === task1.data.id
  );

  /* 9. 报告生成（3 风格 × 2 期间） */
  const briefRes = await fetch(`${BASE}/api/report?style=brief&period=week`);
  const briefText = await briefRes.text();
  check(
    '简报返回 Markdown',
    briefRes.status === 200 && (briefRes.headers.get('content-type') || '').includes('text/markdown')
  );
  check('简报含期间、统计与项目', briefText.startsWith('# 周报') && briefText.includes('冒烟测试项目') && briefText.includes('整体情况'));
  check('简报体现子事项计数', /（子事项 \d\/1）/.test(briefText), '未找到子事项标记');
  check('简报包含 TOP3 章节', briefText.includes('TOP3 重点'));
  check('简报包含图片链接', /\[图1\]\(http:\/\/[^\s)]+\/uploads\//.test(briefText));
  check(
    '简报带中文文件名',
    (briefRes.headers.get('content-disposition') || '').includes("filename*=UTF-8''")
  );

  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const monthRes = await fetch(`${BASE}/api/report?style=brief&period=month`);
  const monthText = await monthRes.text();
  check(
    '月报措辞与起始日正确',
    monthText.startsWith('# 月报') && monthText.includes(monthStart),
    monthStart
  );

  const ledgerRes = await fetch(`${BASE}/api/report?style=ledger&period=week&project=${projectId}`);
  const ledgerBuf = Buffer.from(await ledgerRes.arrayBuffer());
  const ledgerBook = new ExcelJS.Workbook();
  await ledgerBook.xlsx.load(ledgerBuf);
  check(
    '台账包含全部工作表',
    ['报告概览', '项目台账', '本期推进', '事项台账', '进展流水', '图片附件'].every(
      (name) => !!ledgerBook.getWorksheet(name)
    )
  );
  const attachSheet = ledgerBook.getWorksheet('图片附件');
  check('台账图片附件表有数据', !!attachSheet && attachSheet.rowCount > 1, String(attachSheet && attachSheet.rowCount));
  check(
    '台账按项目范围过滤',
    ledgerBook.getWorksheet('项目台账').rowCount === 2,
    String(ledgerBook.getWorksheet('项目台账').rowCount)
  );

  const boardRes = await fetch(`${BASE}/api/report?style=board&period=week`);
  const boardHtml = await boardRes.text();
  check(
    '看板为可打印 HTML 且含统计与项目',
    boardRes.status === 200 &&
      boardHtml.includes('<!DOCTYPE html>') &&
      boardHtml.includes('class="stat"') &&
      boardHtml.includes('冒烟测试项目') &&
      boardHtml.includes('打印')
  );
  check('看板内联图片', boardHtml.includes('data:image/png;base64,'));

  const badStyle = await fetch(`${BASE}/api/report?style=nope&period=week`);
  check('非法报告风格返回 400', badStyle.status === 400);
  const badPeriod = await fetch(`${BASE}/api/report?style=brief&period=year`);
  check('非法期间返回 400', badPeriod.status === 400);
  const badScope = await fetch(`${BASE}/api/report?style=brief&project=999999`);
  check('不存在的项目返回 404', badScope.status === 404);

  /* 9.5 PPT 与「无进展」分支 */
  const stateBeforeSlides = await call('GET', '/api/state');
  const slidesRes = await fetch(`${BASE}/api/report?style=slides&period=week`);
  const slidesBuf = Buffer.from(await slidesRes.arrayBuffer());
  check(
    'PPT 返回 pptx 类型',
    slidesRes.status === 200 &&
      (slidesRes.headers.get('content-type') || '').includes('presentationml') &&
      slidesBuf[0] === 0x50 &&
      slidesBuf[1] === 0x4b
  );

  const pptZip = await JSZip.loadAsync(slidesBuf);
  const slideNames = Object.keys(pptZip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  check(
    'PPT 至少封面 + 每个项目一页',
    slideNames.length >= 1 + stateBeforeSlides.data.projects.length,
    `${slideNames.length} 页 / ${stateBeforeSlides.data.projects.length} 项目`
  );
  const coverXml = await pptZip.file('ppt/slides/slide1.xml').async('string');
  check('PPT 封面含报告标题与统计', coverXml.includes('周报') && coverXml.includes('本期推进'));

  const emptyProject = await call('POST', '/api/projects', { name: '空进展项目' });
  const emptyBriefRes = await fetch(`${BASE}/api/report?style=brief&period=week&project=${emptyProject.data.id}`);
  const emptyBrief = await emptyBriefRes.text();
  check(
    '无变动项目标注「本期无进展」',
    emptyBrief.includes('本期无进展') && emptyBrief.includes('本期没有事项推进'),
    emptyBrief.slice(0, 80)
  );

  const emptySlidesRes = await fetch(`${BASE}/api/report?style=slides&period=week&project=${emptyProject.data.id}`);
  const emptyZip = await JSZip.loadAsync(Buffer.from(await emptySlidesRes.arrayBuffer()));
  const emptySlideCount = Object.keys(emptyZip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).length;
  check('空项目 PPT 仍单独成页（封面 + 1 页）', emptySlideCount === 2, String(emptySlideCount));

  const emptyBoard = await fetch(`${BASE}/api/report?style=board&period=week&project=${emptyProject.data.id}`).then((r) => r.text());
  check('看板同样标注无进展', emptyBoard.includes('本期无进展') && emptyBoard.includes('本期推进事项'));

  /* 10. 清除已完成 */
  const cleared = await call('POST', `/api/projects/${projectId}/clear-completed`);
  check(
    '清除已完成事项（含子事项）',
    cleared.status === 200 && cleared.data.removed === 3,
    String(cleared.data.removed)
  );

  /* 10. 清理 */
  await call('DELETE', `/api/attachments/${asset.id}`);
  const del = await call('DELETE', `/api/projects/${projectId}`);
  check('DELETE 项目成功', del.status === 200);
  await call('DELETE', `/api/projects/${emptyProject.data.id}`);

  state = await call('GET', '/api/state');
  check('删除后项目与事项都已移除', !state.data.projects.some((p) => p.id === projectId));
  check('删除后无残留事项', !state.data.tasks.some((t) => t.project_id === projectId));

  /* 总结 */
  console.log(`\n通过 ${passed} 项，失败 ${failed} 项\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\n测试执行出错：', err);
  process.exit(1);
});
