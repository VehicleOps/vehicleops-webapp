import { useEffect, useState } from 'react';
import { Banner } from '@vehicleops/ui';
import { countUnsynced } from './offline';

/**
 * Trên trang đăng nhập: cho nhân viên biết hàng đợi vẫn còn sau khi hết phiên hoặc mở lại ứng dụng khi mất mạng
 * (Mục 11.1). Chỉ hiện số lượng, không hiện dữ liệu của đơn hay khách.
 */
export function UnsyncedNotice() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    void countUnsynced().then((n) => active && setCount(n));
    return () => {
      active = false;
    };
  }, []);
  if (count === 0) return null;
  return <Banner tone="warning">Có {count} thao tác chưa đồng bộ. Đăng nhập khi có mạng để gửi.</Banner>;
}
