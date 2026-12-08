/* =========================================================
   待办清单 · 前端逻辑
   两级结构：项目（projects）→ 事项（tasks）
   所有写操作立即落库，前端只负责渲染与反馈。
   ========================================================= */

const STATUS_META = {
  todo: { label: '未开始', className: 'is-todo' },
  active: { label: '进行中', className: 'is-active' },
  paused: { label: '已搁置', className: 'is-paused' },
  done: { label: '已完成', className: 'is-done' },
};

const PRIORITY_META = {
  high: { label: '高', className: 'p-high' },
  medium: { label: '中', className: 'p-medium' },
  low: { label: '低', className: 'p-low' },
};

/** 项目主题色 / 事项颜色：16 色 */
const COLORS = [
  { hex: '#64748B', name: '石板灰' },
  { hex: '#DC2626', name: '红色' },
  { hex: '#EA580C', name: '橙色' },
  { hex: '#D97706', name: '琥珀' },
  { hex: '#CA8A04', name: '金黄' },
  { hex: '#65A30D', name: '青柠' },
  { hex: '#059669', name: '绿色' },
  { hex: '#0D9488', name: '青色' },
  { hex: '#0891B2', name: '湖蓝' },
  { hex: '#0284C7', name: '天蓝' },
  { hex: '#2563EB', name: '蓝色' },
  { hex: '#4F46E5', name: '靛蓝' },
  { hex: '#7C3AED', name: '紫色' },
  { hex: '#C026D3', name: '洋红' },
  { hex: '#DB2777', name: '粉色' },
  { hex: '#92400E', name: '棕色' },
];

/** 事项标签：16 个内置图形（与服务端 TASK_ICONS 保持一致） */
const TAG_ICONS = {
  flag: {
    label: '旗子',
    color: '#DC2626',
    path: '<path d="M6 21V3.5"/><path d="M6 4.6h11l-2.4 3.9 2.4 3.9H6"/>',
  },
  check: { label: '对勾', color: '#059669', path: '<path d="M4.5 12.5l4.5 4.5L19.5 7"/>' },
  cross: { label: '叉号', color: '#64748B', path: '<path d="M6 6l12 12M18 6L6 18"/>' },
  star: {
    label: '星标',
    color: '#D97706',
    path: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.6 9.7l5.8-.8z"/>',
  },
  question: {
    label: '疑问',
    color: '#7C3AED',
    path: '<circle cx="12" cy="12" r="8.4"/><path d="M9.7 9.6a2.4 2.4 0 114.5 1c-.3.6-.9 1-1.5 1.4-.5.3-.7.8-.7 1.4v.3"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>',
  },
  alert: {
    label: '注意',
    color: '#EA580C',
    path: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.6v5.6"/><circle cx="12" cy="16.7" r=".9" fill="currentColor" stroke="none"/>',
  },
  clock: { label: '时钟', color: '#0284C7', path: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.6V12l3.2 2"/>' },
  calendar: {
    label: '日历',
    color: '#0D9488',
    path: '<rect x="4.2" y="5.6" width="15.6" height="14.2" rx="2"/><path d="M4.2 10.2h15.6M8.4 3.6v3.4M15.6 3.6v3.4"/>',
  },
  bookmark: { label: '书签', color: '#4F46E5', path: '<path d="M7 4.2h10v16l-5-3.8-5 3.8z"/>' },
  bulb: {
    label: '灵感',
    color: '#CA8A04',
    path: '<path d="M12 3.6a5.4 5.4 0 00-3.3 9.7c.5.4.8 1 .8 1.6v1h5v-1c0-.6.3-1.2.8-1.6A5.4 5.4 0 0012 3.6z"/><path d="M9.8 17.6h4.4M10.4 20.2h3.2"/>',
  },
  flame: {
    label: '紧急',
    color: '#F97316',
    path: '<path d="M12 3.4c2.9 3.9 5.4 5.9 5.4 9.4a5.4 5.4 0 11-10.8 0c0-1.9.8-3.2 2-4.5.4 1.3 1 2.1 1.9 2.6.6-2.4.5-4.4 1.5-7.5z"/>',
  },
  bolt: { label: '闪电', color: '#EAB308', path: '<path d="M13.2 3L6.4 13.4h4.3L9.9 21l7-10.9h-4.3z"/>' },
  target: {
    label: '目标',
    color: '#DB2777',
    path: '<circle cx="12" cy="12" r="7.4"/><circle cx="12" cy="12" r="2.6"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"/>',
  },
  doc: {
    label: '文档',
    color: '#2563EB',
    path: '<path d="M6.4 3.6h7l4.2 4.2v12.6H6.4z"/><path d="M13.2 3.8v4.4h4.4M9 12h6M9 15.4h6"/>',
  },
  heart: {
    label: '关注',
    color: '#E11D48',
    path: '<path d="M12 20.2s-7.2-4.4-7.2-9.1a3.9 3.9 0 017-2.3 3.9 3.9 0 017 2.3c0 4.7-6.8 9.1-6.8 9.1z"/>',
  },
  list: { label: '清单', color: '#92400E', path: '<path d="M4.5 7h15M4.5 12h15M4.5 17h10"/>' },
};

const DEFAULT_PROJECT_COLOR = '#4F46E5';

function tagSvg(key, size = 14) {
  const meta = TAG_ICONS[key];
  if (!meta) return null;
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${meta.path}</svg>`;
  return tpl.content.firstElementChild;
}

/** 事项标签的显示色：显式颜色优先，否则用图标内置色 */
function taskTagColor(task) {
  if (task.color) return task.color;
  return task.icon && TAG_ICONS[task.icon] ? TAG_ICONS[task.icon].color : null;
}

function projectThemeColor(project) {
  return (project && project.color) || DEFAULT_PROJECT_COLOR;
}

const ICON = {
  edit: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L18 10a2.83 2.83 0 0 0-4-4L4 16v4Z"/><path d="M13.5 6.5 17.5 10.5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l.9 13h9.2l.9-13"/></svg>',
  star: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"><path d="M12 3.4l2.7 5.5 6 .9-4.35 4.24 1.03 6L12 17.2l-5.38 2.84 1.03-6L3.3 9.8l6-.9z"/></svg>',
  inbox: '<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16v9l-3.5 4h-9L4 15V6Z"/><path d="M4 13h4l1.2 2h5.6L16 13h4"/></svg>',
  folder: '<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.5h8A1.5 1.5 0 0 1 20.5 10v7A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17V7.5Z"/></svg>',
  alert: '<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 8v5"/><circle cx="12" cy="16.6" r="0.9" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="8.2"/></svg>',
};

const FILTERS = [
  ['all', '全部'],
  ['active', '进行中'],
  ['done', '已完成'],
];

const state = {
  projects: [],
  tasks: [],
  comments: [],
  attachments: [],
  selectedId: readNumber(storageGet('todo.selectedProject')),
  filter: 'all',
  query: '',
  connection: 'loading', // loading | ok | error
  shellFor: null,
  expanded: new Set(),
};

const el = {
  dateLine: document.getElementById('date-line'),
  search: document.getElementById('search'),
  exportBtn: document.getElementById('export-btn'),
  reportBtn: document.getElementById('report-btn'),
  newProjectBtn: document.getElementById('new-project-btn'),
  projectList: document.getElementById('project-list'),
  projectCount: document.getElementById('project-count'),
  sidebarEmpty: document.getElementById('sidebar-empty'),
  saveState: document.getElementById('save-state'),
  saveText: document.getElementById('save-text'),
  content: document.getElementById('content'),
  toast: document.getElementById('toast'),
  projectDialog: document.getElementById('project-dialog'),
  projectForm: document.getElementById('project-form'),
  projectDialogTitle: document.getElementById('project-dialog-title'),
  pName: document.getElementById('p-name'),
  pDesc: document.getElementById('p-desc'),
  pStatus: document.getElementById('p-status'),
  pDue: document.getElementById('p-due'),
  pSubmit: document.getElementById('p-submit'),
  pColors: document.getElementById('p-colors'),
  taskDialog: document.getElementById('task-dialog'),
  taskForm: document.getElementById('task-form'),
  tTitle: document.getElementById('t-title'),
  tPriority: document.getElementById('t-priority'),
  tDue: document.getElementById('t-due'),
  tNote: document.getElementById('t-note'),
  tIcons: document.getElementById('t-icons'),
  tColors: document.getElementById('t-colors'),
  tCommentList: document.getElementById('t-comment-list'),
  tCommentCount: document.getElementById('t-comment-count'),
  tCommentInput: document.getElementById('t-comment-input'),
  tCommentAdd: document.getElementById('t-comment-add'),
  tCommentHint: document.getElementById('t-comment-hint'),
  tSubBlock: document.getElementById('t-sub-block'),
  tSubList: document.getElementById('t-sub-list'),
  tSubCount: document.getElementById('t-sub-count'),
  tSubInput: document.getElementById('t-sub-input'),
  tSubAdd: document.getElementById('t-sub-add'),
  pAttach: document.getElementById('p-attach'),
  tAttach: document.getElementById('t-attach'),
  tCommentAttach: document.getElementById('t-comment-attach'),
  lightbox: document.getElementById('lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  progressDialog: document.getElementById('progress-dialog'),
  progressForm: document.getElementById('progress-form'),
  progressHint: document.getElementById('progress-hint'),
  progressRange: document.getElementById('progress-range'),
  progressNumber: document.getElementById('progress-number'),
  progressPresets: document.getElementById('progress-presets'),
  progressAuto: document.getElementById('progress-auto'),
  reportDialog: document.getElementById('report-dialog'),
  reportPeriod: document.getElementById('report-period'),
  reportScope: document.getElementById('report-scope'),
  reportStyles: document.getElementById('report-styles'),
};

/** 内容区内部元素引用（随项目切换重建） */
let ui = {};
let editingProjectId = null;
let editingTaskId = null;
let draftProjectColor = null;
let draftTaskIcon = null;
let draftTaskColor = null;

/* ---------------- 小工具 ---------------- */

function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 忽略隐私模式下的写入失败 */
  }
}

function readNumber(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const pad = (n) => String(n).padStart(2, '0');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dateFromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function daysDiff(iso) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((dateFromISO(iso) - today) / 86400000);
}

function dueLabel(iso) {
  const n = daysDiff(iso);
  if (n === 0) return '今天';
  if (n === 1) return '明天';
  if (n === -1) return '昨天';
  if (n < 0) return `逾期 ${-n} 天`;
  if (n < 7) return `${n} 天后`;
  const d = dateFromISO(iso);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

function dueClass(iso, done) {
  if (!iso || done) return '';
  const n = daysDiff(iso);
  if (n < 0) return 'is-overdue';
  if (n === 0) return 'is-today';
  return '';
}

function fmtTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 完整时间戳（含年份），用于进展记录 */
function fmtDateTime(iso) {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function clockNow() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 极简元素构造器 */
function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(2)) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

function svgIcon(name) {
  const tpl = document.createElement('template');
  tpl.innerHTML = ICON[name].trim();
  return tpl.content.firstElementChild;
}

function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* ---------------- 与后端通信 ---------------- */

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    throw new Error((data && data.error) || `请求失败（${res.status}）`);
  }
  return data;
}

function setBusy(busy) {
  el.saveState.classList.toggle('is-saving', busy);
  el.saveState.classList.remove('is-error');
  if (busy) el.saveText.textContent = '保存中…';
}

function markSaved() {
  el.saveState.classList.remove('is-saving', 'is-error');
  el.saveText.textContent = `已自动保存 · ${clockNow()}`;
}

function markFailed() {
  el.saveState.classList.remove('is-saving');
  el.saveState.classList.add('is-error');
  el.saveText.textContent = '保存失败，请重试';
}

let toastTimer = null;
function toast(message, type = 'ok') {
  el.toast.textContent = message;
  el.toast.className = `toast is-visible${type === 'error' ? ' is-error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.className = 'toast';
  }, 2800);
}

