import { isDeepStrictEqual } from 'node:util';
import manifest from '../adapters/manifest.json' with { type: 'json' };

const specialistRoles = new Set([
  'code_reviewer',
  'ui_ux_reviewer',
  'security_reviewer',
  'database_reviewer',
  'code_optimizer',
]);
const specialistCapabilities = new Set(['read', 'search', 'diff']);
const roleCapabilities = {
  scout: new Set(['read', 'search', 'diff', 'external_read']),
  builder: new Set(['read', 'search', 'diff', 'edit', 'execute_checks']),
  verifier: new Set(['read', 'search', 'diff', 'execute_checks']),
  auditor: new Set(['read', 'search', 'diff', 'external_read']),
  code_reviewer: specialistCapabilities,
  ui_ux_reviewer: specialistCapabilities,
  security_reviewer: specialistCapabilities,
  database_reviewer: specialistCapabilities,
  code_optimizer: specialistCapabilities,
};
const sensitivePatterns = [
  /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/,
  /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[0-9A-Z]{16})\b/,
];

export function findSensitivePaths(value, path = '$') {
  if (typeof value === 'string') {
    return sensitivePatterns.some((pattern) => pattern.test(value)) ? [path] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findSensitivePaths(item, `${path}[${index}]`));
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => findSensitivePaths(item, childPath(path, key)));
  }
  return [];
}

const supportedKeywords = new Set([
  '$schema', 'title', 'type', 'required', 'properties', 'additionalProperties',
  'enum', 'const', 'minLength', 'maxLength', 'pattern', 'minItems', 'uniqueItems', 'items', 'allOf',
  'if', 'then',
]);

function assertSupportedSchema(schema, path) {
  if (typeof schema === 'boolean') return;
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new TypeError(`Invalid schema at ${path}`);
  }
  for (const keyword of Object.keys(schema)) {
    if (!supportedKeywords.has(keyword)) {
      throw new TypeError(`Unsupported schema keyword ${JSON.stringify(keyword)} at ${path}`);
    }
  }
  for (const [name, child] of Object.entries(schema.properties ?? {})) {
    assertSupportedSchema(child, `${path}.properties.${name}`);
  }
  if (schema.items !== undefined) assertSupportedSchema(schema.items, `${path}.items`);
  if (schema.additionalProperties !== undefined) {
    assertSupportedSchema(schema.additionalProperties, `${path}.additionalProperties`);
  }
  for (const [index, child] of (schema.allOf ?? []).entries()) {
    assertSupportedSchema(child, `${path}.allOf[${index}]`);
  }
  if (schema.if !== undefined) assertSupportedSchema(schema.if, `${path}.if`);
  if (schema.then !== undefined) assertSupportedSchema(schema.then, `${path}.then`);
}

function describeType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function matchesType(value, type) {
  switch (type) {
    case 'null': return value === null;
    case 'array': return Array.isArray(value);
    case 'object': return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    default: return typeof value === type;
  }
}

