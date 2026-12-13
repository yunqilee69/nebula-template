import { App, Button, Drawer, Empty, Input, Popconfirm, Space, Spin, Tag, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import type { SchedulerService } from '@/services/scheduler';
import type { SchedulerJobParamResp } from '@/types/scheduler';

export interface JobParamDrawerProps {
  readonly service: SchedulerService;
  readonly open: boolean;
  readonly jobCode?: string;
  readonly onClose: () => void;
}

function prettyJson(value?: string | null): string {
  if (!value) return '';
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function isJsonObject(text: string): boolean {
  if (!text.trim()) return true;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/**
 * 租户侧任务参数覆盖抽屉。
 *
 * <p>任务定义（Cron / 启停 / 默认参数）由平台维护，数据平面只读；这里能写的是
 * {@code scheduler_job_param} 里的本租户覆盖行：保存只提交覆盖部分，合并由服务端完成。</p>
 */
export function JobParamDrawer({ service, open, jobCode, onClose }: JobParamDrawerProps) {
  const { t } = useNebulaI18n();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<SchedulerJobParamResp>();
  const [overrideText, setOverrideText] = useState('');

  const load = useCallback(async () => {
    if (!jobCode) return;
    setLoading(true);
    try {
      const result = await service.getJobParam(jobCode);
      setDetail(result);
      setOverrideText(prettyJson(result.overrideParamJson));
    } catch {
      message.error(t('scheduler.job.feedback.paramLoadFailed'));
      setDetail(undefined);
      setOverrideText('');
    } finally {
      setLoading(false);
    }
  }, [jobCode, message, service, t]);

  useEffect(() => {
    if (open) void load();
  }, [load, open]);

  const save = useCallback(async () => {
    if (!jobCode) return;
    if (!isJsonObject(overrideText)) {
      message.error(t('scheduler.job.validation.paramJsonFormat'));
      return;
    }
    setSaving(true);
    try {
      const result = await service.saveJobParam(jobCode, overrideText.trim() ? overrideText : '{}');
      setDetail(result);
      setOverrideText(prettyJson(result.overrideParamJson));
      message.success(t('scheduler.job.feedback.paramSaveSuccess'));
    } catch {
      message.error(t('scheduler.job.feedback.paramSaveFailed'));
    } finally {
      setSaving(false);
    }
  }, [jobCode, message, overrideText, service, t]);

  const reset = useCallback(async () => {
    if (!jobCode) return;
    setSaving(true);
    try {
      await service.resetJobParam(jobCode);
      message.success(t('scheduler.job.feedback.paramResetSuccess'));
      await load();
    } catch {
      message.error(t('scheduler.job.feedback.paramResetFailed'));
    } finally {
      setSaving(false);
    }
  }, [jobCode, load, message, service, t]);

  const overridable = detail?.overridable !== false;

  return (
    <Drawer
      open={open}
      width={560}
      title={`${t('scheduler.job.param.title')}${jobCode ? ` · ${jobCode}` : ''}`}
      onClose={onClose}
      destroyOnHidden
    >
      <Spin spinning={loading}>
        {!detail && !loading ? (
          <Empty description={t('scheduler.job.feedback.paramLoadFailed')} />
        ) : (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Typography.Text type="secondary">{t('scheduler.job.param.description')}</Typography.Text>
            <Space size="small">
              <Tag color={detail?.overridden ? 'blue' : 'default'}>
                {detail?.overridden
                  ? t('system.config.param.source.overridden')
                  : t('system.config.param.source.platform')}
              </Tag>
              {detail?.paramVersion ? <Tag>v{detail.paramVersion}</Tag> : null}
              {!overridable ? <Tag color="orange">{t('scheduler.job.param.overridableDisabled')}</Tag> : null}
            </Space>

            <div>
              <Typography.Text strong>{t('scheduler.job.param.defaultTitle')}</Typography.Text>
              <Input.TextArea
                readOnly
                autoSize={{ minRows: 3, maxRows: 8 }}
                value={prettyJson(detail?.defaultParamJson)}
                aria-label={t('scheduler.job.param.defaultTitle')}
              />
            </div>

            <div>
              <Typography.Text strong>{t('scheduler.job.param.overrideTitle')}</Typography.Text>
              <Input.TextArea
                autoSize={{ minRows: 4, maxRows: 10 }}
                value={overrideText}
                disabled={!overridable}
                placeholder={t('scheduler.job.param.overridePlaceholder')}
                aria-label={t('scheduler.job.param.overrideTitle')}
                onChange={(event) => setOverrideText(event.target.value)}
              />
            </div>

            <div>
              <Typography.Text strong>{t('scheduler.job.param.effectiveTitle')}</Typography.Text>
              <Input.TextArea
                readOnly
                autoSize={{ minRows: 3, maxRows: 8 }}
                value={prettyJson(detail?.effectiveParamJson)}
                aria-label={t('scheduler.job.param.effectiveTitle')}
              />
            </div>

            <Space>
              <Button type="primary" loading={saving} disabled={!overridable} onClick={() => void save()}>
                {t('common.actions.save')}
              </Button>
              <Popconfirm
                title={t('scheduler.job.confirm.paramResetTitle')}
                okText={t('scheduler.job.confirm.paramResetConfirm')}
                cancelText={t('common.actions.cancel')}
                disabled={!detail?.overridden}
                onConfirm={() => void reset()}
              >
                <Button disabled={!detail?.overridden}>{t('scheduler.job.confirm.paramResetConfirm')}</Button>
              </Popconfirm>
            </Space>
          </Space>
        )}
      </Spin>
    </Drawer>
  );
}
