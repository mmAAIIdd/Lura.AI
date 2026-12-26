import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findSensitivePaths, validateSchema, validateTaskPacket, validateTaskResult } from './schema.mjs';

import { moduleRoot as projectRoot, ownedPath, ownerRoot, contextDirectory, contextNames } from './module-paths.mjs';
const memoryFiles = contextNames.map((name) => `${contextDirectory}/${name}`);
const requiredFiles = [
  'AGENTS.md', 'module.json', 'CLAUDE.md', 'GEMINI.md',
  ...memoryFiles,
  'docs/workflow.md', 'docs/delegation.md', 'docs/capabilities.md',
  'agents/orchestrator.md', 'agents/scout.md', 'agents/builder.md',
  'agents/verifier.md', 'agents/auditor.md',
  'agents/code_reviewer.md', 'agents/ui_ux_reviewer.md',
  'agents/security_reviewer.md', 'agents/database_reviewer.md',
  'agents/code_optimizer.md',
  'adapters/manifest.json', 'contracts/task.schema.json', 'contracts/result.schema.json',
  'docs/adoption.md', 'docs/native-smoke.md', 'docs/skills.md',
  'docs/providers/claude.md', 'docs/providers/openai.md', 'docs/providers/gemini.md',
  'scripts/generate-adapters.mjs', 'scripts/schema.mjs', 'scripts/check-contract.mjs',
  'scripts/module-paths.mjs', 'scripts/route.mjs', 'scripts/context-audit.mjs', 'scripts/adopt.mjs', 'scripts/validate.mjs',
  'scripts/git-changes.mjs', 'scripts/check-builder.mjs', 'scripts/check-parallel.mjs',
  'scripts/run-checks.mjs', 'scripts/check-static.mjs', 'scripts/hook-guard.mjs', 'scripts/hook-checks.mjs', 'scripts/product-setup.mjs',
  'adapters/claude-settings.json', 'adapters/mcp.json', 'adapters/agent-checks.yml',
  'commands/spec.md', 'commands/team.md', 'commands/check.md', 'commands/handoff.md',
  'contracts/runtime-plan.schema.json', 'docs/autonomous-runtime.md',
];
const specialistNames = [
  'code_reviewer', 'ui_ux_reviewer', 'security_reviewer',
  'database_reviewer', 'code_optimizer',
];
const roleNames = ['scout', 'builder', 'verifier', 'auditor', ...specialistNames];
const readOnlyReviewers = new Set(['scout', 'verifier', 'auditor', ...specialistNames]);
const knownCapabilities = new Set(['read', 'search', 'diff', 'edit', 'execute_checks', 'external_read']);
// Named one by one: a subagent loads every listed definition, and tools that run arbitrary code stay out.
const browserTools = [
  ...['preview_start', 'navigate', 'read_page', 'find', 'computer', 'form_input', 'javascript_tool', 'resize_window', 'read_console_messages'].map((name) => `mcp__Claude_Browser__${name}`),
  ...['navigate', 'snapshot', 'click', 'type', 'select_option', 'press_key', 'handle_dialog', 'evaluate', 'resize', 'take_screenshot', 'console_messages', 'wait_for'].map((name) => `mcp__playwright__browser_${name}`),
];
const toolCapabilities = {
  claude: { Read: 'read', Grep: 'search', Glob: 'search', Edit: 'edit', Write: 'edit', Bash: 'execute_checks', ...Object.fromEntries(browserTools.map((name) => [name, 'execute_checks'])) },
  gemini: { read_file: 'read', grep_search: 'search', glob: 'search', replace: 'edit', write_file: 'edit', run_shell_command: 'execute_checks' },
};
const requiredCapabilities = {
  scout: ['read', 'search', 'diff'],
  builder: ['read', 'search', 'diff', 'edit', 'execute_checks'],
  verifier: ['read', 'search', 'diff'],
  auditor: ['read', 'search', 'diff'],
  ...Object.fromEntries(specialistNames.map((name) => [name, ['read', 'search', 'diff']])),
};
// Claude can grant a role more than the portable profile only where a hook enforces the limit.
const extraClaudeCapabilities = { verifier: ['execute_checks'] };
const claudeModes = Object.fromEntries(roleNames.map((name) => [name, ['builder', 'verifier'].includes(name) ? 'default' : 'plan']));
const effortLevels = new Set(['low', 'medium', 'high', 'xhigh', 'max']);
const placeholderPattern = /\[(?:Вставь сюда[^\]]*|insert [^\]]* here|TODO|TBD)\]|\{\{\s*(?:TODO|INSERT|[A-Z][A-Z0-9_]+)\s*\}\}|<TODO>|YOUR_[A-Z_]+_HERE/;