/* ---------------- 数据流 ---------------- */

async function refresh() {
  try {
    const data = await api('/api/state');
    state.projects = data.projects;
    state.tasks = data.tasks;
    state.comments = data.comments || [];
    state.attachments = data.attachments || [];
    state.connection = 'ok';

    if (!state.projects.some((p) => p.id === state.selectedId)) {
      state.selectedId = state.projects.length ? state.projects[0].id : null;
      state.shellFor = null;
    }
    storageSet('todo.selectedProject', String(state.selectedId ?? ''));

    render();
    markSaved();
    return true;
  } catch (err) {
    state.connection = 'error';
    markFailed();
    renderError(err);
    return false;
  }
}

async function mutate(action, successMessage) {
  setBusy(true);
  try {
    await action();
    const ok = await refresh();
    if (ok && successMessage) toast(successMessage);
  } catch (err) {
    toast(err.message || '操作失败', 'error');
    markFailed();
  } finally {
    el.saveState.classList.remove('is-saving');
  }
}

function currentProject() {
  return state.projects.find((p) => p.id === state.selectedId) || null;
}

function projectTasks(projectId) {
  return state.tasks.filter((t) => t.project_id === projectId);
}

/** 某事项的进展记录，最新的在前（后端已按 id 倒序返回） */
function taskComments(taskId) {
  return state.comments.filter((c) => c.task_id === taskId);
}

/* ---------------- 渲染 ---------------- */

function render() {
  renderDateLine();
  renderSidebar();
  renderContent();
}

function renderDateLine() {
  const fmt = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  const undone = state.tasks.filter((t) => !t.done).length;
  el.dateLine.textContent = `${fmt.format(new Date())} · ${state.projects.length} 个项目 · ${undone} 项待完成`;
}

function renderSidebar() {
  const q = state.query.trim().toLowerCase();
  const projects = !q
    ? state.projects
    : state.projects.filter((project) => {
        const haystack = `${project.name} ${project.description || ''}`.toLowerCase();
        if (haystack.includes(q)) return true;
        return projectTasks(project.id).some((t) =>
          `${t.title} ${t.note || ''}`.toLowerCase().includes(q)
        );
      });

  el.projectCount.textContent = String(state.projects.length);
  el.projectList.replaceChildren(...projects.map(projectItem));
  el.sidebarEmpty.hidden = projects.length > 0 || state.projects.length === 0;
}

