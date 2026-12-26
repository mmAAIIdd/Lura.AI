import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moduleRoot as root, productRoot } from './module-paths.mjs';
const manifest = JSON.parse(readFileSync(join(root, 'adapters/manifest.json'), 'utf8'));
const roleNames = Object.keys(manifest.roles ?? {});
const allowedNames = new Set([
  'scout', 'builder', 'verifier', 'auditor',
  'code_reviewer', 'ui_ux_reviewer', 'security_reviewer',
  'database_reviewer', 'code_optimizer',
]);
const supportedCodexFeatures = new Set([
  'apps', 'memories', 'plugins', 'request_permissions_tool', 'shell_tool',
]);
if (roleNames.length !== allowedNames.size || roleNames.some((name) => !allowedNames.has(name))) {
  throw new Error('Adapter manifest must contain the nine canonical delegated roles.');
}
const roles = Object.entries(manifest.roles);
const output = new Map();

function hash(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function yamlString(value) {
  return JSON.stringify(value);
}

function generatedSkill(source, name) {
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(source)?.[0];
  if (!frontmatter) throw new Error(`Missing Skill frontmatter: ${name}`);
  return `${frontmatter}\n<!-- Generated from .agents/skills/${name}/SKILL.md. Do not edit. -->\n${source.slice(frontmatter.length)}`;
}

function generatedAgentFile(source) {
  return /Generated from (?:\.agents\/harness\/)?(?:agents|commands)\/[^\s]+/.test(source);
}

function generatedSkillFile(source) {
  return /Generated from \.agents\/skills\/[^\s]+/.test(source);
}

for (const [name, adapter] of roles) {
  if (name === 'orchestrator') throw new Error('Orchestrator cannot be a delegated adapter');
  const roleText = readFileSync(join(root, `agents/${name}.md`), 'utf8').replace(/\r\n/g, '\n').trimEnd();
  const sourceHash = hash(roleText + JSON.stringify(adapter));
  const footer = 'Answer in short plain text unless your packet names a result contract. For each Skill named in your packet, read .agents/skills/<name>/SKILL.md once before use; if unavailable, use only a sourced excerpt in inputs or report the missing Skill. Skills are not preloaded into this role. If actual runtime permissions exceed allowed_capabilities, report the mismatch and do not use the extra capability.';
  const body = `<!-- Generated from .agents/harness/agents/${name}.md + .agents/harness/adapters/manifest.json; sha256:${sourceHash}. Do not edit. -->\n\n${roleText}\n\n${footer}\n`;
  const codexFeatures = Object.entries(adapter.codex.features ?? {});
  for (const [feature, enabled] of codexFeatures) {
    if (!supportedCodexFeatures.has(feature) || enabled !== false) {
      throw new Error(`Invalid Codex feature restriction for ${name}: ${feature}`);
    }
  }
  if (adapter.codex.onward_delegation !== 'instruction_only') {
    throw new Error(`Codex onward delegation must be instruction-only for ${name}.`);
  }
  const codexFeatureSection = codexFeatures.length
    ? `\n[features]\n${codexFeatures.map(([feature, enabled]) => `${feature} = ${enabled}`).join('\n')}\n`
    : '';

  output.set(`.claude/agents/${name}.md`, `---\nname: ${name}\ndescription: ${yamlString(adapter.description)}\ntools: ${adapter.claude.tools.join(', ')}${adapter.claude.model ? `\nmodel: ${adapter.claude.model}` : ''}${adapter.claude.effort ? `\neffort: ${adapter.claude.effort}` : ''}${adapter.claude.maxTurns ? `\nmaxTurns: ${adapter.claude.maxTurns}` : ''}\npermissionMode: ${adapter.claude.permissionMode}\n---\n\n${body}`);
  output.set(`.gemini/agents/${name}.md`, `---\nname: ${name}\ndescription: ${yamlString(adapter.description)}\ntools:\n${adapter.gemini.tools.map(tool => `  - ${tool}`).join('\n')}\n---\n\n${body}`);
  output.set(`.codex/agents/${name}.toml`, `# Generated from .agents/harness/agents/${name}.md + .agents/harness/adapters/manifest.json; sha256:${sourceHash}. Do not edit.\nname = ${JSON.stringify(name)}\ndescription = ${JSON.stringify(adapter.description)}\ndeveloper_instructions = ${JSON.stringify(`${roleText}\n\n${footer}`)}\n${codexFeatureSection}`);
}

const skillCatalog = JSON.parse(readFileSync(join(root, 'module.json'), 'utf8')).skill_catalog;
const skillsRoot = join(productRoot, '.agents/skills');

for (const entry of readdirSync(join(root, 'commands'), { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
  const source = readFileSync(join(root, 'commands', entry.name), 'utf8').replace(/\r\n/g, '\n');
  const frontmatter = /^---\n[\s\S]*?\n---\n/.exec(source)?.[0];
  if (!frontmatter) throw new Error(`Missing command frontmatter: ${entry.name}`);
  output.set(`.claude/commands/${entry.name}`, `${frontmatter}\n<!-- Generated from .agents/harness/commands/${entry.name}. Do not edit. -->\n${source.slice(frontmatter.length)}`);
}
function mirrorResources(folder, name, prefix = '') {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`;
    if (entry.isSymbolicLink()) throw new Error(`Skill resources cannot be links: ${name}/${relative}`);
    if (entry.isDirectory()) mirrorResources(join(folder, entry.name), name, `${relative}/`);
    else if (entry.isFile() && relative !== 'SKILL.md') {
      output.set(`.claude/skills/${name}/${relative}`, readFileSync(join(folder, entry.name)));
    }
  }
}
for (const name of skillCatalog) {
  const entry = { name };
  const source = join(skillsRoot, entry.name, 'SKILL.md');
  if (!existsSync(source)) {
    throw new Error(`Missing SKILL.md: ${entry.name}`);
  }
  output.set(`.claude/skills/${entry.name}/SKILL.md`, generatedSkill(readFileSync(source, 'utf8'), entry.name));
  mirrorResources(join(skillsRoot, entry.name), entry.name);
}

export function expectedAdapters() {
  return output;
}

export function adapterDrift() {
  const errors = [];
  for (const [path, expected] of output) {
    const absolute = join(productRoot, path);
    if (!existsSync(absolute)) errors.push(`missing ${path}`);
    else {
      const actual = readFileSync(absolute);
      const same = actual.equals(Buffer.from(expected)) || (typeof expected === 'string' && actual.toString('utf8').replace(/\r\n/g, '\n') === expected.replace(/\r\n/g, '\n'));
      if (!same) errors.push(`drift ${path}`);
    }
  }
  for (const folder of ['.claude/agents', '.claude/commands', '.gemini/agents', '.codex/agents', '.claude/skills']) {
    const absolute = join(productRoot, folder);
    if (!existsSync(absolute)) continue;
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const path = `${folder}/${entry.name}`;
      if (entry.isFile() && !output.has(path) && folder !== '.claude/skills'
        && generatedAgentFile(readFileSync(join(absolute, entry.name), 'utf8'))) {
        errors.push(`unexpected ${path}`);
      }
      if (folder === '.claude/skills' && entry.isDirectory() && !output.has(`${path}/SKILL.md`)) {
        const skillPath = join(absolute, entry.name, 'SKILL.md');
        if (existsSync(skillPath) && generatedSkillFile(readFileSync(skillPath, 'utf8'))) {
          errors.push(`unexpected ${path}`);
        }
      }
      if (folder === '.claude/skills' && entry.isDirectory() && output.has(`${path}/SKILL.md`)) {
        const visit = (relative) => {
          for (const child of readdirSync(join(productRoot, relative), { withFileTypes: true })) {
            const childPath = `${relative}/${child.name}`;
            if (child.isDirectory()) visit(childPath);
            else if (!output.has(childPath)) errors.push(`unexpected managed Skill resource ${childPath}`);
          }
        };
        visit(path);
      }
    }
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { validateManifest } = await import('./validate.mjs');
  const manifestErrors = validateManifest(manifest);
  if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--check')) {
    console.error('Usage: node .agents/harness/scripts/generate-adapters.mjs [--check]');
    process.exitCode = 2;
  } else if (manifestErrors.length > 0) {
    for (const error of manifestErrors) console.error(error);
    process.exitCode = 1;
  } else if (process.argv[2] === '--check') {
    const errors = adapterDrift();
    for (const error of errors) console.error(error);
    console.log(errors.length ? `Adapter check failed (${errors.length}).` : `Adapters in sync (${output.size} files).`);
    if (errors.length) process.exitCode = 1;
  } else {
    for (const [path, content] of output) {
      const absolute = join(productRoot, path);
      mkdirSync(dirname(absolute), { recursive: true });
      if (!existsSync(absolute) || !readFileSync(absolute).equals(Buffer.from(content))) writeFileSync(absolute, content);
    }
    console.log(`Generated ${output.size} provider adapter files.`);
  }
}
