/**
 * 数据层：Node 内置 node:sqlite（无需编译原生模块）
 * 表结构：projects（项目）  1 —— N  tasks（事项）
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB_FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'todo.db');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'active',
  due_date    TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  done         INTEGER NOT NULL DEFAULT 0,
  priority     TEXT    NOT NULL DEFAULT 'medium',
  due_date     TEXT,
  note         TEXT    NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);

CREATE TABLE IF NOT EXISTS task_comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  body       TEXT    NOT NULL,
  created_at TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_task ON task_comments(task_id, id);

CREATE TABLE IF NOT EXISTS attachments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  task_id    INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  comment_id INTEGER REFERENCES task_comments(id) ON DELETE CASCADE,
  path       TEXT    NOT NULL,
  mime       TEXT    NOT NULL,
  bytes      INTEGER NOT NULL,
  width      INTEGER,
  height     INTEGER,
  pending    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attachments_task ON attachments(task_id, comment_id);
CREATE INDEX IF NOT EXISTS idx_attachments_project ON attachments(project_id);
`);

/* ---------------- 轻量迁移：老库自动补齐新字段 ---------------- */
function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((item) => item.name);
  if (!columns.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('projects', 'progress_manual', 'INTEGER');
ensureColumn('projects', 'color', 'TEXT');
ensureColumn('tasks', 'color', 'TEXT');
ensureColumn('tasks', 'icon', 'TEXT');
ensureColumn('tasks', 'parent_id', 'INTEGER');
ensureColumn('tasks', 'top_rank', 'INTEGER');

export const PROJECT_STATUSES = ['todo', 'active', 'paused', 'done'];
export const PRIORITIES = ['high', 'medium', 'low'];

/** 事项标签（图形）标识，与前端 ICONS 一一对应 */
export const TASK_ICONS = [
  'flag',
  'check',
  'cross',
  'star',
  'question',
  'alert',
  'clock',
  'calendar',
  'bookmark',
  'bulb',
  'flame',
  'bolt',
  'target',
  'doc',
  'heart',
  'list',
];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const nowISO = () => new Date().toISOString();
const plain = (row) => (row ? { ...row } : null);

/* ---------------- 校验器 ---------------- */

function requireText(value, label, max) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, `${label}不能为空`);
  }
  const text = value.trim();
  if (text.length > max) throw new HttpError(400, `${label}不能超过 ${max} 个字符`);
  return text;
}

function optionalText(value, max) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new HttpError(400, '文本字段格式不正确');
  const text = value.trim();
  if (text.length > max) throw new HttpError(400, `文本不能超过 ${max} 个字符`);
  return text;
}

function normalizeDate(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, '日期需为 YYYY-MM-DD 格式');
  }
  return value;
}

function normalizeStatus(value) {
  if (!PROJECT_STATUSES.includes(value)) throw new HttpError(400, '无效的项目状态');
  return value;
}

function normalizePriority(value) {
  if (!PRIORITIES.includes(value)) throw new HttpError(400, '无效的优先级');
  return value;
}

/** 手动进度：null/空 → 交回自动计算；否则必须是 0–100 的整数 */
function normalizeManualProgress(value) {
  if (value === null || value === '' || value === undefined) return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new HttpError(400, '手动进度需为 0–100 之间的数值');
  }
  return Math.round(num);
}

/** 颜色：null/空 → 使用默认色；否则必须是 #RRGGBB */
function normalizeColor(value) {
  if (value === null || value === '' || value === undefined) return null;
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw new HttpError(400, '颜色需为 #RRGGBB 格式');
  }
  return value.toUpperCase();
}

/** 标签图标：必须在白名单内 */
function normalizeIcon(value) {
  if (value === null || value === '' || value === undefined) return null;
  if (!TASK_ICONS.includes(value)) throw new HttpError(400, '无效的标签图标');
  return value;
}

/** TOP3 名次：1–3，或 null 表示取消 */
function normalizeTopRank(value) {
  if (value === null || value === '' || value === undefined) return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 3) {
    throw new HttpError(400, 'TOP3 名次需为 1–3');
  }
  return num;
}

/* ---------------- 项目 ---------------- */

export function listProjects() {
  return db.prepare('SELECT * FROM projects ORDER BY sort_order, id').all().map(plain);
}

export function listTasks() {
  return db.prepare('SELECT * FROM tasks ORDER BY sort_order, id').all().map(plain);
}

export function getProject(id) {
  return plain(db.prepare('SELECT * FROM projects WHERE id = ?').get(id));
}

function requireProject(id) {
  const project = getProject(id);
  if (!project) throw new HttpError(404, '项目不存在');
  return project;
}

