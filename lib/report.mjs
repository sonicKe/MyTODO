/**
 * 报告生成：4 种风格 × 2 种期间
 *   brief  → Markdown 简报（贴 IM / 邮件）
 *   ledger → Excel 台账（概览 / 项目 / 事项 / 本期推进 / 进展流水）
 *   board  → 独立 HTML 看板（浏览器打开即可打印成 PDF）
 *   slides → PPT 汇报（封面 + 每项目一页 + 风险页）
 */
import ExcelJS from 'exceljs';
import PptxGenJS from 'pptxgenjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(LIB_DIR, '..', 'data', 'uploads');
const BASE_URL = `http://127.0.0.1:${process.env.PORT || 3100}`;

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

const KIND_LABEL = { done: '本期完成', progress: '进行中', new: '本期新增' };

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDateTime = (value) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const esc = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const clip = (text, max) => {
  const str = String(text ?? '').replace(/\s+/g, ' ').trim();
  return str.length > max ? `${str.slice(0, max)}…` : str;
};

function readUpload(relPath) {
  try {
    return fs.readFileSync(path.join(UPLOAD_DIR, relPath));
  } catch {
    return null;
  }
}

function mimeOf(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.bmp') return 'image/bmp';
  return 'image/png';
}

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
    const all = tasks.filter((t) => t.project_id === project.id);
    const list = all.filter((t) => !t.parent_id);
    const kids = all.filter((t) => t.parent_id);
    const taskIds = new Set(all.map((t) => t.id));
    const periodComments = comments
      .filter((c) => taskIds.has(c.task_id) && inRange(c.created_at))
      .sort((a, b) => a.id - b.id);

    // 本期每个顶层事项一行（子事项的进展并入父事项）
    const items = [];
    for (const task of list) {
      const mine = periodComments.filter((c) => c.task_id === task.id);
      const subs = kids.filter((k) => k.parent_id === task.id);
      const subComments = periodComments.filter((c) => subs.some((k) => k.id === c.task_id));
      const doneHere = task.done && inRange(task.completed_at);
      const isNew = inRange(task.created_at);
      let kind = null;
      if (doneHere) kind = 'done';
      else if (mine.length || subComments.length) kind = 'progress';
      else if (isNew) kind = 'new';
      if (!kind) continue;
      items.push({
        task,
        kind,
        latest: mine.length ? mine[mine.length - 1] : subComments.length ? subComments[subComments.length - 1] : null,
        commentCount: mine.length + subComments.length,
        sub: { total: subs.length, done: subs.filter((k) => k.done).length },
      });
    }
    const order = { done: 0, progress: 1, new: 2 };
    items.sort((a, b) => order[a.kind] - order[b.kind] || a.task.id - b.task.id);

    const itemTaskIds = new Set(items.map((item) => item.task.id));
    const itemCommentIds = new Set(
      periodComments.filter((c) => itemTaskIds.has(c.task_id)).map((c) => c.id)
    );
    const images = (state.attachments || []).filter(
      (a) =>
        (a.task_id && itemTaskIds.has(a.task_id)) || (a.comment_id && itemCommentIds.has(a.comment_id))
    );

    return {
      project,
      tasks: all,
      tops: list,
      kids,
      open: list.filter((t) => !t.done),
      doneInPeriod: list.filter((t) => t.done && inRange(t.completed_at)),
      newInPeriod: list.filter((t) => inRange(t.created_at)),
      comments: periodComments,
      items,
      images,
      changed: items.length > 0,
      taskTitle: (taskId) => (all.find((t) => t.id === taskId) || {}).title || '',
    };
  });

  const tops = groups.flatMap((group) => group.tops);

  const advanced = groups.flatMap((group) =>
    group.items.map((item) => ({ project: group.project.name, ...item }))
  );

  const top3 = state.tasks
    .filter((task) => task.top_rank)
    .sort((a, b) => a.top_rank - b.top_rank)
    .map((task) => ({
      task,
      projectName: (state.projects.find((p) => p.id === task.project_id) || {}).name || '',
    }))
    .filter((item) => item.projectName);

  const summary = {
    projectCount: projects.length,
    active: projects.filter((p) => p.status === 'active').length,
    paused: projects.filter((p) => p.status === 'paused').length,
    done: projects.filter((p) => p.status === 'done').length,
    todo: projects.filter((p) => p.status === 'todo').length,
    taskCount: tops.length,
    taskDone: tops.filter((t) => t.done).length,
    taskOpen: tops.filter((t) => !t.done).length,
    doneInPeriod: tops.filter((t) => t.done && inRange(t.completed_at)).length,
    newInPeriod: tops.filter((t) => inRange(t.created_at)).length,
    subtaskCount: groups.reduce((sum, g) => sum + g.kids.length, 0),
    commentCount: comments.filter((c) => inRange(c.created_at)).length,
    overdue: tops.filter((t) => !t.done && t.due_date && t.due_date < fmtDate(new Date())).length,
    changedProjects: groups.filter((g) => g.changed).length,
    quietProjects: groups.filter((g) => !g.changed).length,
    advancedCount: advanced.length,
  };

  return {
    range,
    groups,
    summary,
    advanced,
    top3,
    generatedAt: new Date().toISOString(),
    scope: projectId ? (projects[0] ? projects[0].name : '（项目不存在）') : '全部项目',
  };
}

