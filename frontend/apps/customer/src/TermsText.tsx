import { useQuery } from '@tanstack/react-query';
import { api } from './api/client';
import type { ListResponse, TermsVersion } from './api/types';

interface TermsDetail extends TermsVersion {
  content?: string;
}

/**
 * Toàn văn điều khoản thuê xe của một phiên bản, dùng ở KH-08 và KH-03. Phải gọi kèm phiên đăng nhập: khách chưa đăng nhập
 * chỉ thấy bản đang hiệu lực, còn hợp đồng hoặc sự đồng ý cũ có thể trỏ tới phiên bản đã bị thay thế.
 * KH-01 (chưa đăng nhập) dùng `GET /terms-versions/current`.
 */
export function TermsText({ version }: { version: string | null | undefined }) {
  const list = useQuery({
    queryKey: ['terms-versions', 'list'],
    enabled: Boolean(version),
    queryFn: async () => {
      const data = (await api.get<TermsVersion[] | ListResponse<TermsVersion>>('/terms-versions')).data;
      return Array.isArray(data) ? data : data.items;
    },
  });
  const id = list.data?.find((t) => t.kind === 'RENTAL_TERMS' && t.version === version)?.id;
  const detail = useQuery({
    queryKey: ['terms-versions', id],
    enabled: Boolean(id),
    queryFn: async () => (await api.get<TermsDetail>(`/terms-versions/${id}`)).data,
  });
  if (!version) return null;
  return (
    <details className="faq">
      <summary className="text-body-strong">Đọc toàn văn điều khoản (phiên bản {version})</summary>
      {detail.data?.content ? (
        <p style={{ margin: 'var(--space-2) 0 0', whiteSpace: 'pre-wrap' }}>{detail.data.content}</p>
      ) : list.isError || detail.isError || (list.isSuccess && !id) ? (
        <p className="text-muted" style={{ margin: 'var(--space-2) 0 0' }}>Chưa tải được văn bản điều khoản. Thử tải lại trang.</p>
      ) : (
        <p className="text-muted" style={{ margin: 'var(--space-2) 0 0' }}>Đang tải văn bản...</p>
      )}
    </details>
  );
}
