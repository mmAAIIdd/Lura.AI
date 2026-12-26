import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, guidancePaths, listFiles, loadChecks, productFingerprint, runChecks } from './run-checks.mjs';
import { contextTemplates } from './context-templates.mjs';
import { productRoot } from './module-paths.mjs';

// Claude Code runs this on SessionStart, Stop and SubagentStop (builder).
const blockLimit = 2;

// A session or a Builder can work in a separate worktree with its own copy of the module.
function rootFor(cwd) {
  let folder = typeof cwd === 'string' && cwd ? resolve(cwd) : productRoot;
  while (true) {
    if (existsSync(join(folder, '.agents/harness/module.json'))) return folder;
    const parent = dirname(folder);
    if (parent === folder) return productRoot;
    folder = parent;
  }
}

function stateFile(root, session) {
  const key = createHash('sha256').update(`${root}\0${session ?? ''}`).digest('hex').slice(0, 24);
  return join(tmpdir(), 'agent-harness-state', `${key}.json`);
}

function readState(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return { verified: [], blocks: {} }; }
}

function writeState(path, state) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(state));
}

// Gives the agent what it would otherwise collect with several calls at the start of every task.
export function sessionContext(root) {
  const files = listFiles(root).filter((path) => !guidancePaths.test(path));
  let listing = files.join(', ');
  if (files.length > 60 || listing.length > 2000) {
    const folders = new Map();
    for (const path of files) {
      const folder = path.includes('/') ? `${path.split('/')[0]}/` : path;
      folders.set(folder, (folders.get(folder) ?? 0) + 1);
    }
    listing = [...folders].map(([name, count]) => (name.endsWith('/') ? `${name} (${count})` : name)).join(', ').slice(0, 2000);
  }
  let checks;
  try {
    const loaded = loadChecks(root);
    checks = loaded.checks.map((check) => `${check.name} [${check.command}]`).join('; ') || 'none configured';
    if (loaded.notReady) checks += ` (${loaded.notReady})`;
  } catch (error) { checks = `configuration error: ${error.message}`; }
  const lines = ['Project snapshot at session start.', `Product files: ${listing || 'none yet'}`, `Checks: ${checks}`];
  const memory = (name) => {
    try { return readFileSync(join(root, 'project-context', name), 'utf8').replaceAll('\r\n', '\n').trim(); } catch { return ''; }
  };
  const handoff = memory('HANDOFF.md');
  const recorded = handoff && handoff !== contextTemplates['HANDOFF.md'].trim();
  lines.push(recorded ? `project-context/HANDOFF.md:\n${handoff.length > 2500 ? `${handoff.slice(0, 2500)}\n(cut here; read the file for the rest)` : handoff}` : 'HANDOFF.md: no work in progress.');
  const filled = ['PROJECT.md', 'DECISIONS.md', 'SPEC.md'].filter((name) => memory(name) && memory(name) !== contextTemplates[name]?.trim());
  if (filled.length) lines.push(`Also recorded in project-context/, read when relevant: ${filled.join(', ')}`);
  return lines.join('\n');
}

export async function handle(input) {
  const root = rootFor(input.cwd);
  const file = stateFile(root, input.session_id);
  if (input.hook_event_name === 'SessionStart') {
    if (!existsSync(file)) writeState(file, { verified: [productFingerprint(root)], blocks: {} });
    // A resumed conversation still holds the earlier snapshot.
    if (input.source === 'resume') return null;
    return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: sessionContext(root) } };
  }
  // A running subagent may still be writing; its own stop or the next turn end is checked instead.
  if (input.hook_event_name === 'Stop' && input.background_tasks?.some((task) => task.type === 'subagent' && task.status === 'running')) return null;

  // Builders can share a folder: the last one to finish checks the result of all of them.
  if (input.hook_event_name === 'SubagentStop' && input.background_tasks?.some((task) => task.type === 'subagent' && task.status === 'running' && task.agent_type === 'builder' && task.id !== input.agent_id)) return null;

  const state = readState(file);
  const owner = input.agent_id ?? 'main';
  if (!input.stop_hook_active) delete state.blocks[owner];
  if (state.verified.includes(productFingerprint(root))) return null;

  const { results, ran, notReady } = await runChecks(root);
  const failed = results.filter((result) => !result.ok);
  if (failed.length === 0) {
    // Checks can write files, so record the state they left behind.
    if (ran) state.verified = [...state.verified, productFingerprint(root)].slice(-20);
    delete state.blocks[owner];
    writeState(file, state);
    return notReady ? { systemMessage: `Automatic checks did not run: ${notReady}.` } : null;
  }

  const summary = failed.map((result) => `${describe(result)}\n${result.output.slice(-3000)}`).join('\n\n');
  const blocks = (state.blocks[owner] ?? 0) + 1;
  state.blocks[owner] = blocks;
  // After the limit the user hears about it once; unchanged code is not checked again.
  if (blocks > blockLimit) state.verified = [...state.verified, productFingerprint(root)].slice(-20);
  writeState(file, state);
  if (blocks > blockLimit) {
    return { systemMessage: `Automatic checks still fail: ${failed.map(describe).join('; ')}.` };
  }
  return {
    decision: 'block',
    reason: `Automatic checks failed after this change.\n\n${summary}\n\nFix the cause and finish again. Do not weaken or skip the check. If it already failed before your change, comes from a file that another agent is writing, or cannot pass here, say so plainly in your report.`,
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const output = await handle(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (output) process.stdout.write(`${JSON.stringify(output)}\n`);
  } catch (error) {
    // Exit 1 shows the user a notice and lets the turn end.
    process.stderr.write(`Automatic checks did not run: ${error.message}\n`);
    process.exitCode = 1;
  }
}