function projectItem(project) {
  const meta = STATUS_META[project.status] || STATUS_META.active;
  const overdue = dueClass(project.due_date, project.status === 'done');

  const li = h(
    'li',
    {
      class: `project-item${project.id === state.selectedId ? ' is-selected' : ''}`,
      role: 'button',
      tabindex: '0',
      'aria-selected': String(project.id === state.selectedId),
      dataset: { id: project.id },
    },
    h(
      'div',
      { class: 'project-row' },
      h('span', { class: `status-dot ${meta.className}` }),
      h('span', { class: 'project-name', text: project.name }),
      h('span', { class: 'project-frac', text: `${project.done}/${project.total}` })
    ),
    h('div', { class: 'mini-progress' }, h('i', { style: `width:${project.progress}%` })),
    h(
      'div',
      { class: 'project-sub' },
      h('span', { class: 'project-status', text: meta.label }),
      project.due_date
        ? h('span', {
            class: `project-due ${overdue}`,
            text: dueClass(project.due_date, project.status === 'done') ? dueLabel(project.due_date) : '',
          })
        : h('span')
    )
  );

  li.style.setProperty('--project-color', projectThemeColor(project));

  li.addEventListener('click', () => selectProject(project.id));  li.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectProject(project.id);
    }
  });
  return li;
}

/* ---------------- TOP3 重点 ---------------- */

async function toggleTop(task) {
  if (task.top_rank) {
    await mutate(
      () => api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { top_rank: null } }),
      '已取消 TOP3'
    );
    return;
  }

  const used = new Set(state.tasks.filter((t) => t.top_rank).map((t) => t.top_rank));
  const free = [1, 2, 3].find((rank) => !used.has(rank));
  if (!free) {
    toast('TOP3 已满，先取消一个再标记', 'error');
    return;
  }

  await mutate(
    () => api(`/api/tasks/${task.id}`, { method: 'PATCH', body: { top_rank: free } }),
    `已标记为 TOP${free}`
  );
}

function selectProject(id) {  if (state.selectedId === id) return;
  state.selectedId = id;
  state.shellFor = null;
  storageSet('todo.selectedProject', String(id));
  render();
}

function renderContent() {
  if (state.connection === 'error') return;

  if (!state.projects.length) {
    renderNoProjects();
    return;
  }

  const project = currentProject();
  if (!project) {
    renderNoSelection();
    return;
  }

  if (state.shellFor !== project.id) buildShell(project);
  updateHeader(project);
  updateTasks(project);
}

function renderNoProjects() {
  state.shellFor = null;
  el.content.replaceChildren(
    h(
      'div',
      { class: 'state' },
      h('div', { class: 'state-icon' }, svgIcon('folder')),
      h('h2', { text: '还没有项目' }),
      h('p', { text: '先创建一个项目，再往里添加具体事项。项目与事项构成两级结构，进度会自动汇总。' }),
      h('button', {
        class: 'btn btn-primary',
        type: 'button',
        text: '新建项目',
        onClick: () => openProjectDialog(null),
      })
    )
  );
}

function renderNoSelection() {
  state.shellFor = null;
  el.content.replaceChildren(
    h(
      'div',
      { class: 'state' },
      h('div', { class: 'state-icon' }, svgIcon('folder')),
      h('h2', { text: '选择一个项目' }),
      h('p', { text: '从左侧项目列表里选一个项目，查看它的事项。' })
    )
  );
}

function renderError(err) {
  state.shellFor = null;
  el.content.replaceChildren(
    h(
      'div',
      { class: 'state' },
      h('div', { class: 'state-icon' }, svgIcon('alert')),
      h('h2', { text: '无法连接到服务' }),
      h('p', { text: `${err.message || '请求失败'}。请确认后端已启动（npm start）。` }),
      h('button', { class: 'btn btn-primary', type: 'button', text: '重试', onClick: () => refresh() })
    )
  );
}

/* ---------------- 内容区骨架（项目切换时重建） ---------------- */

function buildShell(project) {
  ui = {};

  /* --- 项目头部 --- */
  ui.name = h('h2');
  ui.pill = h('span', { class: 'status-pill' });
  ui.desc = h('p', { class: 'ph-desc' });
  ui.headerImages = h('div', { class: 'header-images', hidden: true });
  ui.dueItem = h('span', { class: 'meta-item' });
  ui.updatedItem = h('span', { class: 'meta-item' });
  ui.bar = h('div', { class: 'progress-fill' });
  ui.percent = h('strong', { text: '0%' });
  ui.manualChip = h('span', { class: 'chip-manual', text: '手动', hidden: true });
  ui.adjustBtn = h('button', {
    class: 'link-btn link-tiny',
    type: 'button',
    text: '调整',
    title: '调整项目进度',
  });
  ui.adjustBtn.addEventListener('click', openProgressDialog);
  ui.countText = h('span');

  ui.statusSelect = h('select', { class: 'status-select', 'aria-label': '项目状态' });
  for (const [value, meta] of Object.entries(STATUS_META)) {
    ui.statusSelect.append(h('option', { value, text: meta.label }));
  }
  ui.statusSelect.addEventListener('change', () => changeProjectStatus(ui.statusSelect.value));

  ui.editBtn = h('button', { class: 'btn btn-ghost', type: 'button', text: '编辑', onClick: () => openProjectDialog(project.id) });
  ui.completeBtn = h('button', { class: 'btn btn-ghost', type: 'button', text: '全部完成', onClick: toggleProjectDone });
  ui.deleteBtn = h('button', { class: 'btn btn-danger-ghost', type: 'button', text: '删除', onClick: removeProject });

  const header = h(
    'header',
    { class: 'project-header' },
    h(
      'div',
      { class: 'ph-left' },
      h('div', { class: 'ph-title-row' }, ui.name, ui.pill),
      ui.desc,
      ui.headerImages,
      h('div', { class: 'ph-meta' }, ui.dueItem, ui.updatedItem)
    ),
    h(
      'div',
      { class: 'ph-right' },
      h(
        'div',
        { class: 'ph-progress' },
        h('div', { class: 'progress-track' }, ui.bar),
        h(
          'div',
          { class: 'progress-meta' },
          h('span', { class: 'progress-value' }, ui.percent, ui.manualChip, ui.adjustBtn),
          ui.countText
        )
      ),
      h('div', { class: 'ph-actions' }, ui.statusSelect, ui.editBtn, ui.completeBtn, ui.deleteBtn)
    )
  );

  /* --- 添加事项 --- */
  ui.taskInput = h('input', {
    class: 'composer-input',
    type: 'text',
    maxlength: '200',
    placeholder: '添加事项，回车保存…',
    'aria-label': '添加事项',
    autocomplete: 'off',
  });
  ui.taskTag = h('select', { 'aria-label': '标签' });
  ui.taskTag.append(h('option', { value: '', text: '无标签' }));
  for (const [key, meta] of Object.entries(TAG_ICONS)) {
    ui.taskTag.append(h('option', { value: key, text: meta.label }));
  }

  ui.taskPriority = h('select', { 'aria-label': '优先级' });
  for (const [value, meta] of Object.entries(PRIORITY_META)) {
    ui.taskPriority.append(h('option', { value, text: `${meta.label}优先级` }));
  }
  ui.taskPriority.value = 'medium';
  ui.taskDue = h('input', { type: 'date', 'aria-label': '截止日期' });
  ui.taskNote = h('input', {
    type: 'text',
    maxlength: '1000',
    class: 'composer-note',
    placeholder: '备注（可选）',
    'aria-label': '备注',
  });

  const addBtn = h('button', { class: 'btn btn-primary', type: 'button', text: '添加', onClick: addTask });
  ui.taskInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addTask();
    }
  });

  ui.composerAttach = h('div', { class: 'attach-strip', hidden: true });
  composerPending = [];
  bindPasteUpload(ui.taskInput, () => ({ project_id: project.id }), async (asset) => {
    composerPending.push(asset);
    syncComposerAttach();
  });

  const composer = h(
    'section',
    { class: 'composer', 'aria-label': '添加事项' },
    h('div', { class: 'composer-main' }, ui.taskInput, addBtn),
    h('div', { class: 'composer-meta' }, ui.taskTag, ui.taskPriority, ui.taskDue, ui.taskNote),
    ui.composerAttach
  );

  /* --- 筛选 --- */
  ui.filterButtons = {};
  const filtersEl = h('div', { class: 'filters', role: 'group', 'aria-label': '筛选事项' });
  for (const [key, label] of FILTERS) {
    const count = h('span', { text: '0' });
    const btn = h('button', { class: 'filter-btn', type: 'button' }, label, count);
    btn.addEventListener('click', () => {
      state.filter = key;
      const project2 = currentProject();
      if (project2) updateTasks(project2);
    });
    ui.filterButtons[key] = { btn, count };
    filtersEl.append(btn);
  }

  ui.clearDone = h('button', {
    class: 'link-btn',
    type: 'button',
    text: '清除已完成',
    onClick: clearCompleted,
  });

  const listHead = h('div', { class: 'list-head' }, filtersEl, ui.clearDone);

  /* --- 列表与空状态 --- */
  ui.list = h('ul', { class: 'task-list' });
  ui.empty = h('div', { class: 'state', hidden: true });
  ui.emptyIcon = h('div', { class: 'state-icon' });
  ui.emptyTitle = h('h2');
  ui.emptyDesc = h('p');
  ui.empty.append(ui.emptyIcon, ui.emptyTitle, ui.emptyDesc);

  el.content.replaceChildren(header, composer, listHead, ui.list, ui.empty);
  state.shellFor = project.id;
}

