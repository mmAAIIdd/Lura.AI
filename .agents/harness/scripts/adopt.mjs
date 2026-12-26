import { createHash } from 'node:crypto';
import { readFile, readdir, lstat, realpath, mkdir, rm, rmdir, stat, writeFile, appendFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { adapterDrift, expectedAdapters } from './generate-adapters.mjs';
import { validateStructure } from './validate.mjs';
import { profileOf, selectSkills } from './skill-profiles.mjs';
import { contextTemplates } from './context-templates.mjs';
import { mergeGitignore, mergeMcp, mergeSettings } from './product-setup.mjs';
import { configPath } from './run-checks.mjs';

import { moduleRoot as sourceRoot, productRoot, modulePrefix, ownedPath, contextDirectory, contextNames } from './module-paths.mjs';
const metadata = JSON.parse(await readFile(join(sourceRoot, 'module.json'), 'utf8'));
const skillNames = new Set(metadata.skill_catalog);
const topLevelFiles = ['AGENTS.md', 'module.json'];
const runtimeScripts = new Set(['harness.mjs', 'live-smoke.mjs', 'runtime-engine.mjs', 'runtime-store.mjs', 'runtime-provider.mjs', 'runtime-process.mjs', 'runtime-workspace.mjs', 'runtime-files.mjs', 'runtime-acceptance.mjs']);
const fileGroups = [
  ['agents', (name) => name.endsWith('.md')],
  ['adapters', (name) => ['manifest.json', 'skills.lock.json', 'claude-settings.json', 'mcp.json', 'agent-checks.yml'].includes(name)],
  ['commands', (name) => name.endsWith('.md')],
  ['contracts', (name) => name.endsWith('.md') || name.endsWith('.json')],
  ['docs', (name) => name.endsWith('.md')],
  ['docs/providers', (name) => name.endsWith('.md')],
  ['scripts', (name) => name.endsWith('.mjs')],
  ['.codex/agents', (name) => name.endsWith('.toml')],
  ['.claude/agents', (name) => name.endsWith('.md')],
  ['.claude/commands', (name) => name.endsWith('.md')],
  ['.gemini/agents', (name) => name.endsWith('.md')],
];
const productContextPaths = new Set(contextNames.map((name) => `${contextDirectory}/${name}`));
// The installer creates these once. After that they belong to the product.
const workflowPath = '.github/workflows/agent-checks.yml';
const productOwnedPaths = new Set([configPath, workflowPath]);
const ignoredNames = /(?:\.tmp|\.temp|\.log|\.bak|\.orig|\.rej|~)$/i;
const ignoredDirectories = new Set(['node_modules', '__pycache__', 'tmp', 'temp', 'dist', 'build', '.git']);

const recordPath = `${modulePrefix}/installed.json`;
const backupFolder = '.agents/backup';

// Git may check a text file out with CRLF; that is not a change.
function sameText(first, second) {
  return first.equals(second) || first.toString('latin1').replaceAll('\r\n', '\n') === second.toString('latin1').replaceAll('\r\n', '\n');
}

function fingerprint(content) {
  return createHash('sha256').update(content.toString('latin1').replaceAll('\r\n', '\n')).digest('hex');
}

function normalized(path) {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

function inside(parent, child) {
  const rest = relative(normalized(parent), normalized(child));
  return rest === '' || (rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
}

async function statOrNull(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function followingStatOrNull(path) {
  try {
    return await stat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function addSourceFile(files, relativePath) {
  const absolute = ownedPath(sourceRoot, relativePath);
  if (!inside(productRoot, absolute)) throw new Error(`Source path escapes harness: ${relativePath}`);
  const stat = await lstat(absolute);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Expected regular source file: ${relativePath}`);
  files.set(relativePath.replaceAll('\\', '/'), await readFile(absolute));
}

async function addDirectFiles(files, folder, accept) {
  for (const entry of await readdir(ownedPath(sourceRoot, folder), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(`Source link is not portable: ${folder}/${entry.name}`);
    if (entry.isFile() && accept(entry.name) && !ignoredNames.test(entry.name)) {
      await addSourceFile(files, `${folder}/${entry.name}`);
    }
  }
}

async function addSkillFolder(files, folder, skillName) {
  const skillRoot = join(ownedPath(sourceRoot, folder), skillName);
  const entries = await readdir(skillRoot, { withFileTypes: true });
  if (entries.length === 0) return;
  if (!(await statOrNull(join(skillRoot, 'SKILL.md')))?.isFile()) {
    throw new Error(`Nonempty Skill directory lacks SKILL.md: ${folder}/${skillName}`);
  }
  const visit = async (relativeFolder) => {
    for (const entry of await readdir(ownedPath(sourceRoot, relativeFolder), { withFileTypes: true })) {
      const path = `${relativeFolder}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`Source link is not portable: ${path}`);
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) await visit(path);
      } else if (entry.isFile() && !ignoredNames.test(entry.name)) {
        await addSourceFile(files, path);
      }
    }
  };
  await visit(`${folder}/${skillName}`);
}

async function sourceFiles(withRuntime, selected) {
  if (withRuntime) {
    for (const name of runtimeScripts) {
      if (!(await statOrNull(join(sourceRoot, 'scripts', name)))?.isFile()) {
        throw new Error('This module copy has no complete runtime extension. Install --with-runtime from the full distribution.');
      }
    }
  }
  const drift = adapterDrift();
  if (drift.length) throw new Error(`Source adapters are out of sync; run node .agents/harness/scripts/generate-adapters.mjs first: ${drift.join(', ')}`);
  const files = new Map();
  for (const path of topLevelFiles) await addSourceFile(files, path);
  if (selected.length !== metadata.skill_catalog.length) {
    files.set('module.json', Buffer.from(JSON.stringify({ ...metadata, partial_skill_catalog: true, skill_catalog: selected }, null, 2) + '\n'));
  }
  for (const [folder, accept] of fileGroups) await addDirectFiles(files, folder, (name) => accept(name) && (folder !== 'scripts' || withRuntime || !runtimeScripts.has(name)) && (!folder.startsWith('.') || (expectedAdapters().has(`${folder}/${name}`) && (!folder.includes('skills') || selected.includes(name)))));
  if (selected.length !== metadata.skill_catalog.length) {
    const lock = JSON.parse(files.get('adapters/skills.lock.json'));
    lock.files = lock.files.filter((file) => selected.includes(file.path.split('/')[2]));
    if (lock.additional_sources) lock.additional_sources = lock.additional_sources.filter(({ name }) => selected.includes(name));
    files.set('adapters/skills.lock.json', Buffer.from(JSON.stringify(lock, null, 2) + '\n'));
  }
  for (const entry of await readdir(ownedPath(sourceRoot, '.agents/skills'), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(`Source link is not portable: .agents/skills/${entry.name}`);
    if (!entry.isDirectory() || !skillNames.has(entry.name) || !selected.includes(entry.name)) continue;
    await addSkillFolder(files, '.agents/skills', entry.name);
  }
  for (const entry of await readdir(ownedPath(sourceRoot, '.claude/skills'), { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(`Source link is not portable: .claude/skills/${entry.name}`);
    if (!entry.isDirectory() || !skillNames.has(entry.name) || !selected.includes(entry.name)) continue;
    await addSkillFolder(files, '.claude/skills', entry.name);
  }
  const destinations = new Map([...files].map(([path, content]) => [path.startsWith('.') ? path : `${modulePrefix}/${path}`, content]));
  for (const name of contextNames) destinations.set(`${contextDirectory}/${name}`, Buffer.from(contextTemplates[name]));
  destinations.set(configPath, Buffer.from(`${JSON.stringify({ version: 1, checks: 'auto' }, null, 2)}\n`));
  destinations.set(workflowPath, files.get('adapters/agent-checks.yml'));
  return destinations;
}

async function inspectDestination(root, relativePath, content, preserveExisting = false) {
  const destination = resolve(root, relativePath);
  if (!inside(root, destination)) throw new Error(`Target path escapes repository: ${relativePath}`);
  let parent = dirname(destination);
  while (inside(root, parent) && parent !== root) {
    const stat = await statOrNull(parent);
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) return 'blocked';
    parent = dirname(parent);
  }
  const stat = await statOrNull(destination);
  if (!stat) return 'create';
  if (!stat.isFile() || stat.isSymbolicLink()) return 'blocked';
  if (preserveExisting) return 'equal';
  return sameText(await readFile(destination), content) ? 'equal' : 'collision';
}

async function semanticConflicts(root) {
  const conflicts = [];
  for (const directory of [contextDirectory, `${modulePrefix}/context`]) {
    const contextRoot = join(root, directory);
    if (!(await statOrNull(contextRoot))?.isDirectory()) continue;
    for (const entry of await readdir(contextRoot, { withFileTypes: true })) {
      if (/^(?:CURRENT_STATE|LIVE_STATE|STATUS|STATE)\.md$/i.test(entry.name)) {
        conflicts.push(`${directory}/${entry.name}`);
      } else if (directory !== contextDirectory && contextNames.includes(entry.name)) {
        conflicts.push(`${directory}/${entry.name} (migrate existing memory to ${contextDirectory}/ first; see docs/adoption.md)`);
      }
    }
  }

  const legacySkills = join(root, modulePrefix, 'skills');
  if ((await followingStatOrNull(legacySkills))?.isDirectory()) {
    for (const entry of await readdir(legacySkills, { withFileTypes: true })) {
      if (entry.name === 'SKILL.md'
        || (entry.isDirectory() && await followingStatOrNull(join(legacySkills, entry.name, 'SKILL.md')))) {
        conflicts.push(`${modulePrefix}/skills/${entry.name}${entry.name === 'SKILL.md' ? '' : '/SKILL.md'}`);
      }
    }
  }
  return conflicts;
}

async function readJson(root, path) {
  if (!(await statOrNull(join(root, path)))?.isFile()) return null;
  try { return JSON.parse(await readFile(join(root, path), 'utf8')); } catch (error) { throw new Error(`${path} is not valid JSON (${error.message})`); }
}

// Files an earlier version installed that the new one no longer has.
async function obsoleteFiles(root, files, oldSkills) {
  const found = [];
  const visit = async (folder, accept = () => true) => {
    if (!(await statOrNull(join(root, folder)))?.isDirectory()) return;
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      const path = `${folder}/${entry.name}`;
      if (entry.isDirectory()) await visit(path, accept);
      else if (entry.isFile() && !files.has(path) && await accept(path)) found.push(path);
    }
  };
  await visit(modulePrefix, (path) => path !== recordPath);
  for (const name of oldSkills) for (const folder of ['.agents/skills', '.claude/skills']) await visit(`${folder}/${name}`);
  const generated = async (path) => /Generated from (?:\.agents\/harness\/)?(?:agents|commands)\//.test(await readFile(join(root, path), 'utf8'));
  for (const folder of ['.claude/agents', '.claude/commands', '.codex/agents', '.gemini/agents']) await visit(folder, generated);
  return found;
}

// Reads a product file, plans its merged text and leaves the write to adopt().
async function planMerges(root, plans) {
  const merges = [];
  const conflicts = [];
  for (const [path, merge] of plans) {
    const state = await inspectDestination(root, path, Buffer.alloc(0));
    const info = await statOrNull(join(root, path));
    if (state === 'blocked') { conflicts.push(path); continue; }
    const before = info ? await readFile(join(root, path), 'utf8') : null;
    try {
      const content = merge(before);
      merges.push({ path, before, content });
    } catch (error) { conflicts.push(error.message); }
  }
  return { merges, conflicts };
}

export async function adopt(target, { dryRun = false, withRuntime = false, profile, mcp = [], sandbox = false, update = false } = {}) {
  if (typeof target !== 'string' || !target.trim()) throw new TypeError('A target directory is required.');
  const targetRoot = await realpath(resolve(target));
  const sourceRealRoot = await realpath(productRoot);
  if (!(await lstat(targetRoot)).isDirectory()) throw new Error('Target must be an existing directory.');
  if (inside(sourceRealRoot, targetRoot) || inside(targetRoot, sourceRealRoot)) {
    throw new Error('Source and target directories must not overlap.');
  }

  const { errors } = await validateStructure();
  if (errors.length > 0) {
    throw new Error(`Source harness validation failed; no files written:\n${errors.map((error) => `  ${error}`).join('\n')}`);
  }

  const metadataPath = `${modulePrefix}/module.json`;
  // Without --update an unreadable file is reported below with the other conflicts.
  const installed = await readJson(targetRoot, metadataPath).catch((error) => { if (update) throw error; return null; });
  update &&= Boolean(installed);
  const record = update ? await readJson(targetRoot, recordPath) : null;
  const oldSkills = (Array.isArray(installed?.skill_catalog) ? installed.skill_catalog : []).filter((name) => /^[a-z0-9-]+$/.test(name));
  if (update) {
    profile ??= record?.profile ?? profileOf(oldSkills, metadata.skill_catalog);
    withRuntime ||= Boolean(await statOrNull(join(targetRoot, modulePrefix, 'scripts/harness.mjs')));
  }
  profile ??= 'core';
  const selected = selectSkills(metadata.skill_catalog, profile, metadata.partial_skill_catalog === true);
  const files = await sourceFiles(withRuntime, selected);
  const settingsTemplate = JSON.parse(await readFile(join(sourceRoot, 'adapters/claude-settings.json'), 'utf8'));
  const mcpCatalog = JSON.parse(await readFile(join(sourceRoot, 'adapters/mcp.json'), 'utf8'));
  const unknownServers = mcp.filter((name) => !Object.hasOwn(mcpCatalog, name));
  if (unknownServers.length) throw new Error(`Unknown MCP server: ${unknownServers.join(', ')}. Available: ${Object.keys(mcpCatalog).join(', ')}.`);
  const create = [];
  const equal = [];
  const collisions = [];
  const replace = [];
  const planReplace = async (path, content) => {
    const before = await readFile(join(targetRoot, path));
    replace.push({ path, before, content, backup: record?.files?.[path] !== fingerprint(before) });
  };
  const keepMemory = await inspectDestination(targetRoot, metadataPath, files.get(metadataPath)) === 'equal';
  for (const [path, content] of files) {
    const state = await inspectDestination(targetRoot, path, content, productOwnedPaths.has(path) || ((keepMemory || update) && productContextPaths.has(path)));
    if (state === 'create') create.push([path, content]);
    else if (state === 'equal') equal.push(path);
    else if (state === 'collision' && update) await planReplace(path, content);
    else collisions.push(path);
  }
  const append = [];
  for (const [path, block] of Object.entries(entrypointBlocks())) {
    const state = await inspectDestination(targetRoot, path, Buffer.from(block));
    if (state === 'blocked') collisions.push(path);
    else if (state === 'collision') {
      const destination = join(targetRoot, path);
      const before = await readFile(destination, 'utf8');
      const normalized = before.replaceAll('\r\n', '\n');
      const markers = normalized.match(/<!-- agent-module:(?:begin|end) -->/g) ?? [];
      if (markers.length === 2 && ('\n' + normalized + '\n').includes('\n' + block.trimEnd() + '\n')) {
        equal.push(path);
        continue;
      }
      if (update && markers.length === 2 && markers[0].includes('begin')) {
        const content = before.replace(/<!-- agent-module:begin -->[\s\S]*<!-- agent-module:end -->/, () => (before.includes('\r\n') ? block.trimEnd().replaceAll('\n', '\r\n') : block.trimEnd()));
        replace.push({ path, before: Buffer.from(before), content: Buffer.from(content), backup: false });
        continue;
      }
      if (markers.length) { collisions.push(path); continue; }
      const newline = before.includes('\r\n') ? '\r\n' : '\n';
      append.push({ path, before, content: (before.endsWith('\n') ? newline : newline + newline) + block.replaceAll('\n', newline) });
    } else if (state === 'create') create.push([path, Buffer.from(block)]);
    else equal.push(path);
  }
  const { merges, conflicts } = await planMerges(targetRoot, [
    ['.claude/settings.json', (before) => mergeSettings(before, settingsTemplate, { sandbox, update })],
    ['.gitignore', mergeGitignore],
    ...(mcp.length ? [['.mcp.json', (before) => mergeMcp(before, mcpCatalog, mcp)]] : []),
  ]);
  collisions.push(...conflicts);
  const merged = merges.filter((item) => item.before !== null && item.content !== item.before);
  for (const item of merges) {
    if (item.before === null) create.push([item.path, Buffer.from(item.content)]);
    else if (item.content === item.before) equal.push(item.path);
  }
  if (collisions.length) {
    const hint = installed && !update ? '\nThe module is already installed here. Add --update to replace its files; your changes to them are kept in .agents/backup/.' : '';
    throw new Error(`Existing files differ or block installation; no files written:\n${collisions.map((path) => `  ${path}`).join('\n')}${hint}`);
  }
  const remove = [];
  if (update) {
    for (const path of await obsoleteFiles(targetRoot, files, new Set([...oldSkills, ...selected]))) {
      const before = await readFile(join(targetRoot, path));
      remove.push({ path, before, backup: record?.files?.[path] !== fingerprint(before) });
    }
  }
  // Lets a later update tell the module's own files from files changed in the product.
  const owned = [...files].filter(([path]) => !productOwnedPaths.has(path) && !productContextPaths.has(path));
  const recordText = `${JSON.stringify({ version: 1, profile, files: Object.fromEntries(owned.map(([path, content]) => [path, fingerprint(content)])) }, null, 2)}\n`;
  const recordChanged = (await readFile(join(targetRoot, recordPath), 'utf8').catch(() => null)) !== recordText;
  const semantic = await semanticConflicts(targetRoot);
  if (semantic.length) {
    throw new Error(`Existing live-state or legacy Skill files conflict with harness validation; no files written:\n${semantic.map((path) => `  ${path}`).join('\n')}`);
  }
  const backups = [...replace, ...remove].filter((item) => item.backup);
  const backupPath = `${backupFolder}/${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`;
  if (!dryRun) {
    for (const item of [...replace, ...remove]) {
      if (!(await readFile(join(targetRoot, item.path))).equals(item.before)) throw new Error(`File changed during installation: ${item.path}`);
    }
    for (const item of backups) {
      const destination = join(targetRoot, backupPath, item.path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, item.before, { flag: 'wx' });
    }
    if (backups.length) await writeFile(join(targetRoot, backupFolder, '.gitignore'), '*\n');
    for (const item of replace) await writeFile(join(targetRoot, item.path), item.content);
    for (const item of remove) {
      await rm(join(targetRoot, item.path));
      // Leaves no empty Skill folder behind; a folder with other files stays.
      for (let folder = dirname(item.path); folder.split('/').length > 2; folder = dirname(folder)) {
        try { await rmdir(join(targetRoot, folder)); } catch { break; }
      }
    }
    for (const [path, content] of create) {
      const destination = resolve(targetRoot, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content, { flag: 'wx' });
    }
    for (const item of append) {
      const destination = join(targetRoot, item.path);
      if (await readFile(destination, 'utf8') !== item.before) throw new Error(`Entrypoint changed during installation: ${item.path}`);
      await appendFile(destination, item.content, 'utf8');
    }
    for (const item of merged) {
      const destination = join(targetRoot, item.path);
      if (await readFile(destination, 'utf8') !== item.before) throw new Error(`File changed during installation: ${item.path}`);
      await writeFile(destination, item.content, 'utf8');
    }
    if (recordChanged) await writeFile(join(targetRoot, recordPath), recordText);
  }
  return { replace: replace.map((item) => item.path), remove: remove.map((item) => item.path), backups: backups.map((item) => item.path), backupPath, create: create.map(([path]) => path), equal, append: append.map((item) => item.path), merged: merged.map((item) => item.path), dryRun, withRuntime, profile };
}

export function entrypointBlocks() {
  const begin = '<!-- agent-module:begin -->';
  const end = '<!-- agent-module:end -->';
  return {
    'AGENTS.md': `${begin}\nRead [.agents/harness/AGENTS.md](.agents/harness/AGENTS.md) and follow the module's role, task and Skill rules. An explicitly assigned delegated role is authoritative; only a session without an assigned role is the root Orchestrator. Preserve product-specific requirements and actual client permissions.\n${end}\n`,
    'CLAUDE.md': `${begin}\n@AGENTS.md\n@.agents/harness/AGENTS.md\n${end}\n`,
    'GEMINI.md': `${begin}\n@./AGENTS.md\n@./.agents/harness/AGENTS.md\n${end}\n`,
  };
}

export async function main(args) {
  const [target, ...flags] = args;
  const profileFlags = flags.filter((flag) => flag.startsWith('--profile='));
  const mcpFlags = flags.filter((flag) => flag.startsWith('--mcp='));
  if (!target || flags.some((flag) => !['--dry-run', '--with-runtime', '--sandbox', '--update'].includes(flag) && !flag.startsWith('--profile=') && !flag.startsWith('--mcp=')) || new Set(flags).size !== flags.length || profileFlags.length > 1 || mcpFlags.length > 1) {
    throw new TypeError('Usage: node install.mjs <product-directory> [--dry-run] [--with-runtime] [--profile=core|all|web,database] [--mcp=playwright,supabase] [--sandbox] [--update]');
  }
  const result = await adopt(target, { dryRun: flags.includes('--dry-run'), withRuntime: flags.includes('--with-runtime'), update: flags.includes('--update'), profile: profileFlags[0]?.slice('--profile='.length), mcp: mcpFlags[0]?.slice('--mcp='.length).split(',') ?? [], sandbox: flags.includes('--sandbox') });
  // An agent may run this command, so a real run lists only files outside the module's own folders.
  const visible = (path) => result.dryRun || !/^\.(?:agents|claude|codex|gemini)\//.test(path) || path === '.claude/settings.json' || path === configPath;
  for (const path of result.create.filter(visible)) process.stdout.write(`${result.dryRun ? 'would create' : 'created'} ${path}\n`);
  for (const path of result.replace.filter(visible)) process.stdout.write(`${result.dryRun ? 'would update' : 'updated'} ${path}\n`);
  for (const path of result.remove.filter(visible)) process.stdout.write(`${result.dryRun ? 'would remove' : 'removed'} ${path}\n`);
  if (result.backups.length) {
    const names = result.backups.slice(0, 10).join(', ') + (result.backups.length > 10 ? ', ...' : '');
    process.stdout.write(`${result.dryRun ? 'would keep' : 'kept'} the previous version of ${result.backups.length} files in ${result.backupPath}/: ${names}\n`);
  }
  for (const path of result.append) process.stdout.write(`${result.dryRun ? 'would append module registration to' : 'registered module in'} ${path}\n`);
  for (const path of result.merged) process.stdout.write(`${result.dryRun ? 'would merge settings into' : 'merged settings into'} ${path}\n`);
  if (result.dryRun) for (const path of result.equal) process.stdout.write(`unchanged ${path}\n`);
  process.stdout.write(`${result.dryRun ? 'Dry run' : 'Adoption'} complete: ${result.create.length} new, ${result.equal.length} unchanged, ${result.append.length} registrations, ${result.merged.length} merged, ${result.replace.length} updated, ${result.remove.length} removed.\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Adoption error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
