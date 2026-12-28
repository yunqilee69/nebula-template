import { App } from 'antd';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockCropCanvas } from '@/test/image-crop';
import { useLocaleStore } from '@/stores/locale-store';
import { ImageCropDialog } from './image-crop-dialog';

vi.mock('react-easy-crop', async () => ({ default: (await import('@/test/image-crop')).MockCropper }));

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

describe('ImageCropDialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useLocaleStore.getState().setLocale('zh-CN');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: originalCreateObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: originalRevokeObjectURL });
  });

  it('exports a circular cropped image before handing it to the upload flow', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:crop-source') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    const context = mockCropCanvas();

    const onApply = vi.fn();
    const file = new File(['original'], 'portrait.jpeg', { type: 'image/jpeg' });
    render(
      <App>
        <ImageCropDialog file={file} open shape="circle" aspect={1} onCancel={vi.fn()} onApply={onApply} />
      </App>,
    );

    expect(await screen.findByRole('dialog', { name: '裁切图片' })).toBeInTheDocument();
    expect(screen.getByText('圆形裁切 · 1:1')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^确\s*认$/ }));

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const croppedFile = onApply.mock.calls[0][0] as File;
    expect(croppedFile).toBeInstanceOf(File);
    expect(croppedFile.name).toBe('portrait.jpeg');
    expect(croppedFile.type).toBe('image/jpeg');
    expect(context.fillRect).toHaveBeenCalledTimes(1);
    expect(context.arc).toHaveBeenCalledTimes(1);
    expect(context.clip).toHaveBeenCalledTimes(1);
    expect(context.drawImage).toHaveBeenCalledTimes(1);
  });

  it('uses the actual encoded MIME type when the browser falls back to PNG', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:crop-source') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    mockCropCanvas();
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback) => {
      callback(new Blob(['cropped'], { type: 'image/png' }));
    });
    const onApply = vi.fn();
    render(
      <App>
        <ImageCropDialog file={new File(['original'], 'portrait.webp', { type: 'image/webp' })} open shape="circle" aspect={1} onCancel={vi.fn()} onApply={onApply} />
      </App>,
    );

    await userEvent.click(await screen.findByRole('button', { name: /^确\s*认$/ }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ name: 'portrait.png', type: 'image/png' }));
  });

  it('uses localized generic crop labels instead of avatar-specific labels', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:crop-source') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
    useLocaleStore.getState().setLocale('en-US');
    render(
      <App>
        <ImageCropDialog
          file={new File(['original'], 'photo.png', { type: 'image/png' })}
          open
          shape="rect"
          aspect={4 / 3}
          onCancel={vi.fn()}
          onApply={vi.fn()}
        />
      </App>,
    );

    expect(await screen.findByRole('dialog', { name: 'Crop image' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });
});
