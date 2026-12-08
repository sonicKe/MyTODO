/**
 * 项目 / 事项 两级 TODO —— 后端服务
 * 纯 Node 内置模块 + exceljs，无框架依赖。
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
  HttpError,
  getState,
  createProject,
  updateProject,
  deleteProject,
  createTask,
  updateTask,
  deleteTask,
  addComment,
  deleteComment,
  completeProject,
  reopenProject,
  clearCompletedTasks,
  seedIfEmpty,
  closeDb,
  DB_FILE,
  createAttachment,
  bindAttachmentsToComment,
  bindAttachmentsToTask,
  bindAttachmentsToProject,
  deleteAttachmentRow,
  purgeStaleAttachments,
  listAttachmentPaths,
} from './lib/db.mjs';
import { buildWorkbook } from './lib/excel.mjs';
import { buildReport, REPORT_STYLES } from './lib/report.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MAX_UPLOAD = 25 * 1024 * 1024;
const PORT = Number(process.env.PORT || 3100);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/* ---------------- 工具 ---------------- */

function sendJSON(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new HttpError(413, '请求体过大');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('bad shape');
    }
    return data;
  } catch {
    throw new HttpError(400, '请求内容不是合法的 JSON 对象');
  }
}

/* ---------------- 静态资源 ---------------- */

async function serveStatic(res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const target = path.resolve(PUBLIC_DIR, '.' + rel);
  if (target !== path.resolve(PUBLIC_DIR) && !target.startsWith(path.resolve(PUBLIC_DIR) + path.sep)) {
    throw new HttpError(403, '禁止访问该路径');
  }

  let stat;
  try {
    stat = await fs.stat(target);
  } catch {
    throw new HttpError(404, '页面不存在');
  }
  if (stat.isDirectory()) return serveStatic(res, rel.replace(/\/$/, '') + '/index.html');

  const data = await fs.readFile(target);
  const ext = path.extname(target).toLowerCase();
  const noStore = ['.html', '.js', '.css'].includes(ext);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': noStore ? 'no-store' : 'no-cache',
  });
  res.end(data);
}

/* ---------------- Excel 导出 ---------------- */