/** 一条事项进展的文本 */
function itemText(item) {
  if (item.kind === 'done') return '已完成';
  if (item.kind === 'new') return '本期新增，进行中';
  const body = item.latest ? item.latest.body : '';
  return body ? `最新进展：${body}` : '进行中';
}

/** 子事项计数后缀 */
function subSuffix(item) {
  return item.sub && item.sub.total ? `（子事项 ${item.sub.done}/${item.sub.total}）` : '';
}

/* ---------------- 风格一：Markdown 简报 ---------------- */

export function renderMarkdown(report) {
  const { range, groups, summary, advanced, top3 } = report;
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
  out.push(`- 本期：新增 ${summary.newInPeriod} 条，完成 ${summary.doneInPeriod} 条，进展记录 ${summary.commentCount} 条`);
  out.push(`- 本期有推进的项目 ${summary.changedProjects} 个，无变动的项目 ${summary.quietProjects} 个`);
  out.push('');

  out.push('## 二、TOP3 重点');
  out.push('');
  if (!top3.length) {
    out.push('> 本期未设置 TOP3。');
  } else {
    for (const item of top3) {
      out.push(`- **#${item.task.top_rank}** [${item.projectName}] ${item.task.title}`);
    }
  }
  out.push('');

  out.push(`## 三、本期推进事项（共 ${summary.advancedCount} 项）`);
  out.push('');
  if (!advanced.length) {
    out.push('> 本期没有事项推进。');
  } else {
    for (const item of advanced) {
      out.push(`- [${item.project}] ${item.task.title} —— ${itemText(item)}`);
    }
  }
  out.push('');

  out.push('## 四、分项目情况');
  out.push('');
  for (const group of groups) {
    const p = group.project;
    out.push(`### ${p.name}（${STATUS_LABEL[p.status] || p.status} · ${p.progress}%）`);
    out.push('');
    out.push(`进度：${p.done}/${p.total} 项${p.due_date ? `　截止：${p.due_date}` : ''}`);
    out.push('');
    if (!group.changed) {
      out.push('> 本期无进展。');
      out.push('');
      continue;
    }
    for (const item of group.items) {
      const meta = [];
      meta.push(KIND_LABEL[item.kind]);
      if (item.kind === 'progress' && item.latest) meta.push(fmtDateTime(item.latest.created_at));
      if (item.task.priority === 'high') meta.push('高优先级');
      if (item.task.due_date) meta.push(`截止 ${item.task.due_date}`);
      const line = `- **${item.task.title}**（${meta.join(' · ')}）${subSuffix(item)}${
        item.kind === 'progress' ? `：${itemText(item)}` : ''
      }`;
      const itemImages = group.images.filter((img) => img.task_id === item.task.id);
      const links = itemImages
        .map((img, index) => `[图${index + 1}](${BASE_URL}/uploads/${img.path})`)
        .join(' ');
      out.push(links ? `${line}　${links}` : line);
    }
    out.push('');
  }

  const risky = tasksNeedingAttention(groups);
  if (risky.length) {
    out.push('## 五、需要关注');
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
    { header: '指标', key: 'k', width: 24 },
    { header: '数值', key: 'v', width: 34 },
  ];
  const rows = [
    ['报告类型', `${report.range.name}（${report.scope}）`],
    ['期间', report.range.label],
    ['生成时间', fmtDateTime(report.generatedAt)],
    ['项目总数', report.summary.projectCount],
    ['进行中 / 已完成 / 已搁置 / 未开始', `${report.summary.active} / ${report.summary.done} / ${report.summary.paused} / ${report.summary.todo}`],
    ['事项总数', report.summary.taskCount],
    ['已完成 / 进行中', `${report.summary.taskDone} / ${report.summary.taskOpen}`],
    ['本期新增 / 完成事项', `${report.summary.newInPeriod} / ${report.summary.doneInPeriod}`],
    ['本期进展记录', report.summary.commentCount],
    ['本期推进事项', report.summary.advancedCount],
    ['有推进 / 无变动项目', `${report.summary.changedProjects} / ${report.summary.quietProjects}`],
    ['逾期事项', report.summary.overdue],
  ];
  for (const [k, v] of rows) overview.addRow({ k, v });
  header(overview, 2);
  body(overview, 2, overview.rowCount, 2);
  for (let r = 2; r <= overview.rowCount; r += 1) overview.getRow(r).getCell(1).font = { bold: true };

  /* 项目台账 */
  const projectSheet = wb.addWorksheet('项目台账');
  projectSheet.columns = [
    { header: '项目', key: 'name', width: 26 },
    { header: '状态', key: 'status', width: 10 },
    { header: '进度', key: 'progress', width: 9 },
    { header: '事项总数', key: 'total', width: 10 },
    { header: '已完成', key: 'done', width: 9 },
    { header: '本期推进', key: 'advanced', width: 10 },
    { header: '本期完成', key: 'doneInPeriod', width: 10 },
    { header: '本期进展', key: 'comments', width: 10 },
    { header: '本期是否有进展', key: 'changed', width: 15 },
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
      advanced: group.items.length,
      doneInPeriod: group.doneInPeriod.length,
      comments: group.comments.length,
      changed: group.changed ? '有进展' : '无进展',
      due: p.due_date || '',
      color: p.color || '',
    });
  }
  header(projectSheet, 11);
  body(projectSheet, 2, projectSheet.rowCount, 11);
  for (let r = 2; r <= projectSheet.rowCount; r += 1) {
    const cell = projectSheet.getRow(r).getCell(3);
    cell.numFmt = '0%';
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    const changed = projectSheet.getRow(r).getCell(9);
    changed.alignment = { vertical: 'middle', horizontal: 'center' };
    if (changed.value === '无进展') changed.font = { color: { argb: 'FF9CA3AF' } };
  }
  if (projectSheet.rowCount > 1) {
    projectSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: projectSheet.rowCount, column: 11 } };
  }

  /* 本期推进 */
  const advancedSheet = wb.addWorksheet('本期推进');
  advancedSheet.columns = [
    { header: '项目', key: 'project', width: 24 },
    { header: '事项', key: 'title', width: 40 },
    { header: '类别', key: 'kind', width: 11 },
    { header: '最新进展', key: 'progress', width: 60 },
    { header: '进展时间', key: 'time', width: 18 },
    { header: '优先级', key: 'priority', width: 9 },
    { header: '截止日期', key: 'due', width: 13 },
  ];
  for (const item of report.advanced) {
    const row = advancedSheet.addRow({
      project: item.project,
      title: item.task.title,
      kind: KIND_LABEL[item.kind],
      progress: item.kind === 'progress' && item.latest ? item.latest.body : itemText(item),
      time: item.latest ? fmtDateTime(item.latest.created_at) : '',
      priority: PRIORITY_LABEL[item.task.priority] || item.task.priority,
      due: item.task.due_date || '',
    });
    row.getCell(4).alignment = { vertical: 'top', wrapText: true };
  }
  header(advancedSheet, 7);
  if (advancedSheet.rowCount > 1) {
    body(advancedSheet, 2, advancedSheet.rowCount, 7);
    advancedSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: advancedSheet.rowCount, column: 7 } };
  } else {
    advancedSheet.addRow({ project: '本期没有事项推进' });
    body(advancedSheet, 2, 2, 7);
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
    { header: '本期状态', key: 'period', width: 11 },
    { header: '子事项', key: 'sub', width: 11 },
    { header: '完成时间', key: 'completed', width: 18 },
  ];
  for (const group of report.groups) {
    const kindOf = new Map(group.items.map((item) => [item.task.id, KIND_LABEL[item.kind]]));
    const subOf = new Map(group.items.map((item) => [item.task.id, item.sub]));
    for (const task of group.tops) {
      const sub = subOf.get(task.id);
      taskSheet.addRow({
        project: group.project.name,
        title: task.title,
        done: task.done ? '已完成' : '进行中',
        priority: PRIORITY_LABEL[task.priority] || task.priority,
        icon: (task.icon && ICON_LABEL[task.icon]) || '',
        color: task.color || '',
        due: task.due_date || '',
        note: task.note || '',
        period: kindOf.get(task.id) || '无变动',
        sub: sub && sub.total ? `${sub.done}/${sub.total}` : '',
        completed: task.completed_at ? fmtDateTime(task.completed_at) : '',
      });
    }
  }
  header(taskSheet, 11);
  body(taskSheet, 2, taskSheet.rowCount, 11);
  for (let r = 2; r <= taskSheet.rowCount; r += 1) {
    const cell = taskSheet.getRow(r).getCell(9);
    if (cell.value === '无变动') cell.font = { color: { argb: 'FF9CA3AF' } };
  }
  if (taskSheet.rowCount > 1) {
    taskSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: taskSheet.rowCount, column: 11 } };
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

  /* 图片附件清单 */
  const attachSheet = wb.addWorksheet('图片附件');
  attachSheet.columns = [
    { header: '项目', key: 'project', width: 22 },
    { header: '事项', key: 'title', width: 30 },
    { header: '来源', key: 'source', width: 9 },
    { header: '尺寸', key: 'size', width: 11 },
    { header: '文件', key: 'file', width: 46 },
    { header: '访问链接', key: 'url', width: 52 },
  ];
  for (const group of report.groups) {
    for (const img of group.images) {
      attachSheet.addRow({
        project: group.project.name,
        title: group.taskTitle(img.task_id) || '',
        source: img.comment_id ? '进展' : '事项',
        size: img.width && img.height ? `${img.width}×${img.height}` : '',
        file: `uploads/${img.path}`,
        url: {
          text: `${BASE_URL}/uploads/${img.path}`,
          hyperlink: `${BASE_URL}/uploads/${img.path}`,
        },
      });
    }
  }
  header(attachSheet, 6);
  if (attachSheet.rowCount > 1) {
    body(attachSheet, 2, attachSheet.rowCount, 6);
    for (let r = 2; r <= attachSheet.rowCount; r += 1) {
      attachSheet.getRow(r).getCell(6).font = { color: { argb: 'FF2563EB' }, underline: true };
    }
    attachSheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: attachSheet.rowCount, column: 6 } };
  } else {
    attachSheet.addRow({ project: '本期没有图片附件' });
    body(attachSheet, 2, 2, 6);
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------------- 风格三：HTML 看板 ---------------- */

export function renderBoard(report) {
  const { range, groups, summary, advanced, top3 } = report;
  const cards = [
    ['项目', summary.projectCount, `${summary.changedProjects} 个本期有推进`],
    ['事项', summary.taskCount, `完成 ${summary.taskDone} · 进行中 ${summary.taskOpen}`],
    ['本期推进', summary.advancedCount, `完成 ${summary.doneInPeriod} · 新增 ${summary.newInPeriod}`],
    ['本期进展', summary.commentCount, `逾期 ${summary.overdue}`],
  ];

  const advancedList = advanced.length
    ? `<ul class="adv">${advanced
        .slice(0, 40)
        .map(
          (item) =>
            `<li><span class="proj">${esc(item.project)}</span><span class="ttl">${esc(item.task.title)}</span><span class="kind k-${item.kind}">${
              KIND_LABEL[item.kind]
            }</span>${item.latest ? `<span class="body">${esc(clip(item.latest.body, 60))}</span>` : ''}</li>`
        )
        .join('')}</ul>`
    : '<p class="empty">本期没有事项推进。</p>';

  const projectCards = groups
    .map((group) => {
      const p = group.project;
      const color = p.color || '#4F46E5';
      const body = group.changed
        ? `<ul class="tasks">${group.items
            .slice(0, 12)
            .map(
              (item) =>
                `<li><span class="kind k-${item.kind}">${KIND_LABEL[item.kind]}</span><span class="ttl">${esc(
                  item.task.title
                )}</span>${item.sub.total ? `<span class="sub">子事项 ${item.sub.done}/${item.sub.total}</span>` : ''}${
                  item.latest ? `<span class="body">${esc(clip(item.latest.body, 52))}</span>` : ''
                }</li>`
            )
            .join('')}${
            group.items.length > 12 ? `<li class="more">…另有 ${group.items.length - 12} 项</li>` : ''
          }</ul>`
        : '<p class="quiet">本期无进展</p>';
      const shots = group.images.length
        ? `<div class="shots">${group.images
            .slice(0, 6)
            .map((img) => {
              const buf = readUpload(img.path);
              return buf ? `<img src="data:${mimeOf(img.path)};base64,${buf.toString('base64')}" alt="">` : '';
            })
            .join('')}</div>`
        : '';
      return `
      <section class="card" style="--c:${color}">
        <header>
          <h2>${esc(p.name)}</h2>
          <span class="pill">${STATUS_LABEL[p.status] || p.status}</span>
          <span class="pct">${p.progress}%</span>
        </header>
        <div class="bar"><i style="width:${p.progress}%"></i></div>
        <p class="meta">${p.done}/${p.total} 项完成${p.due_date ? ` · 截止 ${p.due_date}` : ''} · 本期推进 ${
        group.items.length
      } 项</p>
        ${body}
        ${shots}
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
  .sub { margin: 0 0 20px; color: #6b7280; font-size: 13px; }
  h2.sec { font-size: 15px; margin: 26px 0 10px; color: #374151; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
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
  .tasks li, .adv li { padding: 5px 0; border-bottom: 1px dashed #eef0f6; font-size: 13px; }
  .kind { display: inline-block; margin-right: 8px; padding: 0 6px; border-radius: 5px; font-size: 11px; }
  .k-done { background: #e7f6ee; color: #0f8a4d; }
  .k-progress { background: #e8efff; color: #2563eb; }
  .k-new { background: #fdf1e0; color: #b45309; }
  .ttl { color: #1b1e27; }
  .body { display: block; color: #6b7280; font-size: 12px; margin-top: 2px; }
  .proj { color: #9ca3af; font-size: 12px; margin-right: 8px; }
  .sub { margin-left: 6px; font-size: 11px; color: #9ca3af; }
  .top3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .t3 { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 1px solid #f1d9b5;
        border-left: 3px solid #d97706; border-radius: 10px; background: #fff9ee; }
  .t3 b { color: #b45309; font-variant-numeric: tabular-nums; }
  .t3 .t3t { font-weight: 600; }
  .t3 .t3p { margin-left: auto; color: #9ca3af; font-size: 12px; }
  .quiet { margin: 10px 0 2px; padding: 10px 12px; border-radius: 8px; background: #f8f9fc;
           color: #9ca3af; font-size: 13px; }
  .empty { color: #9ca3af; font-size: 13px; }
  .more { color: #9ca3af; font-size: 12px; border: 0; }
  .shots { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .shots img { width: 112px; height: 84px; object-fit: cover; border-radius: 6px; border: 1px solid #e6e8f0; }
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
  ${
    top3.length
      ? `<h2 class="sec">TOP3 重点</h2><div class="top3">${top3
          .map(
            (item) =>
              `<div class="t3"><b>#${item.task.top_rank}</b><span class="t3t">${esc(item.task.title)}</span><span class="t3p">${esc(
                item.projectName
              )}</span></div>`
          )
          .join('')}</div>`
      : ''
  }
  <h2 class="sec">本期推进事项（共 ${summary.advancedCount} 项）</h2>
  ${advancedList}
  <h2 class="sec">分项目情况（有推进 ${summary.changedProjects} 个 / 无变动 ${summary.quietProjects} 个）</h2>
  ${projectCards}
  <footer>由 MyTODO 自动生成 · 可直接用浏览器「打印 → 另存为 PDF」</footer>
</div>
</body>
</html>`;
}

/* ---------------- 风格四：PPT 汇报 ---------------- */

const PPT = {
  w: 10,
  h: 5.625,
  ink: '1B1E27',
  muted: '6B7280',
  faint: '9CA3AF',
  line: 'E5E7F0',
  bg: 'FFFFFF',
  soft: 'F7F8FC',
  accent: '4F46E5',
};

function hex(color) {
  return String(color || PPT.accent).replace('#', '').toUpperCase();
}

export async function renderSlides(report) {
  const { range, groups, summary, advanced } = report;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = 'MyTODO';
  pptx.title = `${range.name}｜${report.scope}`;

  const footer = (slide, text) => {
    slide.addText(text, {
      x: 0.55,
      y: PPT.h - 0.45,
      w: 8.9,
      h: 0.3,
      fontSize: 9,
      color: PPT.faint,
      align: 'left',
    });
  };

  /* 封面 + 汇总 */
  const cover = pptx.addSlide();
  cover.background = { color: PPT.bg };
  cover.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: PPT.w, h: 0.09, fill: { color: PPT.accent } });
  cover.addText(`${range.name}｜${report.scope}`, {
    x: 0.55,
    y: 0.42,
    w: 8.9,
    h: 0.6,
    fontSize: 26,
    bold: true,
    color: PPT.ink,
  });
  cover.addText(`期间 ${range.label}　·　生成于 ${fmtDateTime(report.generatedAt)}`, {
    x: 0.55,
    y: 1.02,
    w: 8.9,
    h: 0.3,
    fontSize: 11,
    color: PPT.muted,
  });

  const stats = [
    ['项目', `${summary.projectCount}`, `${summary.changedProjects} 个有推进`],
    ['事项', `${summary.taskCount}`, `完成 ${summary.taskDone}`],
    ['本期推进', `${summary.advancedCount}`, `完成 ${summary.doneInPeriod} / 新增 ${summary.newInPeriod}`],
    ['本期进展', `${summary.commentCount}`, `逾期 ${summary.overdue}`],
  ];
  stats.forEach(([label, value, hint], index) => {
    const x = 0.55 + index * 2.25;
    cover.addShape(pptx.ShapeType.roundRect, {
      x,
      y: 1.55,
      w: 2.05,
      h: 1.05,
      fill: { color: PPT.soft },
      line: { color: PPT.line, width: 1 },
      rectRadius: 0.06,
    });
    cover.addText(label, { x: x + 0.12, y: 1.62, w: 1.8, h: 0.25, fontSize: 10, color: PPT.muted });
    cover.addText(value, { x: x + 0.12, y: 1.84, w: 1.8, h: 0.45, fontSize: 22, bold: true, color: PPT.ink });
    cover.addText(hint, { x: x + 0.12, y: 2.28, w: 1.8, h: 0.25, fontSize: 9, color: PPT.faint });
  });

  cover.addText(`本期推进事项（共 ${summary.advancedCount} 项）`, {
    x: 0.55,
    y: 2.85,
    w: 8.9,
    h: 0.3,
    fontSize: 13,
    bold: true,
    color: PPT.ink,
  });

  if (advanced.length) {
    const shown = advanced.slice(0, 8);
    cover.addText(
      shown.map((item) => ({
        text: `[${item.project}] ${clip(item.task.title, 26)}　${KIND_LABEL[item.kind]}`,
        options: { fontSize: 11, color: PPT.muted, bullet: { code: '2022' }, breakLine: true, paraSpaceAfter: 3 },
      })),
      { x: 0.62, y: 3.2, w: 8.8, h: 1.7, valign: 'top' }
    );
    if (advanced.length > shown.length) {
      cover.addText(`…另有 ${advanced.length - shown.length} 项，详见后续项目页`, {
        x: 0.62,
        y: 4.9,
        w: 8.8,
        h: 0.25,
        fontSize: 9,
        color: PPT.faint,
        italic: true,
      });
    }
  } else {
    cover.addText('本期没有事项推进', { x: 0.62, y: 3.2, w: 8.8, h: 0.4, fontSize: 13, color: PPT.faint, italic: true });
  }
  footer(cover, `MyTODO · ${range.name}`);

  /* 每个项目一页 */
  for (const group of groups) {
    const p = group.project;
    const color = hex(p.color);
    const slide = pptx.addSlide();
    slide.background = { color: PPT.bg };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: PPT.w, h: 0.09, fill: { color } });

    slide.addText(clip(p.name, 24), {
      x: 0.55,
      y: 0.35,
      w: 6.6,
      h: 0.55,
      fontSize: 22,
      bold: true,
      color: PPT.ink,
    });
    slide.addText(`${STATUS_LABEL[p.status] || p.status}　·　进度 ${p.progress}%　·　${p.done}/${p.total} 项完成`, {
      x: 0.55,
      y: 0.92,
      w: 8.9,
      h: 0.28,
      fontSize: 11,
      color: PPT.muted,
    });

    // 进度条
    slide.addShape(pptx.ShapeType.roundRect, {
      x: 0.55,
      y: 1.26,
      w: 8.9,
      h: 0.09,
      fill: { color: 'EEF0F6' },
      line: { color: 'EEF0F6', width: 0 },
      rectRadius: 0.04,
    });
    if (p.progress > 0) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.55,
        y: 1.26,
        w: Math.max(0.12, (8.9 * p.progress) / 100),
        h: 0.09,
        fill: { color },
        line: { color, width: 0 },
        rectRadius: 0.04,
      });
    }

    const meta = [`本期推进 ${group.items.length} 项`];
    if (group.doneInPeriod.length) meta.push(`本期完成 ${group.doneInPeriod.length}`);
    if (group.comments.length) meta.push(`本期进展 ${group.comments.length} 条`);
    if (p.due_date) meta.push(`截止 ${p.due_date}`);
    slide.addText(meta.join('　·　'), { x: 0.55, y: 1.44, w: 8.9, h: 0.26, fontSize: 10, color: PPT.faint });

    if (!group.changed) {
      slide.addShape(pptx.ShapeType.roundRect, {
        x: 0.55,
        y: 2.0,
        w: 8.9,
        h: 1.6,
        fill: { color: PPT.soft },
        line: { color: PPT.line, width: 1 },
        rectRadius: 0.08,
      });
      slide.addText('本期无进展', {
        x: 0.55,
        y: 2.55,
        w: 8.9,
        h: 0.5,
        fontSize: 18,
        color: PPT.faint,
        align: 'center',
        italic: true,
      });
      footer(slide, `MyTODO · ${range.name} · ${p.name}`);
      continue;
    }

    const shown = group.items.slice(0, 6);
    const rows = [
      [
        { text: '事项', options: { bold: true, color: PPT.muted, fontSize: 10, fill: { color: PPT.soft } } },
        { text: '本期情况', options: { bold: true, color: PPT.muted, fontSize: 10, fill: { color: PPT.soft } } },
      ],
      ...shown.map((item) => [
        { text: `${clip(item.task.title, 20)}${item.sub.total ? `（${item.sub.done}/${item.sub.total}）` : ''}`, options: { fontSize: 11, color: PPT.ink } },
        {
          text:
            item.kind === 'progress' && item.latest
              ? `${KIND_LABEL[item.kind]}　${clip(item.latest.body, 46)}`
              : KIND_LABEL[item.kind],
          options: { fontSize: 10.5, color: item.kind === 'done' ? '0F8A4D' : item.kind === 'new' ? 'B45309' : PPT.muted },
        },
      ]),
    ];
    slide.addTable(rows, {
      x: 0.55,
      y: 1.95,
      w: 8.9,
      colW: [3.1, 5.8],
      border: { type: 'solid', color: PPT.line, pt: 1 },
      rowH: 0.42,
      valign: 'middle',
      margin: 6,
    });

    if (group.items.length > shown.length) {
      slide.addText(`…另有 ${group.items.length - shown.length} 项未列出`, {
        x: 0.55,
        y: 1.95 + 0.42 * rows.length + 0.08,
        w: 8.9,
        h: 0.25,
        fontSize: 9,
        color: PPT.faint,
        italic: true,
      });
    }
    footer(slide, `MyTODO · ${range.name} · ${p.name}`);
  }

  /* 图片附件页 */
  const allImages = groups.flatMap((group) =>
    group.images.map((img) => ({ img, project: group.project.name }))
  );
  if (allImages.length) {
    const slide = pptx.addSlide();
    slide.background = { color: PPT.bg };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: PPT.w, h: 0.09, fill: { color: PPT.accent } });
    slide.addText(`图片附件（${allImages.length} 张）`, {
      x: 0.55,
      y: 0.35,
      w: 8.9,
      h: 0.5,
      fontSize: 22,
      bold: true,
      color: PPT.ink,
    });
    slide.addText('来自本期事项与进展记录', {
      x: 0.55,
      y: 0.92,
      w: 8.9,
      h: 0.28,
      fontSize: 11,
      color: PPT.muted,
    });

    const shown = allImages.slice(0, 6);
    shown.forEach(({ img }, index) => {
      const col = index % 3;
      const rowIndex = Math.floor(index / 3);
      try {
        slide.addImage({
          path: path.join(UPLOAD_DIR, img.path),
          x: 0.6 + col * 3.05,
          y: 1.3 + rowIndex * 2.05,
          w: 2.85,
          h: 1.75,
          sizing: { type: 'contain', w: 2.85, h: 1.75 },
        });
      } catch {
        /* 损坏文件跳过 */
      }
    });
    if (allImages.length > shown.length) {
      slide.addText(`…另有 ${allImages.length - shown.length} 张未展示`, {
        x: 0.6,
        y: PPT.h - 0.6,
        w: 8.8,
        h: 0.25,
        fontSize: 9,
        color: PPT.faint,
        italic: true,
      });
    }
    footer(slide, `MyTODO · ${range.name}`);
  }

  /* 风险页（仅当有需要关注项） */
  const risky = tasksNeedingAttention(groups);
  if (risky.length) {
    const slide = pptx.addSlide();
    slide.background = { color: PPT.bg };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: PPT.w, h: 0.09, fill: { color: 'DC2626' } });
    slide.addText('需要关注', { x: 0.55, y: 0.35, w: 8.9, h: 0.5, fontSize: 22, bold: true, color: PPT.ink });
    slide.addText('逾期或高优先级、且本期仍未完成的事项', {
      x: 0.55,
      y: 0.92,
      w: 8.9,
      h: 0.28,
      fontSize: 11,
      color: PPT.muted,
    });
    slide.addText(
      risky.map(({ task, project }) => ({
        text: `[${project.name}] ${clip(task.title, 34)}${task.due_date ? `　截止 ${task.due_date}` : ''}`,
        options: { fontSize: 12, color: PPT.ink, bullet: { code: '25AA' }, breakLine: true, paraSpaceAfter: 6 },
      })),
      { x: 0.62, y: 1.4, w: 8.8, h: 3.6, valign: 'top' }
    );
    footer(slide, `MyTODO · ${range.name}`);
  }

  return Buffer.from(await pptx.write({ outputType: 'nodebuffer' }));
}

/* ---------------- 出口 ---------------- */

const STYLES = {
  brief: {
    ext: 'md',
    mime: 'text/markdown; charset=utf-8',
    render: (report) => Buffer.from(renderMarkdown(report), 'utf8'),
  },
  ledger: {
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    render: (report) => renderLedger(report),
  },
  board: {
    ext: 'html',
    mime: 'text/html; charset=utf-8',
    render: (report) => Buffer.from(renderBoard(report), 'utf8'),
  },
  slides: {
    ext: 'pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    render: (report) => renderSlides(report),
  },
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
