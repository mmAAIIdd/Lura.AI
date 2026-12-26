import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const allowedFields = new Set([
  'scope_size',
  'paths_known',
  'contract_known',
  'reversible',
  'risk_signals',
  'review_only',
  'functional_review',
  'specialists',
]);
const scopeSizes = new Set(['small', 'multi', 'large']);
const specialistRoles = new Map([
  ['code_reviewer', 'CodeReviewer'],
  ['ui_ux_reviewer', 'UIUXReviewer'],
  ['security_reviewer', 'SecurityReviewer'],
  ['database_reviewer', 'DatabaseReviewer'],
  ['code_optimizer', 'CodeOptimizer'],
]);
const maxInputBytes = 64 * 1024;

function validateInput(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Input must be a JSON object.');
  }

  const unknownFields = Object.keys(input).filter((field) => !allowedFields.has(field));
  if (unknownFields.length > 0) {
    throw new TypeError(`Unknown field: ${unknownFields[0]}.`);
  }
  if (!scopeSizes.has(input.scope_size)) {
    throw new TypeError('scope_size must be small, multi, or large.');
  }
  for (const field of ['paths_known', 'contract_known', 'reversible']) {
    if (typeof input[field] !== 'boolean') {
      throw new TypeError(`${field} must be a boolean.`);
    }
  }
  if (input.review_only !== undefined && typeof input.review_only !== 'boolean') {
    throw new TypeError('review_only must be a boolean.');
  }
  if (input.functional_review !== undefined && typeof input.functional_review !== 'boolean') {
    throw new TypeError('functional_review must be a boolean.');
  }
  if (input.functional_review && !input.review_only) {
    throw new TypeError('functional_review requires review_only: true.');
  }
  if (
    !Array.isArray(input.risk_signals)
    || input.risk_signals.some((signal) => typeof signal !== 'string' || signal.trim() === '')
  ) {
    throw new TypeError('risk_signals must be an array of non-empty strings.');
  }
  if (input.specialists !== undefined && (
    !Array.isArray(input.specialists)
    || input.specialists.some((name) => !specialistRoles.has(name))
    || new Set(input.specialists).size !== input.specialists.length
  )) {
    throw new TypeError('specialists must be a unique array of known specialist names.');
  }
}

export function routeTask(input) {
  validateInput(input);

  const requested = (input.specialists ?? []).map((name) => specialistRoles.get(name));
  const hasMaterialRisk = input.risk_signals.some((signal) => signal.trim().toLowerCase() !== 'regression');
  const hasRegressionRisk = input.risk_signals.some((signal) => signal.trim().toLowerCase() === 'regression');
  const highRisk = input.scope_size === 'large'
    || !input.reversible
    || hasMaterialRisk;
  let route;
  if (highRisk) {
    let reason = 'A declared risk signal requires an independent audit.';
    if (input.scope_size === 'large') reason = 'Large scope requires an independent audit.';
    else if (!input.reversible) reason = 'An irreversible change requires an independent audit.';
    route = {
      class: 'high',
      roles: input.review_only
        ? ['Scout', 'Auditor']
        : ['Scout', 'Builder', 'Verifier', 'Auditor'],
      reason,
    };
  } else if (input.scope_size === 'small' && input.paths_known && input.contract_known && !hasRegressionRisk) {
    route = {
      class: 'simple',
      roles: input.review_only ? ['Verifier'] : ['Builder'],
      reason: input.review_only
        ? 'A small, understood, low-risk review needs focused verification.'
        : 'The change is small, understood, reversible, and has no declared risk signal.',
    };
  } else {
    const discovery = !input.paths_known || !input.contract_known;
    route = {
      class: 'normal',
      roles: [
        ...(discovery ? ['Scout'] : []),
        ...(!input.review_only ? ['Builder'] : []),
        'Verifier',
      ],
      reason: input.review_only
        ? 'A low-risk review needs independent verification and discovery only if context is unknown.'
        : hasRegressionRisk
          ? 'Ordinary regression risk requires independent verification.'
          : 'The change spans multiple files or needs discovery, followed by independent verification.',
    };
  }
  if (input.review_only && input.functional_review && !route.roles.includes('Verifier')) {
    const auditIndex = route.roles.indexOf('Auditor');
    route.roles.splice(auditIndex < 0 ? route.roles.length : auditIndex, 0, 'Verifier');
  }
  if (requested.length === 0) return route;
  if (input.review_only && !input.functional_review) route.roles = route.roles.filter((role) => role !== 'Verifier');
  else if (!route.roles.includes('Verifier')) route.roles.push('Verifier');
  const auditIndex = route.roles.indexOf('Auditor');
  route.roles.splice(auditIndex < 0 ? route.roles.length : auditIndex, 0, ...requested);
  if (route.class === 'simple' && !input.review_only) route.class = 'normal';
  if (input.review_only && route.class !== 'high') {
    route.reason = input.functional_review
      ? 'Verifier checks functional criteria and the requested specialist reviews its named boundary.'
      : 'The requested specialist reviews named boundaries; discovery is added only when context is unknown.';
  } else {
    route.reason += ' Requested focused specialist review is added only for its named boundary.';
  }
  return route;
}

async function readInput() {
  if (process.argv.length > 3) {
    throw new TypeError('Pass one JSON argument or pipe JSON to stdin.');
  }
  if (process.argv[2] !== undefined) {
    return process.argv[2];
  }
  if (process.stdin.isTTY) {
    throw new TypeError('Pass one JSON argument or pipe JSON to stdin.');
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > maxInputBytes) {
      throw new TypeError('Input exceeds 64 KiB.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  try {
    const source = await readInput();
    if (source.trim() === '') {
      throw new TypeError('Input JSON is empty.');
    }
    const result = routeTask(JSON.parse(source));
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(`Routing input error: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await main();
}
