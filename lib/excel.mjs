/**
 * 导出 Excel：项目总览 + 事项明细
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

const STATUS_COLOR = {
  todo: 'FF64748B',
  active: 'FF2563EB',
  paused: 'FFD97706',
  done: 'FF128A4E',
};
const PRIORITY_COLOR = { high: 'FFE11D48', medium: 'FFD97706', low: 'FF64748B' };

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
const STRIPE_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F8FC' } };
const THIN = { style: 'thin', color: { argb: 'FFE3E6F0' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const RED = { argb: 'FFDC2626' };
const GRAY = { argb: 'FF6B7280' };

const pad = (n) => String(n).padStart(2, '0');

function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function fmtShortDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function estimateRowHeight(text, columns) {
  let width = 0;
  for (const ch of String(text || '')) {
    width += /[\u2E80-\uFFEF]/.test(ch) ? 2 : 1;
  }
  const lines = Math.max(1, Math.ceil(width / columns));
  return Math.min(15 + lines * 15, 150);
}

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function styleHeader(sheet, columnCount) {
  const row = sheet.getRow(1);
  row.height = 26;
  for (let c = 1; c <= columnCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: false };
    cell.border = BORDER;
  }
}

function styleBody(sheet, firstRow, lastRow, columnCount) {
  for (let r = firstRow; r <= lastRow; r += 1) {
    const row = sheet.getRow(r);
    row.height = 21;
    for (let c = 1; c <= columnCount; c += 1) {
      const cell = row.getCell(c);
      cell.border = BORDER;
      cell.alignment = { vertical: 'middle', wrapText: false };
      if ((r - firstRow) % 2 === 1) cell.fill = STRIPE_FILL;
    }
  }
}

export async function buildWorkbook(state) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TODO 项目管理';
  wb.lastModifiedBy = 'TODO 项目管理';
  wb.created = new Date();
  wb.title = '待办清单导出';
  wb.description = '由 TODO 应用自动生成，包含项目总览与事项明细。';

  const today = todayLocal();

  /* ---------- Sheet 1：项目总览 ---------- */
  const overview = wb.addWorksheet('项目总览', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  overview.columns = [
    { header: '项目', key: 'name', width: 30 },
    { header: '状态', key: 'status', width: 10 },
    { header: '进度', key: 'progress', width: 9 },
    { header: '进度来源', key: 'progress_source', width: 10 },
    { header: '事项总数', key: 'total', width: 10 },
    { header: '已完成', key: 'done', width: 9 },
    { header: '未完成', key: 'remaining', width: 9 },
    { header: '截止日期', key: 'due_date', width: 13 },
    { header: '创建时间', key: 'created_at', width: 18 },
    { header: '描述', key: 'description', width: 46 },
    { header: '主题色', key: 'color', width: 11 },
  ];

  const projectRows = [];
  for (const project of state.projects) {
    const row = overview.addRow({
      name: project.name,
      status: STATUS_LABEL[project.status] || project.status,
      progress: project.progress / 100,
      progress_source: project.progress_source === 'manual' ? '手动' : '自动',
      total: project.total,
      done: project.done,
      remaining: project.remaining,
      due_date: project.due_date || '',
      created_at: fmtDateTime(project.created_at),
      description: project.description || '',
      color: project.color || '',
    });
    projectRows.push({ row, project });
  }

  const firstDataRow = 2;
  const lastDataRow = overview.rowCount;

  if (projectRows.length) {
    styleBody(overview, firstDataRow, lastDataRow, 11);

    for (const { row, project } of projectRows) {
      row.getCell(3).numFmt = '0%';
      row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
      for (const c of [4, 5, 6, 7, 11]) {
        row.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
      }
      row.getCell(2).font = { bold: true, color: { argb: STATUS_COLOR[project.status] || 'FF374151' } };
      row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(10).alignment = { vertical: 'middle', wrapText: true };
      if (project.progress_source === 'manual') {
        row.getCell(3).font = { bold: true, color: { argb: 'FF4F46E5' } };
        row.getCell(4).font = { bold: true, color: { argb: 'FF4F46E5' } };
      } else {
        row.getCell(4).font = { color: GRAY };
      }
      if (project.status === 'done') {
        row.getCell(1).font = { color: GRAY };
      }
      if (project.due_date && project.due_date < today && project.status !== 'done') {
        row.getCell(8).font = { bold: true, color: RED };
      }
    }

    // 合计行（整表汇总一次）
    const summary = overview.addRow([]);
    summary.getCell(1).value = '合计';
    summary.getCell(3).value = { formula: `AVERAGE(C${firstDataRow}:C${lastDataRow})` };
    summary.getCell(3).numFmt = '0%';
    summary.getCell(5).value = { formula: `SUM(E${firstDataRow}:E${lastDataRow})` };
    summary.getCell(6).value = { formula: `SUM(F${firstDataRow}:F${lastDataRow})` };
    summary.getCell(7).value = { formula: `SUM(G${firstDataRow}:G${lastDataRow})` };
    for (let c = 1; c <= 11; c += 1) {
      const cell = summary.getCell(c);
      cell.font = { bold: true, color: { argb: 'FF1F2937' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF0FF' } };
      cell.border = { ...BORDER, top: { style: 'medium', color: { argb: 'FF4F46E5' } } };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
    }
    summary.height = 22;

    overview.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: lastDataRow, column: 11 },
    };
  } else {
    overview.addRow({ name: '暂无项目', status: '', progress: 0, total: 0, done: 0, remaining: 0 });
    styleBody(overview, 2, 2, 11);
  }

  styleHeader(overview, 11);

  /* ---------- Sheet 2：事项明细 ---------- */
  const detail = wb.addWorksheet('事项明细', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  detail.columns = [
    { header: '项目', key: 'project', width: 24 },
    { header: '父事项', key: 'parent', width: 24 },
    { header: '事项', key: 'title', width: 38 },
    { header: '状态', key: 'done', width: 9 },
    { header: '优先级', key: 'priority', width: 9 },
    { header: '标签', key: 'icon', width: 9 },
    { header: '颜色', key: 'color', width: 11 },
    { header: '截止日期', key: 'due_date', width: 13 },
    { header: '备注', key: 'note', width: 30 },
    { header: '最新进展', key: 'latest_comment', width: 48 },
    { header: '进展条数', key: 'comment_count', width: 10 },
    { header: '创建时间', key: 'created_at', width: 18 },
    { header: '完成时间', key: 'completed_at', width: 18 },
  ];

  const projectOrder = new Map(state.projects.map((p, index) => [p.id, index]));
  const projectName = new Map(state.projects.map((p) => [p.id, p.name]));
  const tasks = [...state.tasks].sort(
    (a, b) =>
      (projectOrder.get(a.project_id) ?? 0) - (projectOrder.get(b.project_id) ?? 0) ||
      a.sort_order - b.sort_order ||
      a.id - b.id
  );
  const titleById = new Map(tasks.map((task) => [task.id, task.title]));

  // 事项 → 最新进展 / 条数
  const commentIndex = new Map();
  for (const comment of state.comments || []) {
    const entry = commentIndex.get(comment.task_id) || { count: 0, latest: null };
    entry.count += 1;
    if (!entry.latest || comment.id > entry.latest.id) entry.latest = comment;
    commentIndex.set(comment.task_id, entry);
  }

  const taskRows = [];
  for (const task of tasks) {
    const comments = commentIndex.get(task.id);
    const row = detail.addRow({
      project: projectName.get(task.project_id) || '（已删除项目）',
      parent: task.parent_id ? titleById.get(task.parent_id) || '' : '',
      title: task.title,
      done: task.done ? '已完成' : '未完成',
      priority: PRIORITY_LABEL[task.priority] || task.priority,
      icon: (task.icon && ICON_LABEL[task.icon]) || '',
      color: task.color || '',
      due_date: task.due_date || '',
      note: task.note || '',
      latest_comment: comments ? `${fmtShortDateTime(comments.latest.created_at)}  ${comments.latest.body}` : '',
      comment_count: comments ? comments.count : 0,
      created_at: fmtDateTime(task.created_at),
      completed_at: fmtDateTime(task.completed_at),
    });
    taskRows.push({ row, task, hasComments: Boolean(comments) });
  }

  if (taskRows.length) {
    styleBody(detail, 2, detail.rowCount, 13);
    for (const { row, task, hasComments } of taskRows) {
      row.getCell(4).font = { bold: true, color: { argb: task.done ? 'FF128A4E' : 'FF64748B' } };
      row.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(5).font = { bold: true, color: { argb: PRIORITY_COLOR[task.priority] || 'FF374151' } };
      row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(11).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(9).alignment = { vertical: 'middle', wrapText: true };
      row.getCell(10).alignment = { vertical: 'middle', wrapText: true };
      if (hasComments) row.height = 34;
      if (task.done) {
        row.getCell(3).font = { color: GRAY, strike: true };
        row.getCell(1).font = { color: GRAY };
      }
      if (task.parent_id) {
        row.getCell(2).font = { color: GRAY };
        row.getCell(3).font = { ...(row.getCell(3).font || {}), italic: true };
      }
      if (!task.done && task.due_date && task.due_date < today) {
        row.getCell(8).font = { bold: true, color: RED };
      }
    }
    detail.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: detail.rowCount, column: 13 },
    };
  } else {
    detail.addRow({ project: '暂无事项' });
    styleBody(detail, 2, 2, 13);
  }

  styleHeader(detail, 13);

  /* ---------- Sheet 3：进展明细（全部进展，一条一行，不截断） ---------- */
  const commentsSheet = wb.addWorksheet('进展明细', {
    views: [{ state: 'frozen', ySplit: 1 }],
    properties: { defaultRowHeight: 21 },
  });

  commentsSheet.columns = [
    { header: '项目', key: 'project', width: 24 },
    { header: '事项', key: 'title', width: 34 },
    { header: '序号', key: 'seq', width: 9 },
    { header: '记录时间', key: 'created_at', width: 18 },
    { header: '进展内容', key: 'body', width: 74 },
  ];

  const commentsByTask = new Map();
  for (const comment of state.comments || []) {
    const list = commentsByTask.get(comment.task_id) || [];
    list.push(comment);
    commentsByTask.set(comment.task_id, list);
  }

  const commentRows = [];
  for (const task of tasks) {
    const list = (commentsByTask.get(task.id) || []).sort((a, b) => a.id - b.id);
    list.forEach((comment, index) => {
      const row = commentsSheet.addRow({
        project: projectName.get(task.project_id) || '（已删除项目）',
        title: task.parent_id ? `${titleById.get(task.parent_id) || '子事项'} / ${task.title}` : task.title,
        seq: `第 ${index + 1} 条`,
        created_at: fmtDateTime(comment.created_at),
        body: comment.body,
      });
      commentRows.push({ row, comment });
    });
  }

  if (commentRows.length) {
    styleBody(commentsSheet, 2, commentsSheet.rowCount, 5);
    for (const { row, comment } of commentRows) {
      row.getCell(3).alignment = { vertical: 'top', horizontal: 'center' };
      row.getCell(4).alignment = { vertical: 'top' };
      row.getCell(5).alignment = { vertical: 'top', wrapText: true };
      row.height = estimateRowHeight(comment.body, 68);
    }
    commentsSheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: commentsSheet.rowCount, column: 5 },
    };
  } else {
    commentsSheet.addRow({ project: '暂无进展记录' });
    styleBody(commentsSheet, 2, 2, 5);
  }

  styleHeader(commentsSheet, 5);

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
