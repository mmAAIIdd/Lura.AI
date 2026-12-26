import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import taskSchema from '../contracts/task.schema.json' with { type: 'json' };
import resultSchema from '../contracts/result.schema.json' with { type: 'json' };
import { inspectGitRepository, inspectGitWorktree, normalizeGitPath } from './git-changes.mjs';
import { validateSchema, validateTaskPacket, validateTaskResult } from './schema.mjs';

function failure(reason) {
  return { ok: false, reason };
}

function withinPath(path, prefix) {
  return prefix === '.' || path === prefix || path.startsWith(`${prefix}/`);
}

function scopePath(path, label) {
  return path === '.' ? '.' : normalizeGitPath(path, label);
}

export async function checkBuilderActual(task, result) {
  if (task?.role !== 'builder') return failure('Task role must be builder.');
  const taskErrors = validateSchema(taskSchema, task);
  if (taskErrors.length > 0) return failure(`Task: ${taskErrors[0]}`);
  const taskSemantics = validateTaskPacket(task);
  if (taskSemantics.length > 0) return failure(`Task: ${taskSemantics[0]}`);
  const resultErrors = validateSchema(resultSchema, result);
  if (resultErrors.length > 0) return failure(`Result: ${resultErrors[0]}`);
  const pairErrors = validateTaskResult(task, result);
  if (pairErrors.length > 0) return failure(`Result: ${pairErrors[0]}`);
  if (typeof task.base_revision !== 'string' || !task.base_revision.trim()) {
    return failure('A non-empty base_revision is required for a Git diff check.');
  }

  try {
    const [declared, actual] = await Promise.all([
      inspectGitRepository(task.repository, 'declared'),
      inspectGitWorktree(task.worktree ?? task.repository, task.base_revision, task.target_revision, 'builder'),
    ]);
    const sameRepository = process.platform === 'win32'
      ? declared.commonGitDir.toLowerCase() === actual.commonGitDir.toLowerCase()
      : declared.commonGitDir === actual.commonGitDir;
    if (!sameRepository) return failure('Builder worktree does not belong to the declared repository.');

    const scopes = task.scope.map((path) => scopePath(path, 'task scope'));
    const exclusions = (task.excluded_scope ?? []).map((path) => scopePath(path, 'task excluded_scope'));
    for (const path of actual.paths) {
      if (!scopes.some((scope) => withinPath(path, scope))) {
        return failure(`Actual changed path ${path} is outside task scope.`);
      }
      if (exclusions.some((scope) => withinPath(path, scope))) {
        return failure(`Actual changed path ${path} is in excluded scope.`);
      }
    }

    const reportedPaths = result.role_data.changed_paths.map(
      (path) => normalizeGitPath(path, 'reported changed_path'),
    );
    const reported = new Set(reportedPaths);
    if (reported.size !== reportedPaths.length) return failure('Builder reported duplicate changed paths.');
    const missing = [...actual.paths].find((path) => !reported.has(path));
    const extra = [...reported].find((path) => !actual.paths.has(path));
    if (missing || extra) {
      return failure(`Builder changed_paths do not match Git diff${missing ? `; missing ${missing}` : `; extra ${extra}`}.`);
    }
    return { ok: true, reason: 'Builder changed paths match the actual Git diff and assigned scope.' };
  } catch (error) {
    return failure(error.message);
  }
}

async function readJson(file) {
  const source = await readFile(file, 'utf8');
  try {
    return JSON.parse(source);
  } catch (error) {
    throw new SyntaxError(`${file}: invalid JSON: ${error.message}`);
  }
}

async function main(args) {
  if (args.length !== 2) {
    throw new TypeError('Usage: node .agents/harness/scripts/check-builder.mjs <task.json> <result.json>');
  }
  const [task, result] = await Promise.all(args.map(readJson));
  const checked = await checkBuilderActual(task, result);
  if (!checked.ok) {
    process.stderr.write(`Builder check failed: ${checked.reason}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write('Builder Git diff and scope check passed.\n');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Builder check error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