function childPath(path, key) {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

function validateInto(schema, value, path, errors) {
  if (schema === true) return;
  if (schema === false) {
    errors.push(`${path}: value is forbidden`);
    return;
  }
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new TypeError(`Invalid schema at ${path}`);
  }

  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((type) => matchesType(value, type))) {
      errors.push(`${path}: expected ${types.join(' or ')}, got ${describeType(value)}`);
      return;
    }
  }
  if (schema.const !== undefined && !isDeepStrictEqual(value, schema.const)) {
    errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum !== undefined && !schema.enum.some((item) => isDeepStrictEqual(value, item))) {
    errors.push(`${path}: expected one of ${schema.enum.map((item) => JSON.stringify(item)).join(', ')}`);
  }

  if (typeof value === 'string' && schema.minLength !== undefined) {
    if ([...value].length < schema.minLength) {
      errors.push(`${path}: length must be at least ${schema.minLength}`);
    }
  }
  if (typeof value === 'string' && schema.maxLength !== undefined
    && [...value].length > schema.maxLength) {
    errors.push(`${path}: length must be at most ${schema.maxLength}`);
  }
  if (typeof value === 'string' && schema.pattern !== undefined
    && !new RegExp(schema.pattern).test(value)) {
    errors.push(`${path}: must match ${schema.pattern}`);
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path}: requires at least ${schema.minItems} item(s)`);
    }
    if (schema.uniqueItems === true) {
      for (let index = 0; index < value.length; index += 1) {
        if (value.slice(0, index).some((item) => isDeepStrictEqual(item, value[index]))) {
          errors.push(`${path}[${index}]: duplicate item`);
        }
      }
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => validateInto(schema.items, item, `${path}[${index}]`, errors));
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${childPath(path, key)}: required`);
    }
    const properties = schema.properties ?? {};
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        validateInto(properties[key], item, childPath(path, key), errors);
      } else if (schema.additionalProperties === false) {
        errors.push(`${childPath(path, key)}: unexpected property`);
      } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        validateInto(schema.additionalProperties, item, childPath(path, key), errors);
      }
    }
  }

  for (const nestedSchema of schema.allOf ?? []) {
    validateInto(nestedSchema, value, path, errors);
  }
  if (schema.if !== undefined) {
    const conditionErrors = [];
    validateInto(schema.if, value, path, conditionErrors);
    if (conditionErrors.length === 0 && schema.then !== undefined) {
      validateInto(schema.then, value, path, errors);
    }
  }
}

export function validateSchema(schema, value) {
  assertSupportedSchema(schema, '$schema');
  const errors = [];
  validateInto(schema, value, '$', errors);
  return errors;
}

function caseInsensitivePaths(task) {
  return process.platform === 'win32' || [task.repository, task.worktree].some((value) =>
    typeof value === 'string' && (value.includes('\\') || /^[A-Za-z]:/.test(value) || value.startsWith('//')));
}

function repositoryPath(value, label, caseInsensitive, errors) {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push(`${label}: must name a repository-relative path`);
    return null;
  }
  const source = value.replaceAll('\\', '/').trim();
  if (source.startsWith('/') || /^[A-Za-z]:/.test(source)) {
    errors.push(`${label}: must be repository-relative`);
    return null;
  }
  if (source.split('/').includes('..')) {
    errors.push(`${label}: contains '..'`);
    return null;
  }
  if (['*', '?', '[', ']', '{', '}'].some((character) => source.includes(character))) {
    errors.push(`${label}: must name a concrete path, not a glob`);
    return null;
  }
  const parts = source.split('/').filter((part) => part !== '' && part !== '.');
  const normalized = parts.length === 0 && source === '.' ? '.' : parts.join('/');
  if (normalized === '') {
    errors.push(`${label}: must name a path`);
    return null;
  }
  return caseInsensitive ? normalized.toLowerCase() : normalized;
}

function withinPath(path, prefix) {
  return prefix === '.' || path === prefix || path.startsWith(`${prefix}/`);
}

function normalizedPaths(values, label, caseInsensitive, errors) {
  return (values ?? []).map((value, index) => repositoryPath(value, `${label}[${index}]`, caseInsensitive, errors));
}

export function validateResultPacket(result) {
  const errors = findSensitivePaths(result).map((path) => `${path}: possible secret`);
  if (result.role === 'builder' && result.status === 'done'
    && result.role_data.checks.length === 0 && result.role_data.not_run.length === 0) {
    errors.push('$.role_data: Builder must report a check or why checks were not run');
  }
  if (result.role === 'verifier' || result.role === 'auditor' || specialistRoles.has(result.role)) {
    if (result.evidence.length === 0) errors.push('$.evidence: review requires evidence');
    if (result.status === 'done') {
      if (result.role_data.verdict !== 'pass') errors.push('$.role_data.verdict: completed review cannot fail');
    } else if (result.role_data.verdict === 'pass') {
      errors.push('$.role_data.verdict: incomplete or failed review cannot pass');
    }
  }
  if (result.role === 'auditor' && result.role_data.verdict === 'fail'
    && result.role_data.findings.length === 0) {
    errors.push('$.role_data.findings: failed audit requires a finding');
  }
  if (specialistRoles.has(result.role) && result.role_data.verdict === 'fail'
    && result.role_data.findings.length === 0) {
    errors.push('$.role_data.findings: failed specialist review requires a finding');
  }
  if (result.role === 'verifier') {
    for (const criterion of result.role_data.criteria) {
      const path = '$.role_data.criteria';
      if (criterion.evidence_refs.length === 0) {
        errors.push(`${path}: criterion ${JSON.stringify(criterion.id)} requires evidence`);
      }
      for (const evidenceRef of criterion.evidence_refs) {
        if (!result.evidence.some((item) => item.ref === evidenceRef)) {
          errors.push(`${path}: missing evidence ref ${JSON.stringify(evidenceRef)}`);
        }
      }
    }
    if (result.role_data.verdict === 'pass' && result.role_data.criteria.some((criterion) => !criterion.passed)) {
      errors.push('$.role_data.verdict: cannot pass while a criterion fails');
    }
  }

  return errors;
}

