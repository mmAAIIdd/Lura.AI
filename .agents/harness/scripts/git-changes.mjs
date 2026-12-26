import { spawnSync } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';

export function normalizeGitPath(value, label, windowsPaths = process.platform === 'win32', fromGit = false) {
  if (fromGit && process.platform !== 'win32' && value.includes('\\')) {
    throw new TypeError(`${label} contains an ambiguous backslash in a Git filename.`);
  }
  const source = value.replaceAll('\\', '/');
  if (!source.trim() || source.startsWith('/') || /^[A-Za-z]:/.test(source)
    || source.split('/').includes('..')) {
    throw new TypeError(`${label} must be a concrete repository-relative path.`);
  }
  const path = source.split('/').filter((part) => part && part !== '.').join('/');
  if (!path || ['*', '?', '[', ']', '{', '}'].some((character) => path.includes(character))) {
    throw new TypeError(`${label} must be a concrete repository-relative path.`);
  }
  return windowsPaths ? path.toLowerCase() : path;
}

function sameAbsolutePath(left, right) {
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function runGit(worktree, args) {
  const environment = { ...process.env };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) {
    delete environment[name];
  }
  environment.GIT_OPTIONAL_LOCKS = '0';
  const run = spawnSync('git', ['-C', worktree, ...args], {
    encoding: 'utf8',
    env: environment,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  if (run.error) throw new Error(`Git unavailable or failed to start: ${run.error.message}`);
  if (run.status !== 0) {
    const detail = run.stderr.trim() || `exit status ${run.status}`;
    throw new Error(`git ${args[0]} failed: ${detail}`);
  }
  return run.stdout;
}

export async function inspectGitRepository(path, label) {
  const repository = await realpath(resolve(path));
  const topLevel = await realpath(runGit(repository, ['rev-parse', '--show-toplevel']).trim());
  if (!sameAbsolutePath(repository, topLevel)) {
    throw new Error(`${label}: repository is not a Git worktree root.`);
  }
  const commonGitPath = runGit(repository, ['rev-parse', '--git-common-dir']).trim();
  return {
    repository,
    commonGitDir: await realpath(resolve(repository, commonGitPath)),
  };
}

export async function inspectGitWorktree(path, baseRevision, targetRevision, label) {
  const { repository: worktree, commonGitDir } = await inspectGitRepository(path, label);
  if (typeof baseRevision !== 'string' || !baseRevision.trim()) {
    throw new Error(`${label}: a non-empty base_revision is required.`);
  }
  const commit = runGit(worktree, [
    'rev-parse', '--verify', '--end-of-options', `${baseRevision}^{commit}`,
  ]).trim();
  runGit(worktree, ['merge-base', '--is-ancestor', commit, 'HEAD']);
  if (targetRevision != null) {
    const target = runGit(worktree, [
      'rev-parse', '--verify', '--end-of-options', `${targetRevision}^{commit}`,
    ]).trim();
    const head = runGit(worktree, ['rev-parse', 'HEAD']).trim();
    if (target !== head) throw new Error(`${label}: target_revision does not match worktree HEAD.`);
  }
  const gitlinks = runGit(worktree, ['ls-files', '--stage', '-z']).split('\0').filter(Boolean)
    .filter((entry) => entry.startsWith('160000 '))
    .map((entry) => entry.slice(entry.indexOf('\t') + 1));
  for (const path of gitlinks) {
    const status = runGit(worktree, [
      'status', '--porcelain=v1', '-z', '--ignore-submodules=none', '--untracked-files=all', '--', path,
    ]);
    if (status) throw new Error(`${label}: changed submodule ${path} cannot be verified by this path guard.`);
  }
  const tracked = runGit(worktree, [
    'diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', commit, '--',
  ]);
  const untracked = runGit(worktree, ['ls-files', '--others', '--exclude-standard', '-z']);
  const paths = new Set(`${tracked}${untracked}`.split('\0').filter(Boolean).map(
    (name) => normalizeGitPath(name, `${label} actual changed_path`, process.platform === 'win32', true),
  ));
  return { worktree, commonGitDir, commit, paths };
}
