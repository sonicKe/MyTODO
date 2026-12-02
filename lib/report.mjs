/**
 * 报告生成：3 种风格 × 2 种期间
 *   brief  → Markdown 简报（贴 IM / 邮件）
 *   ledger → Excel 台账（项目 / 事项 / 进展三表）
 *   board  → 独立 HTML 看板（浏览器打开即可打印成 PDF）
 */
import ExcelJS from 'exceljs';

const STATUS_LABEL = { todo: '未开始', active: '进行中', paused: '已搁置', done: '已完成' };
const PRIORITY_LABEL = { high: '高', medium: '中', low: '低' };
const ICON_LABEL = {
  flag: '旗子',
  check: '对勾',
  cross: '叉号',
  star: '星标',
  question: '疑问',
  alert: '注意',
  clock: '时钟',
  calendar: '日历',
  bookmark: '书签',
  bulb: '灵感',
  flame: '紧急',
  bolt: '闪电',
  target: '目标',
  doc: '文档',
  heart: '关注',
  list: '清单',
};

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDateTime = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const esc = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** 本周（周一起）/ 本月（1 号起）到今天 */
export function periodRange(period) {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  let start;
  if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  } else {
    const offset = (now.getDay() + 6) % 7; // 周一 = 0
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 0, 0, 0, 0);
  }
  return {
    period,
    name: period === 'month' ? '月报' : '周报',
    start,
    end,
    startISO: start.toISOString(),
    endISO: end.toISOString(),
    label: `${fmtDate(start)} ~ ${fmtDate(now)}`,
  };
}

/** 汇总报告所需数据 */
export function collectReport(state, { period = 'week', projectId = null } = {}) {
  const range = periodRange(period);
  const inRange = (value) => !!value && value >= range.startISO && value <= range.endISO;

  const projects = state.projects.filter((p) => !projectId || p.id === projectId);
  const ids = new Set(projects.map((p) => p.id));
  const tasks = state.tasks.filter((t) => ids.has(t.project_id));
  const comments = (state.comments || []).filter((c) => tasks.some((t) => t.id === c.task_id));

  const groups = projects.map((project) => {
    const list = tasks.filter((t) => t.project_id === project.id);
    const taskIds = new Set(list.map((t) => t.id));
    return {
      project,
      tasks: list,
      open: list.filter((t) => !t.done),
      doneInPeriod: list.filter((t) => t.done && inRange(t.completed_at)),
      newInPeriod: list.filter((t) => inRange(t.created_at)),
      comments: comments.filter((c) => taskIds.has(c.task_id) && inRange(c.created_at)).sort((a, b) => a.id - b.id),
      taskTitle: (taskId) => (list.find((t) => t.id === taskId) || {}).title || '',
    };
  });

  const summary = {
    projectCount: projects.length,
    active: projects.filter((p) => p.status === 'active').length,
    paused: projects.filter((p) => p.status === 'paused').length,
    done: projects.filter((p) => p.status === 'done').length,
    todo: projects.filter((p) => p.status === 'todo').length,
    taskCount: tasks.length,
    taskDone: tasks.filter((t) => t.done).length,
    taskOpen: tasks.filter((t) => !t.done).length,
    doneInPeriod: tasks.filter((t) => t.done && inRange(t.completed_at)).length,
    newInPeriod: tasks.filter((t) => inRange(t.created_at)).length,
    commentCount: comments.filter((c) => inRange(c.created_at)).length,
    overdue: tasks.filter((t) => !t.done && t.due_date && t.due_date < fmtDate(new Date())).length,
  };

  return {
    range,
    groups,
    summary,
    generatedAt: new Date().toISOString(),
    scope: projectId ? projects[0] ? projects[0].name : '（项目不存在）' : '全部项目',
  };
}

/* ---------------- 风格一：Markdown 简报 ---------------- */

