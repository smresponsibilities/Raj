#!/usr/bin/env node
/**
 * Prints a compact one-line diagnostic for every failed Playwright test from
 * artifacts/e2e-report.json so CI logs stay readable.
 */
import fs from 'node:fs';
import path from 'node:path';

const file = path.join(process.cwd(), 'artifacts', 'e2e-report.json');
if (!fs.existsSync(file)) {
  console.log('[e2e-failures] no JSON report found');
  process.exit(0);
}
let report;
try {
  report = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (err) {
  console.log('[e2e-failures] could not parse report:', err.message);
  process.exit(0);
}
const failures = [];
function walk(suite, parents) {
  const chain = suite.title ? [...parents, suite.title] : parents;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      for (const result of test.results ?? []) {
        if (result.status === result.expectedStatus) continue;
        if (test.status === 'expected' || test.status === 'flaky') continue;
        const title = [...chain, spec.title].join(' › ');
        const err = result.error?.message ?? result.errors?.[0]?.message ?? `status=${result.status}`;
        const clean = String(err)
          .replace(/\u001b\[[0-9;]*m/g, '')
          .replace(/\r/g, '')
          .replace(/\n+/g, ' | ')
          .slice(0, 420);
        failures.push(`[${test.projectName}] ${title}\n    ${clean}`);
      }
    }
  }
  for (const child of suite.suites ?? []) walk(child, chain);
}
for (const suite of report.suites ?? []) walk(suite, []);
console.log(`[e2e-failures] ${failures.length} failed test(s):`);
for (const line of failures) console.log('  - ' + line);
