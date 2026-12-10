import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { Banner, Button, ConfirmDialog, ForbiddenPage, NotFoundPage, StatusBadge, TextArea } from './index';

describe('Button', () => {
  it('đang xử lý thì tắt và đổi nhãn', async () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingLabel="Đang gửi" onClick={onClick}>
        Gửi
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Đang gửi' });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('gọi onClick khi bình thường', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Duyệt đơn</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Duyệt đơn' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('StatusBadge', () => {
  it('có chữ và lớp màu theo tone', () => {
    render(<StatusBadge tone="attention" label="Quá hạn" />);
    expect(screen.getByText('Quá hạn')).toHaveClass('tone-attention');
  });
});

describe('Banner', () => {
  it('banner attention là alert và hiện nút hành động', () => {
    render(
      <Banner tone="attention" action={<button>Tải lại</button>}>
        Bản ghi vừa được cập nhật bởi người khác, vui lòng tải lại.
      </Banner>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('vui lòng tải lại');
    expect(screen.getByRole('button', { name: 'Tải lại' })).toBeInTheDocument();
  });
});

describe('trang trạng thái chung', () => {
  it('403 và 404 hiện đúng tiêu đề và nút quay về', () => {
    render(
      <>
        <ForbiddenPage action={<a href="/">Về trang chính</a>} />
        <NotFoundPage action={<a href="/">Về trang chủ</a>} />
      </>,
    );
    expect(screen.getByRole('heading', { name: 'Bạn không có quyền xem trang này' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về trang chính' })).toBeInTheDocument();
  });
});

describe('ConfirmDialog', () => {
  function Host({ onCancel }: { onCancel: () => void }) {
    const [reason, setReason] = useState('');
    return (
      <ConfirmDialog title="Hủy?" confirmLabel="Hủy đơn" kind="danger" onConfirm={() => {}} onCancel={onCancel}>
        <TextArea label="Lý do" value={reason} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>
    );
  }

  it('gõ nhiều từ vào ô trong hộp thoại không làm mất tiêu điểm hay đóng hộp thoại', async () => {
    const onCancel = vi.fn();
    render(<Host onCancel={onCancel} />);
    await userEvent.type(screen.getByLabelText('Lý do'), 'một lý do dài có nhiều từ');
    expect(screen.getByLabelText('Lý do')).toHaveValue('một lý do dài có nhiều từ');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Escape đóng hộp thoại', async () => {
    const onCancel = vi.fn();
    render(<Host onCancel={onCancel} />);
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
