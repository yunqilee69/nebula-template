import type { CSSProperties, ReactNode } from 'react';

/** 图片显示框形状。 */
export type NeImageShape = 'square' | 'circle';

/** 图片在显示框内的填充方式。 */
export type NeImageFit = 'cover' | 'contain';

export interface NeImageProps {
  /**
   * 图片地址，支持单个或多个（数组按图集渲染）。
   *
   * <p>外部可访问地址（CDN、对象存储直链等）直接渲染，不发请求；
   * Nebula 存储下载地址（`/api/storage/download?fileId=...`）会先解析为可渲染地址，
   * 解析规则与 `NeImageUpload` 的缩略图一致。</p>
   */
  readonly src?: string | string[];
  /** 无障碍名称，作为图片的 alt；图集时按序号拼接。 */
  readonly alt?: string;
  /** 是否点击放大预览，默认 `true`；图集多图时自动组成一组。 */
  readonly preview?: boolean;
  /** 显示框宽度（像素），默认 `96`。 */
  readonly width?: number;
  /** 显示框高度（像素），默认等于 `width`。 */
  readonly height?: number;
  /** 图片填充方式，默认方形用 `contain`、圆形用 `cover`。 */
  readonly fit?: NeImageFit;
  /** 显示框形状，默认 `square`。 */
  readonly shape?: NeImageShape;
  /** 无地址或加载失败时的占位内容；不传时显示通用文件占位图标。 */
  readonly placeholder?: ReactNode;
  /**
   * 是否把 Nebula 存储下载地址解析为可渲染地址，默认 `true`。
   * 未登录页面只能访问公开资源时传 `false`，`src` 将原样渲染。
   */
  readonly resolveStorage?: boolean;
  readonly className?: string;
  readonly style?: CSSProperties;
}
