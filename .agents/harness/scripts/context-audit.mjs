import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { moduleRoot as projectRoot, ownedPath, ownerRoot } from './module-paths.mjs';
const startupLimit = 12_000;

function read(root, path) {
  return readFileSync(ownedPath(root, path), 'utf8');
}

function skillMetadata(root) {
  let characters = 0;
  let count = 0;
  const folder = join(ownerRoot(root), '.agents/skills');
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(folder, entry.name, 'SKILL.md');
    let source;
    try { source = readFileSync(path, 'utf8'); } catch (error) {
      if (error.code === 'ENOENT' && readdirSync(join(folder, entry.name)).length === 0) continue;
      throw error;
    }
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1];
    const name = /^name:\s*(.+)$/m.exec(frontmatter ?? '')?.[1];
    const description = /^description:\s*(.+)$/m.exec(frontmatter ?? '')?.[1];
    if (!name || !description) throw new Error(`Missing Skill metadata: ${entry.name}`);
    characters += name.length + description.length;
    count += 1;
  }
  return { count, characters };
}

export function auditContext(root = projectRoot) {
  const common = read(root, 'AGENTS.md').length + (ownerRoot(root) === root ? 0 : readFileSync(join(ownerRoot(root), 'AGENTS.md'), 'utf8').length) + read(root, 'project-context/HANDOFF.md').length;
  const manifest = JSON.parse(read(root, 'adapters/manifest.json'));
  const roles = Object.values(manifest.roles);
  const roleDescriptions = roles.reduce((total, role) => total + role.description.length, 0);
  const skills = skillMetadata(root);
  const sharedMetadata = roleDescriptions + skills.characters;
  const providers = {
    codex: common + sharedMetadata,
    claude: common + read(root, 'CLAUDE.md').length + sharedMetadata,
    gemini: common + read(root, 'GEMINI.md').length + sharedMetadata,
  };
  return {
    unit: 'project characters for startup guidance and metadata; excludes global instructions and is not model tokens',
    limit: startupLimit,
    roles: roles.length,
    skills: skills.count,
    providers,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--check')) {
      throw new Error('Usage: node .agents/harness/scripts/context-audit.mjs [--check]');
    }
    const report = auditContext();
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (process.argv[2] === '--check' && Object.values(report.providers).some((size) => size > report.limit)) {
      process.stderr.write('Startup context exceeds the configured character proxy budget.\n');
      process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(`Context audit error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
