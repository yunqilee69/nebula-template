import { useEffect, useRef } from 'react';
import type { CropperProps } from 'react-easy-crop';
import { vi } from 'vitest';

const area = { x: 10, y: 20, width: 100, height: 100 };

// JSDOM cannot decode the object URL or measure the cropper's layout.
export function MockCropper(props: Pick<CropperProps, 'cropShape' | 'aspect' | 'onCropComplete' | 'setImageRef'>) {
  const callbacks = useRef(props);
  callbacks.current = props;
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    callbacks.current.setImageRef?.(image);
    callbacks.current.onCropComplete?.(area, area);
  }, []);
  return <img ref={image} alt="" />;
}

export function mockCropCanvas() {
  const context = {
    beginPath: vi.fn(),
    arc: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob(['cropped'], { type }));
  });
  return context;
}
