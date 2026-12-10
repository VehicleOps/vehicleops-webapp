import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { bindOpsUser, opsQueue } from '../offline';
import { UnsyncedNotice } from '../UnsyncedNotice';

afterEach(() => localStorage.clear());

describe('NB-00 Thao tác chưa đồng bộ', () => {
  it('không hiện gì khi hàng đợi trống', async () => {
    bindOpsUser('NV-TRONG');
    const { container } = render(<UnsyncedNotice />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container).toBeEmptyDOMElement();
  });

  it('đếm thao tác của mọi tài khoản từng đăng nhập trên thiết bị, kể cả sau khi đổi người', async () => {
    bindOpsUser('NV-A');
    await opsQueue.enqueue({ recordKey: 'a', method: 'POST', path: '/incidents', body: {} });
    bindOpsUser('NV-B');
    await opsQueue.enqueue({ recordKey: 'b', method: 'POST', path: '/incidents', body: {} });
    render(<UnsyncedNotice />);
    expect(await screen.findByText(/Có 2 thao tác chưa đồng bộ/)).toBeInTheDocument();
  });
});
