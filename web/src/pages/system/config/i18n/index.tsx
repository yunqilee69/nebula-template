import { Tabs } from 'antd';
import type { TabsProps } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { i18nService as defaultI18nService } from '@/api/i18n';
import type { I18nService } from '@/api/i18n';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import { useNotice } from '@/hooks/use-notice';
import { applyLocalI18nOverrideChange } from '@/i18n/overrides';
import { useLocaleStore } from '@/stores/locale-store';
import type { I18nBaselineKey, I18nMessage, I18nScope } from '@/types/i18n';
import { I18nMessageFormModal } from './i18n-message-form-modal';
import type { I18nMessageFormValues } from './i18n-message-form-modal';
import { I18nMessageTable } from './i18n-message-table';
import type { I18nMessageTableHandle } from './i18n-message-table';
import {
  buildBackendBaselineMap,
  getBackendModuleOptions,
  getFrontendModuleOptions,
  I18N_LOCALE_OPTIONS,
  normalizeNebulaLocale,
  resolveBaselineText,
} from './i18n-page-helpers';

export interface I18nMessagePageProps {
  service?: I18nService;
}

/**
 * 文案管理页：按「界面文案（FRONTEND）/ 错误消息（BACKEND）」两个作用域维护租户覆写。
 *
 * <p>前端覆写保存/删除后<b>本页签立即生效</b>：把新值按 namespace 合并进运行期资源并回写
 * localStorage 缓存，不发任何请求、也不做跨页签广播。其他页签与其他设备通过下一次
 * {@code GET /api/frontend/init}（登录/登出/切语言/切租户或重新打开页面）自然生效。
 * 后端错误消息的生效由服务端 MessageSource 负责，前端只维护数据。</p>
 */
export function I18nMessagePage({ service: serviceProp }: I18nMessagePageProps) {
  const service = serviceProp ?? defaultI18nService;
  const { t } = useNebulaI18n();
  const notice = useNotice();
  const frontendTableRef = useRef<I18nMessageTableHandle | null>(null);
  const backendTableRef = useRef<I18nMessageTableHandle | null>(null);

  const [scope, setScope] = useState<I18nScope>('FRONTEND');
  const [baselineKeys, setBaselineKeys] = useState<I18nBaselineKey[]>([]);
  const [editingMessage, setEditingMessage] = useState<I18nMessage>();
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (scope !== 'BACKEND' || baselineKeys.length > 0) return;

    let cancelled = false;
    service.getBaselineKeys()
      .then((keys) => {
        if (!cancelled) setBaselineKeys(keys);
      })
      .catch(() => {
        if (!cancelled) notice.error(t('system.config.i18n.feedback.baselineLoadFailed'));
      });

    return () => {
      cancelled = true;
    };
  }, [baselineKeys.length, notice, scope, service, t]);

  const backendBaselines = useMemo(() => buildBackendBaselineMap(baselineKeys), [baselineKeys]);
  const frontendModuleOptions = useMemo(getFrontendModuleOptions, []);
  const backendModuleOptions = useMemo(() => getBackendModuleOptions(baselineKeys), [baselineKeys]);

  /**
   * 让本页签立即看到保存/删除结果：局部合并 + 回写缓存。
   *
   * <p>只处理当前界面语言：其他语言的覆写等切到该语言后的下一次 init 生效（否则会把别的语言
   * 的文案合并进当前语言的资源包）。</p>
   */
  const applyFrontendChange = (message: I18nMessage, content?: string) => {
    if (message.scope !== 'FRONTEND') return;
    const locale = normalizeNebulaLocale(message.locale);
    if (!locale || locale !== useLocaleStore.getState().locale) return;
    const applied = applyLocalI18nOverrideChange({ locale, messageKey: message.messageKey, content });
    if (applied) return;
    // key 结构无法分组（缺 namespace）时保留当前界面，仅提示；不阻断数据保存结果
    notice.error(t('system.config.i18n.feedback.refreshFailed'));
  };

  const openEditModal = (message: I18nMessage) => {
    setEditingMessage(message);
    setModalOpen(true);
  };

  const saveMessage = async (values: I18nMessageFormValues) => {
    if (!editingMessage) return;

    setSubmitting(true);
    try {
      await service.saveMessage({
        scope: editingMessage.scope,
        messageKey: editingMessage.messageKey,
        locale: editingMessage.locale,
        content: values.content,
        remark: values.remark,
      });
      notice.success(t('system.config.i18n.feedback.updateSuccess'));
      const tableRef = editingMessage.scope === 'FRONTEND' ? frontendTableRef : backendTableRef;
      setModalOpen(false);
      setEditingMessage(undefined);
      await tableRef.current?.reload();
      applyFrontendChange(editingMessage, values.content);
    } catch {
      notice.error(t('system.config.i18n.feedback.updateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const deleteMessage = async (message: I18nMessage) => {
    await service.deleteMessage({
      scope: message.scope,
      messageKey: message.messageKey,
      locale: message.locale,
    });
    // 删除即回退基线：本页签立即生效，缓存同步收缩
    applyFrontendChange(message);
  };

  const tabItems: TabsProps['items'] = [
    {
      key: 'FRONTEND',
      label: t('system.config.i18n.tabs.frontend'),
      children: (
        <I18nMessageTable
          ref={frontendTableRef}
          key="FRONTEND"
          scope="FRONTEND"
          service={service}
          localeOptions={I18N_LOCALE_OPTIONS}
          moduleOptions={frontendModuleOptions}
          backendBaselines={backendBaselines}
          onEdit={openEditModal}
          onDelete={deleteMessage}
        />
      ),
    },
    {
      key: 'BACKEND',
      label: t('system.config.i18n.tabs.backend'),
      children: (
        <I18nMessageTable
          ref={backendTableRef}
          key="BACKEND"
          scope="BACKEND"
          service={service}
          localeOptions={I18N_LOCALE_OPTIONS}
          moduleOptions={backendModuleOptions}
          backendBaselines={backendBaselines}
          onEdit={openEditModal}
          onDelete={deleteMessage}
        />
      ),
    },
  ];

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-6">
      <Tabs
        activeKey={scope}
        items={tabItems}
        onChange={(key) => setScope(key as I18nScope)}
        size="large"
      />
      <I18nMessageFormModal
        open={modalOpen}
        message={editingMessage}
        baseline={editingMessage ? resolveBaselineText(editingMessage, backendBaselines) : ''}
        submitting={submitting}
        onSave={(values) => void saveMessage(values)}
        onCancel={() => {
          setModalOpen(false);
          setEditingMessage(undefined);
        }}
      />
    </div>
  );
}

export default I18nMessagePage;