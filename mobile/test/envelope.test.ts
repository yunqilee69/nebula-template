import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unwrapEnvelope } from '../src/request/envelope.ts';
import { isBusinessError } from '../src/request/errors.ts';
import { getBaselineMessage } from '../src/i18n/index.ts';

test('EnvelopeTest.testUnwrapSuccess', () => {
  const data = unwrapEnvelope<{ id: string }>({ code: '0', message: 'success', data: { id: '1' } });
  assert.deepEqual(data, { id: '1' });
});

test('EnvelopeTest.testBusinessErrorRejects', () => {
  assert.throws(
    () => unwrapEnvelope({ code: 'auth.18002', message: '无权限', data: null }),
    (error: unknown) => {
      assert.equal(isBusinessError(error), true);
      assert.equal((error as { code: string }).code, 'auth.18002');
      assert.equal((error as Error).message, '无权限');
      return true;
    },
  );
});

test('EnvelopeTest.testBusinessErrorWithoutMessageFallsBack', () => {
  // 服务端没给 message 时才用通用兜底 key（common.error.generic），并且必须是本地化文案而不是裸 key
  const fallback = getBaselineMessage('common.error.generic', 'zh-CN');
  assert.equal(typeof fallback, 'string');
  assert.throws(
    () => unwrapEnvelope({ code: '1', message: '', data: null }),
    (error: unknown) => (error as Error).message === fallback,
  );
});

test('EnvelopeTest.testBlobBypass', () => {
  const blob = { size: 12, type: 'image/png' };
  assert.equal(unwrapEnvelope(blob, { binary: true }), blob);
  // 即使是信封形状，binary 也不解包
  const envelopeLike = { code: '0', message: 'ok', data: 'x' };
  assert.equal(unwrapEnvelope(envelopeLike, { binary: true }), envelopeLike);
});
