import { useQuery } from '@tanstack/react-query';
import { internalApi } from '@vehicleops/internal-auth';
import type { Handover, ListResponse, Order, Readiness, WorkQueue } from './types';

/** Việc trong ngày của chi nhánh được gán (TN-00, TN-01). */
export function useWorkQueue() {
  return useQuery({
    queryKey: ['work-queue'],
    queryFn: async () => (await internalApi.get<WorkQueue>('/work-queue')).data,
  });
}

/** Bàn giao của ca hiện tại (TN-00). */
export function useCurrentHandovers() {
  return useQuery({
    queryKey: ['shift-handovers', 'current'],
    queryFn: async () => (await internalApi.get<ListResponse<Handover>>('/shift-handovers', { query: { scope: 'current' } })).data.items,
  });
}

/** Một đơn kèm ETag để gửi `If-Match` ở thao tác ghi (Mục 11.3). */
export function useOrder(id: string) {
  return useQuery({
    queryKey: ['orders', id],
    queryFn: async () => {
      const res = await internalApi.get<Order>(`/rental-orders/${id}`);
      return { order: res.data, etag: res.etag };
    },
  });
}

export function useReadiness(id: string) {
  return useQuery({
    queryKey: ['orders', id, 'readiness'],
    queryFn: async () => (await internalApi.get<Readiness>(`/rental-orders/${id}/handover-readiness`)).data,
  });
}
