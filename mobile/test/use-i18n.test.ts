import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCurrentLocale, getLocaleRevision, setMobileLocale } from '../src/i18n/index.ts';
import { translateWithLocaleSnapshot, type I18nOptions } from '../src/i18n/use-i18n.ts';

test('UseI18nTest.testTranslateCallbackTracksLocaleChangesAndHonorsExplicitLanguage', async () => {
  await setMobileLocale('zh-CN');
  const capturedLocale = getCurrentLocale();
  const capturedRevision = getLocaleRevision();
  const translate = (key: string, options?: I18nOptions) =>
    translateWithLocaleSnapshot(capturedLocale, capturedRevision, key, options);

  assert.equal(translate('common.actions.delete'), '删除');

  await setMobileLocale('en-US');

  assert.ok(getLocaleRevision() > capturedRevision);
  assert.equal(translate('common.actions.delete'), 'Delete');
  assert.equal(translate('common.actions.delete', { lng: 'zh-CN' }), '删除');

  await setMobileLocale('zh-CN');
});
