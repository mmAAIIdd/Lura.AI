import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import taskSchema from '../contracts/task.schema.json' with { type: 'json' };
import resultSchema from '../contracts/result.schema.json' with { type: 'json' };
import { inspectGitRepository, inspectGitWorktree } from './git-changes.mjs';
import { validateSchema, validateTaskPacket, validateTaskResult } from './schema.mjs';

function failure(reason) {
  return { ok: false, reason };
}

function hasWindowsSyntax(path) {
  return path.includes('\\') || /^[A-Za-z]:\//.test(path) || path.startsWith('//');
}

function normalizePath(value, label, windowsPaths, scopePath = false) {
  const source = value.replaceAll('\\', '/').trim();
  if (source === '') throw new TypeError(`${label} must not be empty.`);
  if (source.split('/').includes('..')) throw new TypeError(`${label} contains '..'.`);
  if (scopePath) {
    if (source.startsWith('/') || /^[A-Za-z]:\//.test(source)) {
      throw new TypeError(`${label} must be repository-relative.`);
    }
    if (['*', '?', '[', ']', '{', '}'].some((character) => source.includes(character))) {
      throw new TypeError(`${label} must name a concrete path, not a glob.`);
    }
  }

  const parts = source.split('/').filter((part) => part !== '' && part !== '.');
  const path = parts.length === 0 && source === '.' ? '.' : parts.join('/');
  if (path === '') throw new TypeError(`${label} must name a path.`);
  return windowsPaths ? path.toLowerCase() : path;
}

function pathsOverlap(left, right) {
  return left === '.' || right === '.'
    || left === right
    || left.startsWith(`${right}/`)
    || right.startsWith(`${left}/`);
}

function pathWithinScope(path, scope) {
  return scope === '.' || path === scope || path.startsWith(`${scope}/`);
}

function validatePacket(schema, packet, label, isTask) {
  const schemaErrors = validateSchema(schema, packet);
  if (schemaErrors.length > 0) return `${label}: ${schemaErrors[0]}`;
  if (isTask) {
    const taskErrors = validateTaskPacket(packet);
    if (taskErrors.length > 0) return `${label}: ${taskErrors[0]}`;
  }
  return null;
}

export function checkParallelPackets(taskA, taskB, resultA, resultB, { windowsPlatform = false } = {}) {
  try {
    for (const [label, packet] of [['task A', taskA], ['task B', taskB]]) {
      if (packet?.role !== 'builder') return failure(`${label}: role must be builder.`);
      const error = validatePacket(taskSchema, packet, label, true);
      if (error) return failure(error);
      if (packet.workspace_shared) return failure(`${label}: shared workspace is not isolated.`);
      if (packet.other_writer_active) return failure(`${label}: another writer is active.`);
      if (typeof packet.worktree !== 'string' || packet.worktree.trim() === '') {
        return failure(`${label}: a non-empty worktree is required.`);
      }
      if (typeof packet.base_revision !== 'string' || packet.base_revision.trim() === '') {
        return failure(`${label}: a non-empty base_revision is required.`);
      }
    }
    if (taskA.task_id === taskB.task_id) return failure('Builder task IDs must be distinct.');
    if (taskA.base_revision !== taskB.base_revision) {
      return failure('Builder tasks must share the same base_revision.');
    }

    const windowsPaths = windowsPlatform || [
      taskA.repository, taskB.repository, taskA.worktree, taskB.worktree,
      ...taskA.scope, ...taskB.scope,
    ].some(hasWindowsSyntax);
    const worktreeA = normalizePath(taskA.worktree, 'task A worktree', windowsPaths);
    const worktreeB = normalizePath(taskB.worktree, 'task B worktree', windowsPaths);
    if (worktreeA === worktreeB) return failure('Builder worktrees are the same path.');
    const repositoryA = normalizePath(taskA.repository, 'task A repository', windowsPaths);
    const repositoryB = normalizePath(taskB.repository, 'task B repository', windowsPaths);
    if (repositoryA !== repositoryB) return failure('Builder tasks name different repositories.');

    const scopeA = taskA.scope.map((path) => normalizePath(path, 'task A scope', windowsPaths, true));
    const scopeB = taskB.scope.map((path) => normalizePath(path, 'task B scope', windowsPaths, true));
    const excludedA = (taskA.excluded_scope ?? []).map((path) => normalizePath(path, 'task A excluded_scope', windowsPaths, true));
    const excludedB = (taskB.excluded_scope ?? []).map((path) => normalizePath(path, 'task B excluded_scope', windowsPaths, true));
    for (const left of scopeA) {
      for (const right of scopeB) {
        if (pathsOverlap(left, right)) {
          return failure(`Owned scopes overlap: ${left} and ${right}.`);
        }
      }
    }

    if ((resultA === undefined) !== (resultB === undefined)) {
      return failure('Provide both Builder results or neither.');
    }
    if (resultA !== undefined) {
      for (const [label, task, result] of [
        ['result A', taskA, resultA], ['result B', taskB, resultB],
      ]) {
        const error = validatePacket(resultSchema, result, label, false);
        if (error) return failure(error);
        const pairErrors = validateTaskResult(task, result);
        if (pairErrors.length > 0) return failure(`${label}: ${pairErrors[0]}`);
      }

      const changedA = resultA.role_data.changed_paths.map((path) => normalizePath(path, 'result A changed_path', windowsPaths, true));
      const changedB = resultB.role_data.changed_paths.map((path) => normalizePath(path, 'result B changed_path', windowsPaths, true));
      for (const left of changedA) {
        for (const right of changedB) {
          if (pathsOverlap(left, right)) {
            return failure(`Reported changed paths overlap: ${left} and ${right}.`);
          }
        }
      }
      for (const [label, changed, owned, excluded] of [
        ['result A', changedA, scopeA, excludedA], ['result B', changedB, scopeB, excludedB],
      ]) {
        for (const path of changed) {
          if (!owned.some((scope) => pathWithinScope(path, scope))) {
            return failure(`${label}: changed path ${path} is outside owned scope.`);
          }
          if (excluded.some((scope) => pathWithinScope(path, scope))) {
            return failure(`${label}: changed path ${path} is in excluded scope.`);
          }
        }
      }
    }

    return { ok: true, reason: 'Packet fields and reported paths are consistent; Git worktrees and diffs were not inspected.' };
  } catch (error) {
    return failure(error.message);
  }
}

