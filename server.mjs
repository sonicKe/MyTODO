/**
 * 项目 / 事项 两级 TODO —— 后端服务
 * 纯 Node 内置模块 + exceljs，无框架依赖。
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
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
} from './lib/db.mjs';
import { buildWorkbook } from './lib/excel.mjs';
import { buildReport, REPORT_STYLES } from './lib/report.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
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
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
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

  if (pathname === '/api/projects' && method === 'POST') {
    return sendJSON(res, 201, createProject(await readJson(req)));
  }

  let match = pathname.match(/^\/api\/projects\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);
    if (method === 'PATCH') return sendJSON(res, 200, updateProject(id, await readJson(req)));
    if (method === 'DELETE') {
      deleteProject(id);
      return sendJSON(res, 200, { ok: true, id });
    }
  }

  match = pathname.match(/^\/api\/projects\/(\d+)\/tasks$/);
  if (match && method === 'POST') {
    return sendJSON(res, 201, createTask(Number(match[1]), await readJson(req)));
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
    if (method === 'PATCH') return sendJSON(res, 200, updateTask(id, await readJson(req)));
    if (method === 'DELETE') {
      deleteTask(id);
      return sendJSON(res, 200, { ok: true, id });
    }
  }

  match = pathname.match(/^\/api\/tasks\/(\d+)\/comments$/);
  if (match && method === 'POST') {
    return sendJSON(res, 201, addComment(Number(match[1]), await readJson(req)));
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

/* ---------------- 服务器 ---------------- */

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, url, pathname);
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
