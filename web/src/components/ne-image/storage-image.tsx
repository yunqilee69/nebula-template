import { FileOutlined } from '@ant-design/icons';
import { Image } from 'antd';
import { createStyles } from 'antd-style';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useStoragePreviewUrl } from '@/hooks/use-storage-preview-url';
import type { NeImageFit } from './types';

const useStyles = createStyles(({ token }, props: { readonly fit: NeImageFit }) => ({
  image: {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: props.fit,
  },
  placeholder: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    color: token.colorTextTertiary,
  },
}));

export interface StorageImageProps {
  /** 业务给出的图片地址：外部地址直接渲染；Nebula 存储下载地址会先解析成可渲染地址。 */
  readonly src?: string;
  /** 本地对象 URL（如未绑定上传任务的本地预览），优先级高于 `src` 的解析结果。 */
  readonly localSrc?: string;
  readonly alt?: string;
  /** 无地址或加载失败时占位元素的 aria-label，默认取 `alt`。 */
  readonly placeholderLabel?: string;
  readonly preview: boolean;
  readonly fit: NeImageFit;
  readonly placeholder?: ReactNode;
  /** 是否解析 Nebula 存储下载地址，默认 `true`；`false` 时 `src` 原样渲染。 */
  readonly resolveStorage?: boolean;
  /** 图片加载失败后的回调；返回 `true` 表示已刷新出可用地址，不进入占位。 */
  readonly onLoadError?: () => boolean | Promise<boolean>;
}

/**
 * 图片显示的最小单元：解析存储地址（含受权限保护的 blob 预览）、失败兜底与占位。
 * 供 `NeImage` 与 `NeImageUpload` 的缩略图共用，保证"只显示图片"的解析规则只有一份。
 */
export function StorageImage({
  src,
  localSrc,
  alt,
  placeholderLabel,
  preview,
  fit,
  placeholder,
  resolveStorage = true,
  onLoadError,
}: StorageImageProps) {
  const { styles } = useStyles({ fit });
  const rawSrc = src?.trim() || undefined;
  const storagePreviewUrl = useStoragePreviewUrl(resolveStorage ? rawSrc : undefined);
  const previewUrl = localSrc ?? (resolveStorage ? storagePreviewUrl : rawSrc);
  const [failedUrl, setFailedUrl] = useState<string>();

  useEffect(() => {
    setFailedUrl((current) => (current && current !== previewUrl ? undefined : current));
  }, [previewUrl]);

  if (!previewUrl || failedUrl === previewUrl) {
    return (
      <div
        className={styles.placeholder}
        role="img"
        aria-label={placeholderLabel ?? alt ?? '图片占位'}
      >
        {placeholder ?? <FileOutlined aria-hidden="true" />}
      </div>
    );
  }

  return (
    <Image
      src={previewUrl}
      alt={alt}
      preview={preview}
      className={styles.image}
      onError={() => {
        if (!onLoadError) {
          setFailedUrl(previewUrl);
          return;
        }
        void (async () => {
          const refreshed = await onLoadError();
          if (refreshed !== true) setFailedUrl(previewUrl);
        })();
      }}
    />
  );
}