export function renderMarkdown(report) {
  const { range, groups, summary } = report;
  const out = [];
  out.push(`# ${range.name}｜${report.scope}`);
  out.push('');
  out.push(`> 期间：${range.label}　生成：${fmtDateTime(report.generatedAt)}`);
  out.push('');
  out.push('## 一、整体情况');
  out.push('');
  out.push(
    `- 项目 ${summary.projectCount} 个：进行中 ${summary.active} / 已完成 ${summary.done} / 已搁置 ${summary.paused} / 未开始 ${summary.todo}`
  );
  out.push(
    `- 事项 ${summary.taskCount} 条：已完成 ${summary.taskDone}，进行中 ${summary.taskOpen}，逾期 ${summary.overdue}`
  );
  out.push(`- 本${range.period === 'month' ? '月' : '周'}：新增 ${summary.newInPeriod} 条，完成 ${summary.doneInPeriod} 条`);
  out.push(`- 本${range.period === 'month' ? '月' : '周'}进展记录 ${summary.commentCount} 条`);
  out.push('');

  out.push('## 二、分项目进展');
  out.push('');
  for (const group of groups) {
    const p = group.project;
    const status = STATUS_LABEL[p.status] || p.status;
    out.push(`### ${p.name}（${status} · ${p.progress}%）`);
    out.push('');
    out.push(`进度：${p.done}/${p.total} 项${p.due_date ? `　截止：${p.due_date}` : ''}`);
    if (group.doneInPeriod.length) {
      out.push('');
      out.push('本期完成：');
      for (const task of group.doneInPeriod) out.push(`- ${task.title}`);
    }
    if (group.open.length) {
      out.push('');
      out.push('推进中：');
      for (const task of group.open.slice(0, 6)) {
        const bits = [PRIORITY_LABEL[task.priority] ? `${PRIORITY_LABEL[task.priority]}优先级` : ''];
        if (task.due_date) bits.push(`截止 ${task.due_date}`);
        if (task.icon && ICON_LABEL[task.icon]) bits.push(ICON_LABEL[task.icon]);
        out.push(`- ${task.title}${bits.filter(Boolean).length ? `（${bits.filter(Boolean).join(' · ')}）` : ''}`);
      }
      if (group.open.length > 6) out.push(`- …另有 ${group.open.length - 6} 条`);
    }
    if (group.comments.length) {
      out.push('');
      out.push('本期进展：');
      for (const comment of group.comments.slice(-10)) {
        out.push(`- ${fmtDateTime(comment.created_at)}　${group.taskTitle(comment.task_id)}：${comment.body}`);
      }
      if (group.comments.length > 10) out.push(`- …另有 ${group.comments.length - 10} 条进展`);
    }
    out.push('');
  }

  const risky = tasksNeedingAttention(groups);
  if (risky.length) {
    out.push('## 三、需要关注');
    out.push('');
    for (const { task, project } of risky) {
      out.push(`- [${project.name}] ${task.title}${task.due_date ? `（截止 ${task.due_date}）` : ''}`);
    }
    out.push('');
  }

  out.push('---');
  out.push(`由 MyTODO 自动生成 · ${fmtDateTime(report.generatedAt)}`);
  return out.join('\n');
}

function tasksNeedingAttention(groups) {
  const today = fmtDate(new Date());
  const rows = [];
  for (const group of groups) {
    for (const task of group.open) {
      const overdue = task.due_date && task.due_date < today;
      if (overdue || task.priority === 'high') rows.push({ task, project: group.project });
    }
  }
  return rows.slice(0, 12);
}