export async function checkParallelActual(taskA, taskB, resultA, resultB) {
  const packetCheck = checkParallelPackets(taskA, taskB, resultA, resultB, {
    windowsPlatform: process.platform === 'win32',
  });
  if (!packetCheck.ok) return packetCheck;

  try {
    const [actualA, actualB, declared] = await Promise.all([
      inspectGitWorktree(taskA.worktree, taskA.base_revision, taskA.target_revision, 'task A'),
      inspectGitWorktree(taskB.worktree, taskB.base_revision, taskB.target_revision, 'task B'),
      inspectGitRepository(taskA.repository, 'declared'),
    ]);
    const windowsPaths = process.platform === 'win32';
    if (normalizePath(actualA.worktree, 'task A worktree', windowsPaths)
      === normalizePath(actualB.worktree, 'task B worktree', windowsPaths)) {
      return failure('Builder worktrees resolve to the same real path.');
    }
    if (normalizePath(actualA.commonGitDir, 'task A Git common dir', windowsPaths)
      !== normalizePath(actualB.commonGitDir, 'task B Git common dir', windowsPaths)) {
      return failure('Builder worktrees do not belong to the same Git repository.');
    }
    if (normalizePath(actualA.commonGitDir, 'task A Git common dir', windowsPaths)
      !== normalizePath(declared.commonGitDir, 'declared Git common dir', windowsPaths)) {
      return failure('Builder worktrees do not belong to the declared repository.');
    }
    if (actualA.commit !== actualB.commit) {
      return failure('base_revision resolves to different commits across worktrees.');
    }

    for (const left of actualA.paths) {
      for (const right of actualB.paths) {
        if (pathsOverlap(left, right)) {
          return failure(`Actual changed paths overlap: ${left} and ${right}.`);
        }
      }
    }
    for (const [label, actual, task, result] of [
      ['task A', actualA, taskA, resultA], ['task B', actualB, taskB, resultB],
    ]) {
      const scopes = task.scope.map((path) => normalizePath(path, `${label} scope`, windowsPaths, true));
      const excluded = (task.excluded_scope ?? []).map((path) => normalizePath(path, `${label} excluded_scope`, windowsPaths, true));
      for (const path of actual.paths) {
        if (!scopes.some((scope) => pathWithinScope(path, scope))) {
          return failure(`${label}: actual changed path ${path} is outside owned scope.`);
        }
        if (excluded.some((scope) => pathWithinScope(path, scope))) {
          return failure(`${label}: actual changed path ${path} is in excluded scope.`);
        }
      }
      if (result !== undefined) {
        const claimed = new Set(result.role_data.changed_paths.map(
          (path) => normalizePath(path, `${label} reported changed_path`, windowsPaths, true),
        ));
        const missing = [...actual.paths].find((path) => !claimed.has(path));
        const invented = [...claimed].find((path) => !actual.paths.has(path));
        if (missing || invented) {
          return failure(`${label}: reported changed_paths do not match Git diff${missing ? `; missing ${missing}` : `; extra ${invented}`}.`);
        }
      }
    }
    return { ok: true, reason: 'Real Git worktrees and actual changed paths verified.' };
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
  const actual = args[0] === '--actual';
  const files = actual ? args.slice(1) : args;
  if (files.length !== 2 && files.length !== 4) {
    throw new TypeError('Usage: node .agents/harness/scripts/check-parallel.mjs [--actual] <task-a.json> <task-b.json> [<result-a.json> <result-b.json>]');
  }
  const packets = await Promise.all(files.map(readJson));
  const checked = actual
    ? await checkParallelActual(packets[0], packets[1], packets[2], packets[3])
    : checkParallelPackets(packets[0], packets[1], packets[2], packets[3], {
      windowsPlatform: process.platform === 'win32',
    });
  if (!checked.ok) {
    process.stderr.write(`Parallel check failed: ${checked.reason}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(actual
    ? 'Parallel Git worktree and changed-path check passed.\n'
    : 'Packet check passed; worktree isolation and actual changes were not verified.\n');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Parallel check error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
