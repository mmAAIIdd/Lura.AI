import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findSensitivePaths } from './schema.mjs';
import { productRoot } from './module-paths.mjs';

export const configPath = '.agents/checks.json';
const defaultTimeoutSeconds = 120;
const ignoredDirectories = new Set(['.git', 'node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', '__pycache__', '.venv', 'venv', '.next', '.cache', '.playwright-cli', '.playwright-mcp', 'test-results', 'playwright-report']);
export const guidancePaths = /^(?:\.agents|\.claude|\.codex|\.gemini|\.playwright-cli|\.playwright-mcp|project-context)\/|^(?:AGENTS|CLAUDE|GEMINI)\.md$/;
const secretFile = /(?:^|\/)(?:\.env(?:\.(?!example$|sample$|template$)[^/]+)?|[^/]+\.(?:pem|p12|pfx)|id_(?:rsa|ed25519))$/i;

function readText(path) {
  try { return readFileSync(path, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; }
}

function git(root, args) {
  const run = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 * 1024 });
  return run.status === 0 ? run.stdout : null;
}

export function listFiles(root) {
  const listed = git(root, ['ls-files', '-co', '--exclude-standard', '-z']);
  if (listed !== null) return [...new Set(listed.split('\0').filter(Boolean))].sort();
  const files = [];
  const visit = (folder, prefix) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) visit(join(folder, entry.name), `${prefix}${entry.name}/`);
      } else if (entry.isFile()) files.push(`${prefix}${entry.name}`);
    }
  };
  visit(root, '');
  return files.sort();
}

// Identifies the state of product files, so unchanged code is not checked twice.
export function productFingerprint(root) {
  const hash = createHash('sha256');
  for (const path of listFiles(root)) {
    if (guidancePaths.test(path)) continue;
    let state = 'missing';
    try {
      const info = statSync(join(root, path));
      state = `${info.size}:${info.mtimeMs}`;
    } catch { /* a deleted tracked file is part of the state */ }
    hash.update(`${path}\0${state}\n`);
  }
  return hash.digest('hex');
}

function packageManager(root) {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return { name: 'pnpm', setup: ['corepack enable', 'pnpm install --frozen-lockfile'] };
  if (existsSync(join(root, 'yarn.lock'))) return { name: 'yarn', setup: ['corepack enable', 'yarn install --frozen-lockfile'] };
  if (existsSync(join(root, 'bun.lock')) || existsSync(join(root, 'bun.lockb'))) return { name: 'bun', setup: ['npm install --global bun', 'bun install --frozen-lockfile'] };
  return { name: 'npm', setup: [existsSync(join(root, 'package-lock.json')) ? 'npm ci' : 'npm install'] };
}

export function detectChecks(root) {
  const checks = [];
  const setup = [];
  let notReady = null;
  const packageText = readText(join(root, 'package.json'));
  if (packageText !== null) {
    let metadata;
    try { metadata = JSON.parse(packageText); } catch (error) { throw new Error(`package.json: ${error.message}`); }
    const manager = packageManager(root);
    const scripts = metadata.scripts ?? {};
    const add = (script, on) => {
      const body = scripts[script];
      if (typeof body !== 'string' || !body.trim() || /no test specified/i.test(body)) return;
      checks.push({ name: script, command: `${manager.name} run ${script}`, on });
    };
    add('lint', ['stop', 'ci']);
    for (const script of ['typecheck', 'type-check']) add(script, ['stop', 'ci']);
    add('test', ['stop', 'ci']);
    add('build', ['ci']);
    const dependencies = Object.keys({ ...metadata.dependencies, ...metadata.devDependencies }).length;
    if (dependencies) {
      setup.push(...manager.setup);
      if (!existsSync(join(root, 'node_modules'))) notReady = `dependencies are not installed (${manager.setup.at(-1)})`;
    }
  } else if (listFiles(root).some((path) => /\.html?$/i.test(path) && !guidancePaths.test(path))) {
    checks.push({ name: 'static files', command: 'node .agents/harness/scripts/check-static.mjs', on: ['stop', 'ci'] });
  }
  if (existsSync(join(root, 'pytest.ini')) || /^\[tool\.pytest/m.test(readText(join(root, 'pyproject.toml')) ?? '')) {
    if (existsSync(join(root, 'requirements.txt'))) setup.push('python -m pip install -r requirements.txt');
    setup.push('python -m pip install pytest');
    checks.push({ name: 'pytest', command: 'python -m pytest -q', on: ['stop', 'ci'] });
  }
  return { setup, checks, notReady };
}

export function loadChecks(root) {
  const text = readText(join(root, configPath));
  if (text === null) return { ...detectChecks(root), source: 'detected' };
  let config;
  try { config = JSON.parse(text); } catch (error) { throw new Error(`${configPath}: ${error.message}`); }
  if (config?.version !== 1) throw new Error(`${configPath}: expected version 1`);
  if (config.checks === 'auto') return { ...detectChecks(root), source: 'detected' };
  const commands = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string' && item.trim());
  if (config.setup !== undefined && !commands(config.setup)) throw new Error(`${configPath}: setup must be a list of commands`);
  if (!Array.isArray(config.checks)) throw new Error(`${configPath}: checks must be "auto" or a list`);
  const names = new Set();
  const checks = config.checks.map((check, index) => {
    const label = `${configPath}: checks[${index}]`;
    if (typeof check?.name !== 'string' || !check.name.trim() || typeof check.command !== 'string' || !check.command.trim()) throw new Error(`${label} needs a name and a command`);
    if (names.has(check.name)) throw new Error(`${label} repeats the name ${check.name}`);
    names.add(check.name);
    const on = check.on ?? ['stop', 'ci'];
    if (!Array.isArray(on) || !on.length || on.some((item) => !['stop', 'ci'].includes(item))) throw new Error(`${label}.on accepts "stop" and "ci"`);
    if (check.timeout_seconds !== undefined && !(Number.isInteger(check.timeout_seconds) && check.timeout_seconds > 0 && check.timeout_seconds <= 3600)) throw new Error(`${label}.timeout_seconds must be 1 to 3600`);
    return { name: check.name, command: check.command, on, timeout_seconds: check.timeout_seconds };
  });
  return { setup: config.setup ?? [], checks, notReady: null, source: configPath };
}

function stopTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  else try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it already exited */ }
}

