import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { listFiles } from './run-checks.mjs';
import { productRoot } from './module-paths.mjs';

// Baseline check for a site without a build step: scripts parse and local files exist.
const guidance = /^(?:\.agents|\.claude|\.codex|\.gemini|project-context)\//;

function moduleError(source) {
  const folder = mkdtempSync(join(tmpdir(), 'agent-static-'));
  try {
    const file = join(folder, 'check.mjs');
    writeFileSync(file, source);
    const run = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', windowsHide: true });
    return run.status === 0 ? null : /^\w*Error: .+$/m.exec(run.stderr)?.[0] ?? 'does not parse';
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function scriptError(source, path) {
  if (!path.endsWith('.mjs')) {
    try {
      new vm.Script(source, { filename: path });
      return null;
    } catch (error) {
      if (path.endsWith('.cjs') || !/\b(?:import|export|await)\b/.test(source)) return `${error.name}: ${error.message}`;
    }
  }
  return moduleError(source);
}

function localReferences(html) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
  const found = [];
  for (const [, tag, attributes] of source.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
    const name = tag.toLowerCase();
    for (const [, attribute, , value] of attributes.matchAll(/\b(src|href)\s*=\s*(["'])(.*?)\2/gi)) {
      const isLink = attribute.toLowerCase() === 'href';
      if (isLink && name !== 'link' && !(name === 'a' && /\.html?(?:[?#]|$)/i.test(value))) continue;
      if (!value.trim() || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value) || /[{}<>$]/.test(value)) continue;
      found.push(value.trim().split(/[?#]/)[0]);
    }
  }
  return [...new Set(found.filter(Boolean))];
}

export function checkStatic(root) {
  const files = listFiles(root).filter((path) => !guidance.test(path) && existsSync(join(root, path)));
  const errors = [];
  let checked = 0;
  for (const path of files) {
    if (/\.(?:js|mjs|cjs)$/i.test(path)) {
      checked += 1;
      const error = scriptError(readFileSync(join(root, path), 'utf8'), path);
      if (error) errors.push(`${path}: ${error}`);
    } else if (/\.html?$/i.test(path)) {
      checked += 1;
      for (const reference of localReferences(readFileSync(join(root, path), 'utf8'))) {
        let target = reference;
        try { target = decodeURIComponent(reference); } catch { /* keep the literal path */ }
        const absolute = target.startsWith('/') ? join(root, target) : resolve(root, dirname(path), target);
        if (!existsSync(absolute)) errors.push(`${path}: missing local file ${reference}`);
      }
    }
  }
  return { checked, errors };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { checked, errors } = checkStatic(productRoot);
  for (const error of errors) process.stderr.write(`${error}\n`);
  if (checked === 0) process.stderr.write('No HTML or JavaScript files were found.\n');
  else process.stdout.write(`Static check: ${checked} files, ${errors.length} errors.\n`);
  if (errors.length || checked === 0) process.exitCode = 1;
}
