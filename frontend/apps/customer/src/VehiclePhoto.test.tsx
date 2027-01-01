import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VehiclePhotoCredit } from './VehiclePhoto';

describe('Ghi công ảnh mẫu xe', () => {
  it('Feliz S ghi công VinFast kèm liên kết nguồn', () => {
    render(<VehiclePhotoCredit name="VinFast Feliz S" type="XE_MAY_DIEN" />);
    expect(screen.getByRole('link', { name: 'VinFast, dùng cho mục đích học tập' })).toHaveAttribute('href', 'https://vinfastauto.com/vn_vi/tong-quan-xe-may-dien-vinfast-feliz-s');
  });

  it('xe máy chưa có ảnh ghi rõ là hình minh họa', () => {
    render(<VehiclePhotoCredit name="Yamaha Janus" type="XE_MAY" />);
    expect(screen.getByText('Hình minh họa, chưa có ảnh của mẫu xe này.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('ô tô chưa có ảnh không hiện dòng ghi công', () => {
    const { container } = render(<VehiclePhotoCredit name="Kia Morning" type="O_TO" />);
    expect(container).toBeEmptyDOMElement();
  });
});
