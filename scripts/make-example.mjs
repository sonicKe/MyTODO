/**
 * 生成导出样例（用构造数据，不读取真实数据库）
 * 用法：npm run example  →  examples/待办清单-示例.xlsx
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorkbook } from '../lib/excel.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(ROOT, 'examples');

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const iso = (offsetDays, hour = 10, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

const projects = [
  {
    id: 1,
    name: '官网改版',
    description: '品牌官网 2.0 上线：首页、产品页与文档中心。',
    status: 'active',
    due_date: day(21),
    color: '#4F46E5',
    progress_manual: 60,
    auto_progress: 25,
    progress: 60,
    progress_source: 'manual',
    total: 4,
    done: 1,
    remaining: 3,
    created_at: iso(-12, 9, 30),
    updated_at: iso(-1, 18, 10),
  },
  {
    id: 2,
    name: '英语学习计划',
    description: '每天 30 分钟，坚持三个月。',
    status: 'paused',
    due_date: day(60),
    color: '#059669',
    progress_manual: null,
    auto_progress: 33,
    progress: 33,
    progress_source: 'auto',
    total: 3,
    done: 1,
    remaining: 2,
    created_at: iso(-30, 8, 0),
    updated_at: iso(-3, 21, 40),
  },
  {
    id: 3,
    name: '团队周会待办',
    description: '本周会议结论与跟进项。',
    status: 'done',
    due_date: null,
    color: null,
    progress_manual: null,
    auto_progress: 100,
    progress: 100,
    progress_source: 'auto',
    total: 2,
    done: 2,
    remaining: 0,
    created_at: iso(-7, 14, 0),
    updated_at: iso(-2, 11, 5),
  },
];

const tasks = [
  { id: 1, project_id: 1, title: '确认首页视觉稿', done: 1, priority: 'high', due_date: day(-2), note: '已和设计确认第一版', icon: 'check', color: '#059669', sort_order: 1, created_at: iso(-12), completed_at: iso(-6, 16, 20) },
  { id: 2, project_id: 1, title: '搭建组件库与设计令牌', done: 0, priority: 'high', due_date: day(5), note: '含暗色模式变量', icon: 'flag', color: '#DC2626', sort_order: 2, created_at: iso(-11), completed_at: null },
  { id: 3, project_id: 1, title: '产品页响应式适配', done: 0, priority: 'medium', due_date: day(12), note: '', icon: 'clock', color: '#0284C7', sort_order: 3, created_at: iso(-10), completed_at: null },
  { id: 4, project_id: 1, title: '准备上线检查清单', done: 0, priority: 'low', due_date: day(18), note: '', icon: 'list', color: '#92400E', sort_order: 4, created_at: iso(-9), completed_at: null },
  { id: 5, project_id: 2, title: '每天 30 分钟精听', done: 1, priority: 'medium', due_date: day(1), note: '', icon: 'bookmark', color: '#4F46E5', sort_order: 1, created_at: iso(-30), completed_at: iso(-4, 22, 0) },
  { id: 6, project_id: 2, title: '整理 500 个高频词', done: 0, priority: 'medium', due_date: day(30), note: '', icon: 'target', color: '#DB2777', sort_order: 2, created_at: iso(-29), completed_at: null },
  { id: 7, project_id: 2, title: '周末口语陪练', done: 0, priority: 'low', due_date: null, note: '', icon: 'heart', color: '#E11D48', sort_order: 3, created_at: iso(-28), completed_at: null },
  { id: 8, project_id: 3, title: '同步排期给测试同学', done: 1, priority: 'high', due_date: null, note: '', icon: 'alert', color: '#EA580C', sort_order: 1, created_at: iso(-7), completed_at: iso(-6, 15, 0) },
  { id: 9, project_id: 3, title: '更新接口文档', done: 1, priority: 'medium', due_date: null, note: '', icon: 'doc', color: '#2563EB', sort_order: 2, created_at: iso(-7), completed_at: iso(-5, 17, 30) },
];

const comments = [
  { id: 1, task_id: 2, body: '已抽出 12 个基础组件，颜色令牌先落在 CSS 变量里。', created_at: iso(-5, 18, 20) },
  { id: 2, task_id: 2, body: '补齐暗色模式变量，含 8 组灰度；对比度已过 AA。', created_at: iso(-2, 19, 5) },
  { id: 3, task_id: 2, body: '按钮与表单组件进入评审，等待确认圆角与阴影规范；评审意见整理后同步到 Figma。', created_at: iso(-1, 18, 10) },
  { id: 4, task_id: 3, body: '先处理 768/1024 两档断点。', created_at: iso(-3, 15, 40) },
  { id: 5, task_id: 3, body: '768 档完成，导航折叠为抽屉；1024 档表格横向滚动待处理。', created_at: iso(-1, 20, 15) },
];

const buffer = await buildWorkbook({ projects, tasks, comments });
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const file of fs.readdirSync(OUT_DIR)) {
  if (file.endsWith('.xlsx')) fs.unlinkSync(path.join(OUT_DIR, file));
}
const outFile = path.join(OUT_DIR, '待办清单-示例.xlsx');
fs.writeFileSync(outFile, buffer);
console.log(`已生成 ${outFile}（${(buffer.length / 1024).toFixed(1)} KB，${comments.length} 条进展）`);