/* ---------------- 风格二：Excel 台账 ---------------- */

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
const THIN = { style: 'thin', color: { argb: 'FFE3E6F0' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function header(sheet, count) {
  const row = sheet.getRow(1);
  row.height = 24;
  for (let c = 1; c <= count; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = BORDER;
  }
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function body(sheet, from, to, count) {
  for (let r = from; r <= to; r += 1) {
    const row = sheet.getRow(r);
    row.height = 21;
    for (let c = 1; c <= count; c += 1) {
      const cell = row.getCell(c);
      cell.border = BORDER;
      cell.alignment = { vertical: 'middle' };
      if ((r - from) % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F8FC' } };
    }
  }
}

export async function renderLedger(report) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MyTODO';
  wb.created = new Date();
  wb.title = `${report.range.name}｜${report.scope}`;

  /* 概览 */
  const overview = wb.addWorksheet('报告概览');
  overview.columns = [
    { header: '指标', key: 'k', width: 22 },
    { header: '数值', key: 'v', width: 30 },
  ];
  const rows = [
    ['报告类型', `${report.range.name}（${report.scope}）`],
    ['期间', report.range.label],
    ['生成时间', fmtDateTime(report.generatedAt)],
    ['项目总数', report.summary.projectCount],
    ['进行中 / 已完成 / 已搁置 / 未开始', `${report.summary.active} / ${report.summary.done} / ${report.summary.paused} / ${report.summary.todo}`],
    ['事项总数', report.summary.taskCount],
    ['已完成 / 进行中', `${report.summary.taskDone} / ${report.summary.taskOpen}`],
    ['本期新增事项', report.summary.newInPeriod],
    ['本期完成事项', report.summary.doneInPeriod],
    ['本期进展记录', report.summary.commentCount],
    ['逾期事项', report.summary.overdue],
  ];
  for (const [k, v] of rows) overview.addRow({ k, v });
  header(overview, 2);
  body(overview, 2, overview.rowCount, 2);
  for (let r = 2; r <= overview.rowCount; r += 1) {
    overview.getRow(r).getCell(1).font = { bold: true };
  }

  /* 项目台账 */
  const projectSheet = wb.addWorksheet('项目台账');
  projectSheet.columns = [
    { header: '项目', key: 'name', width: 26 },
    { header: '状态', key: 'status', width: 10 },
    { header: '进度', key: 'progress', width: 9 },
    { header: '事项总数', key: 'total', width: 10 },
    { header: '已完成', key: 'done', width: 9 },
    { header: '本期完成', key: 'doneInPeriod', width: 10 },
    { header: '本期新增进展', key: 'comments', width: 13 },
    { header: '截止日期', key: 'due', width: 13 },
    { header: '主题色', key: 'color', width: 11 },
  ];
  for (const group of report.groups) {
    const p = group.project;
    projectSheet.addRow({
      name: p.name,
      status: STATUS_LABEL[p.status] || p.status,
      progress: p.progress / 100,
      total: p.total,
      done: p.done,
      doneInPeriod: group.doneInPeriod.length,
      comments: group.comments.length,
      due: p.due_date || '',
      color: p.color || '',
    });
  }
  header(projectSheet, 9);
  body(projectSheet, 2, projectSheet.rowCount, 9);
  for (let r = 2; r <= projectSheet.rowCount; r += 1) {
    const cell = projectSheet.getRow(r).getCell(3);
    cell.numFmt = '0%';
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }
  if (projectSheet.rowCount > 1) {
    projectSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: projectSheet.rowCount, column: 9 } };
  }

  /* 事项台账 */
  const taskSheet = wb.addWorksheet('事项台账');
  taskSheet.columns = [
    { header: '项目', key: 'project', width: 24 },
    { header: '事项', key: 'title', width: 40 },
    { header: '状态', key: 'done', width: 9 },
    { header: '优先级', key: 'priority', width: 9 },
    { header: '标签', key: 'icon', width: 9 },
    { header: '颜色', key: 'color', width: 11 },
    { header: '截止日期', key: 'due', width: 13 },
    { header: '备注', key: 'note', width: 30 },
    { header: '本期有新进展', key: 'hasComment', width: 13 },
    { header: '完成时间', key: 'completed', width: 18 },
  ];
  for (const group of report.groups) {
    const commentTaskIds = new Set(group.comments.map((c) => c.task_id));
    for (const task of group.tasks) {
      taskSheet.addRow({
        project: group.project.name,
        title: task.title,
        done: task.done ? '已完成' : '进行中',
        priority: PRIORITY_LABEL[task.priority] || task.priority,
        icon: (task.icon && ICON_LABEL[task.icon]) || '',
        color: task.color || '',
        due: task.due_date || '',
        note: task.note || '',
        hasComment: commentTaskIds.has(task.id) ? '是' : '',
        completed: task.completed_at ? fmtDateTime(task.completed_at) : '',
      });
    }
  }
  header(taskSheet, 10);
  body(taskSheet, 2, taskSheet.rowCount, 10);
  if (taskSheet.rowCount > 1) {
    taskSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: taskSheet.rowCount, column: 10 } };
  }

  /* 进展流水 */
  const commentSheet = wb.addWorksheet('进展流水');
  commentSheet.columns = [
    { header: '项目', key: 'project', width: 22 },
    { header: '事项', key: 'title', width: 32 },
    { header: '时间', key: 'time', width: 18 },
    { header: '进展内容', key: 'body', width: 72 },
  ];
  for (const group of report.groups) {
    for (const comment of group.comments) {
      const row = commentSheet.addRow({
        project: group.project.name,
        title: group.taskTitle(comment.task_id),
        time: fmtDateTime(comment.created_at),
        body: comment.body,
      });
      row.getCell(4).alignment = { vertical: 'top', wrapText: true };
      const width = [...String(comment.body)].reduce((sum, ch) => sum + (/[\u2E80-\uFFEF]/.test(ch) ? 2 : 1), 0);
      row.height = Math.min(15 + Math.max(1, Math.ceil(width / 66)) * 15, 150);
    }
  }
  header(commentSheet, 4);
  if (commentSheet.rowCount > 1) {
    body(commentSheet, 2, commentSheet.rowCount, 4);
    commentSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: commentSheet.rowCount, column: 4 } };
  } else {
    commentSheet.addRow({ project: '本期暂无进展记录' });
    body(commentSheet, 2, 2, 4);
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------------- 风格三：HTML 看板 ---------------- */

export function renderBoard(report) {
  const { range, groups, summary } = report;
  const cards = [
    ['项目', summary.projectCount, `${summary.active} 进行中`],
    ['事项', summary.taskCount, `完成 ${summary.taskDone} · 进行中 ${summary.taskOpen}`],
    ['本期完成', summary.doneInPeriod, `新增 ${summary.newInPeriod}`],
    ['本期进展', summary.commentCount, `逾期 ${summary.overdue}`],
  ];

  const projectCards = groups
    .map((group) => {
      const p = group.project;
      const color = p.color || '#4F46E5';
      const open = group.open
        .slice(0, 8)
        .map(
          (t) =>
            `<li><span class="p">${PRIORITY_LABEL[t.priority] || ''}</span>${esc(t.title)}${
              t.due_date ? `<em>截止 ${esc(t.due_date)}</em>` : ''
            }</li>`
        )
        .join('');
      const timeline = group.comments
        .slice(-8)
        .map(
          (c) =>
            `<li><time>${fmtDateTime(c.created_at)}</time><span class="t">${esc(group.taskTitle(c.task_id))}</span>${esc(
              c.body
            )}</li>`
        )
        .join('');
      return `
      <section class="card" style="--c:${color}">
        <header>
          <h2>${esc(p.name)}</h2>
          <span class="pill">${STATUS_LABEL[p.status] || p.status}</span>
          <span class="pct">${p.progress}%</span>
        </header>
        <div class="bar"><i style="width:${p.progress}%"></i></div>
        <p class="meta">${p.done}/${p.total} 项完成${p.due_date ? ` · 截止 ${p.due_date}` : ''} · 本期进展 ${
        group.comments.length
      } 条</p>
        ${open ? `<ul class="tasks">${open}</ul>` : '<p class="empty">本期内无进行中事项</p>'}
        ${timeline ? `<ul class="timeline">${timeline}</ul>` : ''}
      </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${range.name}｜${esc(report.scope)}｜${range.label}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; background: #f5f6fa; color: #1b1e27;
         font: 14px/1.6 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  .wrap { max-width: 1040px; margin: 0 auto; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  .sub { margin: 0 0 22px; color: #6b7280; font-size: 13px; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
  .stat { background: #fff; border: 1px solid #e6e8f0; border-radius: 12px; padding: 14px 16px; }
  .stat b { display: block; font-size: 26px; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .stat span { color: #6b7280; font-size: 12px; }
  .stat .k { font-size: 12px; color: #374151; font-weight: 600; margin-bottom: 4px; }
  .card { background: #fff; border: 1px solid #e6e8f0; border-top: 3px solid var(--c); border-radius: 12px;
          padding: 16px 18px; margin-bottom: 14px; }
  .card header { display: flex; align-items: baseline; gap: 10px; }
  .card h2 { font-size: 16px; margin: 0; }
  .pill { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #f0f2f9; color: #4b5563; }
  .pct { margin-left: auto; font-size: 18px; font-weight: 700; color: var(--c); font-variant-numeric: tabular-nums; }
  .bar { height: 6px; border-radius: 999px; background: #eef0f6; margin: 10px 0 6px; overflow: hidden; }
  .bar i { display: block; height: 100%; background: var(--c); border-radius: 999px; }
  .meta { margin: 0 0 10px; color: #6b7280; font-size: 12px; }
  ul { margin: 6px 0 0; padding: 0; list-style: none; }
  .tasks li { padding: 4px 0; border-bottom: 1px dashed #eef0f6; font-size: 13px; }
  .tasks .p { display: inline-block; margin-right: 6px; font-size: 11px; color: #9ca3af; }
  .tasks em { float: right; color: #9ca3af; font-style: normal; font-size: 12px; }
  .timeline { margin-top: 10px; padding-top: 8px; border-top: 1px solid #eef0f6; }
  .timeline li { font-size: 12.5px; color: #4b5563; padding: 3px 0; }
  .timeline time { color: #9ca3af; margin-right: 8px; font-variant-numeric: tabular-nums; }
  .timeline .t { color: #374151; margin-right: 8px; }
  .empty { color: #9ca3af; font-size: 12.5px; margin: 6px 0 0; }
  footer { margin-top: 20px; color: #9ca3af; font-size: 12px; text-align: center; }
  @media print {
    body { background: #fff; padding: 0; }
    .card, .stat { break-inside: avoid; box-shadow: none; }
    @page { margin: 14mm; }
  }
</style>
</head>
<body>
<div class="wrap">
  <h1>${range.name}｜${esc(report.scope)}</h1>
  <p class="sub">期间 ${range.label} · 生成于 ${fmtDateTime(report.generatedAt)}</p>
  <div class="stats">
    ${cards.map(([k, v, hint]) => `<div class="stat"><div class="k">${k}</div><b>${v}</b><span>${hint}</span></div>`).join('')}
  </div>
  ${projectCards}
  <footer>由 MyTODO 自动生成 · 可直接用浏览器「打印 → 另存为 PDF」</footer>
</div>
</body>
</html>`;
}

/* ---------------- 出口 ---------------- */

const STYLES = {
  brief: { ext: 'md', mime: 'text/markdown; charset=utf-8', render: (report) => Buffer.from(renderMarkdown(report), 'utf8') },
  ledger: {
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    render: (report) => renderLedger(report),
  },
  board: { ext: 'html', mime: 'text/html; charset=utf-8', render: (report) => Buffer.from(renderBoard(report), 'utf8') },
};

export const REPORT_STYLES = Object.keys(STYLES);

export async function buildReport(state, { style, period, projectId }) {
  const meta = STYLES[style];
  if (!meta) throw new Error('未知的报告风格');
  const report = collectReport(state, { period, projectId });
  const buffer = await meta.render(report);
  const filename = `${report.range.name}-${fmtDate(new Date())}${projectId ? `-${report.scope}` : ''}.${meta.ext}`;
  return { buffer, mime: meta.mime, filename, report };
}
