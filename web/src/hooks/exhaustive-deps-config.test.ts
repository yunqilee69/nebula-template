import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const WEB_DIR = resolve(__dirname, '../..');

describe('Web ESLint Hook configuration', () => {
  it('rejects effects with an incomplete dependency array', async () => {
    const eslint = new ESLint({ cwd: WEB_DIR });
    const [result] = await eslint.lintText(
      "import { useEffect } from 'react';\nexport function Example({ value }: { value: string }) { useEffect(() => { void value; }, []); return null; }\n",
      { filePath: resolve(WEB_DIR, 'src/__eslint_fixture.tsx') },
    );

    expect(result?.messages.some(
      (message) => message.ruleId === 'react-hooks/exhaustive-deps' && message.severity === 2,
    )).toBe(true);
  });
});
