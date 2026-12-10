import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUnreadPoller } from '../src/notify/notify-service.ts';
import {
  buildUpdatePayload,
  isToggleEditable,
  listChannelToggles,
  toggleChannel,
} from '../src/notify/preferences.ts';
import {
  MAX_NOTIFICATION_CHANNELS,
  NOTIFICATION_CHANNEL_IDS,
  NOTIFICATION_CHANNEL_NAME_KEYS,
  channelIdForCategory,
  installNotificationChannelLocaleSync,
  listNotificationChannels,
  resolveChannelName,
  type NotificationChannelDef,
} from '../src/notify/push-channel-ids.ts';
import { setMobileLocale } from '../src/i18n/index.ts';
import type { NotifyPreferenceResp } from '../../packages/client-sdk/index.ts';

const PREFERENCE: NotifyPreferenceResp = {
  categories: [
    {
      code: 'SECURITY',
      name: '安全与账号',
      mandatory: true,
      sort: 10,
      channels: [
        { channel: 'SITE', enabled: true, editable: false },
        { channel: 'EMAIL', enabled: true, editable: false },
      ],
    },
    {
      code: 'BUSINESS',
      name: '业务提醒',
      sort: 30,
      channels: [
        { channel: 'SITE', enabled: true, editable: false },
        { channel: 'PUSH', enabled: false, editable: true },
      ],
    },
  ],
};

test('NotifyTest.testUnreadPoller', async () => {
  let captured: (() => void) | null = null;
  let cleared = 0;
  let fetchCount = 0;
  const counts: number[] = [];

  const poller = createUnreadPoller({
    fetchUnread: async () => {
      fetchCount += 1;
      return fetchCount;
    },
    onCount: (count) => counts.push(count),
    intervalMs: 1000,
    setIntervalFn: (handler) => {
      captured = handler;
      return 1;
    },
    clearIntervalFn: () => {
      cleared += 1;
    },
  });

  poller.start();
  assert.equal(poller.isRunning(), true);
  assert.equal(fetchCount, 1, 'start 立即拉取一次');

  (captured as unknown as () => void)();
  await new Promise((resolve) => setTimeout(resolve, 0));
  poller.stop();

  assert.equal(fetchCount, 2);
  assert.deepEqual(counts, [1, 2]);
  assert.equal(cleared, 1);
  assert.equal(poller.isRunning(), false);
});

test('NotifyTest.testMandatoryCategoryChannelNotEditable', () => {
  const toggles = listChannelToggles(PREFERENCE);
  const securitySite = toggles.find((item) => item.categoryCode === 'SECURITY' && item.channel === 'SITE')!;
  assert.equal(securitySite.mandatory, true);
  assert.equal(securitySite.editable, false);
  assert.equal(isToggleEditable(PREFERENCE, 'SECURITY', 'SITE'), false);
});

test('NotifyTest.testToggleOnlyEditableChannel', () => {
  const unchanged = toggleChannel(PREFERENCE, 'SECURITY', 'SITE', false);
  assert.equal(unchanged, PREFERENCE, '不可编辑项不得产生变更');

  const changed = toggleChannel(PREFERENCE, 'BUSINESS', 'PUSH', true);
  const businessPush = listChannelToggles(changed).find(
    (item) => item.categoryCode === 'BUSINESS' && item.channel === 'PUSH',
  )!;
  assert.equal(businessPush.enabled, true);
});

test('NotifyTest.testBuildUpdatePayloadOnlyEditable', () => {
  const payload = buildUpdatePayload(PREFERENCE);
  assert.equal(payload.items?.length, 1);
  assert.deepEqual(payload.items?.[0], {
    categoryCode: 'BUSINESS',
    channel: 'PUSH',
    enabled: false,
  });
  assert.deepEqual(Object.keys(payload), ['items']);
});

test('NotifyTest.testNotificationChannelIdsAreStableAndBounded', () => {
  const channels = listNotificationChannels();
  assert.ok(channels.length <= MAX_NOTIFICATION_CHANNELS, '渠道总数必须 ≤ 7');
  const ids = channels.map((channel) => channel.id);
  assert.equal(new Set(ids).size, ids.length, '渠道 ID 必须唯一');
  assert.equal(channelIdForCategory('BUSINESS'), NOTIFICATION_CHANNEL_IDS.BUSINESS);
  assert.equal(channelIdForCategory('UNKNOWN_CODE'), NOTIFICATION_CHANNEL_IDS.DEFAULT);
  assert.equal(channelIdForCategory(undefined), NOTIFICATION_CHANNEL_IDS.DEFAULT);
});

test('NotifyTest.testChannelNamesFollowCurrentLocale', async () => {
  // 验收 `push-channel-ids-5`：创建/更新渠道时按当前语言取值，中英成对
  await setMobileLocale('zh-CN');
  try {
    const zh = listNotificationChannels();
    assert.equal(zh.length, 5, '5 个内置渠道');
    assert.deepEqual(
      zh.map((channel) => channel.name),
      ['安全与账号', '待办与审批', '业务提醒', '公告与运营', '其他通知'],
    );
    // 渠道 ID 不随语言变化：变了等于让用户的系统级设置全部失效
    assert.deepEqual(zh.map((channel) => channel.id).sort(), Object.values(NOTIFICATION_CHANNEL_IDS).sort());

    await setMobileLocale('en-US');
    const en = listNotificationChannels();
    assert.deepEqual(
      en.map((channel) => channel.name),
      ['Security & account', 'To-dos & approvals', 'Business alerts', 'Announcements', 'Other notifications'],
    );
    assert.deepEqual(en.map((channel) => channel.id), zh.map((channel) => channel.id), 'ID 必须稳定');

    // 也可以显式按语言取值（原生侧在注册时直接传目标语言）
    assert.equal(resolveChannelName('BUSINESS', 'zh-CN'), '业务提醒');
    assert.equal(resolveChannelName('BUSINESS', 'en-US'), 'Business alerts');
    for (const key of Object.values(NOTIFICATION_CHANNEL_NAME_KEYS)) {
      assert.match(key, /^mobile\.notify\.channels\./);
    }
  } finally {
    await setMobileLocale('zh-CN');
  }
});

test('NotifyTest.testChannelLocaleSyncReregistersOnlyOnLocaleChange', async () => {
  // 语言切换 → 用同一批 ID 重新注册（系统对已存在渠道只更新名称，见 push-channel-ids 文件头说明）
  const registrations: Array<readonly NotificationChannelDef[]> = [];
  const dispose = installNotificationChannelLocaleSync((channels) => {
    registrations.push(channels);
  });
  try {
    assert.equal(registrations.length, 1, '安装时立即按当前语言注册一次');
    assert.equal(registrations[0]![0]!.name, '安全与账号');

    await setMobileLocale('en-US');
    assert.equal(registrations.length, 2, '切语言后重新注册一次');
    assert.equal(registrations[1]![0]!.name, 'Security & account');
    assert.deepEqual(
      registrations[1]!.map((channel) => channel.id),
      registrations[0]!.map((channel) => channel.id),
      '重新注册只换名字，ID 不变',
    );

    // 同一语言重复通知（例如文案覆写刷新）不重复注册
    await setMobileLocale('en-US');
    assert.equal(registrations.length, 2);
  } finally {
    dispose();
    await setMobileLocale('zh-CN');
  }
});
