import type { ReactNode } from 'react';
import { AuthSplit } from '@vehicleops/ui';
import vf5Cutout from './assets/hero/vinfast-vf-5-tach-nen.webp';

/** Khung chung của đăng nhập, đăng ký, quên và đặt lại mật khẩu. */
export function CustomerAuth({ children }: { children: ReactNode }) {
  return (
    <AuthSplit
      aside={
        <>
          <p className="text-section">Giá chốt khi tạo đơn. Nhận xe tại chi nhánh bạn chọn.</p>
          <img className="auth__car" src={vf5Cutout} alt="" width={935} height={493} />
        </>
      }
    >
      {children}
    </AuthSplit>
  );
}