function normalized(path) {
  return path.split(sep).join('/');
}

function inside(folder, path) {
  const rest = relative(folder, path);
  return rest === '' || (!rest.startsWith(`..${sep}`) && rest !== '..' && !isAbsolute(rest));
}

function readText(root, path, errors) {
  try {
    return readFileSync(ownedPath(root, path), 'utf8');
  } catch (error) {
    errors.push(`Cannot read ${path}: ${error.code ?? error.message}`);
    return null;
  }
}

function readJson(root, path, errors) {
  const text = readText(root, path, errors);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch (error) {
    errors.push(`Invalid JSON ${path}: ${error.message}`);
    return null;
  }
}

function collectFiles(root, folder = root) {
  const files = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const absolute = join(folder, entry.name);
    const path = normalized(relative(inside(root, absolute) ? root : ownerRoot(root), absolute));
    if (entry.isDirectory()) {
      if (['.git', 'node_modules', 'context/archive', `${contextDirectory}/archive`].includes(path)) continue;
      files.push(...collectFiles(root, absolute));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

function collectHarnessFiles(root) {
  const paths = [
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md',
    'agents', 'contracts', 'context', contextDirectory,
    'docs/workflow.md', 'docs/delegation.md', 'docs/capabilities.md',
      'docs/adoption.md', 'docs/native-smoke.md', 'docs/skills.md', 'docs/providers',
    'docs/autonomous-runtime.md',
    'commands', '.agents/skills', '.claude/agents', '.claude/skills',
    '.gemini/agents', '.codex/agents',
  ];
  return paths.flatMap((path) => {
    const absolute = ownedPath(root, path);
    if (!existsSync(absolute)) return [];
    return statSync(absolute).isDirectory() ? collectFiles(root, absolute) : [path];
  });
}

function scalar(value) {
  if (value.startsWith('"')) return JSON.parse(value);
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

export function parseFrontmatter(source, path) {
  const errors = [];
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0] !== '---') return { fields: {}, errors: [`${path}: missing frontmatter opening ---`] };
  const closing = lines.indexOf('---', 1);
  if (closing < 0) return { fields: {}, errors: [`${path}: missing frontmatter closing ---`] };
  const fields = {};
  let listKey = null;
  for (let index = 1; index < closing; index += 1) {
    const line = lines[index];
    if (line.trim() === '') continue;
    const item = /^  - (\S.*)$/.exec(line);
    if (item && listKey) {
      fields[listKey].push(item[1].trim());
      continue;
    }
    const keyValue = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*)$/.exec(line);
    if (!keyValue) {
      errors.push(`${path}:${index + 1}: malformed frontmatter line`);
      continue;
    }
    const [, key, rawValue] = keyValue;
    if (Object.hasOwn(fields, key)) errors.push(`${path}:${index + 1}: duplicate frontmatter key ${key}`);
    if (rawValue === '') {
      fields[key] = [];
      listKey = key;
    } else {
      try {
        fields[key] = scalar(rawValue);
      } catch {
        errors.push(`${path}:${index + 1}: invalid quoted value for ${key}`);
      }
      listKey = null;
    }
  }
  return { fields, errors };
}

function visibleLines(source) {
  const lines = source.split(/\r?\n/);
  let fence = null;
  return lines.map((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker && !fence) { fence = marker[0]; return ''; }
    if (marker && fence === marker[0]) { fence = null; return ''; }
    return fence ? '' : line;
  });
}

