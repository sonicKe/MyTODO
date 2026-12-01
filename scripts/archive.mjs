/**
 * 打包发布归档：archive/MyTODO-v<version>.zip
 * 排除：node_modules、data、.npm-cache、archive、tests/out、*.db*
 * 用法：node scripts/archive.mjs [版本号]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EXCLUDE_DIRS = new Set(['node_modules', 'data', '.npm-cache', 'archive', 'out', '.git', '.vscode']);
const EXCLUDE_FILES = [/\.db$/, /\.db-wal$/, /\.db-shm$/];

const version =
  process.argv[2] || JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

const zip = new JSZip();
const entries = [];

function walk(dir, relBase) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;

    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.has(entry.name)) continue;
      walk(abs, rel);
      continue;
    }
    if (!entry.isFile()) continue;
    if (EXCLUDE_FILES.some((re) => re.test(entry.name))) continue;

    zip.file(rel, fs.readFileSync(abs));
    entries.push(rel);
  }
}

walk(ROOT, '');

const outDir = path.join(ROOT, 'archive');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `MyTODO-v${version}.zip`);

const buffer = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 6 },
  platform: 'UNIX',
});
fs.writeFileSync(outFile, buffer);

console.log(`已归档：${outFile}`);
console.log(`  版本 ${version} · ${entries.length} 个文件 · ${(buffer.length / 1024).toFixed(1)} KB`);
console.log('  条目示例：');
for (const rel of entries.sort().slice(0, 8)) console.log(`    ${rel}`);
