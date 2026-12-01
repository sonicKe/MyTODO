/**
 * 命令行导出 Excel（不依赖服务是否在运行）
 * 用法：npm run export [输出目录]
 */
import fs from 'node:fs';
import path from 'node:path';
import { getState, closeDb, DB_FILE } from '../lib/db.mjs';
import { buildWorkbook } from '../lib/excel.mjs';

const outDir = path.resolve(process.argv[2] || path.join(process.cwd(), 'exports'));
const stamp = new Date().toISOString().slice(0, 10);
const outFile = path.join(outDir, `待办清单-${stamp}.xlsx`);

const state = getState();
if (!state.projects.length) {
  console.log('数据库里还没有项目，无需导出。');
  closeDb();
  process.exit(0);
}

const buffer = await buildWorkbook(state);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, buffer);

console.log(`已导出：${outFile}`);
console.log(`  数据源：${DB_FILE}`);
console.log(`  项目 ${state.projects.length} 个 / 事项 ${state.tasks.length} 条 / ${(buffer.length / 1024).toFixed(1)} KB`);

closeDb();