export function validateTaskResult(task, result) {
  const errors = validateResultPacket(result);
  if (task.task_id !== result.task_id) errors.push('$.task_id: does not match task');
  if (task.role !== result.role) errors.push('$.role: does not match task');

  if (task.role === 'builder' && result.role === 'builder') {
    const caseInsensitive = caseInsensitivePaths(task);
    const scope = normalizedPaths(task.scope, '$.scope', caseInsensitive, errors);
    const excluded = normalizedPaths(task.excluded_scope, '$.excluded_scope', caseInsensitive, errors);
    const changed = normalizedPaths(result.role_data.changed_paths, '$.role_data.changed_paths', caseInsensitive, errors);
    for (const [index, path] of changed.entries()) {
      if (path === null) continue;
      if (!scope.some((allowed) => allowed !== null && withinPath(path, allowed))) {
        errors.push(`$.role_data.changed_paths[${index}]: outside task scope`);
      }
      if (excluded.some((denied) => denied !== null && withinPath(path, denied))) {
        errors.push(`$.role_data.changed_paths[${index}]: in excluded scope`);
      }
    }
  }

  if (task.role === 'verifier' && result.role === 'verifier') {
    const expected = new Set(task.acceptance_criteria.map((criterion) => criterion.id));
    const seen = new Set();
    for (const criterion of result.role_data.criteria) {
      const path = '$.role_data.criteria';
      if (!expected.has(criterion.id)) errors.push(`${path}: unknown criterion ${JSON.stringify(criterion.id)}`);
      if (seen.has(criterion.id)) errors.push(`${path}: duplicate criterion ${JSON.stringify(criterion.id)}`);
      seen.add(criterion.id);
    }
    for (const id of expected) {
      if (!seen.has(id)) errors.push(`$.role_data.criteria: missing criterion ${JSON.stringify(id)}`);
    }
  }

  return errors;
}

export function validateTaskPacket(task) {
  const errors = findSensitivePaths(task).map((path) => `${path}: possible secret`);
  const caseInsensitive = caseInsensitivePaths(task);
  normalizedPaths(task.scope, '$.scope', caseInsensitive, errors);
  normalizedPaths(task.excluded_scope, '$.excluded_scope', caseInsensitive, errors);
  const ids = new Set();
  for (const criterion of task.acceptance_criteria) {
    if (ids.has(criterion.id)) errors.push(`$.acceptance_criteria: duplicate id ${JSON.stringify(criterion.id)}`);
    ids.add(criterion.id);
  }
  const capabilities = roleCapabilities[task.role];
  if (capabilities) {
    for (const capability of task.allowed_capabilities) {
      if (!capabilities.has(capability)) {
        errors.push(`$.allowed_capabilities: ${capability} is not allowed for ${task.role}`);
      }
    }
    const nativeCapabilities = manifest.roles[task.role]?.capabilities;
    if (!Array.isArray(nativeCapabilities)) {
      errors.push(`$.role: no native adapter profile for ${task.role}`);
    } else {
      for (const capability of nativeCapabilities) {
        if (!task.allowed_capabilities.includes(capability)) {
          errors.push(`$.allowed_capabilities: native ${task.role} adapter exposes ${capability}; packet must include it`);
        }
      }
    }
  }
  if (task.role === 'builder' && task.workspace_shared && task.other_writer_active) {
    errors.push('$.other_writer_active: shared workspace already has a writer');
  }
  return errors;
}
