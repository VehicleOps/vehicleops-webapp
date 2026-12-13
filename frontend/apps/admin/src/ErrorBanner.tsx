import { ApiError, NetworkError } from '@vehicleops/api-client';
import { fieldErrorMessage, guardMessage } from '@vehicleops/domain';
import { Banner, Button } from '@vehicleops/ui';

/** Gom lỗi theo trường của một ApiError 400 thành bản đồ trường → thông báo. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  if (error instanceof ApiError) for (const e of error.fieldErrors) if (e.field) map[e.field] ??= fieldErrorMessage(e);
  return map;
}

/** Mẫu lỗi chung theo Mục 13.1: 412/409, 403, 422 (liệt kê điều kiện), mất kết nối. */
export function ErrorBanner({ error, onReload, onRetry }: { error: unknown; onReload?: () => void; onRetry?: () => void }) {
  if (!error) return null;
  if (error instanceof NetworkError || (error instanceof ApiError && error.status >= 500)) {
    return <Banner tone="warning" action={onRetry ? <Button kind="secondary" onClick={onRetry}>Thử lại</Button> : undefined}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }
  if (error instanceof ApiError) {
    const reload = onReload ? <Button kind="secondary" onClick={onReload}>Tải lại</Button> : undefined;
    if (error.status === 412) return <Banner tone="attention" action={reload}>Bản ghi vừa được cập nhật bởi người khác, vui lòng tải lại.</Banner>;
    if (error.status === 409 && error.code === 'MAINTENANCE_ALREADY_OPEN') return <Banner tone="attention">{guardMessage(error.code)}</Banner>;
    if (error.status === 409) return <Banner tone="attention" action={reload}>Thao tác không còn phù hợp với trạng thái hiện tại.</Banner>;
    if (error.status === 403) return <Banner tone="attention">Bạn không có quyền thực hiện thao tác này.</Banner>;
    if (error.status === 422) {
      const codes = error.fieldErrors.map((e) => e.code).filter((c): c is string => Boolean(c));
      return (
        <Banner tone="attention">
          {codes.length ? <ul className="plain-list">{codes.map((c) => <li key={c}>{guardMessage(c)}</li>)}</ul> : 'Chưa đủ điều kiện để thực hiện thao tác này.'}
        </Banner>
      );
    }
    if (error.status === 429) return <Banner tone="warning">Thao tác quá nhiều lần, thử lại sau {error.retryAfterSeconds ?? 5} giây.</Banner>;
  }
  return <Banner tone="attention">Chưa thực hiện được. Hãy thử lại.</Banner>;
}
