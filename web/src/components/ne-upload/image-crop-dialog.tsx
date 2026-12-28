import { App, Modal, Slider, Typography } from 'antd';
import { createStyles } from 'antd-style';
import { useEffect, useRef, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import 'react-easy-crop/react-easy-crop.css';
import { useNebulaI18n } from '@/hooks/use-nebula-i18n';
import type { NeImageUploadProps } from './types';
import styles from './image-crop-dialog.module.css';

const useStyles = createStyles(({ token }) => ({
  stage: { backgroundColor: token.colorBgLayout, borderRadius: token.borderRadiusLG },
}));

interface ImageCropDialogProps {
  readonly file: File | null;
  readonly open: boolean;
  readonly shape: NonNullable<NeImageUploadProps['crop']>['shape'];
  readonly aspect: number;
  readonly onCancel: () => void;
  readonly onApply: (file: File) => void;
}

function getCropOutputSize(area: Area) {
  const scale = Math.min(1, 2048 / Math.max(area.width, area.height));
  return {
    width: Math.max(1, Math.round(area.width * scale)),
    height: Math.max(1, Math.round(area.height * scale)),
  };
}

async function makeCroppedFile(file: File, image: HTMLImageElement, area: Area, shape: 'circle' | 'rect') {
  const outputType = file.type === 'image/jpeg' || file.type === 'image/webp' ? file.type : 'image/png';
  const outputSize = getCropOutputSize(area);
  const canvas = document.createElement('canvas');
  canvas.width = outputSize.width;
  canvas.height = outputSize.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不支持图片裁切');

  if (outputType === 'image/jpeg') {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (shape === 'circle') {
    context.beginPath();
    context.arc(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) / 2, 0, Math.PI * 2);
    context.clip();
  }
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('裁切图片失败，请重试'));
    }, outputType, outputType === 'image/jpeg' || outputType === 'image/webp' ? 0.92 : undefined);
  });
  const extension = blob.type === 'image/jpeg' ? (/\.jpeg$/i.test(file.name) ? 'jpeg' : 'jpg') : blob.type === 'image/webp' ? 'webp' : 'png';
  const name = file.name.replace(/\.[^.]+$/, '') || 'avatar';
  return new File([blob], `${name}.${extension}`, { type: blob.type });
}

export function ImageCropDialog({ file, open, shape = 'circle', aspect = 1, onCancel, onApply }: ImageCropDialogProps) {
  const { message } = App.useApp();
  const { t } = useNebulaI18n();
  const { styles: themed, cx } = useStyles();
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cropArea, setCropArea] = useState<Area | null>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!file) {
      setSourceUrl('');
      return;
    }
    const nextUrl = URL.createObjectURL(file);
    setSourceUrl(nextUrl);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCropArea(null);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);

  async function applyCrop() {
    if (!file || !imageRef.current || !cropArea || applying) return;
    setApplying(true);
    try {
      const croppedFile = await makeCroppedFile(file, imageRef.current, cropArea, shape ?? 'circle');
      onApply(croppedFile);
    } catch (error) {
      void message.error(error instanceof Error ? error.message : '裁切图片失败，请重试');
    } finally {
      setApplying(false);
    }
  }

  return (
    <Modal
      open={open}
      title={t('common.imageCrop.title')}
      width={720}
      destroyOnHidden
      mask={{ closable: !applying }}
      closable={!applying}
      onCancel={onCancel}
      cancelButtonProps={{ disabled: applying }}
      okText={t('common.actions.confirm')}
      cancelText={t('common.actions.cancel')}
      okButtonProps={{ disabled: !cropArea || applying }}
      confirmLoading={applying}
      keyboard={!applying}
      onOk={() => void applyCrop()}
    >
      <div className={styles.instructions}>
        <Typography.Text type="secondary">拖动照片调整位置，滚轮或滑杆缩放</Typography.Text>
        <Typography.Text type="secondary">{shape === 'circle' ? '圆形裁切' : '矩形裁切'} · {aspect}:1</Typography.Text>
      </div>
      <div className={cx(styles.stage, themed.stage)}>
        {sourceUrl ? (
          <Cropper
            image={sourceUrl}
            disableAutomaticStylesInjection
            crop={crop}
            zoom={zoom}
            aspect={aspect}
            cropShape={shape === 'circle' ? 'round' : 'rect'}
            showGrid
            objectFit="contain"
            mediaProps={{ onError: () => void message.error('无法读取所选图片，请重新选择') }}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_area, pixels) => setCropArea(pixels)}
            setImageRef={(ref) => { imageRef.current = ref.current; }}
          />
        ) : null}
      </div>
      <div className={styles.zoomControl}>
        <span>缩放</span>
        <Slider min={1} max={4} step={0.1} value={zoom} onChange={setZoom} ariaLabelForHandle="缩放图片" />
        <output className={styles.zoomValue}>{zoom.toFixed(1)}×</output>
      </div>
    </Modal>
  );
}
