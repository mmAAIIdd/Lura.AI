import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { productRoot } from './module-paths.mjs';

// Claude Code runs this before every Bash or PowerShell call. It catches the usual form of a
// dangerous command. It is not a sandbox: a script can still do what this text match cannot see.
const secretPath = /(?:^|[\s"'=/\\:<(@])\.env(?:\.(?!example\b|sample\b|template\b)[\w-]+)?(?=$|[\s"'|;&)<>,:])/i;
const readers = new Set(['cat', 'type', 'less', 'more', 'head', 'tail', 'grep', 'egrep', 'rg', 'findstr', 'sed', 'awk', 'cut', 'sort', 'xxd', 'od', 'strings', 'base64', 'bat', 'nl', 'tac', 'cp', 'copy', 'mv', 'move', 'scp', 'rsync', 'curl', 'wget', 'tar', 'zip', 'get-content', 'gc', 'select-string', 'sls', 'copy-item', 'cpi', 'move-item', 'mi', 'import-csv', 'invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm']);
const patternFirst = new Set(['grep', 'egrep', 'rg', 'findstr', 'sed', 'awk', 'select-string', 'sls']);
const copies = new Set(['cp', 'copy', 'mv', 'move', 'copy-item', 'cpi', 'move-item', 'mi']);
const interpreters = new Set(['node', 'python', 'python3', 'py', 'ruby', 'perl', 'php', 'deno', 'bun', 'powershell', 'pwsh', 'bash', 'sh', 'cmd']);
const generatedFolders = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', '.next', '.cache', '.turbo', '.vite', 'test-results', 'playwright-report', '__pycache__', '.pytest_cache']);
const wrappers = new Set(['sudo', 'time', 'nohup', 'env', 'command', 'exec', 'xargs', '&']);

const browserCommands = new Set(['open', 'goto', 'click', 'dblclick', 'type', 'fill', 'press', 'keydown', 'keyup', 'hover', 'drag', 'select', 'check', 'uncheck', 'snapshot', 'screenshot', 'find', 'resize', 'reload', 'go-back', 'go-forward', 'console', 'requests', 'request', 'dialog-accept', 'dialog-dismiss', 'mousemove', 'mousedown', 'mouseup', 'mousewheel', 'tab-list', 'tab-new', 'tab-close', 'tab-select', 'set-color-scheme', 'set-reduced-motion', 'list', 'close', '--help']);
const readOnlyGit = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files']);

// Text written through a heredoc is data unless a shell or interpreter reads it.
function withoutHeredocs(command) {
  return command.replace(/^([^\n]*)<<-?\s*(["']?)(\w+)\2([^\n]*)\n[\s\S]*?\n\s*\3(?=\s|$)/gm, (match, before, quote, word, after) => {
    const program = before.trim().split(/\s+/)[0] ?? '';
    return interpreters.has(programName(program)) ? match : `${before}${after}`;
  });
}

// A shell still runs $(...) and backticks inside double quotes.
function substitutionAt(command, index) {
  if (command[index] === '`') {
    const end = command.indexOf('`', index + 1);
    return end < 0 ? null : { inner: command.slice(index + 1, end), end };
  }
  if (command[index] !== '$' || command[index + 1] !== '(') return null;
  let depth = 0;
  for (let end = index + 1; end < command.length; end += 1) {
    if (command[end] === '(') depth += 1;
    else if (command[end] === ')' && (depth -= 1) === 0) return { inner: command.slice(index + 2, end), end };
  }
  return null;
}

export function splitCommand(command) {
  const segments = [];
  const nested = [];
  let words = [];
  let word = '';
  let quote = null;
  let started = false;
  const endWord = () => { if (started) words.push(word); word = ''; started = false; };
  const endSegment = () => { endWord(); if (words.length) segments.push(words); words = []; };
  for (let index = 0; index < command.length; index += 1) {
    const character = command[index];
    if (quote) {
      const substitution = quote === '"' ? substitutionAt(command, index) : null;
      if (substitution) {
        nested.push(...splitCommand(substitution.inner));
        index = substitution.end;
        continue;
      }
      if (character === quote) quote = null;
      else word += character;
      continue;
    }
    if (character === '"' || character === "'") { quote = character; started = true; continue; }
    if (character === '\n' || ';|&()`{}'.includes(character)) { endSegment(); continue; }
    if (/\s/.test(character)) { endWord(); continue; }
    word += character;
    started = true;
  }
  endSegment();
  return [...segments.map((segment) => {
    let rest = segment;
    while (rest.length && (/^[A-Za-z_]\w*=/.test(rest[0]) || wrappers.has(rest[0]) || rest[0] === '$')) rest = rest.slice(1);
    return rest;
  }).filter((segment) => segment.length), ...nested];
}

function programName(word) {
  return word.replaceAll('\\', '/').split('/').at(-1).replace(/\.(?:exe|cmd|bat|ps1)$/i, '').toLowerCase();
}

function secretReason(segment) {
  const name = programName(segment[0]);
  let args = segment.slice(1);
  const plain = args.filter((arg) => !arg.startsWith('-'));
  // The first operand of a search is its pattern, and the last operand of a copy is its destination.
  if (patternFirst.has(name)) args = plain.slice(1);
  else if (copies.has(name)) args = plain.slice(0, -1);
  const text = args.join(' ');
  if (!secretPath.test(` ${text} `)) return null;
  if (name === 'git' && segment[1] === 'add') return 'This would put a secret file under Git. Commit .env.example with empty values instead.';
  const inline = interpreters.has(name) && segment.some((word) => /^(?:-e|-c|-p|-command|--eval|--print|\/c)$/i.test(word));
  if (readers.has(name) || inline || /<\s*\S*\.env/.test(text)) return 'This would read or copy a secret file. Use the variable names from .env.example, or ask the user for what is missing.';
  return null;
}

function onlyGenerated(targets) {
  return targets.length > 0 && targets.every((target) => {
    const path = target.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '');
    return !path.startsWith('/') && !/^[A-Za-z]:/.test(path) && !path.split('/').includes('..') && generatedFolders.has(path.split('/').at(-1));
  });
}

function destructiveReason(segment) {
  const name = programName(segment[0]);
  const args = segment.slice(1);
  const shortFlag = (letter) => args.some((arg) => new RegExp(`^-[a-zA-Z]*${letter}`).test(arg));
  if (name === 'rm' && (shortFlag('[rR]') || args.includes('--recursive'))) {
    return onlyGenerated(args.filter((arg) => !arg.startsWith('-'))) ? null : 'Recursive delete';
  }
  if (['remove-item', 'ri', 'rd', 'rmdir', 'del', 'erase'].includes(name) && args.some((arg) => /^(?:-r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?|\/s)$/i.test(arg))) {
    return onlyGenerated(args.filter((arg) => !/^(?:-|\/[a-z]$)/i.test(arg) && !/^silentlycontinue$/i.test(arg))) ? null : 'Recursive delete';
  }
  if (name === 'git') {
    while (args[0]?.startsWith('-')) args.splice(0, ['-C', '-c'].includes(args[0]) ? 2 : 1);
    const [action] = args;
    if (action === 'push' && (shortFlag('f') || args.some((arg) => /^--(?:force|mirror|delete)/.test(arg) || /^\+/.test(arg)))) return 'Push that rewrites or deletes remote history';
    if (action === 'reset' && args.includes('--hard')) return 'Reset that discards uncommitted work';
    if (action === 'clean' && (shortFlag('f') || args.includes('--force'))) return 'Clean that deletes untracked files';
    if (action === 'checkout' && args.includes('--') || action === 'restore' && !args.includes('--staged')) return 'Restore that discards uncommitted work';
    if (action === 'branch' && args.includes('-D')) return 'Delete of an unmerged branch';
  }
  if (/\b(?:drop\s+(?:table|database|schema)|truncate\s+table)\b/i.test(args.join(' ')) && !['grep', 'rg', 'echo', 'git'].includes(name)) return 'Statement that destroys database data';
  if (['npm', 'pnpm', 'yarn'].includes(name) && args[0] === 'publish') return 'Package publication';
  return null;
}

export function verifierAllows(source) {
  const command = source.trim().replace(/\s+2>&1$/, '');
  if (/[`\n\r]|\$\(/.test(command)) return false;
  const unquoted = command.replace(/"[^"]*"|'[^']*'/g, 'x');
  if (/[;&|<>(){}"']/.test(unquoted)) return false;
  const [segment, ...others] = splitCommand(command);
  if (!segment || others.length || /^\s*[A-Za-z_]\w*=/.test(command)) return false;
  const [program, ...args] = segment;
  if (!command.startsWith(program)) return false;
  if (program === 'node') return args[0]?.replace(/^\.\//, '') === '.agents/harness/scripts/run-checks.mjs' && args.slice(1).every((arg) => arg === '--list');
  if (program === 'git') {
    return readOnlyGit.has(args[0]) && !args.some((arg) => /^(?:-o|--output|--ext-diff|--textconv|--no-index)/.test(arg));
  }
  if (program === 'playwright-cli') {
    const action = args.find((arg) => !/^-s=|^--raw$/.test(arg));
    return browserCommands.has(action) && !args.some((arg) => /^--(?:config|profile|persistent|extension|filename|cdp|endpoint)/.test(arg));
  }
  return false;
}

// Agents often write the project folder in front of a command. Going to the folder they are
// already in, or to the project root, changes nothing, so it does not cost a refused call.
export function withoutProjectFolder(command, cwd) {
  const canonical = (path) => {
    const absolute = resolve(process.platform === 'win32' ? path.replace(/^\/([a-z])(?=\/|$)/i, '$1:/') : path);
    return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
  };
  const known = new Set([productRoot, ...(cwd ? [cwd] : [])].map(canonical));
  const folder = String.raw`("[^"$\`]+"|'[^']+'|[^\s"'$\`;&|<>(){}\\~*?]+)`;
  const isKnown = (word) => known.has(canonical(word.replace(/^(["'])(.*)\1$/, '$2')));
  const change = new RegExp(`^\\s*cd\\s+${folder}\\s*&&\\s*`).exec(command);
  const rest = change && isKnown(change[1]) ? command.slice(change[0].length) : command;
  const option = new RegExp(`^\\s*git\\s+-C\\s+${folder}\\s+`).exec(rest);
  return option && isKnown(option[1]) ? `git ${rest.slice(option[0].length)}` : rest;
}

export function decide(input) {
  const command = input.tool_input?.command;
  if (typeof command !== 'string' || !['Bash', 'PowerShell'].includes(input.tool_name)) return null;
  const segments = splitCommand(withoutHeredocs(command));
  for (const segment of segments) {
    const reason = secretReason(segment);
    if (reason) return { permissionDecision: 'deny', permissionDecisionReason: reason };
  }
  if (input.agent_type === 'verifier' && !verifierAllows(withoutProjectFolder(command, input.cwd))) {
    return {
      permissionDecision: 'deny',
      permissionDecisionReason: 'Verifier can run one plain command at a time: node .agents/harness/scripts/run-checks.mjs, read-only git (status, diff, log, show), or playwright-cli. The check runner prints its own exit status. Use Read and Grep for files. Report anything you could not check.',
    };
  }
  for (const segment of segments) {
    const reason = destructiveReason(segment);
    if (reason) return { permissionDecision: 'ask', permissionDecisionReason: `${reason}. Confirm that you want this exact command.` };
  }
  return null;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let decision;
  try {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    decision = decide(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch (error) {
    decision = { permissionDecision: 'ask', permissionDecisionReason: `The command guard could not read this call: ${error.message}` };
  }
  if (decision) process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...decision } })}\n`);
}
