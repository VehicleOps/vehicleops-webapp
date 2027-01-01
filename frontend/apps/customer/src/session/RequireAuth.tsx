import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { SkeletonList } from '@vehicleops/ui';
import { useConsents } from '../queries';
import { useSession } from './SessionProvider';

export const CONSENT_PATH = '/tai-khoan/dong-y';

/** Thời gian tối đa giữ khung xương để chờ câu trả lời về sự đồng ý. */
const CONSENT_WAIT_MS = 1000;

/** Trang cần đăng nhập: chưa có phiên thì về KH-02 và nhớ đường dẫn để quay lại (Mục 11.1). */
export function RequireAuth() {
  const { state } = useSession();
  const location = useLocation();
  // Từ 768 px banner đồng ý nằm trên nội dung, nên lần tải đầu chờ để hai thứ hiện cùng lúc. Điện thoại banner dính đáy, không cần chờ.
  const holds = state.status === 'authenticated' && location.pathname !== CONSENT_PATH && window.matchMedia?.('(min-width: 768px)').matches === true;
  const consents = useConsents(holds);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!holds) return;
    const timer = window.setTimeout(() => setTimedOut(true), CONSENT_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [holds]);
  if (state.status === 'loading') return <SkeletonList />;
  if (state.status === 'anonymous') {
    return <Navigate to="/dang-nhap" replace state={{ from: location.pathname + location.search }} />;
  }
  // Nội dung dựng ẩn trong lúc chờ để dữ liệu của trang tải song song, không nối đuôi sau câu trả lời này.
  if (holds && consents.isPending && !timedOut) {
    return <><SkeletonList /><div hidden><Outlet /></div></>;
  }
  return <Outlet />;
}
