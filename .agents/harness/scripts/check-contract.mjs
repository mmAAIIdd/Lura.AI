import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateResultPacket, validateSchema, validateTaskPacket, validateTaskResult } from './schema.mjs';

const schemaPaths = {
  task: new URL('../contracts/task.schema.json', import.meta.url),
  result: new URL('../contracts/result.schema.json', import.meta.url),
};

async function readJson(file) {
  const source = await readFile(file, 'utf8');
  try {
    return JSON.parse(source);
  } catch (error) {
    throw new SyntaxError(`${file}: invalid JSON: ${error.message}`);
  }
}

export async function checkContract(kind, file, taskFile) {
  if (!Object.hasOwn(schemaPaths, kind)) {
    throw new TypeError('Kind must be task or result.');
  }
  if (taskFile && kind !== 'result') {
    throw new TypeError('--task is only valid for a result.');
  }

  const [schema, value] = await Promise.all([readJson(schemaPaths[kind]), readJson(file)]);
  const errors = validateSchema(schema, value);
  if (errors.length === 0 && kind === 'task') errors.push(...validateTaskPacket(value));
  if (errors.length === 0 && kind === 'result' && !taskFile) errors.push(...validateResultPacket(value));
  if (taskFile) {
    const [taskSchema, task] = await Promise.all([
      readJson(schemaPaths.task),
      readJson(taskFile),
    ]);
    const taskErrors = validateSchema(taskSchema, task);
    errors.push(...taskErrors.map((message) => `task ${message}`));
    if (taskErrors.length === 0) errors.push(...validateTaskPacket(task).map((message) => `task ${message}`));
    if (errors.length === 0) errors.push(...validateTaskResult(task, value));
  }
  return errors;
}

async function main(args) {
  const [kind, file, option, taskFile] = args;
  if (!file || (args.length !== 2 && !(args.length === 4 && option === '--task' && taskFile))) {
    throw new TypeError('Usage: node .agents/harness/scripts/check-contract.mjs task|result <file> [--task <task-file>]');
  }

  const errors = await checkContract(kind, file, taskFile);
  if (errors.length > 0) {
    process.stderr.write(`${errors.map((message) => `${file}: ${message}`).join('\n')}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`Valid ${kind}: ${file}\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`Contract error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