function markdownAnchors(source) {
  const anchors = new Set();
  const counts = new Map();
  for (const line of visibleLines(source)) {
    const heading = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!heading) continue;
    const slug = heading[1]
      .replace(/<[^>]*>/g, '')
      .replace(/[`*_~]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = counts.get(slug) ?? 0;
    anchors.add(count === 0 ? slug : `${slug}-${count}`);
    counts.set(slug, count + 1);
  }
  for (const match of source.matchAll(/<a\s+(?:id|name)=["']([^"']+)["']/gi)) anchors.add(match[1]);
  return anchors;
}

export function validateMarkdownLinks(root, path, source) {
  const errors = [];
  const archives = [join(root, 'context/archive'), ownedPath(root, `${contextDirectory}/archive`)];
  const anchorCache = new Map();
  for (const [index, line] of visibleLines(source).entries()) {
    const links = line.matchAll(/(?<!!)\[[^\]\n]+\]\((<[^>]+>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\)/g);
    for (const match of links) {
      const raw = match[1].replace(/^<|>$/g, '');
      if (/^[A-Za-z][A-Za-z\d+.-]*:/.test(raw)) continue;
      let target;
      let fragment;
      try {
        const separator = raw.indexOf('#');
        target = decodeURIComponent(separator < 0 ? raw : raw.slice(0, separator));
        fragment = separator < 0 ? '' : decodeURIComponent(raw.slice(separator + 1));
      } catch {
        errors.push(`${path}:${index + 1}: malformed link target`);
        continue;
      }
      const absolute = target ? resolve(dirname(ownedPath(root, path)), target) : ownedPath(root, path);
      if (!inside(ownerRoot(root), absolute)) errors.push(`${path}:${index + 1}: link leaves repository`);
      else if (archives.some((archive) => inside(archive, absolute))) errors.push(`${path}:${index + 1}: active link targets archive`);
      else if (target && !existsSync(absolute)) errors.push(`${path}:${index + 1}: broken link ${target}`);
      else if (fragment && absolute.toLowerCase().endsWith('.md')) {
        if (!anchorCache.has(absolute)) {
          try {
            anchorCache.set(absolute, markdownAnchors(target ? readFileSync(absolute, 'utf8') : source));
          } catch {
            errors.push(`${path}:${index + 1}: cannot read linked Markdown target`);
            continue;
          }
        }
        if (!anchorCache.get(absolute).has(fragment.toLowerCase())) {
          errors.push(`${path}:${index + 1}: missing anchor #${fragment} in ${target || path}`);
        }
      }
    }
  }
  return errors;
}

export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
    || !manifest.roles || typeof manifest.roles !== 'object' || Array.isArray(manifest.roles)) {
    return ['adapters/manifest.json: expected object with roles'];
  }
  const names = Object.keys(manifest.roles);
  if (names.includes('orchestrator')) errors.push('adapters/manifest.json: Orchestrator cannot be a native agent');
  for (const role of roleNames) if (!names.includes(role)) errors.push(`adapters/manifest.json: missing role ${role}`);
  for (const name of names) {
    if (!roleNames.includes(name)) {
      if (name !== 'orchestrator') errors.push(`adapters/manifest.json: unexpected role ${name}`);
      continue;
    }
    const role = manifest.roles[name];
    const label = `adapters/manifest.json roles.${name}`;
    if (!role || typeof role !== 'object') { errors.push(`${label}: expected object`); continue; }
    if (typeof role.description !== 'string' || !role.description.trim()) errors.push(`${label}: missing description`);
    const capabilities = role.capabilities;
    if (!Array.isArray(capabilities) || capabilities.some((item) => !knownCapabilities.has(item))) {
      errors.push(`${label}: invalid capabilities`);
      continue;
    }
    if (new Set(capabilities).size !== capabilities.length) errors.push(`${label}: duplicate capability`);
    for (const capability of requiredCapabilities[name]) {
      if (!capabilities.includes(capability)) errors.push(`${label}: missing capability ${capability}`);
    }
    if (name !== 'builder' && capabilities.includes('edit')) errors.push(`${label}: read-only role has edit capability`);
    if (readOnlyReviewers.has(name) && capabilities.includes('execute_checks')) {
      errors.push(`${label}: research role has execute_checks capability`);
    }
    const extra = role.claude?.extra_capabilities ?? [];
    if (!Array.isArray(extra) || extra.some((item) => !(extraClaudeCapabilities[name] ?? []).includes(item))) {
      errors.push(`${label}.claude: extra capability is not allowed`);
    }
    for (const provider of ['claude', 'gemini']) {
      const granted = provider === 'claude' && Array.isArray(extra) ? [...capabilities, ...extra] : capabilities;
      const tools = role[provider]?.tools;
      if (!Array.isArray(tools) || tools.length === 0 || new Set(tools).size !== tools.length) {
        errors.push(`${label}.${provider}: invalid or duplicate tools`);
        continue;
      }
      for (const tool of tools) {
        const capability = toolCapabilities[provider][tool];
        if (!capability) errors.push(`${label}.${provider}: unknown or forbidden tool ${JSON.stringify(tool)}`);
        else if (!granted.includes(capability)) errors.push(`${label}.${provider}: ${tool} exceeds capabilities`);
      }
      if (!tools.some((tool) => toolCapabilities[provider][tool] === 'read')) {
        errors.push(`${label}.${provider}: missing read tool`);
      }
    }
    const expectedClaudeMode = claudeModes[name];
    if (role.claude?.model !== undefined && !/^[a-z][a-z0-9.-]*$/.test(role.claude.model)) errors.push(`${label}.claude: invalid model`);
    if (role.claude?.effort !== undefined && !effortLevels.has(role.claude.effort)) errors.push(`${label}.claude: invalid effort`);
    if (role.claude?.maxTurns !== undefined && !(Number.isInteger(role.claude.maxTurns) && role.claude.maxTurns > 0)) errors.push(`${label}.claude: invalid maxTurns`);
    if (role.claude?.permissionMode !== expectedClaudeMode) {
      errors.push(`${label}.claude: expected ${expectedClaudeMode} permission mode`);
    }
    if (!role.codex || typeof role.codex !== 'object' || Array.isArray(role.codex)) {
      errors.push(`${label}.codex: missing custom-agent profile`);
    } else {
      if (role.codex.onward_delegation !== 'instruction_only') {
        errors.push(`${label}.codex: onward delegation must be marked instruction_only`);
      }
      const featureKeys = new Set([
        'apps', 'memories', 'plugins', 'request_permissions_tool', 'shell_tool',
      ]);
      if (role.codex.features !== undefined) {
        if (!role.codex.features || typeof role.codex.features !== 'object' || Array.isArray(role.codex.features)) {
          errors.push(`${label}.codex.features: expected an object of supported false-valued features`);
        } else {
          for (const [feature, enabled] of Object.entries(role.codex.features)) {
            if (!featureKeys.has(feature) || enabled !== false) {
              errors.push(`${label}.codex.features: unsupported or enabled feature ${JSON.stringify(feature)}`);
            }
          }
        }
      }
    }
  }
  return errors;
}