/* ---------------- 项目头部更新 ---------------- */

function updateHeader(project) {
  const meta = STATUS_META[project.status] || STATUS_META.active;

  el.content.style.setProperty('--project-color', projectThemeColor(project));

  ui.name.textContent = project.name;
  ui.pill.textContent = meta.label;
  ui.pill.className = `status-pill ${meta.className === 'is-todo' ? '' : meta.className}`;
  ui.desc.textContent = project.description || '';
  ui.desc.hidden = !project.description;

  const projectAssets = attachmentsForProject(project.id);
  ui.headerImages.hidden = projectAssets.length === 0;
  ui.headerImages.replaceChildren(
    ...projectAssets.map((asset) =>
      h('img', {
        src: `/uploads/${asset.path}`,
        alt: '项目图片',
        loading: 'lazy',
        onClick: () => openLightbox(`/uploads/${asset.path}`),
      })
    )
  );

  if (project.due_date) {
    const cls = dueClass(project.due_date, project.status === 'done');
    ui.dueItem.textContent = `截止 ${project.due_date} · ${dueLabel(project.due_date)}`;
    ui.dueItem.className = `meta-item ${cls}`;
    ui.dueItem.hidden = false;
  } else {
    ui.dueItem.hidden = true;
  }

  ui.updatedItem.textContent = `更新于 ${fmtTime(project.updated_at)}`;
  ui.bar.style.width = `${project.progress}%`;
  ui.percent.textContent = `${project.progress}%`;
  ui.manualChip.hidden = project.progress_source !== 'manual';
  ui.countText.textContent =
    project.progress_source === 'manual'
      ? `${project.done}/${project.total} 项完成 · 自动 ${project.auto_progress}%`
      : `${project.done}/${project.total} 项完成`;

  if (ui.statusSelect.value !== project.status) ui.statusSelect.value = project.status;
  ui.completeBtn.textContent = project.status === 'done' ? '重新开始' : '全部完成';
}

/* ---------------- 事项列表更新 ---------------- */

function updateTasks(project) {
  const all = projectTasks(project.id);

  // 子事项分组
  const children = new Map();
  for (const task of all) {
    if (!task.parent_id) continue;
    const list = children.get(task.parent_id) || [];
    list.push(task);
    children.set(task.parent_id, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => Number(a.done) - Number(b.done) || a.sort_order - b.sort_order || a.id - b.id);
  }

  const tops = all.filter((t) => !t.parent_id);
  const counts = {
    all: tops.length,
    active: tops.filter((t) => !t.done).length,
    done: tops.filter((t) => t.done).length,
  };

  for (const [key, refs] of Object.entries(ui.filterButtons)) {
    refs.btn.classList.toggle('is-active', state.filter === key);
    refs.count.textContent = String(counts[key]);
  }
  ui.clearDone.hidden = counts.done === 0;

  const q = state.query.trim().toLowerCase();
  const matchesQuery = (task) => !q || `${task.title} ${task.note || ''}`.toLowerCase().includes(q);
  const matchesFilter = (task) => {
    if (state.filter === 'active' && task.done) return false;
    if (state.filter === 'done' && !task.done) return false;
    return true;
  };
  const matches = (task) => matchesQuery(task) && matchesFilter(task);

  const visibleTops = tops.filter((task) => {
    const kids = children.get(task.id) || [];
    return matches(task) || kids.some(matches);
  });
  // TOP3 排在最前（按名次），其余保持「未完成在前、创建顺序」
  visibleTops.sort((a, b) => {
    const rankA = a.top_rank || 99;
    const rankB = b.top_rank || 99;
    if (rankA !== rankB) return rankA - rankB;
    return Number(a.done) - Number(b.done) || a.sort_order - b.sort_order || a.id - b.id;
  });

  const rows = [];
  for (const task of visibleTops) {
    const kids = children.get(task.id) || [];
    const visibleKids = kids.filter(matches);
    const forceOpen = kids.length > 0 && !matches(task) && visibleKids.length > 0;
    const expanded = state.expanded.has(task.id) || forceOpen;
    rows.push(taskItem(task, { children: kids, expanded }));
    if (expanded) {
      for (const kid of visibleKids) rows.push(taskItem(kid, { isSub: true }));
    }
  }

  ui.list.replaceChildren(...rows);
  ui.list.hidden = rows.length === 0;

  if (rows.length === 0) {
    ui.empty.hidden = false;
    ui.emptyIcon.replaceChildren(svgIcon('inbox'));
    if (tops.length === 0) {
      ui.emptyTitle.textContent = '这个项目还没有事项';
      ui.emptyDesc.textContent = '在上方输入框写下第一条事项，回车即可保存。';
    } else if (q) {
      ui.emptyTitle.textContent = '没有匹配的事项';
      ui.emptyDesc.textContent = `当前项目里没有包含「${state.query.trim()}」的事项，可以切换项目继续查找。`;
    } else if (state.filter === 'done') {
      ui.emptyTitle.textContent = '还没有已完成的事项';
      ui.emptyDesc.textContent = '勾选事项左侧的圆圈后，它会出现在这里。';
    } else if (state.filter === 'active') {
      ui.emptyTitle.textContent = '全部完成了';
      ui.emptyDesc.textContent = '这个项目里没有未完成的事项，可以放心推进下一步。';
    }
  } else {
    ui.empty.hidden = true;
  }
}

function toggleSubtasks(taskId) {
  if (state.expanded.has(taskId)) state.expanded.delete(taskId);
  else state.expanded.add(taskId);
  const project = currentProject();
  if (project) updateTasks(project);
}

