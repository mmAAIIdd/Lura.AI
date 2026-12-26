import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const modulePrefix = '.agents/harness';
export const productRoot = resolve(moduleRoot, '../..');
export const contextDirectory = 'project-context';
export const contextNames = ['PROJECT.md', 'HANDOFF.md', 'DECISIONS.md', 'CHANGES.md'];

export function ownerRoot(root = moduleRoot) {
  const absolute = resolve(root);
  const normalized = absolute.replaceAll('\\', '/');
  const candidate = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  return candidate.endsWith(`/${modulePrefix}`) ? resolve(absolute, '../..') : absolute;
}

export function ownedPath(root, path) {
  const inProduct = path.startsWith('.') || path === contextDirectory || path.startsWith(contextDirectory + '/')
    || ['CLAUDE.md', 'GEMINI.md'].includes(path);
  return join(inProduct ? ownerRoot(root) : root, path);
}