function checkNamedFrontmatter(root, files, kind, errors) {
  const names = new Set();
  for (const path of files) {
    const source = readText(root, path, errors);
    if (source === null) continue;
    const parsed = parseFrontmatter(source, path);
    errors.push(...parsed.errors);
    const name = parsed.fields.name;
    const description = parsed.fields.description;
    if (typeof name !== 'string' || !name.trim()) errors.push(`${path}: missing name`);
    else {
      if (names.has(name.toLowerCase())) errors.push(`${path}: duplicate ${kind} name ${name}`);
      names.add(name.toLowerCase());
      const expected = kind === 'skill' ? path.split('/').at(-2) : path.split('/').at(-1).replace(/\.md$/, '');
      if (name !== expected) errors.push(`${path}: name ${name} differs from ${expected}`);
    }
    if (typeof description !== 'string' || !description.trim()) errors.push(`${path}: missing description`);
    if (kind === 'agent' && (!parsed.fields.tools || parsed.fields.tools.length === 0)) {
      errors.push(`${path}: missing tools allowlist`);
    }
  }
  return names;
}

function checkGeneratedPolicies(root, files, manifest, errors) {
  for (const provider of ['claude', 'gemini']) {
    for (const role of roleNames) {
      const path = `.${provider}/agents/${role}.md`;
      if (!files.includes(path)) continue;
      const source = readText(root, path, errors);
      if (source === null) continue;
      const { fields } = parseFrontmatter(source, path);
      const tools = Array.isArray(fields.tools)
        ? fields.tools
        : typeof fields.tools === 'string' ? fields.tools.split(',').map((tool) => tool.trim()) : [];
      const allowed = toolCapabilities[provider];
      for (const tool of tools) {
        if (!Object.hasOwn(allowed, tool)) errors.push(`${path}: forbidden tool ${JSON.stringify(tool)}`);
        else if (role !== 'builder' && allowed[tool] === 'edit') errors.push(`${path}: read-only role has write tool`);
        else if (readOnlyReviewers.has(role) && allowed[tool] === 'execute_checks'
          && !(provider === 'claude' && extraClaudeCapabilities[role]?.includes('execute_checks'))) {
          errors.push(`${path}: research role has shell tool`);
        }
      }
      if (provider === 'claude') {
        const expectedMode = claudeModes[role];
        if (fields.permissionMode !== expectedMode) {
          errors.push(`${path}: expected ${expectedMode} permission mode`);
        }
      }
    }
  }
  for (const role of roleNames) {
    const path = `.codex/agents/${role}.toml`;
    if (!files.includes(path)) continue;
    const source = readText(root, path, errors);
    if (source === null) continue;
    if (/^\s*(?:sandbox_mode|approval_policy)\s*=|^\[agents\]\s*$/m.test(source)) {
      errors.push(`${path}: custom agents inherit parent sandbox and delegation settings`);
    }
    const featureSection = /^\[features\]\s*\r?\n((?:(?!^\[).*(?:\r?\n|$))*)/m.exec(source)?.[1] ?? '';
    const expectedFeatures = manifest?.roles?.[role]?.codex?.features ?? {};
    for (const [feature, enabled] of Object.entries(expectedFeatures)) {
      if (!new RegExp(`^${feature}\\s*=\\s*${enabled}\\s*$`, 'm').test(featureSection)) {
        errors.push(`${path}: missing feature restriction ${feature} = ${enabled}`);
      }
    }
  }
}

function checkEntrypoints(root, errors) {
  if (ownerRoot(root) !== resolve(root)) {
    try {
      const loader = readFileSync(join(ownerRoot(root), 'AGENTS.md'), 'utf8');
      if (!loader.includes('.agents/harness/AGENTS.md')) errors.push('AGENTS.md: module registration is missing');
    } catch { errors.push('AGENTS.md: product entrypoint is missing'); }
  }
  const agents = readText(root, 'AGENTS.md', errors);
  if (agents !== null && (!/delegated role is authoritative/i.test(agents) || !/root Orchestrator/i.test(agents))) {
    errors.push('AGENTS.md: missing delegated-role identity rule');
  }
  for (const [path, expected] of [
    ['CLAUDE.md', ['AGENTS.md', '.agents/harness/AGENTS.md']],
    ['GEMINI.md', ['./AGENTS.md', './.agents/harness/AGENTS.md']],
  ]) {
    const source = readText(root, path, errors);
    if (source === null) continue;
    const imports = [...source.matchAll(/^@([^\s]+)\s*$/gm)].map((match) => match[1]);
    for (const required of expected) {
      if (!imports.includes(required)) errors.push(`${path}: missing @${required} import`);
    }
    for (const imported of imports) {
      const absolute = resolve(ownerRoot(root), imported);
      if (!inside(ownerRoot(root), absolute) || inside(join(root, 'context/archive'), absolute)
        || inside(ownedPath(root, `${contextDirectory}/archive`), absolute) || !existsSync(absolute)) {
        errors.push(`${path}: invalid import ${imported}`);
      }
    }
  }
}

function checkFixtures(root, errors) {
  const taskSchema = readJson(root, 'contracts/task.schema.json', errors);
  const resultSchema = readJson(root, 'contracts/result.schema.json', errors);
  for (const [name, schema] of [['task', taskSchema], ['result', resultSchema]]) {
    const schemaRoles = schema?.properties?.role?.enum;
    if (schema && (!Array.isArray(schemaRoles)
      || JSON.stringify([...schemaRoles].sort()) !== JSON.stringify([...roleNames].sort()))) {
      errors.push(`contracts/${name}.schema.json: role enum differs from native roles`);
    }
  }
  const task = existsSync(join(root, 'evals/fixtures/task.json')) ? readJson(root, 'evals/fixtures/task.json', errors) : null;
  const result = existsSync(join(root, 'evals/fixtures/result.json')) ? readJson(root, 'evals/fixtures/result.json', errors) : null;
  try {
    if (taskSchema && task) {
      errors.push(...findSensitivePaths(task).map((path) => `task fixture ${path}: possible secret`));
      const schemaErrors = validateSchema(taskSchema, task);
      errors.push(...schemaErrors.map((error) => `task fixture ${error}`));
      if (schemaErrors.length === 0) errors.push(...validateTaskPacket(task).map((error) => `task fixture ${error}`));
    }
    if (resultSchema && result) {
      errors.push(...findSensitivePaths(result).map((path) => `result fixture ${path}: possible secret`));
      const schemaErrors = validateSchema(resultSchema, result);
      errors.push(...schemaErrors.map((error) => `result fixture ${error}`));
      if (schemaErrors.length === 0 && taskSchema && task && validateSchema(taskSchema, task).length === 0) {
        errors.push(...validateTaskResult(task, result).map((error) => `result fixture ${error}`));
      }
    }
  } catch (error) {
    errors.push(`Contract validation error: ${error.message}`);
  }
}

export async function validateStructure({ root = projectRoot, checkAdapters = root === projectRoot } = {}) {
  const errors = [];
  for (const path of requiredFiles) {
    try {
      if (!statSync(ownedPath(root, path)).isFile()) errors.push(`Missing required file: ${path}`);
    } catch { errors.push(`Missing required file: ${path}`); }
  }
  let files;
  try { files = collectHarnessFiles(root); } catch (error) {
    return { errors: [...errors, `Cannot scan repository: ${error.message}`], markdownCount: 0 };
  }
  const metadata = readJson(root, 'module.json', errors);
  if (metadata && (metadata.product_context_directory !== contextDirectory || JSON.stringify(metadata.product_context) !== JSON.stringify(contextNames))) {
    errors.push('module.json: invalid project memory layout');
  }
  for (const name of contextNames) {
    if (existsSync(join(root, 'context', name))) errors.push(`Legacy context/${name}: migrate product memory to ${contextDirectory}/ (docs/adoption.md)`);
  }
  const catalog = Array.isArray(metadata?.skill_catalog) ? new Set(metadata.skill_catalog) : null;
  if (metadata && (metadata.version !== 1 || metadata.kind !== 'product-development-module' || !catalog?.size || [...catalog].some((name) => !/^[a-z0-9][a-z0-9-]*$/.test(name)))) errors.push('module.json: invalid module contract or Skill catalog');
  const canonicalSkills = files.filter((path) => /^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(path) && (!catalog || catalog.has(path.split('/')[2])));
  if (catalog) for (const name of catalog) if (!existsSync(ownedPath(root, `.agents/skills/${name}/SKILL.md`))) errors.push(`Missing module Skill: ${name}`);
  const canonicalRoot = ownedPath(root, '.agents/skills');
  if (existsSync(canonicalRoot)) {
    for (const entry of readdirSync(canonicalRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && (!catalog || catalog.has(entry.name)) && !existsSync(join(canonicalRoot, entry.name, 'SKILL.md'))) {
        errors.push(`.agents/skills/${entry.name}: Skill folder must contain SKILL.md; empty folders are not allowed`);
      }
    }
  }
  const importedLock = readJson(root, 'adapters/skills.lock.json', errors);
  if (importedLock) {
    for (const file of importedLock.files ?? []) {
      if (!/^\.agents\/skills\/[a-z0-9-]+\//.test(file.path) || file.path.split('/').includes('..')) {
        errors.push('Skill provenance contains an unsafe path');
        continue;
      }
      try {
        const bytes = readFileSync(ownedPath(root, file.path));
        const hashes = [bytes, Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'))].map((value) => createHash('sha256').update(value).digest('hex'));
        if (!hashes.includes(file.sha256)) {
          errors.push(`${file.path}: differs from recorded adapted Skill hash`);
        }
      } catch { errors.push(`${file.path}: missing imported Skill resource`); }
    }
  }
  const canonicalNames = checkNamedFrontmatter(root, canonicalSkills, 'skill', errors);
  const fixedMarkdown = new Set([
    'AGENTS.md', 'CLAUDE.md', 'GEMINI.md',
    'docs/workflow.md', 'docs/delegation.md', 'docs/capabilities.md', 'contracts/README.md',
    ...memoryFiles,
    'docs/adoption.md', 'docs/native-smoke.md', 'docs/skills.md',
    'docs/autonomous-runtime.md',
    'docs/providers/claude.md', 'docs/providers/openai.md', 'docs/providers/gemini.md',
    'agents/orchestrator.md', ...roleNames.map((role) => `agents/${role}.md`),
    'commands/spec.md', 'commands/team.md', 'commands/check.md', 'commands/handoff.md',
  ]);
  const activeMarkdown = files.filter((path) => {
    if (!path.endsWith('.md')) return false;
    if (fixedMarkdown.has(path) || (path.startsWith('.agents/skills/') && (!catalog || catalog.has(path.split('/')[2])))) return true;
    if (/^(?:context|project-context)\/(?:CURRENT_STATE|LIVE_STATE|STATUS|STATE)\.md$/i.test(path)) return true;
    if (/^\.(?:claude|gemini)\/agents\//.test(path)) {
      return ['claude', 'gemini'].some((provider) => roleNames.some((role) => path === `.${provider}/agents/${role}.md`));
    }
    const skill = /^\.claude\/skills\/([^/]+)\//.exec(path);
    return Boolean(skill && canonicalNames.has(skill[1]));
  });
  const legacySkills = join(root, 'skills');
  if (existsSync(legacySkills) && statSync(legacySkills).isDirectory()
    && readdirSync(legacySkills, { withFileTypes: true }).some((entry) =>
      entry.name === 'SKILL.md' || (entry.isDirectory() && existsSync(join(legacySkills, entry.name, 'SKILL.md'))))) {
    errors.push('Legacy skills/ directory must be removed; use .agents/skills/');
  }
  for (const path of activeMarkdown) {
    const source = readText(root, path, errors);
    if (source === null) continue;
    errors.push(...validateMarkdownLinks(root, path, source));
    for (const [index, line] of source.split(/\r?\n/).entries()) {
      if (placeholderPattern.test(line)) errors.push(`${path}:${index + 1}: unresolved placeholder`);
      if (findSensitivePaths(line).length > 0) errors.push(`${path}:${index + 1}: possible secret`);
    }
    if (/^(?:CURRENT_STATE|LIVE_STATE|STATUS|STATE|HANDOFF)\.md$/i.test(path.split('/').at(-1))
      && path !== `${contextDirectory}/HANDOFF.md` && !path.startsWith('commands/')) {
      errors.push(`${path}: duplicate active live-state file`);
    }
  }
  const generatedSkills = files.filter((path) => /^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(path)
    && canonicalNames.has(path.split('/').at(-2)));
  checkNamedFrontmatter(root, generatedSkills, 'skill', errors);
  for (const provider of ['.claude', '.gemini']) {
    const agentFiles = files.filter((path) => path.startsWith(`${provider}/agents/`)
      && roleNames.some((role) => path === `${provider}/agents/${role}.md`));
    checkNamedFrontmatter(root, agentFiles, 'agent', errors);
  }
  const manifest = readJson(root, 'adapters/manifest.json', errors);
  checkGeneratedPolicies(root, files, manifest, errors);
  if (canonicalSkills.length === 0) errors.push('Missing canonical Skills in .agents/skills/');
  for (const role of roleNames) {
    if (canonicalNames.has(role)) errors.push(`Role/Skill name collision: ${role}`);
  }
  for (const path of files) {
    const native = /^\.(claude|gemini|codex)\/agents\/(.+)\.(md|toml)$/i.exec(path);
    if (!native) continue;
    const [, provider, name, extension] = native;
    const generated = /Generated from (?:\.agents\/harness\/)?agents\/[^\s]+/.test(readText(root, path, errors) ?? '');
    if (name.split('/').at(-1).toLowerCase() === 'orchestrator' && generated) {
      errors.push(`${path}: Orchestrator must not be a native agent`);
    } else if (generated && (!roleNames.includes(name) || extension !== (provider === 'codex' ? 'toml' : 'md'))) {
      errors.push(`${path}: unexpected native agent file`);
    }
  }
  checkEntrypoints(root, errors);
  if (manifest) errors.push(...validateManifest(manifest));
  checkFixtures(root, errors);
  if (checkAdapters) {
    try {
      const { adapterDrift } = await import('./generate-adapters.mjs');
      errors.push(...adapterDrift().map((error) => `Adapter ${error}`));
    } catch (error) {
      errors.push(`Adapter check error: ${error.message}`);
    }
  }
  return { errors, markdownCount: activeMarkdown.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) {
    process.stderr.write('Usage: node .agents/harness/scripts/validate.mjs\n');
    process.exitCode = 2;
  } else {
    const { errors, markdownCount } = await validateStructure();
    if (errors.length) {
      for (const error of errors) process.stderr.write(`${error}\n`);
      process.stderr.write(`Structure check failed (${errors.length} errors).\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write(`Agent workflow structure OK (${markdownCount} active Markdown files checked).\n`);
    }
  }
}
