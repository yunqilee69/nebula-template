import NebulaLogoSvg from '@/assets/brand/nebula-logo.svg?react';
import { NeImage } from '@/components/ne-image';

interface TenantBrandLogoProps {
  src?: string;
  alt: string;
  height?: number;
  className?: string;
  /** 登录页在未登录时不能通过带认证的存储接口解析图片。 */
  resolveStorage?: boolean;
}

const publicBrandAssetPath = '/api/frontend/brand-assets/';

function isPublicBrandAssetUrl(value: string | undefined): boolean {
  if (!value?.trim()) return false;

  try {
    return new URL(value, 'http://nebula.local').pathname.startsWith(publicBrandAssetPath);
  } catch {
    return false;
  }
}

/** 租户品牌图片：展示交给 `NeImage`，公开地址直接渲染，存储下载地址按需解析。 */
export function TenantBrandLogo({ src, alt, height = 26, className, resolveStorage = true }: TenantBrandLogoProps) {
  if (!src?.trim()) return null;

  return (
    <NeImage
      src={src}
      alt={alt}
      width={height * 6}
      height={height}
      fit="contain"
      preview={false}
      resolveStorage={resolveStorage && !isPublicBrandAssetUrl(src)}
      className={className}
      placeholder={<NebulaLogoSvg aria-hidden="true" style={{ height, width: height }} />}
    />
  );
}