async function exportXlsx(res) {
  const buffer = await buildWorkbook(getState());
  const stamp = new Date().toISOString().slice(0, 10);
  res.writeHead(200, {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="todo-${stamp}.xlsx"; filename*=UTF-8''${encodeURIComponent(
      `待办清单-${stamp}.xlsx`
    )}`,
    'Content-Length': buffer.length,
    'Cache-Control': 'no-store',
  });
  res.end(buffer);
}

/* ---------------- API ---------------- */

async function handleApi(req, res, url, pathname) {
  const method = req.method;

  if (pathname === '/api/health' && method === 'GET') {
    return sendJSON(res, 200, { ok: true, db: DB_FILE, now: new Date().toISOString() });
  }

  if (pathname === '/api/state' && method === 'GET') {
    return sendJSON(res, 200, getState());
  }

  if (pathname === '/api/export.xlsx' && method === 'GET') {
    return exportXlsx(res);
  }

  if (pathname === '/api/report' && method === 'GET') {
    return generateReport(res, url);
  }

  if (pathname === '/api/attachments' && method === 'POST') {
    return handleUpload(req, res, url);
  }

  let attachMatch = pathname.match(/^\/api\/attachments\/(\d+)$/);
  if (attachMatch && method === 'DELETE') {
    const row = deleteAttachmentRow(Number(attachMatch[1]));
    await fs.unlink(path.join(UPLOAD_DIR, row.path)).catch(() => {});
    return sendJSON(res, 200, { ok: true, id: row.id });
  }

  if (pathname === '/api/projects' && method === 'POST') {
    const body = await readJson(req);
    const ids = body.attachment_ids;
    delete body.attachment_ids;
    const project = createProject(body);
    if (Array.isArray(ids) && ids.length) bindAttachmentsToProject(ids, project.id);
    return sendJSON(res, 201, project);
  }

  let match = pathname.match(/^\/api\/projects\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);
    if (method === 'PATCH') {
      const body = await readJson(req);
      const ids = body.attachment_ids;
      delete body.attachment_ids;
      const project = updateProject(id, body);
      if (Array.isArray(ids) && ids.length) bindAttachmentsToProject(ids, id);
      return sendJSON(res, 200, project);
    }
    if (method === 'DELETE') {
      deleteProject(id);
      return sendJSON(res, 200, { ok: true, id });
    }
  }

  match = pathname.match(/^\/api\/projects\/(\d+)\/tasks$/);
  if (match && method === 'POST') {
    const projectId = Number(match[1]);
    const body = await readJson(req);
    const ids = body.attachment_ids;
    delete body.attachment_ids;
    const task = createTask(projectId, body);
    if (Array.isArray(ids) && ids.length) bindAttachmentsToTask(ids, task.id, projectId);
    return sendJSON(res, 201, task);
  }

  match = pathname.match(/^\/api\/projects\/(\d+)\/(complete|reopen|clear-completed)$/);
  if (match && method === 'POST') {
    const id = Number(match[1]);
    if (match[2] === 'complete') return sendJSON(res, 200, completeProject(id));
    if (match[2] === 'reopen') return sendJSON(res, 200, reopenProject(id));
    return sendJSON(res, 200, { removed: clearCompletedTasks(id) });
  }

  match = pathname.match(/^\/api\/tasks\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);
    if (method === 'PATCH') {
      const body = await readJson(req);
      const ids = body.attachment_ids;
      delete body.attachment_ids;
      const task = updateTask(id, body);
      if (Array.isArray(ids) && ids.length) bindAttachmentsToTask(ids, id, task.project_id);
      return sendJSON(res, 200, task);
    }
    if (method === 'DELETE') {
      deleteTask(id);
      return sendJSON(res, 200, { ok: true, id });
    }
  }

  match = pathname.match(/^\/api\/tasks\/(\d+)\/comments$/);
  if (match && method === 'POST') {
    const taskId = Number(match[1]);
    const body = await readJson(req);
    const ids = Array.isArray(body.attachment_ids) ? body.attachment_ids : [];
    delete body.attachment_ids;
    if (!String(body.body || '').trim() && !ids.length) {
      throw new HttpError(400, '进展内容不能为空');
    }
    const comment = addComment(taskId, body);
    if (ids.length) bindAttachmentsToComment(ids, taskId, comment.id);
    return sendJSON(res, 201, comment);
  }

  match = pathname.match(/^\/api\/comments\/(\d+)$/);
  if (match && method === 'DELETE') {
    const id = Number(match[1]);
    deleteComment(id);
    return sendJSON(res, 200, { ok: true, id });
  }

  throw new HttpError(404, `接口不存在：${method} ${url.pathname}`);
}

/* ---------------- 报告生成 ---------------- */

async function generateReport(res, url) {
  const style = url.searchParams.get('style') || 'brief';
  const period = url.searchParams.get('period') || 'week';
  const projectRaw = url.searchParams.get('project');
  const scope = projectRaw && projectRaw !== 'all' ? Number(projectRaw) : null;

  if (!REPORT_STYLES.includes(style)) throw new HttpError(400, '无效的报告风格');
  if (!['week', 'month'].includes(period)) throw new HttpError(400, '无效的期间（week / month）');
  if (scope !== null && !Number.isInteger(scope)) throw new HttpError(400, '无效的项目 id');

  const state = getState();
  if (scope !== null && !state.projects.some((p) => p.id === scope)) {
    throw new HttpError(404, '项目不存在');
  }

  const { buffer, mime, filename } = await buildReport(state, { style, period, projectId: scope });
  const stamp = new Date().toISOString().slice(0, 10);
  const asciiName = `report-${style}-${stamp}.${filename.split('.').pop()}`;
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Content-Length': buffer.length,
    'Cache-Control': 'no-store',
  });
  res.end(buffer);
}

/* ---------------- 图片附件 ---------------- */

async function readBinary(req, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new HttpError(413, `图片超过 ${Math.round(max / 1024 / 1024)}MB 上限`);
    chunks.push(chunk);
  }
  if (!size) throw new HttpError(400, '空文件');
  return Buffer.concat(chunks);
}

function pngSize(buf) {
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function gifSize(buf) {
  return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
}

function bmpSize(buf) {
  return { w: Math.abs(buf.readInt32LE(18)), h: Math.abs(buf.readInt32LE(22)) };
}

function jpegSize(buf) {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    const length = buf.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: buf.readUInt16BE(offset + 5), w: buf.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

function webpSize(buf) {
  const chunk = buf.slice(12, 16).toString('ascii');
  if (chunk === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (chunk === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

function sniffImage(buf) {
  const trySize = (fn) => {
    try {
      const size = fn(buf);
      return size && size.w > 0 && size.h > 0 ? size : null;
    } catch {
      return null;
    }
  };
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', ext: 'png', size: trySize(pngSize) };
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) {
    return { mime: 'image/jpeg', ext: 'jpg', size: trySize(jpegSize) };
  }
  if (buf.length > 10 && buf.slice(0, 4).toString('ascii') === 'GIF8') {
    return { mime: 'image/gif', ext: 'gif', size: trySize(gifSize) };
  }
  if (buf.length > 30 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp', size: trySize(webpSize) };
  }
  if (buf.length > 30 && buf[0] === 0x42 && buf[1] === 0x4d) {
    return { mime: 'image/bmp', ext: 'bmp', size: trySize(bmpSize) };
  }
  throw new HttpError(400, '仅支持 PNG / JPEG / GIF / WebP / BMP 图片');
}

const pad2 = (n) => String(n).padStart(2, '0');

async function handleUpload(req, res, url) {
  const taskRaw = url.searchParams.get('task_id');
  const projectRaw = url.searchParams.get('project_id');
  const taskId = taskRaw ? Number(taskRaw) : null;
  const projectId = projectRaw ? Number(projectRaw) : null;
  if (taskId && !Number.isInteger(taskId)) throw new HttpError(400, 'task_id 无效');
  if (projectId && !Number.isInteger(projectId)) throw new HttpError(400, 'project_id 无效');
  // 都不传 = 无主暂存（用于新建项目等尚无 id 的场景），保存时再绑定

  const buffer = await readBinary(req, MAX_UPLOAD);
  const info = sniffImage(buffer);
  const now = new Date();
  const dir = path.join(UPLOAD_DIR, String(now.getFullYear()), pad2(now.getMonth() + 1), pad2(now.getDate()));
  await fs.mkdir(dir, { recursive: true });
  const name = `${randomUUID()}.${info.ext}`;
  await fs.writeFile(path.join(dir, name), buffer);
  const rel = path.relative(UPLOAD_DIR, path.join(dir, name)).split(path.sep).join('/');

  const row = createAttachment({
    path: rel,
    mime: info.mime,
    bytes: buffer.length,
    width: info.size ? info.size.w : null,
    height: info.size ? info.size.h : null,
    projectId: projectId || null,
    taskId: taskId || null,
  });

  return sendJSON(res, 201, {
    id: row.id,
    path: rel,
    url: `/uploads/${rel}`,
    mime: info.mime,
    bytes: buffer.length,
    width: row.width,
    height: row.height,
  });
}

async function serveUpload(res, pathname) {
  const rel = decodeURIComponent(pathname.slice('/uploads/'.length));
  const target = path.resolve(UPLOAD_DIR, rel);
  if (target !== path.resolve(UPLOAD_DIR) && !target.startsWith(path.resolve(UPLOAD_DIR) + path.sep)) {
    throw new HttpError(403, '禁止访问该路径');
  }
  let data;
  try {
    data = await fs.readFile(target);
  } catch {
    throw new HttpError(404, '图片不存在');
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'public, max-age=31536000, immutable',
  });
  res.end(data);
}

/* ---------------- 服务器 ---------------- */

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url, pathname);
    } else if (pathname.startsWith('/uploads/') && (req.method === 'GET' || req.method === 'HEAD')) {
      await serveUpload(res, pathname);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(res, pathname);
    } else {
      throw new HttpError(405, '不支持的请求方法');
    }
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error('[todo] 请求处理失败：', err);
    if (!res.headersSent) {
      sendJSON(res, status, { error: err.message || '服务器内部错误' });
    } else {
      res.end();
    }
  } finally {
    if (process.env.LOG_REQUESTS) {
      console.log(`${req.method} ${req.url} → ${res.statusCode} ${Date.now() - startedAt}ms`);
    }
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n端口 ${PORT} 已被占用。换个端口再试：  $env:PORT=3200; npm start\n`);
    process.exit(1);
  }
  throw err;
});

const seeded = seedIfEmpty();

await fs.mkdir(UPLOAD_DIR, { recursive: true });

// 启动清理：超时未绑定的暂存附件 + 磁盘孤儿文件
for (const rel of purgeStaleAttachments(24)) {
  await fs.unlink(path.join(UPLOAD_DIR, rel)).catch(() => {});
}
const knownFiles = new Set(listAttachmentPaths());
const sweepOrphans = async (dir) => {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await sweepOrphans(abs);
      continue;
    }
    const rel = path.relative(UPLOAD_DIR, abs).split(path.sep).join('/');
    if (!knownFiles.has(rel)) await fs.unlink(abs).catch(() => {});
  }
};
await sweepOrphans(UPLOAD_DIR);

server.listen(PORT, HOST, () => {
  console.log(`\n  TODO 已启动  →  http://${HOST}:${PORT}`);
  console.log(`  数据库文件   →  ${DB_FILE}`);
  if (seeded) console.log('  已写入示例项目（可在界面中删除）');
  console.log('  按 Ctrl+C 停止服务\n');
});

function shutdown(signal) {
  console.log(`\n收到 ${signal}，正在关闭…`);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