export function runCommand(root, command, timeoutSeconds = defaultTimeoutSeconds) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(command, {
      cwd: root, shell: true, windowsHide: true, detached: process.platform !== 'win32',
      env: { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let timedOut = false;
    const collect = (chunk) => { output = (output + chunk).slice(-20_000); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const timer = setTimeout(() => { timedOut = true; stopTree(child); }, timeoutSeconds * 1000);
    const finish = (code) => {
      clearTimeout(timer);
      done({ ok: !timedOut && code === 0, code, timedOut, output: output.trim(), ms: Date.now() - started });
    };
    child.on('error', (error) => { collect(error.message); finish(null); });
    child.on('close', finish);
  });
}

export function trackedSecrets(root) {
  const listed = git(root, ['ls-files', '-z']);
  if (listed === null) return null;
  const found = [];
  for (const path of listed.split('\0').filter(Boolean)) {
    if (secretFile.test(path)) { found.push(`${path}: secret file is tracked by Git`); continue; }
    if (guidancePaths.test(path)) continue;
    try {
      if (statSync(join(root, path)).size > 1024 * 1024) continue;
      const text = readFileSync(join(root, path), 'utf8');
      if (!text.includes('\0') && findSensitivePaths(text).length) found.push(`${path}: contains what looks like a key`);
    } catch { /* a deleted tracked file has nothing to scan */ }
  }
  return found;
}

export async function runChecks(root, { mode = 'stop', onResult = () => {} } = {}) {
  const loaded = loadChecks(root);
  const selected = loaded.checks.filter((check) => check.on.includes(mode));
  const results = [];
  const record = (result) => { results.push(result); onResult(result); };
  const secrets = trackedSecrets(root);
  if (secrets) record({ name: 'tracked secrets', builtin: true, ok: secrets.length === 0, output: secrets.join('\n'), ms: 0 });
  if (mode === 'ci') {
    for (const command of loaded.setup) {
      const result = await runCommand(root, command, 900);
      if (!result.ok) { record({ name: 'setup', command, ...result }); return { results, ran: 0, notReady: null }; }
    }
  } else if (loaded.notReady && selected.length) {
    return { results, ran: 0, notReady: loaded.notReady };
  }
  let ran = 0;
  for (const check of selected) {
    ran += 1;
    record({ name: check.name, command: check.command, ...await runCommand(root, check.command, check.timeout_seconds) });
  }
  return { results, ran, notReady: null };
}

export function describe(result) {
  const reason = result.ok ? 'passed' : result.timedOut ? 'timed out' : `failed${Number.isInteger(result.code) ? ` (exit ${result.code})` : ''}`;
  return `${result.name}: ${reason}${result.command ? ` [${result.command}]` : ''}`;
}

async function main(args) {
  if (args.some((arg) => !['--ci', '--list'].includes(arg)) || args.length > 1) {
    throw new TypeError('Usage: node .agents/harness/scripts/run-checks.mjs [--ci | --list]');
  }
  if (args[0] === '--list') {
    process.stdout.write(`${JSON.stringify(loadChecks(productRoot), null, 2)}\n`);
    return;
  }
  const ci = args[0] === '--ci';
  const { results, ran, notReady } = await runChecks(productRoot, {
    mode: ci ? 'ci' : 'stop',
    onResult: (result) => process.stdout.write(`${describe(result)}\n${result.ok ? '' : `${result.output}\n`}`),
  });
  if (results.some((result) => !result.ok)) process.exitCode = 1;
  else if (ran === 0) {
    const message = notReady ? `No product check ran: ${notReady}.` : `No product check is configured. Add test, lint or typecheck to package.json, or list commands in ${configPath}.`;
    process.stdout.write(`${ci ? '::warning::' : ''}${message}\n`);
    if (!ci) process.exitCode = 3;
  }
  // Agents often append `echo $?`; printing the status keeps the command simple.
  process.stdout.write(`Exit status: ${process.exitCode ?? 0}\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Check runner error: ${error.message}\n`);
    process.exitCode = 2;
  }
}