function taskItem(task, opts = {}) {
  const overdue = dueClass(task.due_date, task.done);
  const meta = PRIORITY_META[task.priority] || PRIORITY_META.medium;

  const checkbox = h('input', { class: 'task-check', type: 'checkbox', 'aria-label': `标记「${task.title}」完成` });
  checkbox.checked = task.done;
  checkbox.addEventListener('change', () => toggleTask(task.id, checkbox.checked));

  const chips = h('div', { class: 'task-meta' }, h('span', { class: `chip chip-priority ${meta.className}`, text: meta.label }));
  if (task.due_date) {
    chips.append(h('span', { class: `chip chip-due ${overdue}`, text: dueLabel(task.due_date) }));
  }
  if (task.note) {
    chips.append(h('span', { class: 'chip chip-note', text: '备注' }));
  }
  if (task.top_rank) {
    chips.prepend(h('span', { class: 'chip chip-top', text: `TOP${task.top_rank}` }));
  }
  const attachCount = taskAttachmentCount(task.id);
  if (attachCount) {
    chips.append(h('span', { class: 'attach-count', text: `📎 ${attachCount}` }));
  }
  if (opts.isSub) {
    chips.append(h('span', { class: 'chip', text: '子事项' }));
  }
  if (opts.children && opts.children.length) {
    const doneCount = opts.children.filter((child) => child.done).length;
    chips.append(
      h('button', {
        class: `chip chip-sub${opts.expanded ? ' is-open' : ''}`,
        type: 'button',
        text: `子事项 ${doneCount}/${opts.children.length}`,
        title: opts.expanded ? '收起子事项' : '展开子事项',
        'aria-expanded': String(Boolean(opts.expanded)),
        onClick: (event) => {
          event.stopPropagation();
          toggleSubtasks(task.id);
        },
      })
    );
  }

  const tagColor = taskTagColor(task);
  const head = h('div', { class: 'task-head' });
  if (task.icon) {
    head.append(
      h(
        'span',
        {
          class: 'task-tag',
          style: `color:${tagColor};background:color-mix(in srgb, ${tagColor} 15%, transparent)`,
          title: TAG_ICONS[task.icon] ? TAG_ICONS[task.icon].label : '',
        },
        tagSvg(task.icon, 13)
      )
    );
  }
  head.append(h('div', { class: 'task-title', text: task.title, title: '双击编辑' }));

  const main = h('div', { class: 'task-main' }, head, chips);
  if (task.note) main.append(h('p', { class: 'task-note', text: task.note }));

  // 列表里只展示最新一条进展，其余进详情
  const comments = taskComments(task.id);
  if (comments.length) {
    const latest = comments[0];
    main.append(
      h(
        'p',
        { class: 'task-comment', title: comments.length > 1 ? `共 ${comments.length} 条进展，双击查看全部` : latest.body },
        h('span', { class: 'comment-time', text: `进展 ${fmtDateTime(latest.created_at)}` }),
        h('span', { class: 'comment-text', text: latest.body || '（图片）' }),
        comments.length > 1 ? h('span', { class: 'comment-more', text: `+${comments.length - 1}` }) : null
      )
    );
  }

  const actions = h('div', { class: 'task-actions' });
  if (!opts.isSub) {
    actions.append(
      h('button', {
        class: `icon-btn${task.top_rank ? ' is-top' : ''}`,
        type: 'button',
        title: task.top_rank ? `TOP${task.top_rank} · 点击取消` : '标记为 TOP3',
        'aria-label': '标记为 TOP3',
        onClick: (event) => {
          event.stopPropagation();
          toggleTop(task);
        },
      }, svgIcon('star'))
    );
  }
  actions.append(
    h('button', {
      class: 'icon-btn',
      type: 'button',
      title: '编辑',
      'aria-label': '编辑事项',
      onClick: () => openTaskDialog(task.id),
    }, svgIcon('edit')),
    h('button', {
      class: 'icon-btn',
      type: 'button',
      title: '删除',
      'aria-label': '删除事项',
      onClick: () => removeTask(task.id),
    }, svgIcon('trash'))
  );

  const li = h(
    'li',
    {
      class: `task-item${task.done ? ' is-done' : ''}${opts.isSub ? ' is-sub' : ''}${opts.expanded ? ' is-open' : ''}${
        task.top_rank ? ' is-top' : ''
      }`,
      dataset: { id: task.id },
    },
    h('label', { class: 'check-wrap' }, checkbox, h('span', { class: 'check-visual' })),
    main,
    actions
  );

  // 主题色：即使是「无标签」的事项，也用左侧色条体现颜色
  if (tagColor) li.style.setProperty('--task-color', tagColor);

  li.addEventListener('dblclick', (event) => {
    if (event.target.closest('.check-wrap, .task-actions')) return;
    openTaskDialog(task.id);
  });

  return li;
}

/* ---------------- 写操作 ---------------- */

async function addTask() {
  const project = currentProject();
  if (!project) return;

  const title = ui.taskInput.value.trim();
  if (!title) {
    ui.taskInput.focus();
    return;
  }

  const icon = ui.taskTag.value || null;
  const body = {
    title,
    priority: ui.taskPriority.value,
    due_date: ui.taskDue.value,
    note: ui.taskNote.value.trim(),
    icon,
    color: icon ? TAG_ICONS[icon].color : null,
    attachment_ids: composerPending.map((asset) => asset.id),
  };

  await mutate(() => api(`/api/projects/${project.id}/tasks`, { method: 'POST', body }));
  ui.taskInput.value = '';
  ui.taskNote.value = '';
  ui.taskDue.value = '';
  ui.taskPriority.value = 'medium';
  ui.taskTag.value = '';
  composerPending = [];
  syncComposerAttach();
  ui.taskInput.focus();
}

function toggleTask(taskId, done) {
  const task = state.tasks.find((t) => t.id === taskId);
  const wasTop = Boolean(task && task.top_rank);
  mutate(
    () => api(`/api/tasks/${taskId}`, { method: 'PATCH', body: { done } }),
    done ? (wasTop ? '已完成，已移出 TOP3' : '已标记完成') : '已恢复为未完成'
  );
}

function removeTask(taskId) {
  mutate(() => api(`/api/tasks/${taskId}`, { method: 'DELETE' }), '已删除事项');
}

function changeProjectStatus(status) {
  const project = currentProject();
  if (!project || project.status === status) return;
  mutate(
    () => api(`/api/projects/${project.id}`, { method: 'PATCH', body: { status } }),
    `状态已更新为「${STATUS_META[status].label}」`
  );
}

function toggleProjectDone() {
  const project = currentProject();
  if (!project) return;

  if (project.status === 'done') {
    mutate(() => api(`/api/projects/${project.id}/reopen`, { method: 'POST' }), '项目已重新开始');
    return;
  }

  const ok = window.confirm(`把「${project.name}」的所有事项标记为已完成？`);
  if (!ok) return;
  mutate(() => api(`/api/projects/${project.id}/complete`, { method: 'POST' }), '项目已完成');
}

function removeProject() {
  const project = currentProject();
  if (!project) return;

  const ok = window.confirm(
    `删除项目「${project.name}」及其 ${project.total} 条事项？\n删除后不可恢复，建议先导出 Excel 备份。`
  );
  if (!ok) return;

  state.selectedId = null;
  state.shellFor = null;
  mutate(() => api(`/api/projects/${project.id}`, { method: 'DELETE' }), '项目已删除');
}

function clearCompleted() {
  const project = currentProject();
  if (!project) return;
  mutate(
    () => api(`/api/projects/${project.id}/clear-completed`, { method: 'POST' }),
    '已清除已完成事项'
  );
}

/* ---------------- 取色器 / 标签选择器 ---------------- */

