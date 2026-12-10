import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequestClient } from '../src/request/client.ts';
import type { HttpTransport, HttpResponse, TransportRequest } from '../src/request/types.ts';
import { buildAcceptLanguage, resolveAcceptLanguage } from '../src/i18n/locale.ts';
import { getCurrentLocale, setMobileLocale } from '../src/i18n/index.ts';

/**
 * `Accept-Language` 与界面语言一致（验收 `accept-language-buildacceptlanguage-mess`）。
 *
 * <p>后端 message 按请求头选语言：若请求头停留在旧语言，界面已经是英文而错误提示仍是中文。
 * 因此请求层不缓存语言，每个请求都向 i18n 层要「当前生效语言」，
 * 并统一经 `buildAcceptLanguage` 补主语言兜底（`en-US,en`）。</p>
 */

function createRecordingTransport() {
  const requests: TransportRequest[] = [];
  const transport: HttpTransport = {
    async request(req): Promise<HttpResponse> {
      requests.push(req);
      return { status: 200, data: { code: '0', message: 'ok', data: { ok: true } }, headers: {} };
    },
  };
  return { requests, transport };
}

test('I18nRequestLanguageTest.testAcceptLanguageFollowsCurrentLocale', async () => {
  await setMobileLocale('zh-CN');
  const { requests, transport } = createRecordingTransport();
  const client = createRequestClient({ transport });

  await client.request({ method: 'GET', url: '/api/a' });
  assert.equal(requests[0]!.headers['Accept-Language'], 'zh-CN,zh');

  await setMobileLocale('en-US');
  await client.request({ method: 'GET', url: '/api/a' });
  // 同一个客户端实例，切语言后立即生效（请求层不缓存语言）
  assert.equal(requests[1]!.headers['Accept-Language'], 'en-US,en');

  await setMobileLocale('zh-CN');
});

test('I18nRequestLanguageTest.testGetLocaleCallbackWins', async () => {
  await setMobileLocale('zh-CN');
  const { requests, transport } = createRecordingTransport();
  const client = createRequestClient({ transport, getLocale: () => 'en-US' });

  await client.request({ method: 'GET', url: '/api/a' });
  assert.equal(requests[0]!.headers['Accept-Language'], 'en-US,en');
});

test('I18nRequestLanguageTest.testStaticLocaleOptionStillNormalized', async () => {
  const { requests, transport } = createRecordingTransport();
  const client = createRequestClient({ transport, locale: 'en-US' });

  await client.request({ method: 'GET', url: '/api/a' });
  assert.equal(requests[0]!.headers['Accept-Language'], 'en-US,en');
});

test('I18nRequestLanguageTest.testBuildAcceptLanguageDefaultsToCurrentLocale', async () => {
  await setMobileLocale('en-US');
  assert.equal(buildAcceptLanguage(), 'en-US,en');
  assert.equal(resolveAcceptLanguage(), 'en-US,en');
  assert.equal(getCurrentLocale(), 'en-US');
  // 显式传参优先（例如调试/一次性请求）
  assert.equal(buildAcceptLanguage('zh-CN'), 'zh-CN,zh');
  await setMobileLocale('zh-CN');
  assert.equal(buildAcceptLanguage(), 'zh-CN,zh');
});
