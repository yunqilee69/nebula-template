import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createProfileService,
  formatAccountStatus,
  formatBindingStatus,
  formatClientType,
  formatDateTime,
  formatLoginResult,
  formatLoginType,
} from '../src/auth/profile-service.ts';
import { setMobileLocale, t } from '../src/i18n/index.ts';
import type { RequestConfig } from '../src/request/types.ts';

function fakeRequest(handler: (config: RequestConfig) => unknown) {
  const calls: RequestConfig[] = [];
  const request = async <T>(config: RequestConfig): Promise<T> => {
    calls.push(config);
    return handler(config) as T;
  };
  return { request, calls };
}

test('ProfileServiceTest.testLoadsProfileBindingsAndLoginRecords', async () => {
  const { request, calls } = fakeRequest((config) => {
    if (config.url === '/api/auth/profile') {
      return { id: 'u1', username: 'admin', phone: '13800138000' };
    }
    if (config.url === '/api/auth/profile/oauth2/bindings') {
      return { providers: [{ providerId: 'github', providerName: 'GitHub', bound: true }] };
    }
    if (config.url === '/api/auth/profile/login-records/page') {
      return { data: [{ id: 'r1', loginType: 'PHONE', loginResult: 'SUCCESS' }], total: 1 };
    }
    return undefined;
  });
  const service = createProfileService({ request });

  const profile = await service.getProfile();
  const bindings = await service.listOAuth2Bindings();
  const records = await service.pageLoginRecords(2, 10);

  assert.equal(profile.username, 'admin');
  assert.equal(bindings.providers[0]?.providerId, 'github');
  assert.equal(records.total, 1);
  assert.equal(records.data[0]?.loginType, 'PHONE');

  assert.deepEqual(
    calls.map((call) => [call.method, call.url]),
    [
      ['GET', '/api/auth/profile'],
      ['GET', '/api/auth/profile/oauth2/bindings'],
      ['POST', '/api/auth/profile/login-records/page'],
    ],
  );
  assert.deepEqual(calls[2]!.data, { pageNum: 2, pageSize: 10 });
});

test('ProfileServiceTest.testFormatsLoginRecordFields', async () => {
  // 展示文案取自词表：通用状态走 common.*，账号/绑定状态走 mobile.profile.*
  assert.equal(formatLoginType('PASSWORD'), t('common.loginType.password'));
  assert.equal(formatLoginType('PHONE'), t('common.loginType.phone'));
  assert.equal(formatLoginType('EMAIL'), t('common.loginType.email'));
  assert.equal(formatLoginType('OAUTH2'), t('common.loginType.oauth2'));
  // 未登记的枚举值原样返回（不猜文案）
  assert.equal(formatLoginType('UNKNOWN_TYPE'), 'UNKNOWN_TYPE');
  assert.equal(formatLoginType(undefined), '-');

  assert.equal(formatLoginResult('SUCCESS'), t('common.loginResult.success'));
  assert.equal(formatLoginResult('FAILED'), t('common.loginResult.failed'));
  assert.equal(formatLoginResult(undefined), '-');

  assert.equal(formatClientType('WEB'), t('common.clientType.web'));
  assert.equal(formatClientType('APP'), t('common.clientType.app'));
  assert.equal(formatClientType('UNKNOWN'), t('common.clientType.unknown'));
  assert.equal(formatClientType(undefined), '-');

  assert.equal(formatAccountStatus(1), t('mobile.profile.accountStatus.normal'));
  assert.equal(formatAccountStatus(0), t('mobile.profile.accountStatus.disabled'));
  assert.equal(formatAccountStatus(undefined), '-');

  assert.equal(formatBindingStatus(true), t('mobile.profile.binding.linked'));
  assert.equal(formatBindingStatus(false), t('mobile.profile.binding.unlinked'));

  assert.equal(formatDateTime('2026-01-01T10:00:00'), '2026-01-01 10:00:00');
  assert.equal(formatDateTime(undefined), '-');
});

test('ProfileServiceTest.testFormatsFollowCurrentLocale', async () => {
  await setMobileLocale('zh-CN');
  const zh = [formatLoginType('PASSWORD'), formatLoginResult('SUCCESS'), formatClientType('MP_WEIXIN')];
  assert.deepEqual(zh, ['账密登录', '成功', '微信小程序']);

  await setMobileLocale('en-US');
  try {
    const en = [
      formatLoginType('PASSWORD'),
      formatLoginResult('SUCCESS'),
      formatClientType('MP_WEIXIN'),
      formatAccountStatus(0),
      formatBindingStatus(true),
    ];
    assert.deepEqual(en, ['Password', 'Success', 'WeChat Mini Program', 'Disabled', 'Linked']);
    // 任何一项都不能是裸 key（漏配信号）
    for (const value of en) assert.equal(value.startsWith('common.'), false);
  } finally {
    await setMobileLocale('zh-CN');
  }
});