function buildSwatches(container, activeHex, onPick) {
  const active = activeHex ? activeHex.toUpperCase() : null;
  container.replaceChildren(
    h('button', {
      type: 'button',
      class: `swatch swatch-none${active ? '' : ' is-active'}`,
      title: '默认',
      'aria-label': '默认颜色',
      onClick: () => onPick(null),
    }),
    ...COLORS.map((color) =>
      h('button', {
        type: 'button',
        class: `swatch${active === color.hex ? ' is-active' : ''}`,
        style: `background:${color.hex}`,
        title: color.name,
        'aria-label': color.name,
        dataset: { hex: color.hex },
        onClick: () => onPick(color.hex),
      })
    )
  );
}

function buildIconGrid(container, activeKey, onPick) {
  container.replaceChildren(
    h(
      'button',
      {
        type: 'button',
        class: `tag-cell${activeKey ? '' : ' is-active'}`,
        title: '无标签',
        'aria-label': '无标签',
        onClick: () => onPick(null),
      },
      h('span', { class: 'tag-none', text: '无' })
    ),
    ...Object.entries(TAG_ICONS).map(([key, meta]) =>
      h(
        'button',
        {
          type: 'button',
          class: `tag-cell${activeKey === key ? ' is-active' : ''}`,
          title: meta.label,
          'aria-label': meta.label,
          dataset: { icon: key },
          onClick: () => onPick(key),
        },
        tagSvg(key, 15)
      )
    )
  );
}

function pickProjectColor(hex) {
  draftProjectColor = hex;
  buildSwatches(el.pColors, draftProjectColor, pickProjectColor);
}

function pickTaskIcon(key) {
  draftTaskIcon = key;
  // 只补默认色，不覆盖用户已选的颜色；清空标签时也保留颜色（列表靠左侧色条体现）
  if (key && !draftTaskColor) draftTaskColor = TAG_ICONS[key].color;
  buildIconGrid(el.tIcons, draftTaskIcon, pickTaskIcon);
  buildSwatches(el.tColors, draftTaskColor, pickTaskColor);
}

function pickTaskColor(hex) {
  draftTaskColor = hex;
  buildSwatches(el.tColors, draftTaskColor, pickTaskColor);
}

/* ---------------- 子事项 ---------------- */

function dialogParentTask() {
  return state.tasks.find((t) => t.id === editingTaskId) || null;
}

function renderDialogSubtasks(task) {
  if (!task) return;
  const kids = state.tasks.filter((t) => t.parent_id === task.id);
  el.tSubCount.textContent = String(kids.length);
  el.tSubBlock.hidden = Boolean(task.parent_id);

  if (!kids.length) {
    el.tSubList.replaceChildren(h('p', { class: 'subtask-empty', text: '还没有子事项，可在下方添加。' }));
    return;
  }

  el.tSubList.replaceChildren(
    ...kids.map((kid) =>
      h(
        'div',
        { class: `subtask-row${kid.done ? ' is-done' : ''}` },
        h('input', {
          type: 'checkbox',
          'aria-label': `标记子事项「${kid.title}」完成`,
          checked: kid.done ? true : null,
          onChange: (event) => toggleSubtaskDone(kid, event.target.checked),
        }),
        h('span', { class: 'subtask-title', text: kid.title, title: kid.title }),
        h('button', {
          class: 'link-btn link-tiny',
          type: 'button',
          text: '删除',
          onClick: () => removeSubtask(kid),
        })
      )
    )
  );
}

async function addSubtask() {
  const parent = dialogParentTask();
  if (!parent) return;

  const title = el.tSubInput.value.trim();
  if (!title) {
    el.tSubInput.focus();
    return;
  }

  el.tSubAdd.disabled = true;
  try {
    await api(`/api/projects/${parent.project_id}/tasks`, {
      method: 'POST',
      body: { title, parent_id: parent.id },
    });
    el.tSubInput.value = '';
    await refresh();
    renderDialogSubtasks(dialogParentTask());
    toast('已添加子事项');
  } catch (err) {
    toast(err.message || '添加失败', 'error');
  } finally {
    el.tSubAdd.disabled = false;
    el.tSubInput.focus();
  }
}

async function toggleSubtaskDone(kid, done) {
  try {
    await api(`/api/tasks/${kid.id}`, { method: 'PATCH', body: { done } });
    await refresh();
    renderDialogSubtasks(dialogParentTask());
    toast(done ? '子事项已完成' : '子事项已恢复');
  } catch (err) {
    toast(err.message || '操作失败', 'error');
  }
}

async function removeSubtask(kid) {
  try {
    await api(`/api/tasks/${kid.id}`, { method: 'DELETE' });
    await refresh();
    renderDialogSubtasks(dialogParentTask());
    toast('已删除子事项');
  } catch (err) {
    toast(err.message || '删除失败', 'error');
  }
}

/* ---------------- 弹窗 ---------------- */

function openProjectDialog(projectId) {
  const project = projectId ? state.projects.find((p) => p.id === projectId) : null;
  editingProjectId = project ? project.id : null;

  el.projectDialogTitle.textContent = project ? '编辑项目' : '新建项目';
  el.pSubmit.textContent = project ? '保存' : '创建';
  el.pName.value = project ? project.name : '';
  el.pDesc.value = project ? project.description || '' : '';
  el.pStatus.value = project ? project.status : 'active';
  el.pDue.value = project ? project.due_date || '' : '';
  draftProjectColor = project ? project.color || null : null;
  buildSwatches(el.pColors, draftProjectColor, pickProjectColor);

  projectPending = project ? attachmentsForProject(project.id) : [];
  syncProjectAttach();

  el.projectDialog.showModal();
  el.pName.focus();
  el.pName.select();
}

function openTaskDialog(taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return;

  editingTaskId = task.id;
  el.tTitle.value = task.title;
  el.tPriority.value = task.priority;
  el.tDue.value = task.due_date || '';
  el.tNote.value = task.note || '';
  el.tCommentInput.value = '';
  draftTaskIcon = task.icon || null;
  draftTaskColor = task.color || null;
  buildIconGrid(el.tIcons, draftTaskIcon, pickTaskIcon);
  buildSwatches(el.tColors, draftTaskColor, pickTaskColor);
  commentPending = [];
  syncCommentAttach();
  renderDialogComments(task.id);
  renderDialogSubtasks(task);
  syncTaskAttach(task);
  startCommentHint();

  el.taskDialog.showModal();
  el.tTitle.focus();
  el.tTitle.select();
}

async function onProjectSubmit(event) {
  event.preventDefault();
  const name = el.pName.value.trim();
  if (!name) {
    toast('请填写项目名称', 'error');
    el.pName.focus();
    return;
  }

  const body = {
    name,
    description: el.pDesc.value.trim(),
    status: el.pStatus.value,
    due_date: el.pDue.value,
    color: draftProjectColor,
    attachment_ids: projectPending.map((asset) => asset.id),
  };
  const targetId = editingProjectId;
  el.projectDialog.close();

  await mutate(async () => {
    if (targetId) {
      await api(`/api/projects/${targetId}`, { method: 'PATCH', body });
    } else {
      const created = await api('/api/projects', { method: 'POST', body });
      state.selectedId = created.id;
      state.shellFor = null;
      storageSet('todo.selectedProject', String(created.id));
    }
  }, targetId ? '项目已更新' : '项目已创建');
  projectPending = [];
  syncProjectAttach();
}