export function createProject(input = {}) {
  const name = requireText(input.name, '项目名称', 80);
  const description = optionalText(input.description, 500);
  const status = input.status ? normalizeStatus(input.status) : 'active';
  const dueDate = normalizeDate(input.due_date);
  const color = normalizeColor(input.color);
  const now = nowISO();

  const info = db
    .prepare(
      `INSERT INTO projects (name, description, status, due_date, color, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM projects), ?, ?)`
    )
    .run(name, description, status, dueDate, color, now, now);

  return getProject(Number(info.lastInsertRowid));
}

const PROJECT_FIELDS = {
  name: (v) => requireText(v, '项目名称', 80),
  description: (v) => optionalText(v, 500),
  status: normalizeStatus,
  due_date: normalizeDate,
  progress_manual: normalizeManualProgress,
  color: normalizeColor,
};

export function updateProject(id, input = {}) {
  requireProject(id);
  const keys = Object.keys(PROJECT_FIELDS).filter((k) => k in input);
  if (!keys.length) throw new HttpError(400, '没有需要更新的字段');

  const sql = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => PROJECT_FIELDS[k](input[k]));
  db.prepare(`UPDATE projects SET ${sql}, updated_at = ? WHERE id = ?`).run(...values, nowISO(), id);

  return getProject(id);
}

