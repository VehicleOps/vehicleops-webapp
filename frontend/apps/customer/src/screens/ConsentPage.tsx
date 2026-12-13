import { useState } from 'react';
import { Link } from 'react-router';
import { TermsText } from '../TermsText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDateTime } from '@vehicleops/domain';
import { Banner, Button, ConfirmDialog, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { api } from '../api/client';
import type { Consent, ListResponse, TermsVersion } from '../api/types';
import { guardCodes } from '../lib';

/** KH-03 Sự đồng ý dữ liệu cá nhân: a danh sách, b phiên bản mới, c rút lại bị chặn, d ghi nhận thất bại. */
export function ConsentPage() {
  const queryClient = useQueryClient();
  const [withdrawing, setWithdrawing] = useState<Consent | null>(null);
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [failed, setFailed] = useState<(() => void) | null>(null);

  const query = useQuery({
    queryKey: ['me', 'consents'],
    queryFn: async () => (await api.get<ListResponse<Consent>>('/me/consents')).data,
  });

  const versioned = query.data?.items.some((c) => c.currentVersionNo != null);
  const terms = useQuery({
    queryKey: ['terms-versions', 'current'],
    queryFn: async () => (await api.get<TermsVersion>('/terms-versions/current', { anonymous: true })).data,
    enabled: !!versioned,
  });
  const reload = () => {
    setFailed(null);
    void terms.refetch();
    void query.refetch();
  };
  const agree = useMutation({
    mutationFn: (purposes: string[] | { purpose: string; versionNo: number }) =>
      api.post('/me/consents', {
        body: Array.isArray(purposes) ? { purposes, termsVersion: query.data?.items[0]?.currentTermsVersion } : { items: [purposes] },
      }),
    onSuccess: () => {
      setFailed(null);
      setBlocked(null);
      return queryClient.invalidateQueries({ queryKey: ['me', 'consents'] });
    },
    onError: (error, purposes) => {
      if (error instanceof ApiError && error.status === 422) reload();
      else setFailed(() => () => agree.mutate(purposes));
    },
  });

  const withdraw = useMutation({
    mutationFn: (purpose: string) => api.post(`/me/consents/${purpose}/withdraw`),
    onSuccess: () => {
      setWithdrawing(null);
      setFailed(null);
      setBlocked(null);
      return queryClient.invalidateQueries({ queryKey: ['me', 'consents'] });
    },
    onError: (error, purpose) => {
      setWithdrawing(null);
      if (error instanceof ApiError && error.status === 422 && guardCodes(error).includes('ACTIVE_ORDERS_EXIST')) {
        const ids = error.body?.errors?.find((e) => e.code === 'ACTIVE_ORDERS_EXIST')?.orderIds;
        setBlocked(Array.isArray(ids) ? (ids as string[]) : []);
      } else {
        setFailed(() => () => withdraw.mutate(purpose));
      }
    },
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const { items, meta } = query.data;
  const pendingAgreement = items.filter((c) => c.needsReaccept || (c.required && !c.accepted)).map((c) => c.purpose);

  return (
    <div className="stack page-narrow">
      <Link to="/tai-khoan" className="link">← Tài khoản</Link>
      <h1 className="text-h1" style={{ margin: 0 }}>Sự đồng ý dữ liệu cá nhân</h1>
      {!versioned && <TermsText version={items[0]?.currentTermsVersion} />}
      {versioned && !terms.isFetching && items.some((c) => !terms.data?.consentDocuments?.some((d) => d.purpose === c.purpose && d.versionNo === c.currentVersionNo)) ? (
        <Banner tone="warning" action={<Button onClick={reload}>Tải lại</Button>}>Chưa tải đúng phiên bản văn bản.</Banner>
      ) : null}
      {agree.error instanceof ApiError && agree.error.status === 422 && <Banner tone="attention">Hãy xem lại phiên bản hiện hành trước khi đồng ý.</Banner>}
      {meta && 'requiresAction' in meta && meta.requiresAction ? (
        <Banner
          tone="attention"
          action={!versioned &&
            <Button kind="secondary" loading={agree.isPending} loadingLabel="Đang ghi nhận..." onClick={() => agree.mutate(pendingAgreement)}>
              Đồng ý phiên bản mới
            </Button>
          }
        >
          {versioned ? 'Hãy xem lại từng mục. Bạn có thể rút lại hoặc đồng ý lại với mục tùy chọn.' : 'Điều khoản và chính sách dữ liệu có phiên bản mới. Hãy đồng ý để tiếp tục đặt xe.'}
        </Banner>
      ) : null}
      {blocked ? (
        <Banner tone="attention">
          Chưa thể rút sự đồng ý bắt buộc khi còn đơn đang có hiệu lực{blocked.length > 0 ? `: ${blocked.join(', ')}` : ''}.
        </Banner>
      ) : null}
      {failed ? (
        <Banner tone="warning" action={<Button kind="secondary" onClick={failed}>Thử lại</Button>}>
          Chưa ghi nhận được thay đổi. Thử lại khi có mạng.
        </Banner>
      ) : null}
      <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {items.map((c) => {
          const doc = terms.data?.consentDocuments?.find((d) => d.purpose === c.purpose && d.versionNo === c.currentVersionNo);
          return (
          <li key={c.purpose} className="card stack">
            <div className="row row--between">
              <p className="text-title" style={{ margin: 0 }}>{c.title}</p>
              <StatusBadge tone={c.accepted && !c.needsReaccept ? 'good' : 'neutral'} label={c.accepted ? (c.needsReaccept ? 'Cần đồng ý lại' : 'Đã đồng ý') : 'Chưa đồng ý'} />
            </div>
            <p className="text-small text-muted" style={{ margin: 0 }}>
              {c.required ? 'Bắt buộc' : 'Tùy chọn'}
              {c.accepted && c.acceptedAt ? ` · Đồng ý lúc ${formatDateTime(c.acceptedAt)} · Phiên bản ${c.versionNo ?? c.termsVersion}` : ''}
            </p>
            {doc && <details className="faq">
              <summary className="link">Đọc phiên bản {doc.versionNo}</summary>
              <p style={{ whiteSpace: 'pre-wrap' }}>{doc.content}</p>
            </details>}
            <div className="row">
              {!c.accepted || (versioned && c.needsReaccept) ? (
                <Button kind="secondary" loading={agree.isPending} loadingLabel="Đang ghi nhận..." disabled={!!versioned && (!doc || terms.isFetching)} onClick={() => agree.mutate(doc ? { purpose: c.purpose, versionNo: doc.versionNo } : [c.purpose])}>
                  Đồng ý
                </Button>
              ) : null}
              {c.accepted && (
                <Button kind="ghost" onClick={() => setWithdrawing(c)}>Rút lại</Button>
              )}
            </div>
          </li>
          );
        })}
      </ul>
      {withdrawing ? (
        <ConfirmDialog
          title="Rút lại sự đồng ý?"
          kind="danger"
          confirmLabel="Rút lại"
          pending={withdraw.isPending}
          onConfirm={() => withdraw.mutate(withdrawing.purpose)}
          onCancel={() => setWithdrawing(null)}
        >
          {withdrawing.required
            ? 'Đây là mục bắt buộc để cung cấp dịch vụ. Nếu rút lại, bạn sẽ không đặt xe được cho tới khi đồng ý lại.'
            : 'Bạn có thể đồng ý lại bất cứ lúc nào.'}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