async function onTaskSubmit(event) {
  event.preventDefault();
  const title = el.tTitle.value.trim();
  if (!title) {
    toast('请填写事项内容', 'error');
    el.tTitle.focus();
    return;
  }

  const targetId = editingTaskId;
  if (!targetId) return;

  const body = {
    title,
    priority: el.tPriority.value,
    due_date: el.tDue.value,
    note: el.tNote.value.trim(),
    icon: draftTaskIcon,
    color: draftTaskColor,
  };
  el.taskDialog.close();

  await mutate(() => api(`/api/tasks/${targetId}`, { method: 'PATCH', body }), '事项已更新');
}

/* ---------------- 进展记录 ---------------- */

let commentHintTimer = null;

/** 时间戳在保存时由服务端写入，这里实时提示「将会记录的时间」 */
function updateCommentHint() {
  if (!el.tCommentHint) return;
  el.tCommentHint.textContent = `保存时自动记录时间：${fmtDateTime(new Date())}`;
}

function startCommentHint() {
  updateCommentHint();
  clearInterval(commentHintTimer);
  commentHintTimer = setInterval(updateCommentHint, 15000);
}

function stopCommentHint() {
  clearInterval(commentHintTimer);
  commentHintTimer = null;
}

function renderDialogComments(taskId) {
  const list = taskComments(taskId);
  el.tCommentCount.textContent = String(list.length);

  if (!list.length) {
    el.tCommentList.replaceChildren(
      h('p', { class: 'comment-empty', text: '还没有进展记录，写下第一条吧。' })
    );
    return;
  }

  el.tCommentList.replaceChildren(
    ...list.map((comment) =>
      h(
        'div',
        { class: 'comment-item' },
        h(
          'div',
          { class: 'comment-meta' },
          h('span', { text: fmtDateTime(comment.created_at) }),
          h('button', {
            class: 'link-btn link-tiny',
            type: 'button',
            text: '删除',
            onClick: () => removeComment(comment.id),
          })
        ),
        comment.body ? h('p', { class: 'comment-body', text: comment.body }) : null,
        attachmentsForComment(comment.id).length
          ? h(
              'div',
              { class: 'comment-images' },
              ...attachmentsForComment(comment.id).map((asset) =>
                h('img', {
                  src: `/uploads/${asset.path}`,
                  alt: '进展图片',
                  loading: 'lazy',
                  onClick: () => openLightbox(`/uploads/${asset.path}`),
                })
              )
            )
          : null
      )
    )
  );
}

async function addTaskComment() {
  const taskId = editingTaskId;
  if (!taskId) return;

  const body = el.tCommentInput.value.trim();
  if (!body && !commentPending.length) {
    el.tCommentInput.focus();
    toast('先写点内容或粘贴一张图片', 'error');
    return;
  }

  el.tCommentAdd.disabled = true;
  setBusy(true);
  try {
    await api(`/api/tasks/${taskId}/comments`, {
      method: 'POST',
      body: { body, attachment_ids: commentPending.map((asset) => asset.id) },
    });
    el.tCommentInput.value = '';
    commentPending = [];
    syncCommentAttach();
    await refresh(); // 同步列表中的「最新进展」
    if (el.taskDialog.open) renderDialogComments(taskId);
    updateCommentHint();
    toast('已添加进展');
  } catch (err) {
    toast(err.message || '添加失败', 'error');
    markFailed();
  } finally {
    el.tCommentAdd.disabled = false;
    el.tCommentInput.focus();
  }
}

async function removeComment(commentId) {
  const taskId = editingTaskId;
  try {
    await api(`/api/comments/${commentId}`, { method: 'DELETE' });
    await refresh();
    if (taskId && el.taskDialog.open) renderDialogComments(taskId);
    toast('已删除该条进展');
  } catch (err) {
    toast(err.message || '删除失败', 'error');
  }
}

/* ---------------- 项目进度调整 ---------------- */

function setProgressValue(value) {
  const num = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  el.progressRange.value = String(num);
  el.progressNumber.value = String(num);
  return num;
}

function openProgressDialog() {
  const project = currentProject();
  if (!project) return;

  setProgressValue(project.progress);
  el.progressHint.textContent =
    project.progress_source === 'manual'
      ? `当前是手动进度；按事项自动计算的结果为 ${project.auto_progress}%。`
      : `当前按事项自动计算（${project.auto_progress}%）。填入数值后会锁定为手动进度，可随时恢复自动。`;
  el.progressAuto.hidden = project.progress_source !== 'manual';

  el.progressDialog.showModal();
  el.progressNumber.focus();
  el.progressNumber.select();
}

async function onProgressSubmit(event) {
  event.preventDefault();
  const project = currentProject();
  if (!project) return;

  const value = setProgressValue(el.progressNumber.value);
  el.progressDialog.close();
  await mutate(
    () => api(`/api/projects/${project.id}`, { method: 'PATCH', body: { progress_manual: value } }),
    `进度已设为 ${value}%`
  );
}

async function resetProgressAuto() {
  const project = currentProject();
  if (!project) return;

  el.progressDialog.close();
  await mutate(
    () => api(`/api/projects/${project.id}`, { method: 'PATCH', body: { progress_manual: null } }),
    '已恢复为自动进度'
  );
}

/* ---------------- 报告（3 种风格） ---------------- */

function openReportDialog() {
  const options = [h('option', { value: 'all', text: '全部项目' })];
  for (const project of state.projects) {
    options.push(h('option', { value: String(project.id), text: project.name }));
  }
  el.reportScope.replaceChildren(...options);

  const current = currentProject();
  el.reportScope.value = current ? String(current.id) : 'all';
  el.reportDialog.showModal();
}

async function downloadReport(style, card) {
  const params = new URLSearchParams({ style, period: el.reportPeriod.value });
  const scope = el.reportScope.value;
  if (scope && scope !== 'all') params.set('project', scope);

  if (card) card.classList.add('is-busy');
  setBusy(true);
  try {
    const res = await fetch(`/api/report?${params.toString()}`);
    if (!res.ok) {
      let message = `生成失败（${res.status}）`;
      try {
        const data = await res.json();
        if (data && data.error) message = data.error;
      } catch {
        /* ignore */
      }
      throw new Error(message);
    }

    const blob = await res.blob();
    const filename =
      filenameFromDisposition(res.headers.get('Content-Disposition')) || `报告-${Date.now()}`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    markSaved();
    toast(`已生成 ${filename}`);
  } catch (err) {
    markFailed();
    toast(err.message || '生成失败', 'error');
  } finally {
    if (card) card.classList.remove('is-busy');
    el.saveState.classList.remove('is-saving');
  }
}

/* ---------------- 图片附件 ---------------- */

let composerPending = [];
let projectPending = [];
let commentPending = [];

function attachmentsForTask(taskId) {
  return state.attachments.filter((a) => a.task_id === taskId && !a.comment_id);
}

function attachmentsForComment(commentId) {
  return state.attachments.filter((a) => a.comment_id === commentId);
}

function attachmentsForProject(projectId) {
  return state.attachments.filter((a) => a.project_id === projectId && !a.task_id);
}

function taskAttachmentCount(taskId) {
  return state.attachments.filter((a) => a.task_id === taskId).length;
}

function clipboardImages(event) {
  const data = event.clipboardData;
  if (!data) return [];
  const files = [...(data.files || [])].filter((file) => file.type.startsWith('image/'));
  if (files.length) return files;
  return [...(data.items || [])]
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter(Boolean);
}

