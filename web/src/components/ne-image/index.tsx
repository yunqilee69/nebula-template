import { Image } from 'antd';
import { createStyles } from 'antd-style';
import { StorageImage } from './storage-image';
import type { NeImageProps, NeImageShape } from './types';

const useStyles = createStyles(
  ({ token }, props: { readonly width: number; readonly height: number; readonly shape: NeImageShape }) => ({
    root: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      gap: token.marginSM,
    },
    item: {
      position: 'relative',
      flex: 'none',
      width: props.width,
      height: props.height,
      overflow: 'hidden',
      borderRadius: props.shape === 'circle' ? '50%' : token.borderRadiusLG,
      background: token.colorFillAlter,
      '& .ant-image': {
        display: 'block',
        width: '100%',
        height: '100%',
      },
    },
  }),
);

function normalizeSources(src: NeImageProps['src']): string[] {
  const list = Array.isArray(src) ? src : [src];
  return list.map((item) => item?.trim()).filter((item): item is string => Boolean(item));
}

/**
 * 纯展示图片组件：只接收地址（`string | string[]`），不要求 `NeUploadFile` 的 uid/name/status。
 *
 * <p>用于展示已有图片（头像、Logo、详情图片等）；上传/删除图片请使用 `NeImageUpload`。
 * 两个组件共用同一套存储地址解析与失败兜底规则。</p>
 */
export function NeImage({
  src,
  alt,
  preview = true,
  width = 96,
  height,
  fit,
  shape = 'square',
  placeholder,
  resolveStorage = true,
  className,
  style,
}: NeImageProps) {
  const frameHeight = height ?? width;
  const { styles, cx } = useStyles({ width, height: frameHeight, shape });
  const sources = normalizeSources(src);
  const resolvedFit = fit ?? (shape === 'circle' ? 'cover' : 'contain');

  const frames = (sources.length > 0 ? sources : [undefined]).map((source, index) => (
    <div key={source ? `${source}-${index}` : 'placeholder'} className={styles.item}>
      <StorageImage
        src={source}
        alt={sources.length > 1 && alt ? `${alt} ${index + 1}` : alt}
        preview={preview}
        fit={resolvedFit}
        placeholder={placeholder}
        resolveStorage={resolveStorage}
      />
    </div>
  ));

  return (
    <div className={cx(styles.root, className)} style={style}>
      {preview && sources.length > 1 ? <Image.PreviewGroup>{frames}</Image.PreviewGroup> : frames}
    </div>
  );
}

export type { NeImageFit, NeImageProps, NeImageShape } from './types';
