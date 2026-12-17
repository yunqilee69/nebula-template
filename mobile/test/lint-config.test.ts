import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const MOBILE_DIR = fileURLToPath(new URL('../', import.meta.url));

test('lint script checks production src and accepts absolute JSON output path', () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'nebula-mobile-lint-'));
  const outputFile = join(outputDir, 'lint.json');
  try {
    execFileSync('npm', ['run', 'lint', '--', '--format', 'json', '--output-file', outputFile], {
      cwd: MOBILE_DIR,
      stdio: 'pipe',
      encoding: 'utf8',
    });
    const reports = JSON.parse(readFileSync(outputFile, 'utf8')) as Array<{
      filePath: string;
      messages: Array<unknown>;
    }>;
    assert.ok(reports.length > 0, 'lint should report production source files');
    assert.ok(reports.every((report) => relative(MOBILE_DIR, report.filePath).startsWith(`src${sep}`)));
    assert.ok(reports.every((report) => report.messages.length === 0));
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('lint rejects a hooks call outside a component or custom hook', () => {
  const result = spawnSync(
    'npm',
    ['exec', '--', 'eslint', '--stdin', '--stdin-filename', 'src/__eslint_fixture.tsx'],
    {
      cwd: MOBILE_DIR,
      input:
        "import { useState } from 'react';\nexport const value: number = useState<number>(0)[0];\n",

      encoding: 'utf8',
    },
  );
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(`${result.stdout}${result.stderr}`, /react-hooks\/rules-of-hooks/);
});

test('lint rejects a useEffect with an incomplete dependency array', () => {
  const result = spawnSync(
    'npm',
    ['exec', '--', 'eslint', '--stdin', '--stdin-filename', 'src/__eslint_fixture.tsx'],
    {
      cwd: MOBILE_DIR,
      input:
        "import { useEffect } from 'react';\nexport function Example({ value }: { value: string }) { useEffect(() => { void value; }, []); return null; }\n",
      encoding: 'utf8',
    },
  );
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(`${result.stdout}${result.stderr}`, /react-hooks\/exhaustive-deps/);
});
