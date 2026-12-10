import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellOff } from 'lucide-react';
import { formatDateTimeWithRelative } from '@vehicleops/domain';
import { Banner, Button, EmptyState, SkeletonList } from '@vehicleops/ui';
import { api } from '../api/client';
import type { ListResponse, Notification } from '../api/types';

export const NOTIFICATIONS_KEY = ['notifications'] as const;

export function useNotifications(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: NOTIFICATIONS_KEY,
    ...(options.enabled !== undefined && { enabled: options.enabled }),
    queryFn: async () => (await api.get<ListResponse<Notification>>('/notifications')).data,
  });
}

/** KH-14 Thông báo: lọc Tất cả, Chưa đọc; đánh dấu từng mục hoặc tất cả. */
export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const query = useNotifications();
  const refresh = () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
  const mark = useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => api.post(`/notifications/${id}/${read ? 'read' : 'unread'}`),
    onSuccess: refresh,
  });
  const markAll = useMutation({ mutationFn: () => api.post('/notifications/read-all'), onSuccess: refresh });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError) {
    return <Banner tone="warning" action={<Button kind="secondary" onClick={() => void query.refetch()}>Thử lại</Button>}>Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>;
  }

  const unreadCount = query.data.meta?.unreadCount ?? 0;
  const items = [...query.data.items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((n) => !unreadOnly || !n.read);

  async function open(n: Notification) {
    if (!n.read) await mark.mutateAsync({ id: n.id, read: true });
    if (n.link?.startsWith('/')) navigate(n.link);
  }

  return (
    <div className="stack">
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Thông báo</h1>
        <Button kind="secondary" disabled={unreadCount === 0} loading={markAll.isPending} loadingLabel="Đang cập nhật..." onClick={() => markAll.mutate()}>
          Đánh dấu tất cả đã đọc
        </Button>
      </div>
      <div className="row" role="group" aria-label="Lọc thông báo">
        <Button kind={unreadOnly ? 'secondary' : 'primary'} aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>Tất cả</Button>
        <Button kind={unreadOnly ? 'primary' : 'secondary'} aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Chưa đọc ({unreadCount})</Button>
      </div>
      {mark.isError || markAll.isError ? (
        <Banner tone="warning">Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.</Banner>
      ) : null}
      {items.length === 0 ? (
        <EmptyState icon={BellOff} title={unreadOnly ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'} />
      ) : (
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((n) => (
            <li key={n.id} className={`card row row--between notice${n.read ? '' : ' notice--unread'}`}>
              <button type="button" className="notice__main" onClick={() => void open(n)}>
                {!n.read ? <span className="notice__dot" role="img" aria-label="Chưa đọc" /> : null}
                <span className="stack" style={{ gap: 'var(--space-1)', alignItems: 'flex-start', textAlign: 'left' }}>
                  <span className={n.read ? '' : 'text-body-strong'}>{n.title}</span>
                  <span className="text-small text-muted">{formatDateTimeWithRelative(n.createdAt)}</span>
                </span>
              </button>
              <Button kind="ghost" onClick={() => mark.mutate({ id: n.id, read: !n.read })}>
                {n.read ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
