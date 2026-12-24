import { Card, Progress, Skeleton, Typography } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { StorageService } from '@/api/storage';
import { appStorageService } from '@/api/storage-service';
import type { StorageQuotaView } from '@/types/storage';

export interface StorageQuotaBarProps {
  /** 便于测试注入存储服务。 */
  readonly service?: Pick<StorageService, 'getQuota'>;
  readonly translate?: (key: string) => string;
}

/** 字节数展示：0 与缺省都显示 0，超过 1KB 逐级换算保留一位小数。 */
export function formatQuotaBytes(size: number | undefined): string {
  if (!size || size <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = size;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${unitIndex === 0 ? value : value.toFixed(1)} ${units[unitIndex]}`;
}

/**
 * 租户存储配额条。
 *
 * <p>配额上限由控制平面在 {@code auth_tenant.storage_limit_bytes} 维护，用量与预留由存储模块
 * 原子维护；这里只读展示，{@code limited=false} 或 {@code limitBytes=0} 表示不限制。</p>
 */
export function StorageQuotaBar({ service = appStorageService, translate }: StorageQuotaBarProps) {
  const [quota, setQuota] = useState<StorageQuotaView>();
  const [loading, setLoading] = useState(false);
  const t = useCallback((key: string) => (translate ? translate(key) : key), [translate]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    service
      .getQuota()
      .then((view) => {
        if (!cancelled) setQuota(view);
      })
      .catch(() => {
        if (!cancelled) setQuota(undefined);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [service]);

  if (loading && !quota) return <Skeleton.Input active size="small" />;
  if (!quota) return null;

  const limited = quota.limited !== false && quota.limitBytes > 0;
  const committed = quota.usedBytes + quota.reservedBytes;
  const percent = limited ? Math.min(100, Math.round((committed / quota.limitBytes) * 100)) : 0;

  return (
    <Card size="small" className="mb-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Typography.Text strong>{t('storageManage.quota.title')}</Typography.Text>
        <Typography.Text>
          {t('storageManage.quota.used')} {formatQuotaBytes(quota.usedBytes)}
        </Typography.Text>
        <Typography.Text type="secondary">
          {t('storageManage.quota.reserved')} {formatQuotaBytes(quota.reservedBytes)}
        </Typography.Text>
        <Typography.Text type="secondary">
          {t('storageManage.quota.limit')} {limited ? formatQuotaBytes(quota.limitBytes) : t('storageManage.quota.unlimited')}
        </Typography.Text>
        {limited ? <Progress percent={percent} size="small" className="min-w-[160px]" /> : null}
      </div>
    </Card>
  );
}