export function deleteProject(id) {
  requireProject(id);
  db.prepare('DELETE FROM tasks WHERE project_id = ?').run(id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
}

/** 一键把项目内所有未完成事项标记完成，并把项目状态置为“已完成” */
export function completeProject(id) {
  requireProject(id);
  const now = nowISO();
  db.prepare(
    'UPDATE tasks SET done = 1, completed_at = COALESCE(completed_at, ?) WHERE project_id = ? AND done = 0'
  ).run(now, id);
  // 全部完成后，项目内的 TOP3 也一并清空
  db.prepare('UPDATE tasks SET top_rank = NULL WHERE project_id = ? AND top_rank IS NOT NULL').run(id);
  db.prepare("UPDATE projects SET status = 'done', updated_at = ? WHERE id = ?").run(now, id);
  return getProject(id);
}

export function reopenProject(id) {
  requireProject(id);
  db.prepare("UPDATE projects SET status = 'active', updated_at = ? WHERE id = ?").run(nowISO(), id);
  return getProject(id);
}

/* ---------------- 事项 ---------------- */

export function getTask(id) {
  return plain(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
}

function requireTask(id) {
  const task = getTask(id);
  if (!task) throw new HttpError(404, '事项不存在');
  return task;
}

export function createTask(projectId, input = {}) {
  requireProject(projectId);
  const title = requireText(input.title, '事项内容', 200);
  const priority = input.priority ? normalizePriority(input.priority) : 'medium';
  const dueDate = normalizeDate(input.due_date);
  const note = optionalText(input.note, 1000);
  const color = normalizeColor(input.color);
  const icon = normalizeIcon(input.icon);

  // 子事项：只允许两级，且必须与父事项同项目
  let parentId = null;
  if (input.parent_id != null && input.parent_id !== '') {
    const candidate = Number(input.parent_id);
    if (!Number.isInteger(candidate)) throw new HttpError(400, '父事项 id 无效');
    const parent = getTask(candidate);
    if (!parent) throw new HttpError(400, '父事项不存在');
    if (parent.parent_id) throw new HttpError(400, '子事项下不能再建子事项');
    if (parent.project_id !== projectId) throw new HttpError(400, '子事项必须与父事项同属一个项目');
    parentId = candidate;
  }

  const now = nowISO();
  const info = db
    .prepare(
      `INSERT INTO tasks (project_id, parent_id, title, done, priority, due_date, note, color, icon, sort_order, created_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM tasks WHERE project_id = ?), ?)`
    )
    .run(projectId, parentId, title, priority, dueDate, note, color, icon, projectId, now);

  return getTask(Number(info.lastInsertRowid));
}

const TASK_FIELDS = {
  title: (v) => requireText(v, '事项内容', 200),
  priority: normalizePriority,
  due_date: normalizeDate,
  note: (v) => optionalText(v, 1000),
  color: normalizeColor,
  icon: normalizeIcon,
};

export function updateTask(id, input = {}) {
  const task = requireTask(id);
  const keys = Object.keys(TASK_FIELDS).filter((k) => k in input);
  const wantsDone = 'done' in input;
  const wantsMove = 'project_id' in input;
  const wantsTop = 'top_rank' in input;
  if (!keys.length && !wantsDone && !wantsMove && !wantsTop) {
    throw new HttpError(400, '没有需要更新的字段');
  }

  const sets = keys.map((k) => `${k} = ?`);
  const values = keys.map((k) => TASK_FIELDS[k](input[k]));

  if (wantsTop) {
    if (task.parent_id) throw new HttpError(400, '子事项不能标记为 TOP3');
    const rank = normalizeTopRank(input.top_rank);
    if (rank === null) {
      sets.push('top_rank = NULL');
    } else {
      if (task.done) throw new HttpError(400, '已完成的事项不能标记为 TOP3');
      // 同名次顶替：保证 1–3 各最多一个
      db.prepare('UPDATE tasks SET top_rank = NULL WHERE top_rank = ? AND id != ?').run(rank, id);
      sets.push('top_rank = ?');
      values.push(rank);
    }
  }

  if (wantsDone) {
    const done = Boolean(input.done);
    sets.push('done = ?', 'completed_at = ?');
    values.push(done ? 1 : 0, done ? nowISO() : null);
    // 完成即自动移出 TOP3
    if (done) sets.push('top_rank = NULL');
  }

  if (wantsMove) {
    const targetId = Number(input.project_id);
    requireProject(targetId);
    sets.push('project_id = ?', 'sort_order = (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM tasks WHERE project_id = ?)');
    values.push(targetId, targetId);
  }

  db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
  return getTask(id);
}

export function deleteTask(id) {
  requireTask(id);
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
}

export function clearCompletedTasks(projectId) {
  requireProject(projectId);
  const info = db.prepare('DELETE FROM tasks WHERE project_id = ? AND done = 1').run(projectId);
  return Number(info.changes);
}

/* ---------------- 进展记录（挂在事项上，可多次追加） ---------------- */

export function listComments() {
  return db
    .prepare('SELECT id, task_id, body, created_at FROM task_comments ORDER BY task_id, id DESC')
    .all()
    .map(plain);
}

export function addComment(taskId, input = {}) {
  requireTask(taskId);
  const body = optionalText(input.body, 1000);
  const info = db
    .prepare('INSERT INTO task_comments (task_id, body, created_at) VALUES (?, ?, ?)')
    .run(taskId, body, nowISO());
  return plain(db.prepare('SELECT * FROM task_comments WHERE id = ?').get(Number(info.lastInsertRowid)));
}

export function deleteComment(id) {
  const row = db.prepare('SELECT id FROM task_comments WHERE id = ?').get(id);
  if (!row) throw new HttpError(404, '进展记录不存在');
  db.prepare('DELETE FROM task_comments WHERE id = ?').run(id);
}

/* ---------------- 聚合 ---------------- */

export function getState() {
  const projects = listProjects();
  const tasks = listTasks();

  const stats = new Map();
  for (const task of tasks) {
    // 项目进度只统计顶层事项，子事项进度体现在父事项上
    if (task.parent_id) continue;
    const item = stats.get(task.project_id) || { total: 0, done: 0 };
    item.total += 1;
    if (task.done) item.done += 1;
    stats.set(task.project_id, item);
  }

  const projectsWithStats = projects.map((project) => {
    const { total = 0, done = 0 } = stats.get(project.id) || {};
    // 自动进度：项目状态为已完成时视为 100%，否则按事项完成比例
    const autoProgress =
      project.status === 'done' ? 100 : total ? Math.round((done / total) * 100) : 0;
    const manual = Number.isInteger(project.progress_manual) ? project.progress_manual : null;
    return {
      ...project,
      progress_manual: manual,
      auto_progress: autoProgress,
      progress: manual === null ? autoProgress : manual,
      progress_source: manual === null ? 'auto' : 'manual',
      total,
      done,
      remaining: total - done,
    };
  });

  return {
    projects: projectsWithStats,
    tasks,
    comments: listComments(),
    attachments: listAttachments(),
    generatedAt: nowISO(),
  };
}

/* ---------------- 初始化示例数据 ---------------- */

function daysFromNow(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function seedIfEmpty() {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM projects').get();
  if (count > 0) return false;

  const website = createProject({
    name: '官网改版',
    description: '品牌官网 2.0 上线：首页、产品页与文档中心。',
    status: 'active',
    due_date: daysFromNow(21),
  });
  createTask(website.id, { title: '确认首页视觉稿', priority: 'high', due_date: daysFromNow(-2), note: '已和设计确认第一版' });
  createTask(website.id, { title: '搭建组件库与设计令牌', priority: 'high', due_date: daysFromNow(5) });
  createTask(website.id, { title: '产品页响应式适配', priority: 'medium', due_date: daysFromNow(12) });
  createTask(website.id, { title: '准备上线检查清单', priority: 'low', due_date: daysFromNow(18) });
  // 第一条标记为已完成，方便看出进度条效果
  const first = db.prepare('SELECT id FROM tasks WHERE project_id = ? ORDER BY id LIMIT 1').get(website.id);
  updateTask(first.id, { done: true });

  const study = createProject({
    name: '英语学习计划',
    description: '每天 30 分钟，坚持三个月。',
    status: 'paused',
    due_date: daysFromNow(60),
  });
  createTask(study.id, { title: '每天 30 分钟精听', priority: 'medium', due_date: daysFromNow(1) });
  createTask(study.id, { title: '整理 500 个高频词', priority: 'medium', due_date: daysFromNow(30) });
  createTask(study.id, { title: '周末口语陪练', priority: 'low' });

  const weekly = createProject({
    name: '团队周会待办',
    description: '本周会议结论与跟进项。',
    status: 'active',
  });
  createTask(weekly.id, { title: '同步排期给测试同学', priority: 'high' });
  createTask(weekly.id, { title: '更新接口文档', priority: 'medium' });
  for (const t of listTasks().filter((x) => x.project_id === weekly.id)) {
    updateTask(t.id, { done: true });
  }

  return true;
}

/* ---------------- 附件 ---------------- */

export function createAttachment({ path, mime, bytes, width, height, projectId, taskId, commentId }) {
  const now = nowISO();
  const info = db
    .prepare(
      `INSERT INTO attachments (project_id, task_id, comment_id, path, mime, bytes, width, height, pending, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(projectId ?? null, taskId ?? null, commentId ?? null, path, mime, bytes, width ?? null, height ?? null, now);
  return plain(db.prepare('SELECT * FROM attachments WHERE id = ?').get(Number(info.lastInsertRowid)));
}

/** 已绑定（非暂存）的附件，供前端与报告使用 */
export function listAttachments() {
  return db
    .prepare('SELECT * FROM attachments WHERE pending = 0 ORDER BY id')
    .all()
    .map((row) => {
      const item = plain(row);
      delete item.pending;
      return item;
    });
}

export function getAttachment(id) {
  return plain(db.prepare('SELECT * FROM attachments WHERE id = ?').get(id));
}

/** 把暂存附件绑定到评论（同时校验归属任务） */
export function bindAttachmentsToComment(ids, taskId, commentId) {
  const list = (ids || []).map(Number).filter((n) => Number.isInteger(n));
  const update = db.prepare(
    'UPDATE attachments SET comment_id = ?, task_id = ?, pending = 0, project_id = NULL WHERE id = ? AND task_id = ? AND pending = 1'
  );
  let bound = 0;
  for (const id of list) bound += Number(update.run(commentId, taskId, id, taskId).changes);
  return bound;
}

/** 把暂存附件绑定到事项（新建事项或备注编辑） */
export function bindAttachmentsToTask(ids, taskId, projectId) {
  const list = (ids || []).map(Number).filter((n) => Number.isInteger(n));
  const update = db.prepare(
    `UPDATE attachments
        SET task_id = ?, project_id = ?, pending = 0
      WHERE id = ? AND pending = 1
        AND (project_id = ? OR task_id = ? OR (project_id IS NULL AND task_id IS NULL))`
  );
  let bound = 0;
  for (const id of list) bound += Number(update.run(taskId, projectId, id, projectId, taskId).changes);
  return bound;
}

/** 把暂存附件绑定到项目（项目描述） */
export function bindAttachmentsToProject(ids, projectId) {
  const list = (ids || []).map(Number).filter((n) => Number.isInteger(n));
  const update = db.prepare(
    `UPDATE attachments
        SET project_id = ?, pending = 0
      WHERE id = ? AND pending = 1
        AND (project_id = ? OR (project_id IS NULL AND task_id IS NULL))`
  );
  let bound = 0;
  for (const id of list) bound += Number(update.run(projectId, id, projectId).changes);
  return bound;
}

export function deleteAttachmentRow(id) {
  const row = getAttachment(id);
  if (!row) throw new HttpError(404, '附件不存在');
  db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
  return row;
}

/** 清理超时未绑定的暂存附件，返回其文件路径 */
export function purgeStaleAttachments(hours = 24) {
  const cutoff = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const rows = db.prepare('SELECT * FROM attachments WHERE pending = 1 AND created_at < ?').all();
  if (rows.length) {
    db.prepare('DELETE FROM attachments WHERE pending = 1 AND created_at < ?').run(cutoff);
  }
  return rows.map((row) => row.path);
}

/** 所有已入库的文件路径（用于启动时清理孤儿文件） */
export function listAttachmentPaths() {
  return db.prepare('SELECT path FROM attachments').all().map((row) => row.path);
}

export function closeDb() {
  try {
    db.close();
  } catch {
    /* ignore */
  }
}

export { DB_FILE };