async function uploadImage(file, params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`/api/attachments${query ? `?${query}` : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error) || '图片上传失败');
  return data;
}

function openLightbox(src) {
  el.lightboxImg.src = src;
  el.lightbox.hidden = false;
}

function closeLightbox() {
  el.lightbox.hidden = true;
  el.lightboxImg.removeAttribute('src');
}

function assetUrl(asset) {
  return asset.path ? `/uploads/${asset.path}` : asset.url;
}

function renderAttachStrip(container, items, onRemove) {
  container.hidden = items.length === 0;
  container.replaceChildren(
    ...items.map((asset) =>
      h(
        'div',
        { class: 'attach-thumb' },
        h('img', {
          src: assetUrl(asset),
          alt: '附件图片',
          loading: 'lazy',
          onClick: () => openLightbox(assetUrl(asset)),
        }),
        h('button', {
          class: 'attach-del',
          type: 'button',
          text: '✕',
          'aria-label': '删除图片',
          onClick: () => onRemove(asset),
        })
      )
    )
  );
}

async function deleteAsset(asset) {
  try {
    await api(`/api/attachments/${asset.id}`, { method: 'DELETE' });
  } catch {
    /* 已被级联删除时忽略 */
  }
}

function syncComposerAttach() {
  if (!ui.composerAttach) return;
  renderAttachStrip(ui.composerAttach, composerPending, async (asset) => {
    composerPending = composerPending.filter((item) => item.id !== asset.id);
    await deleteAsset(asset);
    syncComposerAttach();
  });
}

function syncProjectAttach() {
  renderAttachStrip(el.pAttach, projectPending, async (asset) => {
    projectPending = projectPending.filter((item) => item.id !== asset.id);
    await deleteAsset(asset);
    syncProjectAttach();
  });
}

function syncCommentAttach() {
  renderAttachStrip(el.tCommentAttach, commentPending, async (asset) => {
    commentPending = commentPending.filter((item) => item.id !== asset.id);
    await deleteAsset(asset);
    syncCommentAttach();
  });
}

function syncTaskAttach(task) {
  const list = attachmentsForTask(task.id);
  renderAttachStrip(el.tAttach, list, async (asset) => {
    await deleteAsset(asset);
    await refresh();
    const fresh = state.tasks.find((t) => t.id === task.id);
    if (fresh) syncTaskAttach(fresh);
  });
}

function bindPasteUpload(target, getParams, onUploaded) {
  target.addEventListener('paste', async (event) => {
    const files = clipboardImages(event);
    if (!files.length) return;
    const params = getParams();
    if (!params) {
      toast('请先保存事项，再粘贴图片', 'error');
      return;
    }
    event.preventDefault();
    for (const file of files) {
      try {
        setBusy(true);
        const asset = await uploadImage(file, params);
        await onUploaded(asset);
        markSaved();
      } catch (err) {
        markFailed();
        toast(err.message || '图片上传失败', 'error');
      } finally {
        el.saveState.classList.remove('is-saving');
      }
    }
  });
}

/* ---------------- 导出 Excel ---------------- */

function filenameFromDisposition(disposition) {
  if (!disposition) return null;
  const utf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1].trim());
    } catch {
      /* ignore */
    }
  }
  const plain = disposition.match(/filename="?([^";]+)"?/i);
  return plain ? plain[1].trim() : null;
}

async function exportExcel() {
  el.exportBtn.disabled = true;
  setBusy(true);
  try {
    const res = await fetch('/api/export.xlsx');
    if (!res.ok) {
      let message = `导出失败（${res.status}）`;
      try {
        const data = await res.json();
        if (data && data.error) message = data.error;
      } catch {
        /* ignore */
      }
      throw new Error(message);
    }

    const blob = await res.blob();
    const filename = filenameFromDisposition(res.headers.get('Content-Disposition')) || '待办清单.xlsx';
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    markSaved();
    toast(`已导出 ${filename}`);
  } catch (err) {
    markFailed();
    toast(err.message || '导出失败', 'error');
  } finally {
    el.exportBtn.disabled = false;
  }
}

/* ---------------- 事件绑定 ---------------- */

function isTypingTarget(target) {
  if (!target || !target.tagName) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;
}

function bindEvents() {
  const onSearch = debounce(() => {
    state.query = el.search.value;
    render();
  }, 140);
  el.search.addEventListener('input', onSearch);
  el.search.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      el.search.value = '';
      state.query = '';
      render();
      el.search.blur();
    }
  });

  el.newProjectBtn.addEventListener('click', () => openProjectDialog(null));
  el.exportBtn.addEventListener('click', exportExcel);
  el.reportBtn.addEventListener('click', openReportDialog);
  el.reportStyles.addEventListener('click', (event) => {
    const card = event.target.closest('.report-card');
    if (card) downloadReport(card.dataset.style, card);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && !isTypingTarget(event.target)) {
      event.preventDefault();
      el.search.focus();
      el.search.select();
    }
  });

  el.projectForm.addEventListener('submit', onProjectSubmit);
  el.taskForm.addEventListener('submit', onTaskSubmit);
  el.progressForm.addEventListener('submit', onProgressSubmit);
  el.progressAuto.addEventListener('click', resetProgressAuto);

  el.progressRange.addEventListener('input', () => {
    el.progressNumber.value = el.progressRange.value;
  });
  el.progressNumber.addEventListener('input', () => {
    const num = Math.max(0, Math.min(100, Math.round(Number(el.progressNumber.value) || 0)));
    el.progressRange.value = String(num);
  });
  el.progressPresets.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-value]');
    if (btn) setProgressValue(btn.dataset.value);
  });

  el.tCommentAdd.addEventListener('click', addTaskComment);
  el.tSubAdd.addEventListener('click', addSubtask);

  el.lightbox.addEventListener('click', closeLightbox);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !el.lightbox.hidden) closeLightbox();
  });

  bindPasteUpload(el.pDesc, () => (editingProjectId ? { project_id: editingProjectId } : {}), async (asset) => {
    projectPending.push(asset);
    syncProjectAttach();
  });

  bindPasteUpload(el.tNote, () => (editingTaskId ? { task_id: editingTaskId } : null), async (asset) => {
    const taskId = editingTaskId;
    await api(`/api/tasks/${taskId}`, { method: 'PATCH', body: { attachment_ids: [asset.id] } });
    await refresh();
    const fresh = state.tasks.find((t) => t.id === taskId);
    if (fresh && el.taskDialog.open) syncTaskAttach(fresh);
    toast('图片已添加');
  });

  bindPasteUpload(el.tCommentInput, () => (editingTaskId ? { task_id: editingTaskId } : null), async (asset) => {
    commentPending.push(asset);
    syncCommentAttach();
  });
  el.tSubInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addSubtask();
    }
  });
  el.tCommentInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      addTaskComment();
    }
  });

  for (const dialog of [el.projectDialog, el.taskDialog, el.progressDialog, el.reportDialog]) {
    for (const closeBtn of dialog.querySelectorAll('[data-close]')) {
      closeBtn.addEventListener('click', () => dialog.close());
    }
    dialog.addEventListener('close', () => {
      // close() 的 close 事件是异步派发的；若弹窗已被重新打开，忽略这次回调
      if (dialog.open) return;
      if (dialog === el.projectDialog) editingProjectId = null;
      if (dialog === el.taskDialog) {
        editingTaskId = null;
        stopCommentHint();
      }
    });
  }

  // 定期刷新，多标签页/多端同时编辑时保持一致
  setInterval(() => {
    if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) {
      refresh();
    }
  }, 30000);
}

/* ---------------- 启动 ---------------- */

bindEvents();
renderDateLine();
refresh();
