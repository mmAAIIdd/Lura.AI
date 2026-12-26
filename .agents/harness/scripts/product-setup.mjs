// Merges module settings into files that belong to the product. Existing product entries are never removed.
const secretLines = ['.env', '.env.*', '!.env.example'];
const browserLines = ['.playwright-cli/', '.playwright-mcp/'];

function parseObject(text, path) {
  let value;
  try { value = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (error) { throw new Error(`${path} is not valid JSON (${error.message})`); }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path} must contain a JSON object`);
  return value;
}

function serialize(value, original) {
  const indent = /\n([ \t]+)"/.exec(original ?? '')?.[1] ?? '  ';
  const text = `${JSON.stringify(value, null, indent)}\n`;
  return original?.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text;
}

function objectAt(parent, key, path) {
  parent[key] ??= {};
  if (typeof parent[key] !== 'object' || Array.isArray(parent[key])) throw new Error(`${path}: ${key} must be an object`);
  return parent[key];
}

function listAt(parent, key, path) {
  parent[key] ??= [];
  if (!Array.isArray(parent[key])) throw new Error(`${path}: ${key} must be a list`);
  return parent[key];
}

const isModuleHook = (hook) => hook?.args?.some((item) => typeof item === 'string' && item.includes('/.agents/harness/scripts/'));

export function mergeSettings(original, template, { sandbox = false, update = false } = {}) {
  const path = '.claude/settings.json';
  const settings = original === null ? {} : parseObject(original, path);
  const before = JSON.stringify(settings);
  const env = objectAt(settings, 'env', path);
  for (const [name, value] of Object.entries(template.env)) env[name] ??= value;
  const permissions = objectAt(settings, 'permissions', path);
  for (const [kind, rules] of Object.entries(template.permissions)) {
    const list = listAt(permissions, kind, path);
    for (const rule of rules) if (!list.includes(rule)) list.push(rule);
  }
  const hooks = objectAt(settings, 'hooks', path);
  // An update refreshes the module's own hooks and leaves every other hook in place.
  if (update) for (const [event, list] of Object.entries(hooks)) {
    if (!Array.isArray(list)) continue;
    hooks[event] = list.filter((group) => !(group?.hooks?.length && group.hooks.every(isModuleHook)));
    if (list.length && !hooks[event].length) delete hooks[event];
  }
  for (const [event, groups] of Object.entries(template.hooks)) {
    const list = listAt(hooks, event, path);
    for (const group of groups) {
      const script = group.hooks[0].args[0];
      const present = list.some((item) => item?.hooks?.some((hook) => hook?.args?.includes(script)));
      if (!present) list.push(group);
    }
  }
  if (sandbox) {
    const section = objectAt(settings, 'sandbox', path);
    section.enabled ??= true;
  }
  return JSON.stringify(settings) === before ? original : serialize(settings, original);
}

export function mergeMcp(original, catalog, names) {
  const path = '.mcp.json';
  const config = original === null ? {} : parseObject(original, path);
  const servers = objectAt(config, 'mcpServers', path);
  let changed = false;
  for (const name of names) {
    if (Object.hasOwn(servers, name)) continue;
    servers[name] = catalog[name];
    changed = true;
  }
  return changed ? serialize(config, original) : original;
}

export function mergeGitignore(original) {
  const lines = (original ?? '').split(/\r?\n/).map((line) => line.trim());
  const [plain, variants, example] = secretLines.map((line) => lines.lastIndexOf(line));
  const missing = [];
  if (plain < 0 || variants < 0 || example < variants) missing.push('# Secrets stay out of Git; .env.example lists the names', ...secretLines);
  const output = browserLines.filter((line) => !lines.includes(line));
  if (output.length) missing.push('# Browser check output', ...output);
  if (!missing.length) return original;
  const newline = original?.includes('\r\n') ? '\r\n' : '\n';
  const block = [...missing, ''].join(newline);
  if (!original) return block;
  return `${original}${original.endsWith('\n') ? '' : newline}${newline}${block}`;
}
