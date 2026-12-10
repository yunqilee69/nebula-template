import { Button, Form, Space, Spin } from 'antd';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { TenantSettingsPanel } from './tenant-settings-panel';
import { useTenantProfile } from './tenant-profile-context';

interface TenantSettingsTabsProps {
  /** 平台可选语言（后端下发的 `frontend.locale-options`），透传给语言下拉。 */
  readonly localeOptions?: readonly string[];
}

/** 企业资料与品牌设置的统一表单容器，两者合并为同一页面。 */
export function TenantSettingsTabs({ localeOptions }: TenantSettingsTabsProps = {}) {
  const { t } = useNebulaI18n();
  const { form, loading, saving, canUpdate, reload, save } = useTenantProfile();

  return (
    <Spin spinning={loading}>
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Space>
          <Button type="primary" loading={saving} disabled={!canUpdate} onClick={() => void save()}>
            {saving ? t('tenantSettings.actions.saving') : t('common.actions.save')}
          </Button>
          <Button onClick={() => void reload()} loading={loading}>
            {t('common.actions.refresh')}
          </Button>
        </Space>
        <Form form={form} layout="vertical">
          <TenantSettingsPanel localeOptions={localeOptions} />
        </Form>
      </Space>
    </Spin>
  );
}
