import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from '@/request/request';
import { NeImage } from './index';

vi.mock('@/request/request', () => ({
  request: vi.fn(),
}));

const mockedRequest = vi.mocked(request);

describe('NeImage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders an external URL directly without any storage request', async () => {
    render(<NeImage src="https://cdn.example.com/cover.png" alt="封面" />);

    await waitFor(() => expect(screen.getByAltText('封面')).toHaveAttribute('src', 'https://cdn.example.com/cover.png'));
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('resolves a Nebula storage download address before rendering', async () => {
    mockedRequest.mockResolvedValueOnce([{ mode: 'DIRECT', url: 'https://oss.example.com/a.png?sig=1' }]);

    render(<NeImage src="/api/storage/download?fileId=file-1" alt="合同照片" preview={false} />);

    expect(document.querySelector('img[src*="/api/storage/download"]')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByAltText('合同照片')).toHaveAttribute('src', 'https://oss.example.com/a.png?sig=1'));
    expect(mockedRequest).toHaveBeenCalledWith({
      url: '/api/storage/download-location',
      method: 'GET',
      params: { fileId: 'file-1' },
    });
  });

  it('renders a gallery for multiple addresses', async () => {
    render(<NeImage src={['https://cdn.example.com/1.png', 'https://cdn.example.com/2.png']} alt="图片" />);

    await waitFor(() => expect(screen.getByAltText('图片 1')).toHaveAttribute('src', 'https://cdn.example.com/1.png'));
    expect(screen.getByAltText('图片 2')).toHaveAttribute('src', 'https://cdn.example.com/2.png');
  });

  it('opens the preview when clicking an image', async () => {
    render(<NeImage src="https://cdn.example.com/1.png" alt="可预览" />);
    const image = await screen.findByAltText('可预览');

    await userEvent.click(image);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('does not open the preview when preview is disabled', async () => {
    render(<NeImage src="https://cdn.example.com/2.png" alt="不可预览" preview={false} />);
    const plain = await screen.findByAltText('不可预览');

    await userEvent.click(plain);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the placeholder when there is no address and when the image fails to load', async () => {
    const { rerender } = render(<NeImage alt="空图片" placeholder={<span>暂无图片</span>} />);

    expect(screen.getByText('暂无图片')).toBeInTheDocument();

    rerender(<NeImage src="https://cdn.example.com/broken.png" alt="坏图片" placeholder={<span>加载失败</span>} />);
    fireEvent.error(await screen.findByAltText('坏图片'));

    expect(screen.getByText('加载失败')).toBeInTheDocument();
    expect(screen.queryByAltText('坏图片')).not.toBeInTheDocument();
  });

  it('renders the raw address when storage resolution is disabled', async () => {
    render(<NeImage src="/api/storage/download?fileId=logo-1" alt="Logo" resolveStorage={false} preview={false} />);

    await waitFor(() => expect(screen.getByAltText('Logo')).toHaveAttribute('src', '/api/storage/download?fileId=logo-1'));
    expect(mockedRequest).not.toHaveBeenCalled();
  });
});
